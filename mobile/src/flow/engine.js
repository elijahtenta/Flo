// Keeps the last hour of one coin's trades from each exchange in memory: connects to the public live
// feeds, downloads the history a new connection is missing, and reconnects when a feed goes
// quiet. No account, key or server is involved. All arithmetic lives in flow-core.js.

import FC from './flow-core.js';

const HISTORY_MS = 60 * 60 * 1000; // how far back to load when the app opens

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const validTrade = (t) => Number.isFinite(t.id) && Number.isFinite(t.ts) && t.size > 0 && t.price > 0;

async function fetchJson(url) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { cache: 'no-store' });
    if (res.ok) return res.json();
    if (res.status === 429 && attempt < 2) { await sleep(1200); continue; }
    throw new Error('HTTP ' + res.status);
  }
}

// One engine follows one coin. To show another coin, stop this engine and make a new one, so
// nothing held for one coin can be counted for another.
export function createEngine(coin = FC.COINS[0]) {
  let dirty = true;
  let timer = null;
  let lastPrune = 0, lastBeat = 0;

  // Each exchange keeps its own trades, so one can be left out of a window it does not fully cover.
  function makeVenue(key, name, staleMs) {
    const store = new FC.FlowStore({ edges: coin.edges });
    store.prune(Date.now());
    return {
      key, name, staleMs, store,
      ws: null, epoch: 0, lastMsgAt: 0, retry: 0, retryTimer: null,
      state: 'connecting', downSince: Date.now(), // downSince: when it last stopped being live
      syncedEpoch: -1, syncing: false, syncReached: null, liveFirstId: null,
      coverFrom: null, // this exchange's trades are complete from this time on
      ledger: new FC.TradeLedger(),
      grouper: new FC.PrintGrouper({ onPrint: (p) => { store.addPrint(p); dirty = true; } }),
    };
  }
  // Listed in the order price is taken from. A coin Bitstamp does not trade runs on Coinbase alone.
  const venues = [makeVenue('coinbase', 'Coinbase', 8000)].concat(coin.bitstamp ? [makeVenue('bitstamp', 'Bitstamp', 20000)] : []);
  const bitstamp = venues.find((v) => v.key === 'bitstamp') || null;

  function live(v, t) {
    if (!validTrade(t)) return;
    if (v.liveFirstId == null) v.liveFirstId = t.id; // history has to reach back to here
    if (v.ledger.accept(t.id)) v.grouper.push(t, Date.now());
  }

  // A page of history, newest first: count what is new, oldest first so one order's fills regroup.
  function ingest(v, tradesNewestFirst) {
    const fresh = [];
    for (let i = tradesNewestFirst.length - 1; i >= 0; i--) {
      const t = tradesNewestFirst[i];
      if (validTrade(t) && v.ledger.accept(t.id)) fresh.push(t);
    }
    for (const p of FC.groupTrades(fresh)) v.store.addPrint(p);
    dirty = true;
  }

  const feeds = {
    coinbase: {
      url: 'wss://ws-feed.exchange.coinbase.com',
      open(ws) {
        ws.send(JSON.stringify({ type: 'subscribe', product_ids: [coin.coinbase], channels: ['matches', 'heartbeat'] }));
      },
      message(m, v, epoch) {
        if (FC.isCoinbaseTradeFor(m, coin.coinbase)) {
          live(v, FC.normalizeCoinbaseMatch(m));
          startSync(v, epoch);
        } else if (m.type === 'subscriptions') {
          startSync(v, epoch);
        }
      },
      // Walk back from the newest trade until we meet what we already have, or an hour ago.
      sync(v, epoch, floorBefore) {
        return FC.downloadCoinbaseHistory({
          fetchJson, sleep,
          product: coin.coinbase,
          firstLiveId: () => v.liveFirstId,
          floorId: floorBefore,
          horizonMs: Date.now() - HISTORY_MS,
          isCurrent: () => epoch === v.epoch,
          onPage: (trades) => { ingest(v, trades); v.syncReached = trades[trades.length - 1].ts; },
        });
      },
    },
    bitstamp: {
      url: 'wss://ws.bitstamp.net',
      open(ws, v, epoch) {
        ws.send(JSON.stringify({ event: 'bts:subscribe', data: { channel: 'live_trades_' + coin.bitstamp } }));
        startSync(v, epoch);
      },
      message(m, v) {
        if (FC.isBitstampTradeFor(m, coin.bitstamp)) live(v, FC.normalizeBitstampLive(m.data));
        else if (m.event === 'bts:request_reconnect') connect(v);
      },
      // Bitstamp hands over the whole last hour in one reply (when its bot filter lets the request through).
      async sync(v, epoch, floorBefore) {
        const startedAt = Date.now();
        const rows = await fetchJson(FC.bitstampHistoryUrl(coin.bitstamp));
        if (epoch !== v.epoch) throw new Error('superseded');
        if (!Array.isArray(rows)) throw new Error('unexpected reply');
        const trades = rows.map(FC.normalizeBitstampRest).sort((a, b) => b.id - a.id);
        ingest(v, trades);
        return {
          newestId: trades.length ? trades[0].id : floorBefore,
          reachedTs: startedAt - HISTORY_MS,
          closed: floorBefore > 0 && trades.some((t) => t.id <= floorBefore),
        };
      },
    },
  };

  // Once per connection: fill the gap between what we have and what the live stream now sends.
  function startSync(v, epoch) {
    if (v.syncedEpoch === epoch) return;
    v.syncedEpoch = epoch;
    v.syncing = true;
    v.syncReached = null;
    v.ledger.beginSync();
    dirty = true;
    const done = () => { v.syncing = false; dirty = true; };
    feeds[v.key].sync(v, epoch, v.ledger.floorId).then((r) => {
      if (epoch !== v.epoch) return; // a newer connection is running its own download
      if (r.meetsLive === false) {
        // History stopped short of the live stream, so only what arrives from now on is complete.
        v.ledger.failSync();
        v.coverFrom = Date.now();
      } else {
        v.ledger.completeSync(r.newestId);
        if (!r.closed || v.coverFrom == null) v.coverFrom = r.reachedTs;
      }
      done();
    }, (err) => {
      if (epoch !== v.epoch) return;
      console.log(v.name + ' history download failed: ' + (err && err.message));
      v.ledger.failSync();
      v.coverFrom = v.syncReached != null ? v.syncReached : Date.now();
      done();
    });
  }

  function closeSocket(v) {
    if (!v.ws) return;
    const old = v.ws;
    old.onopen = old.onmessage = old.onclose = old.onerror = null;
    try { old.close(); } catch { /* already closed */ }
    v.ws = null;
  }

  function connect(v) {
    const feed = feeds[v.key];
    clearTimeout(v.retryTimer);
    closeSocket(v);
    const epoch = ++v.epoch;
    v.liveFirstId = null;
    v.state = 'connecting';
    if (v.downSince == null) v.downSince = Date.now();
    v.lastMsgAt = Date.now(); // gives the stale check a full interval before it gives up on this attempt
    dirty = true;
    let ws;
    try { ws = new WebSocket(feed.url); } catch { drop(v, epoch); return; }
    v.ws = ws;
    ws.onopen = () => { v.lastMsgAt = Date.now(); feed.open(ws, v, epoch); };
    ws.onmessage = (ev) => {
      v.lastMsgAt = Date.now();
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (v.state !== 'live') { v.state = 'live'; v.downSince = null; v.retry = 0; dirty = true; }
      feed.message(m, v, epoch);
    };
    ws.onclose = ws.onerror = () => drop(v, epoch);
  }

  function drop(v, epoch) {
    if (epoch !== v.epoch || v.state === 'offline') return;
    v.state = 'offline';
    if (v.downSince == null) v.downSince = Date.now();
    dirty = true;
    const delay = Math.min(15000, 1000 * Math.pow(2, v.retry++));
    clearTimeout(v.retryTimer);
    v.retryTimer = setTimeout(() => connect(v), delay);
  }

  function tick() {
    const now = Date.now();
    for (const v of venues) {
      v.grouper.flushDue(now);
      // No message for too long means the connection has gone quiet without closing: start over.
      if (v.state !== 'offline' && now - v.lastMsgAt > v.staleMs) connect(v);
    }
    if (now - lastBeat > 8000) {
      lastBeat = now;
      const ws = bitstamp && bitstamp.ws; // Bitstamp is quiet between trades, so ask it to answer
      if (ws && ws.readyState === 1) ws.send('{"event":"bts:heartbeat"}');
    }
    if (now - lastPrune > 30000) {
      lastPrune = now;
      for (const v of venues) v.store.prune(now);
    }
  }

  return {
    coin,
    venues,
    start() {
      if (timer) return;
      for (const v of venues) connect(v);
      timer = setInterval(tick, 200);
    },
    stop() {
      clearInterval(timer);
      timer = null;
      for (const v of venues) {
        clearTimeout(v.retryTimer);
        v.epoch++; // anything still in flight for the old connection is ignored
        closeSocket(v);
        v.state = 'offline';
        if (v.downSince == null) v.downSince = Date.now();
      }
    },
    // The phone froze the app in the background. Reconnect whatever went quiet; each new
    // connection then downloads the trades that were missed.
    wake() {
      if (!timer) return;
      const now = Date.now();
      for (const v of venues) {
        if (!v.ws || v.ws.readyState !== 1 || now - v.lastMsgAt > v.staleMs / 2) connect(v);
      }
      dirty = true;
    },
    // True if anything changed since the last call.
    takeDirty() {
      const was = dirty;
      dirty = false;
      return was;
    },
  };
}
