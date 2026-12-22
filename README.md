# Golden — Forex Practice Desk

Golden's browser app is a practice tool for reviewing forex ideas and testing a simulated robot; it does not connect to a broker or place orders. A separate MT5 Expert Advisor source file is documented below. No part of Golden promises profitable signals.

## Try it in three steps

1. Open the app and tap **Load practice example**. These are made-up prices, not live forex prices.
2. Read the checklist, then tap **Add to paper journal** if you want to practice recording the idea.
3. In the journal, tap **Record exit** to enter a pretend exit price and see the practice result.

You can also fill in your own idea. Uploading a screenshot only keeps it for your reference; Golden does not read the chart image.

## Try the automatic demo robot

In the **Golden demo robot** panel, press **Start demo robot** to let it process a made-up price series, or press **Next simulated candle** to go one step at a time. It demonstrates automatic BUY/SELL decisions from a simple EMA crossover and simulated stop-loss/take-profit exits. The balance and all trades use pretend demo units.

The robot is not AI and its synthetic prices are not live forex data. Its results do not indicate how a real strategy or market will perform.

## Run locally

Use any static web server from this directory. For example:

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000`. Node.js 18 or newer is only needed to run tests:

```sh
npm test
```

## Important

Golden's checklist is rule-based and educational. It does not analyze chart images, use an AI model, provide financial advice, forecast market movements, or guarantee a win. Foreign-exchange trading is risky. The journal is simulated only; do not treat a checklist pass as a recommendation to trade real money.

The demo robot is **not AI** and does **not** receive real market data. Its automatic buy/sell examples use a synthetic price series, so results do not represent actual forex performance.

## MT5 Expert Advisor source

`mt5/GoldenTrendSupportEA.mq5` is a separate MetaTrader 5 Expert Advisor based on the supplied trend/support-resistance rules. It defines trend as 50/200 EMA alignment, support/resistance as confirmed swing points in the last 30 bars, and confirmation as an engulfing candle or pin bar. It aims at 2R or more and enforces a maximum 0.5% equity risk per entry, one Golden position at a time, and a pause after two consecutive losing trades. Press **RESET LOSS PAUSE** on the chart to resume manually. It uses the symbol and timeframe of the chart where it is attached.

**It is not AI and does not guarantee accurate signals or profit.** Start with `RunMode = GOLDEN_DEMO_ONLY`. Real-account orders are blocked unless both `RunMode = GOLDEN_LIVE_ALLOWED` and `ConfirmLiveTrading = true` are explicitly set in EA inputs. Use only after compiling in MetaEditor and thoroughly testing in the JustMarkets MT5 Strategy Tester and a demo account. Run one instance on one chart at a time; to try another supported instrument, move the EA to that broker's chart for the instrument. Broker contract sizes, spreads, slippage, gaps, commissions, and execution can make actual loss larger than the estimate or intended stop.

To install: in MT5 choose **File → Open Data Folder → MQL5 → Experts**, copy `GoldenTrendSupportEA.mq5` into that folder, open it in MetaEditor, compile with **F7**, then attach it to a chart. Do not send anyone your account password or trading credentials.
