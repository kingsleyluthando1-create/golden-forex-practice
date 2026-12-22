const BASE_PRICE = 1.085;
const FAST_PERIOD = 4;
const SLOW_PERIOD = 9;
const RISK_PERCENT = 1;
const STOP_DISTANCE = 0.0008;
const TARGET_R_MULTIPLE = 1.5;
const MAX_PRICE_POINTS = 90;

function noiseForIndex(index) {
  let value = Math.imul(index + 1, 0x45d9f3b);
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  value ^= value >>> 16;
  return (value >>> 0) / 0xffffffff - 0.5;
}

function nextSimulatedPrice(previous, index) {
  const meanReversion = (BASE_PRICE - previous) * 0.025;
  const simulatedChange = noiseForIndex(index) * 0.0008;
  return previous + meanReversion + simulatedChange;
}

function ema(values, period) {
  const smoothing = 2 / (period + 1);
  return values.slice(1).reduce(
    (average, value) => value * smoothing + average * (1 - smoothing),
    values[0],
  );
}

function addLog(log, text, tick) {
  return [{ id: `${tick}-${log.length}-${text}`, text, tick }, ...log].slice(0, 8);
}

function closePosition(position, exitPrice, reason, balance) {
  const priceRisk = Math.abs(position.entry - position.stop);
  const move = position.direction === "long"
    ? exitPrice - position.entry
    : position.entry - exitPrice;
  const rMultiple = move / priceRisk;
  const profitLoss = position.riskAmount * rMultiple;

  return {
    balance: balance + profitLoss,
    trade: {
      ...position,
      exit: exitPrice,
      rMultiple,
      profitLoss,
      reason,
      status: "Closed",
    },
  };
}

export function createRobotState(balance = 1000) {
  const prices = [BASE_PRICE];
  for (let index = 1; index < 40; index += 1) {
    prices.push(nextSimulatedPrice(prices.at(-1), index));
  }
  return {
    running: false,
    tick: prices.length - 1,
    prices,
    startingBalance: balance,
    balance,
    openTrade: null,
    trades: [],
    closedTradeCount: 0,
    log: [{ id: "ready", text: "Demo robot ready. Prices are simulated, not live.", tick: prices.length - 1 }],
    lastSignal: "Waiting for a fast/slow EMA crossover",
  };
}

export function advancePaperRobot(state) {
  const tick = state.tick + 1;
  const price = nextSimulatedPrice(state.prices.at(-1), tick);
  const prices = [...state.prices, price].slice(-MAX_PRICE_POINTS);
  let openTrade = state.openTrade ? { ...state.openTrade } : null;
  let balance = state.balance;
  let trades = [...state.trades];
  let closedTradeCount = state.closedTradeCount;
  let log = [...state.log];
  let lastSignal = "No crossover — robot is waiting";

  if (openTrade) {
    const stopHit = openTrade.direction === "long"
      ? price <= openTrade.stop
      : price >= openTrade.stop;
    const targetHit = openTrade.direction === "long"
      ? price >= openTrade.target
      : price <= openTrade.target;

    if (stopHit || targetHit) {
      const exitPrice = stopHit ? openTrade.stop : openTrade.target;
      const result = closePosition(openTrade, exitPrice, stopHit ? "Stop-loss" : "Take-profit", balance);
      balance = result.balance;
      trades.unshift(result.trade);
      closedTradeCount += 1;
      log = addLog(log, `${result.trade.direction === "long" ? "BUY" : "SELL"} closed at ${stopHit ? "stop-loss" : "take-profit"} (${result.trade.rMultiple.toFixed(2)}R).`, tick);
      openTrade = null;
    }
  }

  const previousFast = ema(state.prices.slice(-(FAST_PERIOD + 1)), FAST_PERIOD);
  const previousSlow = ema(state.prices.slice(-(SLOW_PERIOD + 1)), SLOW_PERIOD);
  const currentFast = ema(prices.slice(-(FAST_PERIOD + 1)), FAST_PERIOD);
  const currentSlow = ema(prices.slice(-(SLOW_PERIOD + 1)), SLOW_PERIOD);
  const signal = previousFast <= previousSlow && currentFast > currentSlow
    ? "long"
    : previousFast >= previousSlow && currentFast < currentSlow
      ? "short"
      : null;

  if (signal) {
    lastSignal = signal === "long" ? "EMA crossover: BUY (demo)" : "EMA crossover: SELL (demo)";
    if (openTrade && openTrade.direction !== signal) {
      const result = closePosition(openTrade, price, "Trend crossover", balance);
      balance = result.balance;
      trades.unshift(result.trade);
      closedTradeCount += 1;
      log = addLog(log, `${openTrade.direction === "long" ? "BUY" : "SELL"} closed on trend crossover (${result.trade.rMultiple.toFixed(2)}R).`, tick);
      openTrade = null;
    }

    if (!openTrade) {
      const direction = signal;
      const stopDistance = price * STOP_DISTANCE;
      const riskAmount = balance * RISK_PERCENT / 100;
      openTrade = {
        direction,
        entry: price,
        stop: direction === "long" ? price - stopDistance : price + stopDistance,
        target: direction === "long"
          ? price + stopDistance * TARGET_R_MULTIPLE
          : price - stopDistance * TARGET_R_MULTIPLE,
        riskAmount,
        openedAtTick: tick,
        status: "Open",
      };
      log = addLog(log, `${direction === "long" ? "BUY" : "SELL"} opened at ${price.toFixed(5)}.`, tick);
    }
  }

  return {
    ...state,
    running: state.running,
    tick,
    prices,
    balance,
    openTrade,
    trades: trades.slice(0, 50),
    closedTradeCount,
    log,
    lastSignal,
  };
}
