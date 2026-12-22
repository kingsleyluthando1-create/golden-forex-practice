# Golden — Forex Practice Desk

Golden is a browser-based practice tool for reviewing forex trade ideas, testing an automatic paper-trading robot, and keeping a practice journal. It does not connect to a broker, place orders, or promise profitable signals.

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
