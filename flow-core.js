/*
 * The calculations behind the order flow screen. Nothing in here touches the network or the
 * page itself (the one download routine is handed its fetch function), so it runs the same in
 * the browser (as window.FlowCore), in the Expo app and in the tests (node).
 *
 * Words used throughout:
 *   fill   one match reported by an exchange
 *   print  one aggressive order, i.e. all the fills it produced, added together
 *   side   'buy' or 'sell' from the point of view of the order that crossed the spread
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FlowCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- the coins ----------

  // Each coin trades against US dollars on both exchanges: `coinbase` and `bitstamp` are its
  // market names there. `edges` are its trade size classes, in the coin itself. A coin worth
  // cents needs far bigger steps than one worth thousands of dollars, so each has its own,
  // set so the three steps sit near $500, $5,000 and $50,000 of the coin.
  // Bitcoin comes first and is the one shown when nothing else has been chosen.
  const COINS = [
    { id: 'BTC', name: 'Bitcoin', coinbase: 'BTC-USD', bitstamp: 'btcusd', edges: [0.01, 0.1, 1] },
    { id: 'ETH', name: 'Ethereum', coinbase: 'ETH-USD', bitstamp: 'ethusd', edges: [0.3, 3, 30] },
    { id: 'SOL', name: 'Solana', coinbase: 'SOL-USD', bitstamp: 'solusd', edges: [10, 100, 1000] },
    { id: 'XRP', name: 'XRP', coinbase: 'XRP-USD', bitstamp: 'xrpusd', edges: [500, 5000, 50000] },
    { id: 'DOGE', name: 'Dogecoin', coinbase: 'DOGE-USD', bitstamp: 'dogeusd', edges: [10000, 100000, 1000000] },
  ];

  // The coin with this id, or Bitcoin when the id is unknown (an old or damaged saved choice).
  // The five above are the list used when the exchanges' own lists cannot be read.
  function coinById(id, list = COINS) {
    return list.find((c) => c.id === id) || list.find((c) => c.id === 'BTC') || COINS[0];
  }

  // ---------- every coin the exchanges list ----------

  // Where the lists of markets and coin names come from. No account or key is needed.
  const LISTS = {
    coinbaseProducts: 'https://api.exchange.coinbase.com/products',
    coinbaseCurrencies: 'https://api.exchange.coinbase.com/currencies',
    bitstampPairs: 'https://www.bitstamp.net/api/v2/trading-pairs-info/',
  };
  function coinbaseTickerUrl(product) {
    return 'https://api.exchange.coinbase.com/products/' + product + '/ticker';
  }

  // Shown straight after Bitcoin, in this order, when the exchange lists them.
  const WELL_KNOWN = ['ETH', 'SOL', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'LTC', 'BCH', 'DOT', 'UNI', 'SHIB', 'XLM', 'AAVE', 'NEAR', 'ATOM'];

  // The coins to offer, built from the exchanges' own answers:
  //   products    Coinbase's list of markets
  //   currencies  Coinbase's list of coin names (may be missing: the symbol is used instead)
  //   pairs       Bitstamp's list of markets (may be missing: coins then run on Coinbase alone)
  // A coin is offered when Coinbase has it trading against US dollars. Bitstamp is added where
  // it also trades the coin against dollars. Bitcoin first, the well-known next, the rest by
  // symbol. A coin from the built-in five keeps its size steps; the others get theirs from
  // their price when they are chosen (see stepsForPrice).
  //   previous    the list in use until now: when Bitstamp's list cannot be read, what it
  //               said about Bitstamp is kept
  function buildCoins(products, currencies, pairs, previous = COINS) {
    if (!Array.isArray(products)) return [];
    const names = new Map();
    if (Array.isArray(currencies)) for (const c of currencies) if (c && c.id) names.set(c.id, c.name);
    const onBitstamp = new Set();
    if (Array.isArray(pairs)) for (const p of pairs) if (p && p.trading === 'Enabled' && typeof p.url_symbol === 'string') onBitstamp.add(p.url_symbol);
    const coins = new Map();
    for (const p of products) {
      if (!p || p.quote_currency !== 'USD' || p.status !== 'online' || p.trading_disabled) continue;
      const id = p.base_currency;
      const pair = id.toLowerCase() + 'usd';
      const known = COINS.find((c) => c.id === id);
      coins.set(id, {
        id, name: names.get(id) || (known ? known.name : id), coinbase: p.id,
        bitstamp: Array.isArray(pairs) ? (onBitstamp.has(pair) ? pair : null) : ((previous.find((c) => c.id === id) || {}).bitstamp || null),
        edges: known ? known.edges : null,
      });
    }
    const rank = (id) => (id === 'BTC' ? -1 : WELL_KNOWN.indexOf(id) >= 0 ? WELL_KNOWN.indexOf(id) : WELL_KNOWN.length);
    return [...coins.values()].sort((a, b) => rank(a.id) - rank(b.id) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  // Trade size steps for a coin from its price: three steps a factor of ten apart, the first
  // the tidy number (1, 2, 3 or 5 times a power of ten) closest to $500 worth of the coin.
  // So they sit near $500, $5,000 and $50,000 whatever the coin is worth.
  function stepsForPrice(price) {
    if (!(price > 0)) return null;
    const raw = 500 / price;
    const power = Math.pow(10, Math.floor(Math.log10(raw)));
    let best = power;
    for (const m of [1, 2, 3, 5, 10]) {
      if (Math.abs(Math.log(m * power / raw)) < Math.abs(Math.log(best / raw))) best = m * power;
    }
    const tidy = (v) => Number(v.toPrecision(1));
    return [tidy(best), tidy(best * 10), tidy(best * 100)];
  }

  // The coins matching what was typed, best first: symbols that start with it, then symbols
  // that contain it, then names that contain it. With nothing typed, the coins chosen lately
  // come first (newest first), then the whole list in its usual order.
  function searchCoins(coins, query, recentIds = []) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) {
      const recent = recentIds.map((id) => coins.find((c) => c.id === id)).filter(Boolean);
      return recent.concat(coins.filter((c) => !recentIds.includes(c.id)));
    }
    const starts = [], inSymbol = [], inName = [];
    for (const c of coins) {
      const id = c.id.toLowerCase();
      if (id.startsWith(q)) starts.push(c);
      else if (id.includes(q)) inSymbol.push(c);
      else if (String(c.name || '').toLowerCase().includes(q)) inName.push(c);
    }
    return starts.concat(inSymbol, inName);
  }

  // The latest choice goes to the front of the remembered few.
  function rememberCoin(recentIds, id, keep = 5) {
    return [id].concat((recentIds || []).filter((r) => r !== id)).slice(0, keep);
  }

  // ---------- trade size classes ----------

  // Class 0: under the first edge, 1 and 2: between edges, 3: the last edge and up.
  // For Bitcoin that is under 0.01 BTC, 0.01 to 0.1, 0.1 to 1, and 1 and up.
  const SIZE_EDGES = COINS[0].edges;
  const N_CLASSES = SIZE_EDGES.length + 1;

  function sizeClass(size, edges = SIZE_EDGES) {
    let c = 0;
    for (const edge of edges) if (size >= edge) c++;
    return c;
  }

  // ---------- reading the exchanges' messages ----------

  // Coinbase stamps times to the microsecond; not every browser parses that, so read it by hand.
  function isoToMs(iso) {
    const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d+))?Z$/.exec(iso);
    if (!m) return Date.parse(iso);
    return Date.parse(m[1] + 'Z') + (m[2] ? parseInt((m[2] + '000').slice(0, 3), 10) : 0);
  }

  // Coinbase reports the side of the order that was resting in the book. The order that
  // crossed the spread to hit it was on the other side, and that is the side we count.
  // Every fill of one incoming order carries the same timestamp, which is the grouping key.
  function normalizeCoinbase(m) {
    return {
      venue: 'coinbase',
      id: Number(m.trade_id),
      ts: isoToMs(m.time),
      side: m.side === 'sell' ? 'buy' : 'sell',
      size: parseFloat(m.size),
      price: parseFloat(m.price),
      key: m.time,
    };
  }

  // Bitstamp reports the incoming order's side directly: type 0 is a buy, 1 is a sell.
  function normalizeBitstampLive(d) {
    const buy = Number(d.type) === 0;
    const takerOrder = buy ? d.buy_order_id : d.sell_order_id;
    return {
      venue: 'bitstamp',
      id: Number(d.id),
      ts: Math.floor(Number(d.microtimestamp) / 1000),
      side: buy ? 'buy' : 'sell',
      size: parseFloat(d.amount_str != null ? d.amount_str : d.amount),
      price: parseFloat(d.price_str != null ? d.price_str : d.price),
      key: takerOrder != null ? 'o' + takerOrder : 't' + d.id,
    };
  }

  // One connection follows one market, and these say whether a live message belongs to it.
  // They are the guard that keeps one coin's trades out of another's numbers: a message for
  // any other market, or one that does not say which market it is for, is not counted.
  function isCoinbaseTradeFor(m, product) {
    return !!m && (m.type === 'match' || m.type === 'last_match') && m.product_id === product;
  }
  function isBitstampTradeFor(m, pair) {
    return !!m && m.event === 'trade' && m.channel === 'live_trades_' + pair && m.data != null;
  }

  function normalizeBitstampRest(r) {
    return {
      venue: 'bitstamp',
      id: Number(r.tid),
      ts: Number(r.date) * 1000,
      side: Number(r.type) === 0 ? 'buy' : 'sell',
      size: parseFloat(r.amount),
      price: parseFloat(r.price),
      key: 't' + r.tid,
    };
  }

  // ---------- one order that fills in pieces is one print ----------

  function startGroup(t) {
    return { venue: t.venue, key: t.key, side: t.side, ts: t.ts, size: t.size, notional: t.size * t.price, fills: 1 };
  }
  function sameOrder(g, t) {
    return g.venue === t.venue && g.key === t.key && g.side === t.side;
  }
  function addFill(g, t) {
    g.size += t.size;
    g.notional += t.size * t.price;
    g.fills++;
  }
  function toPrint(g) {
    return { venue: g.venue, ts: g.ts, side: g.side, size: g.size, price: g.notional / g.size, fills: g.fills };
  }

  // For a batch of history, oldest first.
  function groupTrades(trades) {
    const prints = [];
    let g = null;
    for (const t of trades) {
      if (g && sameOrder(g, t)) { addFill(g, t); continue; }
      if (g) prints.push(toPrint(g));
      g = startGroup(t);
    }
    if (g) prints.push(toPrint(g));
    return prints;
  }

  // For the live stream: hold a print briefly so the rest of its fills can join it.
  class PrintGrouper {
    constructor({ holdMs = 150, onPrint }) {
      this.holdMs = holdMs;
      this.onPrint = onPrint;
      this.pending = null;
      this.heldSince = 0;
    }
    push(trade, nowMs) {
      if (this.pending && sameOrder(this.pending, trade)) { addFill(this.pending, trade); return; }
      this._emit();
      this.pending = startGroup(trade);
      this.heldSince = nowMs;
    }
    flushDue(nowMs) {
      if (this.pending && nowMs - this.heldSince >= this.holdMs) this._emit();
    }
    _emit() {
      if (!this.pending) return;
      const p = toPrint(this.pending);
      this.pending = null;
      this.onPrint(p);
    }
  }

  // ---------- never counting a trade twice ----------

  // The live stream and the history download overlap, and a dropped connection leaves a gap
  // that history then fills. The ledger remembers which trade ids have been counted.
  // Everything at or below floorId is known to be counted; ids above it are tracked one by one.
  const COMPACT_AT = 5000;

  class TradeLedger {
    constructor() {
      this.floorId = 0;
      this.maxId = 0;
      this.seen = new Set();
      this.syncing = false;
    }
    beginSync() { this.syncing = true; }
    failSync() { this.syncing = false; }
    // History has been loaded all the way down from newestId to the floor (or to the
    // oldest data the app keeps), so everything up to newestId is now counted.
    completeSync(newestId) {
      this.syncing = false;
      this._raiseFloor(Math.max(newestId, this.floorId));
    }
    accept(id) {
      if (id <= this.floorId || this.seen.has(id)) return false;
      this.seen.add(id);
      if (id > this.maxId) this.maxId = id;
      // Live ids only go up, so outside a history download the set can be folded into the floor.
      if (!this.syncing && this.seen.size > COMPACT_AT) this._raiseFloor(this.maxId);
      return true;
    }
    _raiseFloor(floor) {
      this.floorId = floor;
      for (const id of this.seen) if (id <= floor) this.seen.delete(id);
    }
  }

  // ---------- downloading history so that it joins up with the live stream ----------

  // Coinbase's history comes newest first, 1,000 trades a page. This walks back from the newest
  // page until it meets trades already counted (floorId) or the oldest time worth keeping.
  //
  // The first page needs care. Coinbase's servers hold a reply for a plain URL for up to five
  // seconds, so "the newest trades" can be stale. If that page stops short of the first trade the
  // live stream delivered, the trades in between would never be counted. So every first-page
  // request is made unique, and it is repeated until it reaches the live stream. If it never
  // does, meetsLive is false and the caller must not treat the history as joined to the stream.
  //
  //   fetchJson(url)   resolves to the parsed reply
  //   firstLiveId()    id of the first trade the live stream sent on this connection, or null
  //   onPage(trades)   called with each page, newest first
  //   isCurrent()      false once a newer connection has taken over
  //   product          the Coinbase market, Bitcoin's unless another is given
  function coinbaseTradesUrl(product) {
    return 'https://api.exchange.coinbase.com/products/' + product + '/trades?limit=1000';
  }
  function bitstampHistoryUrl(pair) {
    return 'https://www.bitstamp.net/api/v2/transactions/' + pair + '/?time=hour';
  }

  async function downloadCoinbaseHistory({
    fetchJson, sleep, firstLiveId, floorId, horizonMs, onPage,
    isCurrent = () => true, maxPages = 80, maxTries = 8, now = Date.now,
    product = COINS[0].coinbase,
  }) {
    const COINBASE_TRADES = coinbaseTradesUrl(product);
    for (let i = 0; i < 15 && firstLiveId() == null; i++) await sleep(200);

    let rows, meetsLive = true;
    for (let attempt = 0; ; attempt++) {
      rows = await fetchJson(COINBASE_TRADES + '&_=' + now() + attempt);
      if (!isCurrent()) throw new Error('superseded');
      const live = firstLiveId();
      const newest = Array.isArray(rows) && rows.length ? Number(rows[0].trade_id) : null;
      if (live == null || (newest != null && newest >= live - 1)) break;
      if (attempt >= maxTries) { meetsLive = false; break; }
      await sleep(500);
    }

    let newestId = null, reachedTs = now(), closed = false;
    for (let page = 0; page < maxPages; page++) {
      if (!Array.isArray(rows) || !rows.length) break;
      const trades = rows.map(normalizeCoinbase);
      if (newestId == null) newestId = trades[0].id;
      onPage(trades);
      const oldest = trades[trades.length - 1];
      reachedTs = oldest.ts;
      if (oldest.id <= floorId) { closed = true; break; }
      if (oldest.ts <= horizonMs) break;
      await sleep(120);
      rows = await fetchJson(COINBASE_TRADES + '&after=' + oldest.id);
      if (!isCurrent()) throw new Error('superseded');
    }
    return { newestId: newestId == null ? floorId : newestId, reachedTs, closed, meetsLive };
  }

  // ---------- the numbers on screen ----------

  function newBucket() {
    return {
      buy: new Float64Array(N_CLASSES), sell: new Float64Array(N_CLASSES),
      buyUsd: new Float64Array(N_CLASSES), sellUsd: new Float64Array(N_CLASSES),
      nBuy: new Uint32Array(N_CLASSES), nSell: new Uint32Array(N_CLASSES),
      px: null, // { ts, price } of the latest trade in this second
    };
  }

  function insertByTime(list, p) {
    if (!list.length || p.ts >= list[list.length - 1].ts) { list.push(p); return; }
    let lo = 0, hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].ts <= p.ts) lo = mid + 1; else hi = mid;
    }
    list.splice(lo, 0, p);
  }
  function dropBefore(list, ms) {
    let i = 0;
    while (i < list.length && list[i].ts < ms) i++;
    if (i) list.splice(0, i);
  }

  class FlowStore {
    constructor({ retentionSec = 3900, tinyLimit = 300, edges = SIZE_EDGES } = {}) {
      this.retentionSec = retentionSec;
      this.tinyLimit = tinyLimit;
      this.edges = edges;       // the size classes of the coin this store holds
      this.buckets = new Map(); // unix second -> bucket (one store holds one exchange's trades)
      this.prints = [];         // prints of the first size edge and up, oldest first
      this.tiny = [];           // the latest few prints under the first size edge, oldest first
      this.horizonMs = -Infinity;
    }

    addPrint(p) {
      if (p.ts < this.horizonMs) return;
      const sec = Math.floor(p.ts / 1000);
      let b = this.buckets.get(sec);
      if (!b) { b = newBucket(); this.buckets.set(sec, b); }
      const cls = sizeClass(p.size, this.edges);
      const usd = p.size * p.price;
      if (p.side === 'buy') { b.buy[cls] += p.size; b.buyUsd[cls] += usd; b.nBuy[cls]++; }
      else { b.sell[cls] += p.size; b.sellUsd[cls] += usd; b.nSell[cls]++; }
      if (!b.px || p.ts >= b.px.ts) b.px = { ts: p.ts, price: p.price };

      const row = { ts: p.ts, venue: p.venue, side: p.side, size: p.size, price: p.price, fills: p.fills, cls };
      if (cls > 0) { insertByTime(this.prints, row); return; }
      if (this.tiny.length >= this.tinyLimit && p.ts < this.tiny[0].ts) return;
      insertByTime(this.tiny, row);
      if (this.tiny.length > this.tinyLimit) this.tiny.shift();
    }

    prune(nowMs) {
      this.horizonMs = nowMs - this.retentionSec * 1000;
      const horizonSec = Math.floor(this.horizonMs / 1000);
      for (const sec of this.buckets.keys()) if (sec < horizonSec) this.buckets.delete(sec);
      dropBefore(this.prints, this.horizonMs);
      dropBefore(this.tiny, this.horizonMs);
    }

    // n columns of equal width covering the last windowSec seconds, aligned to the clock so
    // columns do not slide. The last column is the one still filling.
    series(nowMs, windowSec, n, minClass) {
      const width = windowSec / n;
      const end = (Math.floor(Math.floor(nowMs / 1000) / width) + 1) * width;
      const start = end - n * width;

      const cols = [];
      let cum = 0, price = null;
      for (let i = 0; i < n; i++) {
        const c0 = start + i * width;
        let buy = 0, sell = 0, buyUsd = 0, sellUsd = 0, nBuy = 0, nSell = 0;
        for (let s = c0; s < c0 + width; s++) {
          const b = this.buckets.get(s);
          if (!b) continue;
          for (let k = minClass; k < N_CLASSES; k++) {
            buy += b.buy[k]; sell += b.sell[k];
            buyUsd += b.buyUsd[k]; sellUsd += b.sellUsd[k];
            nBuy += b.nBuy[k]; nSell += b.nSell[k];
          }
          if (b.px) price = b.px.price;
        }
        cum += buy - sell;
        cols.push({ t0: c0 * 1000, t1: (c0 + width) * 1000, buy, sell, net: buy - sell, cum, buyUsd, sellUsd, nBuy, nSell, price });
      }
      return cols;
    }

    // Prints at or after fromMs, of minClass and up, newest first.
    tape(fromMs, minClass, limit) {
      const newest = (list) => {
        const out = [];
        for (let i = list.length - 1; i >= 0 && list[i].ts >= fromMs && out.length < limit; i--) {
          if (list[i].cls >= minClass) out.push(list[i]);
        }
        return out;
      };
      const rows = newest(this.prints);
      if (minClass > 0) return rows;
      return rows.concat(newest(this.tiny)).sort((a, b) => b.ts - a.ts).slice(0, limit);
    }
  }

  // One store holds one exchange. These add several exchanges' views of the same window together.
  // Price comes from the first exchange in the list that traded in the window.
  function mergeSeries(list) {
    const priceFrom = list.find((cols) => cols.some((c) => c.price != null)) || list[0];
    let cum = 0;
    return list[0].map((first, i) => {
      const m = { t0: first.t0, t1: first.t1, buy: 0, sell: 0, buyUsd: 0, sellUsd: 0, nBuy: 0, nSell: 0, price: priceFrom[i].price };
      for (const cols of list) {
        const c = cols[i];
        m.buy += c.buy; m.sell += c.sell;
        m.buyUsd += c.buyUsd; m.sellUsd += c.sellUsd;
        m.nBuy += c.nBuy; m.nSell += c.nSell;
      }
      m.net = m.buy - m.sell;
      cum += m.net;
      m.cum = cum;
      return m;
    });
  }
  function mergeTapes(lists, limit) {
    return [].concat(...lists).sort((a, b) => b.ts - a.ts).slice(0, limit);
  }

  // Which exchanges count for the window that starts at fromMs. An exchange counts when it is
  // connected and its trades are loaded for the whole window, or it is still downloading them.
  // Counting one that only covers part of the window would understate its share without saying so.
  // If none qualifies, everything on hand is shown and the caller is told it is incomplete.
  // Each entry: { key, state: 'live'|'connecting'|'offline', downSince, syncing, coverFrom, syncReached }
  function chooseVenues(list, fromMs, nowMs, graceMs = 10000) {
    const rows = list.map((v) => {
      const up = v.state === 'live' || (v.downSince != null && nowMs - v.downSince < graceMs);
      const loading = v.syncing || (v.coverFrom == null && v.state !== 'offline');
      const since = v.syncing ? (v.syncReached != null ? v.syncReached : nowMs) : (v.coverFrom != null ? v.coverFrom : nowMs);
      const covered = since <= fromMs + 1500;
      return { key: v.key, up, loading, covered, since, use: up && (covered || loading) };
    });
    const fallback = !rows.some((r) => r.use);
    if (fallback) for (const r of rows) r.use = true;
    return { rows, fallback };
  }

  // Totals for the whole window, taken from the same columns the charts draw.
  function summarize(cols) {
    const s = { buy: 0, sell: 0, buyUsd: 0, sellUsd: 0, nBuy: 0, nSell: 0, firstPrice: null, lastPrice: null };
    for (const c of cols) {
      s.buy += c.buy; s.sell += c.sell;
      s.buyUsd += c.buyUsd; s.sellUsd += c.sellUsd;
      s.nBuy += c.nBuy; s.nSell += c.nSell;
      if (c.price != null) {
        if (s.firstPrice == null) s.firstPrice = c.price;
        s.lastPrice = c.price;
      }
    }
    s.net = s.buy - s.sell;
    s.netUsd = s.buyUsd - s.sellUsd;
    s.buyShare = s.buy + s.sell > 0 ? s.buy / (s.buy + s.sell) : null;
    s.from = cols.length ? cols[0].t0 : null;
    s.to = cols.length ? cols[cols.length - 1].t1 : null;
    return s;
  }

  return {
    COINS,
    coinById,
    LISTS,
    coinbaseTickerUrl,
    buildCoins,
    stepsForPrice,
    searchCoins,
    rememberCoin,
    SIZE_EDGES,
    sizeClass,
    isCoinbaseTradeFor,
    isBitstampTradeFor,
    coinbaseTradesUrl,
    bitstampHistoryUrl,
    normalizeCoinbaseMatch: normalizeCoinbase,
    normalizeCoinbaseRest: normalizeCoinbase,
    normalizeBitstampLive,
    normalizeBitstampRest,
    groupTrades,
    PrintGrouper,
    TradeLedger,
    FlowStore,
    mergeSeries,
    mergeTapes,
    chooseVenues,
    downloadCoinbaseHistory,
    summarize,
  };
});
