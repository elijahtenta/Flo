# Flo

Flo is a live view of Bitcoin order flow: buying against selling. It reads the public BTC-USD trade feeds of
Coinbase and Bitstamp and shows, for the last minute up to the last hour, how much was bought,
how much was sold and the difference.

There are two versions that share the same arithmetic:

- a page for the browser, at the top level of this repository
- a phone app built with Expo, in `mobile/`

## What it shows

- The current price and its change over the chosen window.
- **Net flow**: BTC bought minus BTC sold, with the split between the two.
- Three charts on one time axis: net flow per slice, running net flow and price.
- The latest trades, with the largest ones marked.
- Filters for the time window (1 minute to 1 hour) and for the smallest trade to count.

A buy is an order that took the price on offer; a sell is one that took the bid. The pieces of
one order are counted as one trade, and no trade is counted twice. An exchange is included only
once its trades cover the whole window.

## Tech

- `flow-core.js`: the arithmetic, in plain JavaScript with no dependencies. The same file is used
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
