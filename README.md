# Flo

Flo is a live view of crypto order flow: buying against selling. It reads the public trade feeds
of Coinbase and Bitstamp and shows, for the last minute up to the last hour, how much of a coin
was bought, how much was sold and the difference.

It covers every coin Coinbase trades against the US dollar (about 400), with Bitstamp's trades
added for the coins it trades too (about 100). Bitcoin is the default. Press the coin at the top
of the screen to open the list, and type a symbol or a name to search it; the coins you chose
lately stay at the top, and the choice is remembered. A coin Bitstamp does not list is shown
from Coinbase alone, and the screen says so.

The list comes from the exchanges each time the app opens. The last good copy is kept, and if
neither exchange can be read the app falls back to a built-in five (Bitcoin, Ethereum, Solana,
XRP and Dogecoin).

There are two versions that share the same arithmetic:

- a page for the browser, at the top level of this repository
- a phone app built with Expo, in `mobile/`

## What it shows

- The current price and its change over the chosen window.
- **Net flow**: coin bought minus coin sold, with the split between the two.
- Three charts on one time axis: net flow per slice, running net flow and price.
- The latest trades, with the largest ones marked.
- Filters for the time window (1 minute to 1 hour) and for the smallest trade to count. The
  size steps are each coin's own, worked out from its price so they sit near $500, $5,000 and
  $50,000 of that coin: for example 0.01, 0.1 and 1 BTC, or 10,000, 100,000 and 1,000,000 DOGE.

A buy is an order that took the price on offer; a sell is one that took the bid. The pieces of
one order are counted as one trade, and no trade is counted twice. An exchange is included only
once its trades cover the whole window. The screen follows one coin at a time, and a trade
message for any other market is not counted.

## Tech

- `flow-core.js`: the arithmetic, and building and searching the list of coins, in plain
  JavaScript with no dependencies. The same file is used
  by the page and by the app (`mobile/src/flow/flow-core.js`).
- Browser version: `index.html` and `app.js`, no build step.
- Phone app: Expo (React Native) with Expo Router, charts drawn with `react-native-svg`.
- Data: public exchange feeds. No account or key is needed.

## Run it

The browser version:

```bash
npm start        # serves the page at http://127.0.0.1:8765
npm test         # tests for flow-core.js
```

The phone app:

```bash
cd mobile
npm install
npx expo start
```

Then open it in Expo Go. `mobile/README.md` has the details, and `npm test` there runs the app's
tests.

This shows what has traded. It is not advice, and it places no trades.
