import { analyzeSetup, calculatePaperResult, estimateRiskAmount } from "./analysis.js";
import { advancePaperRobot, createRobotState } from "./paper-robot.js";

const $ = (selector) => document.querySelector(selector);
const form = $("#setup-form");
const storageKey = "golden-paper-journal-v1";
let currentAnalysis = null;
let chartDataUrl = null;
let toastTimer;
let robotState = loadRobotState();
let robotTimer = null;

function loadRobotState() {
  try {
    const saved = JSON.parse(localStorage.getItem("golden-demo-robot-v1") || "null");
    if (saved && Array.isArray(saved.prices) && Array.isArray(saved.trades) && Array.isArray(saved.log)) {
      return {
        ...saved,
        running: false,
        closedTradeCount: Number.isInteger(saved.closedTradeCount) ? saved.closedTradeCount : saved.trades.length,
      };
    }
  } catch {
    showToast("Could not load the saved demo robot. Reset it to start again.");
  }
  return createRobotState();
}

function saveRobotState() {
  try {
    const { running, ...saved } = robotState;
    localStorage.setItem("golden-demo-robot-v1", JSON.stringify(saved));
  } catch {
    showToast("Could not save the demo robot state in this browser.");
  }
}

function readJournal() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    showToast("Could not read the saved journal. Check browser storage settings.");
    return [];
  }
}

function saveJournal(trades) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(trades));
    return true;
  } catch {
    showToast("Could not save. Your browser may be out of storage space.");
    return false;
  }
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2800);
}

function formValues() {
  return {
    pair: $("#pair").value,
    timeframe: $("#timeframe").value,
    direction: $("#direction").value,
    structure: $("#structure").value,
    entry: Number($("#entry").value),
    stop: Number($("#stop").value),
    target: Number($("#target").value),
    balance: Number($("#balance").value),
    riskPercent: Number($("#risk-percent").value),
    notes: $("#notes").value.trim(),
  };
}

function renderAnalysis(values, analysis) {
  $("#analysis-empty").hidden = true;
  const result = $("#analysis-result");
  result.hidden = false;
  result.innerHTML = `
    <div class="result-status ${analysis.ready ? "ok" : "warn"}"><i class="status-dot"></i>${analysis.ready ? "CHECKLIST PASSED" : "REVIEW BEFORE PRACTICING"}</div>
    <h3 class="result-title">${analysis.ready ? `Potential ${values.direction} setup` : "Setup needs a second look"}</h3>
    <p class="result-subtitle">${values.pair} · ${values.timeframe} · ${values.structure === "trend" ? "trend described as clear" : values.structure === "range" ? "ranging market" : "structure unclear"}</p>
    <div class="metrics">
      <div class="metric"><span>REWARD : RISK</span><strong>${analysis.rewardToRisk.toFixed(2)} : 1</strong></div>
      <div class="metric"><span>PLANNED PRICE RISK</span><strong>${analysis.risk.toPrecision(5)}</strong></div>
      <div class="metric"><span>RISK BUDGET*</span><strong>${estimateRiskAmount(values.balance, values.riskPercent)?.toFixed(2) ?? "—"}</strong></div>
      <div class="metric"><span>RISK SETTING</span><strong>${values.riskPercent}%</strong></div>
    </div>
    <ul class="check-list">${analysis.reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul>
    <button class="add-paper" id="add-paper" type="button">Add to paper journal</button>
  `;
  $("#add-paper").addEventListener("click", () => addPaperTrade(values, analysis));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function addPaperTrade(values, analysis) {
  if (!analysis.valid) return;
  const trades = readJournal();
  trades.unshift({
    id: crypto.randomUUID(),
    ...values,
    riskAmount: estimateRiskAmount(values.balance, values.riskPercent),
    rewardToRisk: analysis.rewardToRisk,
    status: "Open",
    createdAt: new Date().toISOString(),
    chartDataUrl,
    result: null,
  });
  if (saveJournal(trades)) {
    renderJournal();
    showToast("Paper idea added to your journal.");
  }
}

function renderJournal() {
  const trades = readJournal();
  $("#trade-count").textContent = String(trades.length);
  $("#journal-empty").hidden = trades.length > 0;
  $("#journal-table-wrap").hidden = trades.length === 0;
  $("#journal-rows").innerHTML = trades.map((trade) => {
    const status = trade.status === "Open"
      ? `<button type="button" class="close-trade" data-action="close" data-id="${escapeHtml(trade.id)}">Record exit</button>`
        : Number.isFinite(trade.result?.result)
          ? `<span class="trade-result ${trade.result.result >= 0 ? "positive" : "negative"}">${trade.result.result >= 0 ? "+" : ""}${trade.result.result.toFixed(2)} (${trade.result.rMultiple.toFixed(2)}R)</span>`
          : `<span class="trade-result">${trade.result.rMultiple.toFixed(2)}R · no balance</span>`;
    return `<tr>
      <td>${escapeHtml(trade.pair)}<br><small>${escapeHtml(trade.timeframe)} · ${new Date(trade.createdAt).toLocaleDateString()}</small></td>
      <td><span class="direction-tag ${trade.direction === "short" ? "short" : ""}">${trade.direction === "long" ? "LONG" : "SHORT"}</span></td>
      <td>${formatPrice(trade.entry)} · ${formatPrice(trade.stop)} · ${formatPrice(trade.target)}</td>
      <td>${Number(trade.rewardToRisk).toFixed(2)} : 1</td>
      <td>${status}</td>
      <td><button class="delete-trade" type="button" aria-label="Delete ${escapeHtml(trade.pair)} journal entry" data-action="delete" data-id="${escapeHtml(trade.id)}">×</button></td>
    </tr>`;
  }).join("");
}

function renderRobot() {
  const prices = robotState.prices;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || 1;
  const points = prices.map((price, index) => {
    const x = index / Math.max(prices.length - 1, 1) * 600;
    const y = 160 - (price - min) / span * 140;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const [lastX, lastY] = points.at(-1).split(",");
  $("#robot-line").setAttribute("points", points.join(" "));
  $("#robot-dot").setAttribute("cx", lastX);
  $("#robot-dot").setAttribute("cy", lastY);
  $("#robot-price").textContent = prices.at(-1).toFixed(5);
  $("#robot-state").textContent = robotState.running ? "RUNNING · DEMO" : "PAUSED";
  $("#robot-state").classList.toggle("running", robotState.running);
  $("#robot-balance").textContent = `${robotState.balance.toFixed(2)} demo units`;
  $("#robot-trade-count").textContent = String(robotState.closedTradeCount);
  $("#robot-position").textContent = robotState.openTrade
    ? `${robotState.openTrade.direction === "long" ? "BUY" : "SELL"} @ ${robotState.openTrade.entry.toFixed(5)} · SL ${robotState.openTrade.stop.toFixed(5)} · TP ${robotState.openTrade.target.toFixed(5)}`
    : "None";
  $("#robot-signal").textContent = robotState.lastSignal;
  $("#robot-toggle").innerHTML = robotState.running
    ? 'Pause demo robot <span>Ⅱ</span>'
    : 'Start demo robot <span>▶</span>';
  $("#robot-log").innerHTML = robotState.log.map((item) =>
    `<li><span>Bar ${item.tick}</span>${escapeHtml(item.text)}</li>`).join("");
}

function advanceRobot() {
  robotState = advancePaperRobot(robotState);
  saveRobotState();
  renderRobot();
}

function stopRobot() {
  if (robotTimer !== null) clearInterval(robotTimer);
  robotTimer = null;
  robotState.running = false;
  renderRobot();
}

$("#robot-toggle").addEventListener("click", () => {
  if (robotState.running) {
    stopRobot();
    return;
  }
  robotState.running = true;
  renderRobot();
  robotTimer = setInterval(advanceRobot, 1200);
});

$("#robot-step").addEventListener("click", () => {
  if (!robotState.running) advanceRobot();
});

$("#robot-reset").addEventListener("click", () => {
  stopRobot();
  robotState = createRobotState();
  saveRobotState();
  renderRobot();
});

function formatPrice(price) {
  return Number(price).toPrecision(6);
}

function handleJournalAction(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const trades = readJournal();
  const trade = trades.find((item) => item.id === button.dataset.id);
  if (!trade) return;

  if (button.dataset.action === "delete") {
    if (!confirm(`Delete the ${trade.pair} paper journal entry?`)) return;
    if (saveJournal(trades.filter((item) => item.id !== trade.id))) renderJournal();
    return;
  }

  const answer = prompt("Enter the exit price you recorded (this will not place an order):");
  if (answer === null) return;
  const exitPrice = Number(answer);
  if (!Number.isFinite(exitPrice) || exitPrice <= 0) {
    showToast("Enter a valid positive exit price.");
    return;
  }
  const result = calculatePaperResult(trade.direction, trade.entry, trade.stop, exitPrice, trade.riskAmount);
  if (!result) {
    showToast("This entry is missing valid prices or a risk budget.");
    return;
  }
  trade.result = result;
  trade.status = "Closed";
  trade.closedAt = new Date().toISOString();
  if (saveJournal(trades)) renderJournal();
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const values = formValues();
  if (!Number.isFinite(values.riskPercent) || values.riskPercent <= 0 || values.riskPercent > 2) {
    showToast("Practice risk must be above 0% and no more than 2%.");
    return;
  }
  const analysis = analyzeSetup(values);
  if (!analysis.valid) {
    showToast(analysis.message);
    return;
  }
  renderAnalysis(values, analysis);
});

$("#load-example").addEventListener("click", () => {
  $("#pair").value = "EUR/USD";
  $("#timeframe").value = "4h";
  $("#direction").value = "long";
  $("#structure").value = "trend";
  $("#entry").value = "1.10000";
  $("#stop").value = "1.09500";
  $("#target").value = "1.11000";
  $("#balance").value = "1000";
  $("#risk-percent").value = "1";
  $("#notes").value = "Demo numbers only — not current market prices or a recommendation.";
  updateRiskEstimate();
  form.requestSubmit();
  $("#analysis-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
});

function updateRiskEstimate() {
  const amount = estimateRiskAmount($("#balance").value, $("#risk-percent").value);
  $("#risk-amount").textContent = amount === null ? "Enter balance to estimate" : `About ${amount.toFixed(2)} at risk (paper only)`;
}

$("#balance").addEventListener("input", updateRiskEstimate);
$("#risk-percent").addEventListener("input", updateRiskEstimate);
$("#journal-rows").addEventListener("click", handleJournalAction);

$("#chart-file").addEventListener("change", (event) => {
  const [file] = event.target.files;
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    showToast("Choose an image file for your chart screenshot.");
    event.target.value = "";
    return;
  }
  if (file.size > 1024 * 1024) {
    showToast("Image must be 1 MB or smaller to fit the local paper journal.");
    event.target.value = "";
    return;
  }
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    chartDataUrl = reader.result;
    $("#chart-preview").src = chartDataUrl;
    $("#image-preview").hidden = false;
  });
  reader.addEventListener("error", () => showToast("Could not read this image. Try another file."));
  reader.readAsDataURL(file);
});

$("#remove-image").addEventListener("click", () => {
  chartDataUrl = null;
  $("#chart-file").value = "";
  $("#chart-preview").removeAttribute("src");
  $("#image-preview").hidden = true;
});

$("#clear-journal").addEventListener("click", () => {
  if (!readJournal().length) return;
  if (confirm("Clear all Golden paper journal entries saved in this browser?") && saveJournal([])) {
    renderJournal();
    renderRobot();
    showToast("Paper journal cleared.");
  }
});

renderJournal();
