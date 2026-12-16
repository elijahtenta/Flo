# Flo

Flo is a live view of crypto buying versus selling, built with React Native and Expo. It reads the
public trade feeds of Coinbase and Bitstamp directly from the phone, for every coin Coinbase
trades against the US dollar. Bitcoin is the default. Press the coin at the top of the screen to
open the list and search it by symbol or name; a coin Bitstamp does not list is shown from
Coinbase alone. There is no account, key or
server of its own.

## Run it

```bash
npm install
npx expo start --port 8083
```

Then open it in Expo Go:

- **iPhone on the same Wi-Fi:** scan the QR code the command prints with the Camera app.
- **Simulator:** `xcrun simctl launch booted host.exp.Exponent --initialUrl "exp://127.0.0.1:8083"`
- **Browser:** open `http://localhost:8083`.

Ports 8081 and 8082 are used by other projects on this Mac, which is why this one uses 8083.

## Use it away from this Mac

An earlier version of the app was published to the Expo project `@elitenta/btc-order-flow`, on the
`preview` channel, for iPhone, from before the app was named Flo and before it had other coins.
The app's slug is now `flo`, so publishing again may need that Expo project renamed to match. Expo Go can open the published version from anywhere, with no server running here:

```text
exp://u.expo.dev/1a710b79-97b3-46ae-845b-0d60cbd91581?runtime-version=1.0.0&channel-name=preview
```

A QR code for that link: <https://qr.expo.dev/eas-update?projectId=1a710b79-97b3-46ae-845b-0d60cbd91581&runtimeVersion=1.0.0&channel=preview>

The link always opens the newest publish. After changing the code, publish again with:

```bash
npm run publish:preview -- --message "what changed"
```

The published version is a snapshot: edits made here do not reach the phone until that command runs.

## Check it

```bash
npm test        # the calculations: 93 tests, no network
npx expo lint
```

## Where things are

| Path | What it holds |
| --- | --- |
| `src/app/` | Routes. One screen. |
| `src/screens/order-flow/` | The screen: headline card, charts, trade list. |
| `src/components/` | The building blocks: glass card, backdrop, plain number, inset, segmented control (`segmented.ios.jsx` is the system one), arrow. |
| `src/flow/flow-core.js` | The arithmetic: reading exchange messages, grouping fills, adding up columns, never counting a trade twice. Shared with the browser version one folder up. |
| `src/flow/engine.js` | The live connections and history downloads. |
| `src/flow/view-model.js` | Turns the stored trades into what the screen prints. |
| `src/flow/chart-math.js` | Where every bar, line point and axis label goes. |
| `src/utils/` | Number and time formatting; remembered settings (`settings.web.js` is the browser version). |
| `src/theme.js` | Every colour, for light and dark mode, in one place. |

## The look

Liquid Glass in green and purple. The page is a wash of purple into green with a few soft
glowing patches, and every panel is a pane of frosted glass over it (`expo-blur`): see-through,
blurred, with a soft rim, a highlight along the top edge and a shadow underneath. Light and dark
mode follow the phone.

Buying is green and selling is purple, so the data colours are the theme colours. Direction is
also always carried by position, an arrow or a word, never by colour alone.

Every number is set in the plain system font (San Francisco on an iPhone) at regular weight,
with tabular figures so digits keep their width as the numbers change. A trade in the coin's largest size class (1 BTC or more, for Bitcoin)
has a tinted row.

- Earlier looks are saved in `../backups/`: `mobile-src-original-plus-lcd.tgz` (plain cards with
  LCD readouts, the look before this one), `mobile-src-lcd-3d-numbers.tgz` (teal LCD with amber
  3D numbers), `mobile-src-lcd-flat-segments.tgz` (teal LCD, flat), `mobile-src-lcd-glow-3d.tgz`
  (teal LCD with glow and 3D blocks) and `mobile-src-flat-look.tgz` (the original, without LCD).
  The Satoshi fonts in `assets/fonts/` are only used by those.

## What the numbers mean

- A **buy** is an order that took the price on offer; a **sell** is one that took the bid.
- **Net flow** is the coin bought minus the coin sold over the chosen window.
- **Trade size** steps are each coin's own, worked out from its price to sit near $500, $5,000
  and $50,000 of that coin.
- The pieces of one order are shown as one trade.
- An exchange is counted only once its trades for the whole window are loaded. The line under the
  price names the exchanges being counted.
- Robinhood does not publish its own trades. Bitstamp is owned by Robinhood.
