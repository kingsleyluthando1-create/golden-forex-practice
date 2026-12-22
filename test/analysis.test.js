import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSetup, calculatePaperResult, estimateRiskAmount } from "../src/analysis.js";

test("passes a correctly placed long idea with at least 1.5R", () => {
  const result = analyzeSetup({ direction: "long", structure: "trend", entry: 1.1, stop: 1.09, target: 1.12 });
  assert.equal(result.ready, true);
  assert.equal(result.rewardToRisk, 2);
});

test("flags reversed stop placement and unclear structure", () => {
  const result = analyzeSetup({ direction: "short", structure: "unclear", entry: 1.1, stop: 1.09, target: 1.08 });
  assert.equal(result.ready, false);
  assert.equal(result.correctPlacement, false);
  assert.equal(result.structureClear, false);
});

test("rejects zero risk and non-positive prices", () => {
  assert.equal(analyzeSetup({ direction: "long", structure: "trend", entry: 1, stop: 1, target: 2 }).valid, false);
  assert.equal(analyzeSetup({ direction: "long", structure: "trend", entry: 0, stop: -1, target: 2 }).valid, false);
  assert.equal(analyzeSetup({ direction: "unknown", structure: "trend", entry: 1, stop: 0.9, target: 1.2 }).valid, false);
});

test("caps the risk estimate at the configured two percent limit", () => {
  assert.equal(estimateRiskAmount(1000, 1), 10);
  assert.equal(estimateRiskAmount(1000, 2.1), null);
});

test("calculates paper results in R multiples for long and short trades", () => {
  assert.deepEqual(calculatePaperResult("long", 100, 95, 110, 20), { rMultiple: 2, result: 40 });
  assert.deepEqual(calculatePaperResult("short", 100, 105, 90, 20), { rMultiple: 2, result: 40 });
  assert.deepEqual(calculatePaperResult("long", 100, 95, 110, null), { rMultiple: 2, result: null });
  assert.equal(calculatePaperResult("sideways", 100, 95, 110, 20), null);
});
