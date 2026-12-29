const CORE_PATH = "99_Meta/Views/wallet-core.js";
const coreSrc = await app.vault.adapter.read(CORE_PATH);
const coreMod = { exports: {} };
new Function("module", "exports", coreSrc)(coreMod, coreMod.exports);
const W = coreMod.exports;

const isHoverPopover = Boolean(dv.container.closest(".popover.hover-popover"));
const isSourceView = Boolean(dv.container.closest(".markdown-source-view"));

dv.container.textContent = "";
const root = dv.container.createDiv({ cls: "wh-root" });

const walletFile = app.vault.getAbstractFileByPath(W.WALLET_PATH);
if (!walletFile || "children" in walletFile) {
  root.createDiv({ cls: "wh-empty", text: `Wallet note not found: ${W.WALLET_PATH}` });
  return;
}

const rawText = await app.vault.read(walletFile);
const cFm = app.metadataCache.getFileCache(walletFile)?.frontmatter || {};
const S = W.parseWalletContent(rawText, cFm);
const fmt = (n, signed = false) => W.fmtMoney(n, S.currency, signed);

const addKpi = (parent, lblText, valText, extraCls = "", valCls = "", tipText = "") => {
  const attr = tipText ? { "aria-label": tipText, "data-tooltip-position": "bottom" } : undefined;
  const pill = parent.createSpan({ cls: extraCls ? `wh-kpi ${extraCls}` : "wh-kpi", attr });
  pill.createSpan({ cls: "wh-kpi-lbl", text: lblText });
  pill.createSpan({ cls: valCls ? `wh-kpi-val ${valCls}` : "wh-kpi-val", text: valText });
  return pill;
};

// 1. Top Glass Banner
const banner = root.createEl("header", { cls: "wh-banner" });
const main = banner.createDiv({ cls: "wh-main" });
const titleRow = main.createDiv({ cls: "wh-title-row" });
titleRow.createEl("h1", { cls: "wh-title", text: "Wallet" });
titleRow.createSpan({ cls: "wh-cur-badge", text: S.currency });

const kpis = main.createDiv({ cls: "wh-kpis" });
addKpi(kpis, "Balance", fmt(S.balance), `wh-kpi--balance${S.balance < 0 ? " is-neg" : ""}`);
if (S.unpaidTotal > 0) {
  addKpi(kpis, "Free", fmt(S.freeBalance), "", S.freeBalance < 0 ? "wh-val--exp" : "", `After ${fmt(S.unpaidTotal)} unpaid bills`);
}
addKpi(kpis, `${S.curMonthLabel} In`, fmt(S.monthInc, true), "wh-kpi--inc", S.monthInc > 0 ? "wh-val--inc" : "");
addKpi(kpis, "Out", S.monthExp > 0 ? fmt(-S.monthExp) : fmt(0), "wh-kpi--exp", S.monthExp > 0 ? "wh-val--exp" : "");
addKpi(kpis, "Net", fmt(S.monthNet, true), "", S.monthNet > 0 ? "wh-val--inc" : S.monthNet < 0 ? "wh-val--exp" : "");

if (isHoverPopover) return;

const actions = banner.createDiv({ cls: "wh-actions" });
const editBtn = actions.createEl("button", {
  cls: "wh-action-btn",
  text: isSourceView ? "Done" : "Edit",
  attr: { type: "button", "aria-label": isSourceView ? "Switch to Reading View" : "Edit Wallet note", "data-tooltip-position": "bottom" }
});
editBtn.addEventListener("click", async (e) => {
  e.preventDefault(); e.stopPropagation();
  const leafEl = dv.container.closest(".workspace-leaf");
  const leaves = app.workspace.getLeavesOfType("markdown");
  const leaf = leaves.find((l) => l.containerEl === leafEl) || leaves.find((l) => l.view?.file?.path === W.WALLET_PATH) || app.workspace.activeLeaf;
  if (!leaf || typeof leaf.getViewState !== "function") return;
  const vs = leaf.getViewState();
  await leaf.setViewState({ ...vs, state: isSourceView ? { ...vs.state, mode: "preview" } : { ...vs.state, mode: "source", source: false } });
});
const homeLink = actions.createEl("a", { cls: "internal-link wh-home-link", text: "← Home", attr: { "data-href": "00_Home", href: "00_Home" } });
homeLink.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); app.workspace.openLinkText("00_Home", W.WALLET_PATH, false); });

// 2. Showcase Cards (hidden in Live Preview via CSS)
const cards = root.createDiv({ cls: "wh-cards" });

// Card 1: Cash Flow Chart (3m | 6m | 12m)
const chartCard = cards.createDiv({ cls: "wh-card wh-card--chart" });
W.mountCashFlowChart({
  container: chartCard,
  prefix: "wh",
  currency: S.currency,
  months12: S.months12,
  curMonth: S.curMonth,
  windows: ["3m", "6m", "12m"],
  defaultWin: "6m",
  stateKey: "__lifeosWalletHubChartWindow",
  headClass: "wh-card-head",
  headingClass: "wh-card-title",
  bodyClass: "wh-card-body wh-chart-body"
});

// Card 2: Recurring Bills
const billsCard = cards.createDiv({ cls: "wh-card wh-card--bills" });
const billsHead = billsCard.createDiv({ cls: "wh-card-head" });
billsHead.createSpan({ cls: "wh-card-title", text: "Recurring Bills" });
if (S.billRows.length) {
  const counts = billsHead.createDiv({ cls: "wh-counts" });
  counts.createSpan({ cls: `wh-count-pill${S.paidCount < S.billRows.length ? " is-open" : ""}`, text: `${S.paidCount}/${S.billRows.length} paid` });
  counts.createSpan({ cls: "wh-count-pill", text: `${fmt(S.paidTotal)} / ${fmt(S.totalBills)}` });
}
const billsBody = billsCard.createDiv({ cls: "wh-card-body" });
if (!S.billRows.length) {
  billsBody.createDiv({ cls: "wh-empty", text: "No recurring bills configured" });
} else {
  const track = billsBody.createDiv({ cls: "wh-prog-track" });
  const ratio = S.totalBills > 0 ? Math.min(1, S.paidTotal / S.totalBills) : 0;
  track.createDiv({ cls: "wh-prog-fill" }).style.transform = `scaleX(${ratio.toFixed(4)})`;
  const billsList = billsBody.createDiv({ cls: "wh-list wh-bills-list" });
  for (const b of S.billRows) {
    const row = billsList.createDiv({ cls: `wh-bill-row${b.isPaid ? " is-paid" : ""}` });
    row.createSpan({ cls: "wh-day-tag", text: W.pad2(b.day) });
    row.createSpan({ cls: "wh-row-name", text: b.name });
    row.createSpan({ cls: "wh-row-amt", text: fmt(b.billAmt) });
    if (b.isPaid) row.createSpan({ cls: "wh-paid-badge", text: "Paid" });
    else {
      const payBtn = row.createEl("button", { cls: "wh-pay-btn", text: "Pay", attr: { type: "button" } });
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
}

// Card 3: Grouped Full Ledger
const ledCard = cards.createDiv({ cls: "wh-card wh-card--ledger" });
const ledHead = ledCard.createDiv({ cls: "wh-card-head" });
ledHead.createSpan({ cls: "wh-card-title", text: "Ledger" });
if (S.ledger.length) {
  ledHead.createDiv({ cls: "wh-counts" }).createSpan({ cls: "wh-count-pill", text: `${S.ledger.length} ${S.ledger.length === 1 ? "entry" : "entries"}` });
}
const ledBody = ledCard.createDiv({ cls: "wh-card-body" });
if (!S.monthGroups.length) {
  ledBody.createDiv({ cls: "wh-empty", text: "No transactions yet" });
} else {
  const ledList = ledBody.createDiv({ cls: "wh-ledger-list" });
  for (const g of S.monthGroups) {
    const grp = ledList.createDiv({ cls: "wh-month-group" });
    const mHead = grp.createDiv({ cls: "wh-month-head" });
    mHead.createSpan({ cls: "wh-month-key", text: g.key });
    const sums = mHead.createDiv({ cls: "wh-month-sums" });
    sums.createSpan({ cls: "wh-val--inc", text: `In ${fmt(g.inc, true)}` });
    sums.createSpan({ cls: "wh-val--exp", text: `Out ${g.exp > 0 ? fmt(-g.exp) : fmt(0)}` });
    sums.createSpan({ cls: "wh-month-sep", text: "·" });
    sums.createSpan({ cls: g.net > 0 ? "wh-val--inc" : g.net < 0 ? "wh-val--exp" : "", text: `Net ${fmt(g.net, true)}` });
    const gList = grp.createDiv({ cls: "wh-list" });
    for (const tx of g.entries) {
      const row = gList.createDiv({ cls: "wh-tx-row" });
      row.createSpan({ cls: "wh-tx-date", text: tx.date });
      row.createSpan({ cls: "wh-row-name", text: tx.comment });
      row.createSpan({ cls: `wh-row-amt ${tx.amount >= 0 ? "wh-val--inc" : "wh-val--exp"}`, text: fmt(tx.amount, true) });
      const delBtn = row.createEl("button", { cls: "wh-del-btn", text: "×", attr: { type: "button", "aria-label": "Delete transaction", "data-tooltip-position": "top" } });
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
  }
}
