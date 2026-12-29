const CORE_PATH = "99_Meta/Views/wallet-core.js";
const coreSrc = await app.vault.adapter.read(CORE_PATH);
const coreMod = { exports: {} };
new Function("module", "exports", coreSrc)(coreMod, coreMod.exports);
const W = coreMod.exports;

dv.container.textContent = "";
const root = dv.container.createDiv({ cls: "wl-root" });

const walletFile = app.vault.getAbstractFileByPath(W.WALLET_PATH);
if (!walletFile || "children" in walletFile) {
  root.createDiv({ cls: "lo-empty", text: `Wallet note not found: ${W.WALLET_PATH}` });
  return;
}

const rawText = await app.vault.read(walletFile);
const cFm = app.metadataCache.getFileCache(walletFile)?.frontmatter || {};
const S = W.parseWalletContent(rawText, cFm);
const fmt = (n, signed = false) => W.fmtMoney(n, S.currency, signed);

const parseAmt = (val) => {
  const s = String(val ?? "").trim().replace(/\s+/g, "");
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(s)) return Number(s.replace(/,/g, ""));
  if (/^\d+(?:\.\d+)?$/.test(s)) return Number(s);
  if (/^\d+,\d{1,2}$/.test(s)) return Number(s.replace(",", "."));
  return NaN;
};

// 1. Balance & Monthly Summary Header
const summary = root.createDiv({ cls: "wl-summary" });
const sumTop = summary.createDiv({ cls: "wl-summary-top" });
const balBlock = sumTop.createDiv({ cls: "wl-balance-block" });
balBlock.createSpan({ cls: "wl-label", text: "Balance" });
balBlock.createDiv({ cls: `wl-balance${S.balance < 0 ? " is-neg" : ""}`, text: fmt(S.balance) });
if (S.unpaidTotal > 0) {
  balBlock.createDiv({ cls: "wl-free-sub", text: `Free ${fmt(S.freeBalance)} after ${fmt(S.unpaidTotal)} bills` });
}
sumTop.createSpan({ cls: "wl-cur-badge", text: S.currency });

const statsRow = summary.createDiv({ cls: "wl-month-stats" });
statsRow.createSpan({ cls: "wl-month-tag", text: S.curMonthLabel });
statsRow.createSpan({ cls: "wl-stat-sep", text: "·" });

const addStat = (label, valText, valCls) => {
  const item = statsRow.createSpan({ cls: "wl-stat" });
  item.createSpan({ cls: "wl-stat-label", text: label });
  item.createSpan({ cls: `wl-stat-val ${valCls}`, text: valText });
};
addStat("In", fmt(S.monthInc, true), S.monthInc > 0 ? "wl-val--inc" : "is-zero");
statsRow.createSpan({ cls: "wl-stat-sep", text: "·" });
addStat("Out", S.monthExp > 0 ? fmt(-S.monthExp) : fmt(0), S.monthExp > 0 ? "wl-val--exp" : "is-zero");
statsRow.createSpan({ cls: "wl-stat-sep", text: "·" });
addStat("Net", fmt(S.monthNet, true), S.monthNet > 0 ? "wl-val--inc" : S.monthNet < 0 ? "wl-val--exp" : "is-zero");

// 2. Unified Operations Card (Compact Quick-Log Strip + Full-Width Ledger | Bills)
const opsCard = root.createDiv({ cls: "wl-ops-card" });
const form = opsCard.createEl("form", { cls: "wl-quick" });
let mode = "exp";

const modeWrap = form.createDiv({ cls: "wl-mode-switch" });
const expBtn = modeWrap.createEl("button", { cls: "wl-mode-btn is-exp is-active", text: "−", attr: { type: "button", "aria-label": "Expense", "data-tooltip-position": "top" } });
const incBtn = modeWrap.createEl("button", { cls: "wl-mode-btn is-inc", text: "+", attr: { type: "button", "aria-label": "Income", "data-tooltip-position": "top" } });

const setMode = (next) => {
  mode = next;
  expBtn.classList.toggle("is-active", mode === "exp");
  incBtn.classList.toggle("is-active", mode === "inc");
};
expBtn.addEventListener("click", () => setMode("exp"));
incBtn.addEventListener("click", () => setMode("inc"));

const curSym = W.getCurrencyMeta(S.currency).symbol.trim();
const amtInput = form.createEl("input", { cls: "wl-input wl-input--amt", attr: { type: "text", inputmode: "decimal", placeholder: `${curSym} 0.00`, autocomplete: "off" } });
const noteInput = form.createEl("input", { cls: "wl-input wl-input--note", attr: { type: "text", placeholder: "Note (optional)", autocomplete: "off" } });
const submitBtn = form.createEl("button", { cls: "wl-submit-btn", text: "Add", attr: { type: "submit" } });

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const rawAmt = parseAmt(amtInput.value);
  if (!Number.isFinite(rawAmt) || rawAmt <= 0) { new Notice("Enter a valid positive amount.", 2200); amtInput.focus(); return; }
  const amt = W.round2(rawAmt);
  const comment = W.formatLedgerComment(noteInput.value, { mode });
  const controls = [expBtn, incBtn, amtInput, noteInput, submitBtn];
  controls.forEach((el) => { el.disabled = true; });
  try {
    await W.appendLedger(app, walletFile, `- ${S.todayIso} | ${mode === "inc" ? "+" : "-"}${amt} | ${comment}`);
    amtInput.value = "";
    noteInput.value = "";
    W.refreshView(app);
    setTimeout(() => { if (root.isConnected) controls.forEach((el) => { el.disabled = false; }); }, 800);
  } catch (err) {
    new Notice(`Wallet save failed: ${err?.message || err}`, 3000);
    controls.forEach((el) => { el.disabled = false; });
  }
});

const tray = opsCard.createDiv({ cls: "wl-tray" });
const trayHead = tray.createDiv({ cls: "wl-section-head" });
const tabWrap = trayHead.createDiv({ cls: "wl-tab-switch", attr: { role: "tablist", "aria-label": "Wallet records" } });
const ledTabBtn = tabWrap.createEl("button", { cls: "wl-tab-btn", text: "Ledger", attr: { type: "button", role: "tab" } });
const billsLabel = S.unpaidCount > 0 ? `Bills (${S.unpaidCount})` : "Bills";
const billsTabBtn = tabWrap.createEl("button", { cls: "wl-tab-btn", text: billsLabel, attr: { type: "button", role: "tab" } });
const trayMeta = trayHead.createSpan({ cls: "wl-section-meta", text: `${fmt(S.paidTotal)} / ${fmt(S.totalBills)}` });

const ledgerPanel = tray.createDiv({ cls: "wl-tab-panel wl-ledger-panel", attr: { role: "tabpanel" } });
const ledList = ledgerPanel.createDiv({ cls: "wl-list wl-ledger-list" });
const recent = [...S.ledger].sort((a, b) => b.date.localeCompare(a.date) || b.idx - a.idx).slice(0, 10);
if (!recent.length) ledList.createDiv({ cls: "wl-empty", text: "No transactions yet" });
else for (const tx of recent) {
  const row = ledList.createDiv({ cls: "wl-tx-row" });
  row.createSpan({ cls: "wl-tx-date", text: tx.date.slice(5) });
  row.createSpan({ cls: "wl-row-name", text: tx.comment });
  row.createSpan({ cls: `wl-row-amt ${tx.amount >= 0 ? "wl-val--inc" : "wl-val--exp"}`, text: fmt(tx.amount, true) });
  const delBtn = row.createEl("button", { cls: "wl-del-btn", text: "×", attr: { type: "button", "aria-label": "Delete transaction", "data-tooltip-position": "top" } });
  delBtn.addEventListener("click", async (e) => {
    e.preventDefault(); e.stopPropagation();
    delBtn.disabled = true;
    try {
      const ok = await W.deleteLedgerLine(app, walletFile, tx.rawLine, tx.occIdx);
      if (ok) { new Notice(`Deleted: ${tx.comment}`, 2200); W.refreshView(app); }
      else { new Notice("Transaction not found.", 2200); delBtn.disabled = false; }
    } catch (err) {
      new Notice(`Delete failed: ${err?.message || err}`, 3000);
      delBtn.disabled = false;
    }
  });
}

const billsPanel = tray.createDiv({ cls: "wl-tab-panel wl-bills-panel", attr: { role: "tabpanel" } });
if (S.billRows.length) {
  const ratio = S.totalBills > 0 ? Math.min(1, S.paidTotal / S.totalBills) : 0;
  billsPanel.createDiv({ cls: "wl-prog-track" }).createDiv({ cls: "wl-prog-fill" }).style.transform = `scaleX(${ratio.toFixed(4)})`;
}
const billsList = billsPanel.createDiv({ cls: "wl-list wl-bills-list" });
if (!S.billRows.length) billsList.createDiv({ cls: "wl-empty", text: "No recurring bills configured" });
else for (const b of S.billRows) {
  const row = billsList.createDiv({ cls: `wl-bill-row${b.isPaid ? " is-paid" : ""}` });
  row.createSpan({ cls: "wl-day-tag", text: W.pad2(b.day) });
  row.createSpan({ cls: "wl-row-name", text: b.name });
  row.createSpan({ cls: "wl-row-amt", text: fmt(b.billAmt) });
  if (b.isPaid) row.createSpan({ cls: "wl-paid-badge", text: "Paid" });
  else {
    const payBtn = row.createEl("button", { cls: "wl-pay-btn", text: "Pay", attr: { type: "button" } });
    payBtn.addEventListener("click", async () => {
      payBtn.disabled = true;
      try {
        await W.appendLedger(app, walletFile, `- ${S.todayIso} | -${b.billAmt} | ${b.name} [bill:${b.id}]`);
        new Notice(`Paid ${b.name}: ${fmt(-b.billAmt)}`, 2400);
        W.refreshView(app);
        setTimeout(() => { if (root.isConnected) payBtn.disabled = false; }, 800);
      } catch (err) {
        new Notice(`Pay failed: ${err?.message || err}`, 3000);
        payBtn.disabled = false;
      }
    });
  }
}

const setTab = (next) => {
  const isBills = next === "bills";
  window.__lifeosWalletTab = isBills ? "bills" : "ledger";
  ledTabBtn.classList.toggle("is-active", !isBills);
  billsTabBtn.classList.toggle("is-active", isBills);
  ledTabBtn.setAttribute("aria-selected", String(!isBills));
  billsTabBtn.setAttribute("aria-selected", String(isBills));
  ledgerPanel.hidden = isBills;
  billsPanel.hidden = !isBills;
  trayMeta.hidden = !isBills || !S.billRows.length;
};
ledTabBtn.addEventListener("click", () => setTab("ledger"));
billsTabBtn.addEventListener("click", () => setTab("bills"));
setTab(window.__lifeosWalletTab === "bills" ? "bills" : "ledger");

// 3. Dynamic Cash Flow SVG Chart (3m | 6m, default 3m)
const chartBox = root.createDiv({ cls: "wl-chart-box" });
W.mountCashFlowChart({
  container: chartBox,
  prefix: "wl",
  currency: S.currency,
  months12: S.months12,
  curMonth: S.curMonth,
  windows: ["3m", "6m"],
  defaultWin: "3m",
  stateKey: "__lifeosWalletChartWindow"
});

// Callout header action button
const syncHeaderAction = () => {
  const titleEl = dv.container.closest(".markdown-preview-view.home-bento")?.querySelector('.callout[data-callout="bento-wallet"] > .callout-title');
  if (!titleEl) return false;
  let right = titleEl.querySelector(".bento-title-right");
  if (!right) { right = document.createElement("div"); right.className = "bento-title-right"; titleEl.appendChild(right); }
  right.textContent = "";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "bento-title-action";
  btn.setAttribute("aria-label", "Open Wallet note");
  btn.setAttribute("data-tooltip-position", "top");
  const icon = W.svgEl("svg", { width: 13, height: 13, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" });
  W.svgEl("path", { d: "M7 7h10v10" }, icon);
  W.svgEl("path", { d: "M7 17 17 7" }, icon);
  btn.appendChild(icon);
  btn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); app.workspace.openLinkText(W.WALLET_PATH, "00_Home.md", e.ctrlKey || e.metaKey); });
  right.appendChild(btn);
  return true;
};
if (!syncHeaderAction()) requestAnimationFrame(() => syncHeaderAction());
