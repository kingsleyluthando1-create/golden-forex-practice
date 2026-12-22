import test from "node:test";
import assert from "node:assert/strict";
import { advancePaperRobot, createRobotState } from "../src/paper-robot.js";

test("starts paused with simulated history and no open position", () => {
  const state = createRobotState();
  assert.equal(state.running, false);
  assert.equal(state.prices.length, 40);
  assert.equal(state.openTrade, null);
  assert.match(state.log[0].text, /simulated, not live/);
});

test("generates automatic demo buys, sells, and stop/target exits", () => {
  let state = createRobotState();
  for (let index = 0; index < 600; index += 1) {
    state = advancePaperRobot(state);
  }

  assert.ok(state.trades.length > 0);
  assert.ok(state.trades.some((trade) => trade.direction === "long"));
  assert.ok(state.trades.some((trade) => trade.direction === "short"));
  assert.ok(state.trades.some((trade) => ["Stop-loss", "Take-profit"].includes(trade.reason)));
  assert.ok(state.balance > 0);
});

test("every new demo position has a one-percent budget and protective prices", () => {
  let state = createRobotState();
  for (let index = 0; index < 600 && !state.openTrade; index += 1) {
    state = advancePaperRobot(state);
  }

  assert.ok(state.openTrade);
  assert.ok(state.openTrade.riskAmount <= state.balance * 0.01);
  if (state.openTrade.direction === "long") {
    assert.ok(state.openTrade.stop < state.openTrade.entry);
    assert.ok(state.openTrade.target > state.openTrade.entry);
  } else {
    assert.ok(state.openTrade.stop > state.openTrade.entry);
    assert.ok(state.openTrade.target < state.openTrade.entry);
  }
});
