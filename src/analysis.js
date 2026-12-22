export function analyzeSetup({ direction, structure, entry, stop, target }) {
  if (!["long", "short"].includes(direction) || !["trend", "range", "unclear"].includes(structure)) {
    return { valid: false, ready: false, message: "Choose a valid direction and market structure." };
  }
  const prices = [entry, stop, target].map(Number);
  if (prices.some((price) => !Number.isFinite(price) || price <= 0)) {
    return { valid: false, ready: false, message: "Enter a positive number for entry, stop-loss, and take-profit." };
  }

  const [entryPrice, stopPrice, targetPrice] = prices;
  const risk = Math.abs(entryPrice - stopPrice);
  const reward = Math.abs(targetPrice - entryPrice);
  if (risk === 0) {
    return { valid: false, ready: false, message: "Entry and stop-loss must be different prices." };
  }

  const correctPlacement = direction === "long"
    ? stopPrice < entryPrice && targetPrice > entryPrice
    : stopPrice > entryPrice && targetPrice < entryPrice;
  const rewardToRisk = reward / risk;
  const structureClear = structure === "trend";
  const ready = correctPlacement && structureClear && rewardToRisk >= 1.5;
  const reasons = [];

  if (!correctPlacement) {
    reasons.push(direction === "long"
      ? "For a long idea, the stop should be below entry and the target above entry."
      : "For a short idea, the stop should be above entry and the target below entry.");
  }
  if (!structureClear) reasons.push("Wait until you can describe the market structure clearly; this tool does not interpret the chart image.");
  if (rewardToRisk < 1.5) reasons.push("The potential reward is below the practice checklist minimum of 1.5 times the planned risk.");
  if (ready) reasons.push("Price placement and the practice reward-to-risk check pass. This does not predict whether the trade will win.");

  return {
    valid: true,
    ready,
    risk,
    reward,
    rewardToRisk,
    correctPlacement,
    structureClear,
    reasons,
  };
}

export function estimateRiskAmount(balance, riskPercent) {
  const accountBalance = Number(balance);
  const percentage = Number(riskPercent);
  if (!Number.isFinite(accountBalance) || accountBalance <= 0
    || !Number.isFinite(percentage) || percentage <= 0 || percentage > 2) {
    return null;
  }
  return accountBalance * percentage / 100;
}

export function calculatePaperResult(direction, entry, stop, exit, riskAmount) {
  const [entryPrice, stopPrice, exitPrice] = [entry, stop, exit].map(Number);
  const cashRisk = riskAmount === null || riskAmount === undefined || riskAmount === ""
    ? null
    : Number(riskAmount);
  const riskDistance = Math.abs(entryPrice - stopPrice);
  if (!["long", "short"].includes(direction)
    || ![entryPrice, stopPrice, exitPrice].every(Number.isFinite)
    || (cashRisk !== null && (!Number.isFinite(cashRisk) || cashRisk < 0))
    || riskDistance === 0) {
    return null;
  }
  const move = direction === "long" ? exitPrice - entryPrice : entryPrice - exitPrice;
  const rMultiple = move / riskDistance;
  return { rMultiple, result: cashRisk > 0 ? rMultiple * cashRisk : null };
}
