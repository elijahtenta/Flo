/*
 * The screen: connects to the public Coinbase and Bitstamp trade feeds for one coin, keeps the
 * last hour in memory, and redraws a couple of times a second. All arithmetic lives in flow-core.js.
 * Nothing here needs an account, a key or a server.
 */
(function () {
  'use strict';
  const FC = window.FlowCore;

  const N_COLS = 30;                    // columns per chart, whatever the window
  const HISTORY_MS = 60 * 60 * 1000;    // how far back to load when the page opens
  const MAX_PAGES = 80;                 // Coinbase history comes 1,000 trades a page
  const TAPE_ROWS = 50;

  const WINDOWS = [
    { label: '1m', long: '1 min', sec: 60, col: '2 sec' },
    { label: '5m', long: '5 min', sec: 300, col: '10 sec' },
    { label: '15m', long: '15 min', sec: 900, col: '30 sec' },
    { label: '1h', long: '1 hour', sec: 3600, col: '2 min' },
  ];
  // ---------- settings (remembered on this device) ----------

  const SETTINGS_KEY = 'btc-order-flow'; // the name it has always been saved under
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}; } catch (e) { /* private mode: carry on with the defaults */ }

  // The page follows one coin: Bitcoin unless another was chosen. Choosing another reloads the
  // page, so nothing held for one coin can be counted for the next. The chosen coin is kept
  // whole, with its size steps; an older saved choice (just a symbol) falls back to the built-in list.
  const wholeCoin = saved.coin && typeof saved.coin === 'object' && Array.isArray(saved.coin.edges) && saved.coin.coinbase;
  const coin = wholeCoin ? saved.coin : FC.coinById(saved.coin);
  const recent = Array.isArray(saved.recent) ? saved.recent : [];

  // A trade size step as a short label: 0.01, 500, 5K, 1M.
  function fmtStep(v) {
    if (v >= 1e9) return +(v / 1e9).toPrecision(3) + 'B';
    if (v >= 1e6) return +(v / 1e6).toPrecision(3) + 'M';
    if (v >= 1e3) return +(v / 1e3).toPrecision(3) + 'K';
    return String(v);
  }
  // Everything, then each of this coin's own steps and up.
  const SIZES = [{ cls: 0, label: 'All', long: '' }].concat(coin.edges.map((edge, i) => (
    { cls: i + 1, label: fmtStep(edge) + '+', long: 'trades of ' + edge.toLocaleString('en-US') + ' ' + coin.id + ' and up' }
  )));
  const VENUE_CODE = { coinbase: 'CB', bitstamp: 'BS' };

  const $ = (id) => document.getElementById(id);
  const el = {
    status: $('status'), statusText: $('statusText'),
    price: $('price'), priceArrow: $('priceArrow'), priceChange: $('priceChange'),
    coinBtn: $('coinBtn'), coinDialog: $('coinDialog'), coinSearch: $('coinSearch'), coinList: $('coinList'), coinCount: $('coinCount'),
    windowSeg: $('windowSeg'), sizeSeg: $('sizeSeg'), note: $('note'),
    netTitle: $('netTitle'), heroArrow: $('heroArrow'), heroValue: $('heroValue'), heroSub: $('heroSub'),
    split: $('split'), splitBuy: $('splitBuy'), splitSell: $('splitSell'),
    buyVol: $('buyVol'), buyCount: $('buyCount'), sellVol: $('sellVol'), sellCount: $('sellCount'),
    readoutTime: $('readoutTime'), latestBtn: $('latestBtn'),
    roBuy: $('roBuy'), roSell: $('roSell'), roNet: $('roNet'), roCum: $('roCum'), roPrice: $('roPrice'),
    plots: $('plots'), barsTitle: $('barsTitle'), bars: $('barsSvg'), cum: $('cumSvg'), priceSvg: $('priceSvg'),
    tableDetails: $('tableDetails'), tableBody: $('tableBody'),
    tapeSub: $('tapeSub'), tape: $('tape'),
  };

  const ui = { win: 2, size: 0, sel: null }; // sel: { t0, pinned } = the column being read
  if (WINDOWS[saved.win]) ui.win = saved.win;
  if (SIZES[saved.size]) ui.size = saved.size;
  function saveUi(nextCoin) {
    const chosen = nextCoin || coin;
    const lately = nextCoin ? FC.rememberCoin(recent, nextCoin.id) : recent;
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ coin: chosen, recent: lately, win: ui.win, size: ui.size })); } catch (e) { /* ignore */ }
  }

  // The coin's symbol, wherever the page names a unit.
  for (const node of document.querySelectorAll('[data-coin]')) node.textContent = coin.id;
  for (const node of document.querySelectorAll('[data-coin-name]')) node.textContent = coin.name;
  $('sizeFilter').setAttribute('aria-label', 'Smallest trade to count, in ' + coin.id);
  $('feedsText').textContent = coin.bitstamp ? 'feeds of Coinbase (CB) and Bitstamp (BS)' : 'feed of Coinbase (CB)';

  // ---------- data ----------

  let dirty = true;

  // Each exchange keeps its own trades, so one can be left out of a window it does not fully cover.
  function makeVenue(key, name, staleMs) {
    const store = new FC.FlowStore({ edges: coin.edges });
    store.prune(Date.now());
    return {
      key, name, staleMs, store,
      ws: null, epoch: 0, lastMsgAt: 0, retry: 0, retryTimer: 0,
      state: 'connecting', downSince: Date.now(), // downSince: when it last stopped being live
      syncedEpoch: -1, syncing: false, syncReached: null, liveFirstId: null,
      coverFrom: null, // this exchange's trades are complete from this time on
      ledger: new FC.TradeLedger(),
      grouper: new FC.PrintGrouper({ onPrint: (p) => { store.addPrint(p); dirty = true; } }),
    };
  }
  // Listed in the order price is taken from.
  // A coin Bitstamp does not trade runs on Coinbase alone.
  const venues = { coinbase: makeVenue('coinbase', 'Coinbase', 8000) };
  if (coin.bitstamp) venues.bitstamp = makeVenue('bitstamp', 'Bitstamp', 20000);

  const validTrade = (t) => Number.isFinite(t.id) && Number.isFinite(t.ts) && t.size > 0 && t.price > 0;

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

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function fetchJson(url) {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) return res.json();
      if (res.status === 429 && attempt < 2) { await sleep(1200); continue; }
      throw new Error('HTTP ' + res.status);
    }
  }

  // Walk back from the newest trade until we meet what we already have, or an hour ago.
  function syncCoinbase(v, epoch, floorBefore) {
    return FC.downloadCoinbaseHistory({
      fetchJson, sleep,
      product: coin.coinbase,
      firstLiveId: () => v.liveFirstId,
      floorId: floorBefore,
      horizonMs: Date.now() - HISTORY_MS,
      maxPages: MAX_PAGES,
      isCurrent: () => epoch === v.epoch,
      onPage: (trades) => { ingest(v, trades); v.syncReached = trades[trades.length - 1].ts; },
    });
  }

  // Bitstamp hands over the whole last hour in one reply.
  async function syncBitstamp(v, epoch, floorBefore) {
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
          startSync('coinbase', epoch);
        } else if (m.type === 'subscriptions') {
          startSync('coinbase', epoch);
        }
      },
      sync: syncCoinbase,
    },
    bitstamp: {
      url: 'wss://ws.bitstamp.net',
      open(ws, v, epoch) {
        ws.send(JSON.stringify({ event: 'bts:subscribe', data: { channel: 'live_trades_' + coin.bitstamp } }));
        startSync('bitstamp', epoch);
      },
      message(m, v) {
        if (FC.isBitstampTradeFor(m, coin.bitstamp)) live(v, FC.normalizeBitstampLive(m.data));
        else if (m.event === 'bts:request_reconnect') connect('bitstamp');
      },
      sync: syncBitstamp,
    },
  };

  // Once per connection: fill the gap between what we have and what the live stream now sends.
  function startSync(key, epoch) {
    const v = venues[key];
    if (v.syncedEpoch === epoch) return;
    v.syncedEpoch = epoch;
    v.syncing = true;
    v.syncReached = null;
    v.ledger.beginSync();
    dirty = true;
    const done = () => { if (epoch === v.epoch) { v.syncing = false; dirty = true; } };
    feeds[key].sync(v, epoch, v.ledger.floorId).then((r) => {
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
      console.warn(v.name + ' history download failed:', err);
      v.ledger.failSync();
      v.coverFrom = v.syncReached != null ? v.syncReached : Date.now();
      done();
    });
  }

  function connect(key) {
    const v = venues[key], feed = feeds[key];
    clearTimeout(v.retryTimer);
    if (v.ws) {
      const old = v.ws;
      old.onopen = old.onmessage = old.onclose = old.onerror = null;
      try { old.close(); } catch (e) { /* already closed */ }
      v.ws = null;
    }
    const epoch = ++v.epoch;
    v.liveFirstId = null;
    v.state = 'connecting';
    if (v.downSince == null) v.downSince = Date.now();
    v.lastMsgAt = Date.now(); // gives the stale check a full interval before it gives up on this attempt
    dirty = true;
    let ws;
    try { ws = new WebSocket(feed.url); } catch (e) { drop(key, epoch); return; }
    v.ws = ws;
    ws.onopen = () => { v.lastMsgAt = Date.now(); feed.open(ws, v, epoch); };
    ws.onmessage = (ev) => {
      v.lastMsgAt = Date.now();
      let m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (v.state !== 'live') { v.state = 'live'; v.downSince = null; v.retry = 0; dirty = true; }
      feed.message(m, v, epoch);
    };
    ws.onclose = ws.onerror = () => drop(key, epoch);
  }

  function drop(key, epoch) {
    const v = venues[key];
    if (epoch !== v.epoch || v.state === 'offline') return;
    v.state = 'offline';
    if (v.downSince == null) v.downSince = Date.now();
    dirty = true;
    const delay = Math.min(15000, 1000 * Math.pow(2, v.retry++));
    clearTimeout(v.retryTimer);
    v.retryTimer = setTimeout(() => connect(key), delay);
  }

  // ---------- formatting ----------

  const MINUS = '−';
  const pad2 = (n) => (n < 10 ? '0' : '') + n;
  function clock(ms, withSec) {
    const d = new Date(ms);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + (withSec ? ':' + pad2(d.getSeconds()) : '');
  }
  function fmtAmount(v) {
    const a = Math.abs(v);
    const d = a >= 1000 ? 0 : a >= 100 ? 1 : a >= 10 ? 2 : 3;
    return a.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  // Sign taken from the rounded figure, so a net of 0.0002 reads "0.000", not "+0.000".
  function signOf(v) {
    const txt = fmtAmount(v);
    return /[1-9]/.test(txt) ? Math.sign(v) : 0;
  }
  function fmtSignedAmount(v) {
    const s = signOf(v);
    return (s > 0 ? '+' : s < 0 ? MINUS : '') + fmtAmount(v);
  }
  function fmtUsd(v) {
    const a = Math.abs(v);
    if (a >= 1e9) return '$' + (a / 1e9).toFixed(1) + 'B';
    if (a >= 1e6) return '$' + (a / 1e6).toFixed(1) + 'M';
    if (a >= 1e4) return '$' + Math.round(a / 1e3) + 'K';
    if (a >= 1e3) return '$' + (a / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(a);
  }
  // Coins worth less than a dollar need more decimals to show a move at all.
  function fmtPriceBare(p) {
    const d = p >= 1 ? 2 : p >= 0.1 ? 4 : p >= 0.01 ? 5 : Math.min(12, Math.ceil(-Math.log10(p)) + 2);
    return p.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  const fmtPrice = (p) => '$' + fmtPriceBare(p);
  function fmtSize(s) {
    if (s >= 100) return s.toFixed(2);
    if (s >= 0.0001) return s.toFixed(4);
    return '<0.0001';
  }
  const fmtCount = (n, word) => n.toLocaleString('en-US') + ' ' + word + (n === 1 ? '' : 's');
  function fmtAxis(v) {
    const a = Math.abs(v);
    const s = a >= 1000 ? a.toLocaleString('en-US', { maximumFractionDigits: 0 }) : String(+a.toPrecision(3));
    return v > 0 ? '+' + s : v < 0 ? MINUS + s : '0';
  }
  // Smallest of 1, 2, 5 x a power of ten that is at least v.
  function niceCeil(v) {
    if (!(v > 0)) return 0;
    const e = Math.pow(10, Math.floor(Math.log10(v)));
    const f = v / e;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e;
  }

  function setText(node, text) { if (node.textContent !== text) node.textContent = text; }
  function setArrow(node, sign) { node.className = 'arrow ' + (sign > 0 ? 'up' : sign < 0 ? 'down' : 'flat'); }

  // ---------- top of the page ----------

  // The header always names the exchanges whose trades are being counted right now.
  function renderStatus(choice) {
    const liveNames = choice.rows.filter((r) => r.use && venues[r.key].state === 'live').map((r) => venues[r.key].name);
    let state, text;
    if (liveNames.length) { state = 'live'; text = 'Live \u00b7 ' + liveNames.join(' + '); }
    else if (choice.rows.some((r) => venues[r.key].state !== 'offline')) { state = 'connecting'; text = 'Connecting\u2026'; }
    else { state = 'offline'; text = 'Offline \u00b7 retrying'; }
    el.status.dataset.state = state;
    setText(el.statusText, text);
  }

  function renderPrice(sum, w) {
    setText(el.price, sum.lastPrice == null ? '—' : fmtPrice(sum.lastPrice));
    if (sum.lastPrice == null || !sum.firstPrice) { setArrow(el.priceArrow, 0); setText(el.priceChange, ''); return; }
    const pct = ((sum.lastPrice - sum.firstPrice) / sum.firstPrice) * 100;
    const txt = Math.abs(pct).toFixed(2);
    const sign = /[1-9]/.test(txt) ? Math.sign(pct) : 0;
    setArrow(el.priceArrow, sign);
    setText(el.priceChange, (sign > 0 ? '+' : sign < 0 ? MINUS : '') + txt + '% in ' + w.long);
  }

  // Says so plainly when the numbers below are missing something the reader would expect.
  // A second exchange that is simply not counted yet needs no note: the header names what is.
  function renderNote(choice) {
    const parts = [];
    const latest = (rows) => rows.reduce((m, r) => Math.max(m, r.since), 0);
    if (choice.fallback) {
      const up = choice.rows.filter((r) => r.up);
      parts.push(up.length
        ? 'Trades before ' + clock(latest(up), true) + ' could not be loaded.'
        : 'Offline. The numbers below stop at the last trade received.');
    } else {
      const main = choice.rows[0];
      if (!main.use) {
        const others = choice.rows.filter((r) => r.use).map((r) => venues[r.key].name).join(' + ');
        parts.push(venues[main.key].name + (main.up ? '\u2019s earlier trades could not be loaded' : ' is offline') + ', so this shows ' + others + ' only.');
      }
      const loading = choice.rows.filter((r) => r.use && r.loading && !r.covered);
      if (loading.length) parts.push('Loading earlier trades. Complete from ' + clock(latest(loading), true) + ' so far.');
    }
    if (!coin.bitstamp) parts.push('Bitstamp does not list ' + coin.id + ', so this is Coinbase only.');
    el.note.hidden = !parts.length;
    setText(el.note, parts.join(' '));
  }

  function renderNet(sum, w) {
    const sizeNote = SIZES[ui.size].long;
    setText(el.netTitle, 'Net flow · last ' + w.long + (sizeNote ? ' · ' + sizeNote : ''));
    const total = sum.buy + sum.sell;
    if (!total) {
      setArrow(el.heroArrow, 0);
      setText(el.heroValue, '—');
      setText(el.heroSub, sizeNote ? 'No trades of this size in the window yet.' : 'Waiting for trades…');
    } else {
      const sign = signOf(sum.net);
      setArrow(el.heroArrow, sign);
      setText(el.heroValue, fmtSignedAmount(sum.net));
      setText(el.heroSub, sign > 0 ? 'More bought than sold, by about ' + fmtUsd(sum.netUsd)
        : sign < 0 ? 'More sold than bought, by about ' + fmtUsd(sum.netUsd)
        : 'Buying and selling are level.');
    }

    const buyPct = sum.buyShare == null ? null : Math.round(sum.buyShare * 100);
    el.split.classList.toggle('empty', buyPct == null);
    for (const [part, vol, pct] of [[el.splitBuy, sum.buy, buyPct], [el.splitSell, sum.sell, buyPct == null ? null : 100 - buyPct]]) {
      part.hidden = !(vol > 0);
      part.style.flex = vol + ' 1 0px';
      // A block too narrow for its label prints none; the legend below still carries the figure.
      setText(part.firstElementChild, pct != null && pct >= 15 ? pct + '%' : '');
    }
    el.split.setAttribute('aria-label', buyPct == null ? 'No trades yet' : 'Bought ' + buyPct + '%, sold ' + (100 - buyPct) + '%');

    setText(el.buyVol, fmtAmount(sum.buy) + ' ' + coin.id);
    setText(el.sellVol, fmtAmount(sum.sell) + ' ' + coin.id);
    setText(el.buyCount, fmtCount(sum.nBuy, 'trade'));
    setText(el.sellCount, fmtCount(sum.nSell, 'trade'));
  }

  // ---------- charts ----------

  const PAD = { left: 50, right: 12, top: 8, bottom: 8 };
  const f1 = (n) => n.toFixed(1);

  function frame(svg, plotH, axisH) {
    const w = Math.max(260, Math.round(svg.getBoundingClientRect().width));
    const h = plotH + axisH;
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.setAttribute('height', h);
    const x0 = PAD.left, x1 = w - PAD.right, slot = (x1 - x0) / N_COLS;
    return { w, h, x0, x1, y0: PAD.top, y1: plotH - PAD.bottom, slot, cx: (i) => x0 + slot * (i + 0.5) };
  }
  const hline = (f, y, color) =>
    '<line x1="' + f.x0 + '" x2="' + f.x1 + '" y1="' + f1(y) + '" y2="' + f1(y) + '" stroke="var(--' + color + ')" stroke-width="1"/>';
  const ytick = (f, y, label) =>
    '<text x="' + (f.x0 - 6) + '" y="' + f1(y) + '" dy="0.35em" text-anchor="end">' + label + '</text>';
  const cross = (f, i) =>
    '<line x1="' + f1(f.cx(i)) + '" x2="' + f1(f.cx(i)) + '" y1="' + (f.y0 - 4) + '" y2="' + (f.y1 + 4) + '" stroke="var(--text-2)" stroke-width="1"/>';
  const dot = (x, y, color) =>
    '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="4" fill="var(--' + color + ')" stroke="var(--surface)" stroke-width="2"/>';
  const linePath = (pts) => 'M' + pts.map((p) => f1(p[0]) + ',' + f1(p[1])).join('L');

  // Net flow per column: up from zero for net buying, down for net selling.
  function drawBars(cols, sel) {
    const f = frame(el.bars, 132, 0);
    const maxAbs = cols.reduce((m, c) => Math.max(m, Math.abs(c.net)), 0);
    const M = niceCeil(maxAbs) || 1;
    const mid = (f.y0 + f.y1) / 2, half = (f.y1 - f.y0) / 2;
    let s = hline(f, f.y0, 'grid') + hline(f, f.y1, 'grid');
    if (sel != null) {
      s += '<rect x="' + f1(f.cx(sel) - f.slot / 2) + '" y="' + (f.y0 - 4) + '" width="' + f1(f.slot) + '" height="' + (f.y1 - f.y0 + 8) + '" fill="var(--wash)"/>';
    }
    s += hline(f, mid, 'axis') + ytick(f, f.y0, fmtAxis(M)) + ytick(f, mid, '0') + ytick(f, f.y1, fmtAxis(-M));
    const bw = Math.max(2, Math.min(24, f.slot - 2));
    cols.forEach((c, i) => {
      if (!c.net) return;
      const up = c.net > 0;
      const h = Math.max(1.5, (Math.abs(c.net) / M) * half);
      const r = Math.min(4, bw / 2, h);
      const x = f.cx(i) - bw / 2, tip = up ? mid - h : mid + h, k = up ? r : -r;
      const d = 'M' + f1(x) + ',' + f1(mid) + 'V' + f1(tip + k) +
        'Q' + f1(x) + ',' + f1(tip) + ' ' + f1(x + r) + ',' + f1(tip) + 'H' + f1(x + bw - r) +
        'Q' + f1(x + bw) + ',' + f1(tip) + ' ' + f1(x + bw) + ',' + f1(tip + k) + 'V' + f1(mid) + 'Z';
      // The last column is still filling, so it is drawn lighter.
      s += '<path d="' + d + '" fill="var(--' + (up ? 'buy' : 'sell') + ')"' + (i === cols.length - 1 ? ' opacity="0.55"' : '') + '/>';
    });
    el.bars.innerHTML = s;
  }

  // Running total of net flow since the left edge of the window.
  function drawCum(cols, sel) {
    const f = frame(el.cum, 110, 0);
    let lo = 0, hi = 0, any = false;
    for (const c of cols) {
      if (c.cum < lo) lo = c.cum;
      if (c.cum > hi) hi = c.cum;
      if (c.buy || c.sell) any = true;
    }
    if (hi === lo) { lo = -1; hi = 1; }
    const step = niceCeil((hi - lo) / 3);
    lo = Math.floor(lo / step + 1e-9) * step;
    hi = Math.ceil(hi / step - 1e-9) * step;
    const y = (v) => f.y1 - ((v - lo) / (hi - lo)) * (f.y1 - f.y0);
    let s = '';
    const nTicks = Math.round((hi - lo) / step);
    for (let k = 0; k <= nTicks; k++) {
      const v = lo + k * step, zero = Math.abs(v) < step / 1e6;
      s += hline(f, y(v), zero ? 'axis' : 'grid') + ytick(f, y(v), zero ? '0' : fmtAxis(v));
    }
    if (any) {
      const pts = cols.map((c, i) => [f.cx(i), y(c.cum)]);
      const line = linePath(pts), zeroY = y(0), last = pts.length - 1;
      const area = line + 'L' + f1(pts[last][0]) + ',' + f1(zeroY) + 'L' + f1(pts[0][0]) + ',' + f1(zeroY) + 'Z';
      // One line, drawn in the buy colour above zero and the sell colour below it.
      s += '<clipPath id="cumUp"><rect x="0" y="' + (f.y0 - 6) + '" width="' + f.w + '" height="' + f1(zeroY - f.y0 + 6) + '"/></clipPath>' +
        '<clipPath id="cumDown"><rect x="0" y="' + f1(zeroY) + '" width="' + f.w + '" height="' + f1(f.y1 + 6 - zeroY) + '"/></clipPath>';
      for (const [id, color] of [['cumUp', 'buy'], ['cumDown', 'sell']]) {
        s += '<g clip-path="url(#' + id + ')"><path d="' + area + '" fill="var(--' + color + ')" fill-opacity="0.10"/>' +
          '<path d="' + line + '" fill="none" stroke="var(--' + color + ')" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></g>';
      }
      const colorAt = (i) => (cols[i].cum >= 0 ? 'buy' : 'sell');
      s += dot(pts[last][0], pts[last][1], colorAt(last));
      if (sel != null) s += cross(f, sel) + dot(pts[sel][0], pts[sel][1], colorAt(sel));
    } else if (sel != null) {
      s += cross(f, sel);
    }
    el.cum.innerHTML = s;
  }

  function drawPrice(cols, sel, w) {
    const f = frame(el.priceSvg, 110, 18);
    const pts = [];
    let lo = Infinity, hi = -Infinity;
    cols.forEach((c, i) => {
      if (c.price == null) return;
      pts.push([i, c.price]);
      if (c.price < lo) lo = c.price;
      if (c.price > hi) hi = c.price;
    });
    let s = '';
    if (pts.length) {
      if (hi === lo) { const room = Math.abs(hi) * 0.01 || 1; lo -= room; hi += room; }
      const padV = (hi - lo) * 0.08;
      lo -= padV; hi += padV;
      const y = (v) => f.y1 - ((v - lo) / (hi - lo)) * (f.y1 - f.y0);
      const step = niceCeil((hi - lo) / 3);
      const digits = step >= 1 ? 0 : Math.max(2, Math.ceil(-Math.log10(step) - 1e-9));
      for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) {
        s += hline(f, y(v), 'grid') + ytick(f, y(v), v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
      }
      const xy = pts.map((p) => [f.cx(p[0]), y(p[1])]);
      s += '<path d="' + linePath(xy) + '" fill="none" stroke="var(--price)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
      s += dot(xy[xy.length - 1][0], xy[xy.length - 1][1], 'price');
      if (sel != null) {
        s += cross(f, sel);
        if (cols[sel].price != null) s += dot(f.cx(sel), y(cols[sel].price), 'price');
      }
    } else if (sel != null) {
      s += cross(f, sel);
    }
    // Time axis, shared by the three charts above it.
    const axisY = f.y1 + 6, withSec = w.sec <= 300;
    s += hline(f, axisY, 'axis');
    const label = (x, anchor, text) => '<text x="' + f1(x) + '" y="' + (axisY + 14) + '" text-anchor="' + anchor + '">' + text + '</text>';
    s += label(f.x0, 'start', clock(cols[0].t0, withSec));
    s += label(f.x0 + f.slot * 10, 'middle', clock(cols[10].t0, withSec));
    s += label(f.x0 + f.slot * 20, 'middle', clock(cols[20].t0, withSec));
    s += label(f.x1, 'end', 'now');
    el.priceSvg.innerHTML = s;
  }

  function renderReadout(cols, sel, w) {
    const last = cols.length - 1;
    const i = sel != null ? sel : last;
    const c = cols[i];
    const withSec = w.sec < 3600;
    setText(el.readoutTime, clock(c.t0, withSec) + ' – ' + clock(c.t1, withSec) + (i === last ? ' · latest, still filling' : ''));
    el.latestBtn.hidden = !(ui.sel && ui.sel.pinned);
    setText(el.roBuy, fmtAmount(c.buy));
    setText(el.roSell, fmtAmount(c.sell));
    setText(el.roNet, fmtSignedAmount(c.net));
    setText(el.roCum, fmtSignedAmount(c.cum));
    setText(el.roPrice, c.price == null ? '—' : fmtPrice(c.price));
  }

  function renderTable(cols, w) {
    if (!el.tableDetails.open) return;
    const withSec = w.sec < 3600;
    let h = '';
    for (let i = cols.length - 1; i >= 0; i--) {
      const c = cols[i];
      h += '<tr><td>' + clock(c.t0, withSec) + '</td><td>' + fmtAmount(c.buy) + '</td><td>' + fmtAmount(c.sell) + '</td><td>' +
        fmtSignedAmount(c.net) + '</td><td>' + fmtSignedAmount(c.cum) + '</td><td>' + (c.price == null ? '—' : fmtPrice(c.price)) + '</td></tr>';
    }
    el.tableBody.innerHTML = h;
  }

  let lastCols = null;

  function renderCharts(cols, w) {
    let sel = null;
    if (ui.sel) {
      sel = cols.findIndex((c) => c.t0 === ui.sel.t0);
      if (sel < 0) { sel = null; ui.sel = null; } // the column being read has scrolled out of the window
    }
    setText(el.barsTitle, 'Net flow every ' + w.col + ' (' + coin.id + ')');
    drawBars(cols, sel);
    drawCum(cols, sel);
    drawPrice(cols, sel, w);
    renderReadout(cols, sel, w);
    renderTable(cols, w);
  }

  // ---------- trades ----------

  function cell(cls, text, role) {
    const s = document.createElement('span');
    s.className = cls;
    s.setAttribute('role', role || 'cell');
    s.textContent = text;
    return s;
  }
  function tapeRow(p) {
    const row = document.createElement('div');
    row.className = 'tape-row' + (p.cls === 3 ? ' big' : '');
    row.setAttribute('role', 'row');
    const side = cell('side', '');
    const arrow = document.createElement('span');
    arrow.className = 'arrow ' + (p.side === 'buy' ? 'up' : 'down');
    arrow.setAttribute('aria-hidden', 'true');
    side.append(arrow, document.createTextNode(p.side === 'buy' ? 'Buy' : 'Sell'));
    row.append(cell('t', clock(p.ts, true)), side, cell('num', fmtSize(p.size)), cell('num', fmtPriceBare(p.price)), cell('venue', VENUE_CODE[p.venue]));
    return row;
  }

  let tapeSig = '';
  function renderTape(sum, used) {
    const cls = SIZES[ui.size].cls;
    const rows = FC.mergeTapes(used.map((v) => v.store.tape(sum.from, cls, TAPE_ROWS)), TAPE_ROWS);
    const total = sum.nBuy + sum.nSell;
    setText(el.tapeSub, !rows.length ? ''
      : total > rows.length ? 'Latest ' + rows.length + ' of ' + total.toLocaleString('en-US') + ', newest first'
      : fmtCount(rows.length, 'trade') + ', newest first');
    const sig = rows.length + '|' + total + '|' + (rows.length ? rows[0].ts + ':' + rows[0].size + ':' + rows[rows.length - 1].ts : '') + '|' + cls + '|' + used.length;
    if (sig === tapeSig) return;
    tapeSig = sig;
    const frag = document.createDocumentFragment();
    if (!rows.length) {
      const p = document.createElement('p');
      p.className = 'tape-empty';
      p.textContent = SIZES[ui.size].long ? 'No trades of this size in the window yet.' : 'Waiting for trades…';
      frag.append(p);
      el.tape.removeAttribute('role');
    } else {
      el.tape.setAttribute('role', 'table');
      const head = document.createElement('div');
      head.className = 'tape-row head';
      head.setAttribute('role', 'row');
      head.append(cell('t', 'Time', 'columnheader'), cell('side', 'Side', 'columnheader'), cell('num', 'Size (' + coin.id + ')', 'columnheader'),
        cell('num', 'Price (USD)', 'columnheader'), cell('venue', '', 'columnheader'));
      frag.append(head);
      for (const p of rows) frag.append(tapeRow(p));
    }
    el.tape.replaceChildren(frag);
  }

  // ---------- drawing everything ----------

  let lastRender = 0;
  function render() {
    const now = Date.now();
    const w = WINDOWS[ui.win];
    const all = Object.values(venues);
    const series = new Map(all.map((v) => [v.key, v.store.series(now, w.sec, N_COLS, SIZES[ui.size].cls)]));
    const choice = FC.chooseVenues(all, series.get('coinbase')[0].t0, now);
    const used = all.filter((v, i) => choice.rows[i].use);
    const cols = FC.mergeSeries(used.map((v) => series.get(v.key)));
    const sum = FC.summarize(cols);
    lastCols = cols;
    renderStatus(choice);
    renderPrice(sum, w);
    renderNote(choice);
    renderNet(sum, w);
    renderCharts(cols, w);
    renderTape(sum, used);
    dirty = false;
    lastRender = now;
  }

  // ---------- controls ----------

  function buildSeg(container, options, current, onPick) {
    options.forEach((opt, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = opt.label;
      b.setAttribute('aria-pressed', String(i === current()));
      b.addEventListener('click', () => {
        onPick(i);
        ui.sel = null;
        saveUi();
        for (const [j, other] of Array.from(container.children).entries()) other.setAttribute('aria-pressed', String(j === i));
        render();
      });
      container.append(b);
    });
  }
  // ---------- the coin picker ----------

  // A button showing the coin, which opens the whole list with a search box. The list is every
  // coin Coinbase trades against the dollar, with Bitstamp added where it trades the coin too.
  // It starts from the last good copy (or the built-in five) and is refreshed when opened.
  const COINS_KEY = 'flo-coins';
  let coins = FC.COINS;
  try {
    const kept = JSON.parse(localStorage.getItem(COINS_KEY) || 'null');
    if (kept && Array.isArray(kept.coins) && kept.coins.length) coins = kept.coins;
  } catch (e) { /* carry on with the built-in list */ }
  const orNull = (promise) => promise.then((value) => value, () => null);
  let listAsked = false;
  function refreshCoins() {
    if (listAsked) return;
    listAsked = true;
    Promise.all([orNull(fetchJson(FC.LISTS.coinbaseProducts)), orNull(fetchJson(FC.LISTS.coinbaseCurrencies)), orNull(fetchJson(FC.LISTS.bitstampPairs))])
      .then(([products, currencies, pairs]) => {
        const list = FC.buildCoins(products, currencies, pairs, coins);
        if (!list.length) return;
        coins = list;
        try { localStorage.setItem(COINS_KEY, JSON.stringify({ coins: list })); } catch (e) { /* ignore */ }
        drawCoins();
      });
  }
  // Another coin means new feeds and an empty hour, so the page starts over. A coin with no
  // size steps yet gets them from its price first.
  async function chooseCoin(c) {
    if (c.id === coin.id) { el.coinDialog.close(); return; }
    setText(el.coinCount, 'Opening ' + c.id + '\u2026');
    try {
      let ready = c;
      if (!c.edges) {
        const ticker = await fetchJson(FC.coinbaseTickerUrl(c.coinbase));
        const edges = FC.stepsForPrice(parseFloat(ticker.price));
        if (!edges) throw new Error('no price');
        ready = Object.assign({}, c, { edges });
      }
      saveUi(ready);
      location.reload();
    } catch (e) {
      setText(el.coinCount, 'Could not read the price of ' + c.id + ' just now, so it was not opened. Try again.');
    }
  }
  function drawCoins() {
    const q = el.coinSearch.value;
    const found = FC.searchCoins(coins, q, recent);
    setText(el.coinCount, q.trim() ? found.length + ' of ' + coins.length + ' coins' : coins.length + ' coins, the ones you chose lately first');
    el.coinList.textContent = '';
    for (const c of found.slice(0, 400)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'coin-row';
      if (c.id === coin.id) b.setAttribute('aria-current', 'true');
      const sym = document.createElement('strong'); sym.textContent = c.id;
      const name = document.createElement('span'); name.textContent = c.name;
      const where = document.createElement('span'); where.className = 'muted'; where.textContent = c.bitstamp ? 'Coinbase + Bitstamp' : 'Coinbase';
      b.append(sym, name, where);
      b.addEventListener('click', () => chooseCoin(c));
      el.coinList.append(b);
    }
  }
  el.coinBtn.addEventListener('click', () => {
    el.coinSearch.value = '';
    drawCoins();
    el.coinDialog.showModal();
    refreshCoins();
  });
  el.coinSearch.addEventListener('input', drawCoins);
  $('coinClose').addEventListener('click', () => el.coinDialog.close());

  buildSeg(el.windowSeg, WINDOWS, () => ui.win, (i) => { ui.win = i; });
  buildSeg(el.sizeSeg, SIZES, () => ui.size, (i) => { ui.size = i; });

  // Reading one column: hover with a mouse, drag with a finger, or arrow keys.
  function select(i, pinned) {
    if (!lastCols) return;
    i = Math.max(0, Math.min(N_COLS - 1, i));
    ui.sel = { t0: lastCols[i].t0, pinned };
    render();
  }
  function clearSel() { if (ui.sel) { ui.sel = null; render(); } }
  function indexAt(e) {
    const r = el.bars.getBoundingClientRect();
    return Math.floor((e.clientX - r.left - PAD.left) / ((r.width - PAD.left - PAD.right) / N_COLS));
  }
  el.plots.addEventListener('pointerdown', (e) => select(indexAt(e), e.pointerType !== 'mouse'));
  el.plots.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' || e.buttons) select(indexAt(e), e.pointerType !== 'mouse');
  });
  el.plots.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') clearSel(); });
  el.plots.addEventListener('keydown', (e) => {
    if (!lastCols) return;
    const cur = ui.sel ? lastCols.findIndex((c) => c.t0 === ui.sel.t0) : -1;
    const at = cur < 0 ? N_COLS - 1 : cur;
    if (e.key === 'ArrowLeft') select(cur < 0 ? at : at - 1, true);
    else if (e.key === 'ArrowRight') select(cur < 0 ? at : at + 1, true);
    else if (e.key === 'Home') select(0, true);
    else if (e.key === 'End') select(N_COLS - 1, true);
    else if (e.key === 'Escape') clearSel();
    else return;
    e.preventDefault();
  });
  el.latestBtn.addEventListener('click', clearSel);
  el.tableDetails.addEventListener('toggle', render);
  window.addEventListener('resize', render);

  // ---------- keeping it alive ----------

  let lastPrune = Date.now(), lastBeat = 0;
  setInterval(() => {
    const now = Date.now();
    for (const key in venues) {
      const v = venues[key];
      v.grouper.flushDue(now);
      // No message for too long means the connection has gone quiet without closing: start over.
      if (v.state !== 'offline' && now - v.lastMsgAt > v.staleMs) connect(key);
    }
    if (now - lastBeat > 8000) {
      lastBeat = now;
      const ws = venues.bitstamp && venues.bitstamp.ws; // Bitstamp is quiet between trades, so ask it to answer
      if (ws && ws.readyState === 1) ws.send('{"event":"bts:heartbeat"}');
    }
    if (now - lastPrune > 30000) { lastPrune = now; for (const key in venues) venues[key].store.prune(now); }
    if (!document.hidden && ((dirty && now - lastRender >= 400) || now - lastRender >= 1000)) render();
  }, 200);

  // A phone freezes the page in the background. On return, reconnect whatever went quiet;
  // each new connection then downloads the trades that were missed.
  function wake() {
    const now = Date.now();
    for (const key in venues) {
      const v = venues[key];
      if (!v.ws || v.ws.readyState !== 1 || now - v.lastMsgAt > v.staleMs / 2) connect(key);
    }
    render();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) wake(); });
  window.addEventListener('online', () => {
    for (const key in venues) if (venues[key].state === 'offline') connect(key);
  });

  render();
  for (const key in venues) connect(key);
})();
