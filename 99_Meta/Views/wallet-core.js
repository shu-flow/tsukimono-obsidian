((root) => {
  const WALLET_PATH = "03_Wallet/Wallet.md";
  const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const CURRENCY_META = {
    USD: { symbol: "$", prefix: true, sep: "," },
    EUR: { symbol: "€", prefix: true, sep: "," },
    GBP: { symbol: "£", prefix: true, sep: "," },
    RUB: { symbol: " ₽", prefix: false, sep: " " }
  };

  const pad2 = (n) => String(n).padStart(2, "0");
  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const getCurrencyMeta = (code) => {
    const c = String(code || "USD").trim().toUpperCase();
    return CURRENCY_META[c] || { symbol: ` ${c}`, prefix: false, sep: "," };
  };

  const fmtNum = (n, sep = ",") => {
    const abs = Math.abs(round2(n));
    const [i, d] = abs.toFixed(Number.isInteger(abs) ? 0 : 2).split(".");
    return i.replace(/\B(?=(\d{3})+(?!\d))/g, sep) + (d ? `.${d}` : "");
  };

  const fmtMoney = (n, currency = "USD", signed = false) => {
    const v = round2(n);
    const meta = getCurrencyMeta(currency);
    const sign = v < 0 ? "-" : signed && v > 0 ? "+" : "";
    const num = fmtNum(v, meta.sep);
    return meta.prefix ? `${sign}${meta.symbol}${num}` : `${sign}${num}${meta.symbol}`;
  };

  const fmtCompact = (n) =>
    n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k` : String(Math.round(n));

  const fmtAxis = (n, currency = "USD") => {
    const meta = getCurrencyMeta(currency);
    const compact = fmtCompact(Math.abs(Number(n) || 0));
    return meta.prefix ? `${meta.symbol}${compact}` : `${compact}${meta.symbol}`;
  };

  const svgEl = (tag, attrs = {}, parent = null) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    if (parent) parent.appendChild(el);
    return el;
  };

  const refreshView = (app) => {
    if (typeof window !== "undefined" && typeof window.__lifeos?.ops?.refreshDataviewSoft === "function") {
      return window.__lifeos.ops.refreshDataviewSoft(120);
    }
    setTimeout(() => {
      try { app?.commands?.executeCommandById("dataview:dataview-force-refresh-views"); } catch {}
    }, 120);
  };

  const computeNiceCeiling = (peak) => {
    const p = Number(peak) || 0;
    if (p <= 0) return 0;
    const target = Math.max(10, p * 1.16);
    const exp = Math.floor(Math.log10(target));
    const mag = 10 ** exp;
    const norm = target / mag;
    const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    return Math.round(step * mag);
  };

  const computeAvgExpRef = (winMonths) => {
    const active = (Array.isArray(winMonths) ? winMonths : []).filter((m) => m && m.exp > 0);
    if (active.length < 2) return null;
    return round2(active.reduce((acc, m) => acc + m.exp, 0) / active.length);
  };

  const formatLedgerComment = (note, opts = {}) => {
    const { mode = "exp" } = opts;
    const clean = String(note ?? "").trim().replace(/\|/g, "/");
    return clean || (mode === "inc" ? "Income" : "Expense");
  };

  const findFmEnd = (lines) => {
    if (lines[0] !== "---") return -1;
    for (let i = 1; i < lines.length; i++) {
      if (lines[i] === "---" || lines[i] === "...") return i;
    }
    return -1;
  };

  const getSectionLines = (rawText, heading) => {
    const lines = String(rawText ?? "").split(/\r?\n/);
    const fmEnd = findFmEnd(lines);
    const re = new RegExp(`^##\\s+${heading}\\s*$`, "i");
    const start = lines.findIndex((l, i) => i > fmEnd && re.test(l));
    if (start === -1) return [];
    const out = [];
    for (let i = start + 1; i < lines.length && !/^#{1,2}\s/.test(lines[i]); i++) out.push(lines[i]);
    return out;
  };

  const groupLedgerByMonth = (ledger) => {
    const map = new Map();
    for (const e of ledger || []) {
      let g = map.get(e.month);
      if (!g) {
        g = { key: e.month, inc: 0, exp: 0, net: 0, entries: [] };
        map.set(e.month, g);
      }
      if (e.amount > 0) g.inc = round2(g.inc + e.amount);
      else if (e.amount < 0) g.exp = round2(g.exp + Math.abs(e.amount));
      g.entries.push(e);
    }
    const groups = [...map.values()].sort((a, b) => b.key.localeCompare(a.key));
    for (const g of groups) {
      g.net = round2(g.inc - g.exp);
      g.entries.sort((a, b) => b.date.localeCompare(a.date) || b.idx - a.idx);
    }
    return groups;
  };

  const parseWalletContent = (rawText, cFm = {}, now = new Date()) => {
    const text = String(rawText ?? "");
    const todayIso = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    const curMonth = todayIso.slice(0, 7);
    const curMonthLabel = MONTHS_SHORT[now.getMonth()];

    const fmMatch = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    const rawFm = {};
    if (fmMatch) {
      for (const line of fmMatch[1].split(/\r?\n/)) {
        const kv = line.match(/^([A-Za-z0-9_]+):(?:\s+(.*))?$/);
        if (kv) rawFm[kv[1]] = String(kv[2] ?? "").trim().replace(/^["']|["']$/g, "");
      }
    }
    const fm = cFm || {};
    const rawCur = String(rawFm.currency ?? fm.currency ?? "USD").trim().toUpperCase();
    const currency = /^[A-Z]{3}$/.test(rawCur) ? rawCur : "USD";
    const openingBalance = Number(rawFm.opening_balance ?? fm.opening_balance) || 0;

    const recurring = [];
    getSectionLines(text, "Recurring").forEach((line, idx) => {
      const m4 = line.match(/^\s*-\s+([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([+-]?\d+(?:[.,]\d+)?)\s*\|\s*(\d{1,2})\s*$/);
      const m5 = !m4 && line.match(/^\s*-\s+([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([+-]?\d+(?:[.,]\d+)?)\s*\|\s*([A-Za-z]{3})\s*\|\s*(\d{1,2})\s*$/);
      const m = m4 || m5;
      const amount = m ? Math.abs(parseFloat(m[3].replace(",", "."))) : NaN;
      if (!m || !Number.isFinite(amount) || amount <= 0) return;
      const day = Math.min(31, Math.max(1, Number(m4 ? m4[4] : m5[5]) || 1));
      recurring.push({
        id: m[1].trim(),
        name: m[2].trim(),
        amount: round2(amount),
        day,
        idx
      });
    });
    recurring.sort((a, b) => a.day - b.day || a.idx - b.idx);

    const ledger = [];
    const occMap = new Map();
    getSectionLines(text, "Ledger").forEach((rawLine, idx) => {
      const m = rawLine.match(/^\s*-\s+(\d{4}-\d{2}-\d{2})\s*\|\s*([+-]?\d+(?:[.,]\d+)?)\s*\|\s*(.*?)\s*$/);
      const amount = m ? round2(parseFloat(m[2].replace(",", "."))) : NaN;
      if (!m || !Number.isFinite(amount)) return;
      const occIdx = occMap.get(rawLine) || 0;
      occMap.set(rawLine, occIdx + 1);
      const billMatch = m[3].match(/\[bill:([^\]]+)\]/i);
      const comment = m[3].replace(/\s*\[bill:[^\]]+\]\s*/gi, " ").trim() || (amount >= 0 ? "Income" : "Expense");
      ledger.push({
        date: m[1],
        month: m[1].slice(0, 7),
        amount,
        comment,
        billId: billMatch ? billMatch[1].trim() : "",
        rawLine,
        occIdx,
        idx
      });
    });

    const months12 = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1, 12, 0, 0, 0);
      return {
        key: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`,
        label: MONTHS_SHORT[d.getMonth()],
        fullLabel: `${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`,
        inc: 0,
        exp: 0
      };
    });
    const monthMap = new Map(months12.map((m) => [m.key, m]));

    let monthInc = 0, monthExp = 0;
    const paidBills = new Map();
    for (const e of ledger) {
      if (e.month === curMonth) {
        if (e.amount > 0) monthInc = round2(monthInc + e.amount);
        else if (e.amount < 0) monthExp = round2(monthExp + Math.abs(e.amount));
        if (e.billId && e.amount < 0) {
          const billKey = e.billId.toLowerCase();
          paidBills.set(billKey, round2((paidBills.get(billKey) || 0) + Math.abs(e.amount)));
        }
      }
      const b = monthMap.get(e.month);
      if (b) {
        if (e.amount > 0) b.inc = round2(b.inc + e.amount);
        else if (e.amount < 0) b.exp = round2(b.exp + Math.abs(e.amount));
      }
    }

    const balance = round2(openingBalance + ledger.reduce((acc, e) => acc + e.amount, 0));
    const monthNet = round2(monthInc - monthExp);

    let totalBills = 0, paidTotal = 0, paidCount = 0;
    const billRows = recurring.map((b) => {
      const isPaid = paidBills.has(b.id.toLowerCase());
      const billAmt = isPaid ? paidBills.get(b.id.toLowerCase()) : b.amount;
      totalBills = round2(totalBills + billAmt);
      if (isPaid) { paidTotal = round2(paidTotal + billAmt); paidCount++; }
      return { ...b, isPaid, billAmt };
    });
    const unpaidCount = billRows.length - paidCount;
    const unpaidTotal = round2(Math.max(0, totalBills - paidTotal));
    const freeBalance = round2(balance - unpaidTotal);
    const monthGroups = groupLedgerByMonth(ledger);

    return {
      todayIso,
      curMonth,
      curMonthLabel,
      currency,
      openingBalance,
      recurring,
      ledger,
      balance,
      monthInc,
      monthExp,
      monthNet,
      paidBills,
      billRows,
      totalBills,
      paidTotal,
      paidCount,
      unpaidCount,
      unpaidTotal,
      freeBalance,
      months12,
      monthGroups
    };
  };

  const appendLedgerToContent = (content, entryLine) => {
    const eol = content.includes("\r\n") ? "\r\n" : "\n";
    const lines = content.split(/\r?\n/);
    const fmEnd = findFmEnd(lines);
    const hIdx = lines.findIndex((l, i) => i > fmEnd && /^##\s+Ledger\s*$/i.test(l));
    if (hIdx === -1) return `${content.replace(/(?:\r?\n)+$/, "")}${eol}${eol}## Ledger${eol}${entryLine}${eol}`;
    let insertIdx = lines.findIndex((l, i) => i > hIdx && /^#{1,2}\s/.test(l));
    if (insertIdx === -1) insertIdx = lines.length;
    while (insertIdx > hIdx + 1 && lines[insertIdx - 1].trim() === "") insertIdx--;
    lines.splice(insertIdx, 0, entryLine);
    return lines.join(eol);
  };

  const appendLedger = (app, walletFile, entryLine) =>
    app.vault.process(walletFile, (content) => appendLedgerToContent(content, entryLine));

  const removeLedgerLineFromContent = (content, rawLine, occIdx = 0) => {
    const eol = content.includes("\r\n") ? "\r\n" : "\n";
    const lines = content.split(/\r?\n/);
    const fmEnd = findFmEnd(lines);
    const hIdx = lines.findIndex((l, i) => i > fmEnd && /^##\s+Ledger\s*$/i.test(l));
    if (hIdx === -1) return { content, removed: false };
    let endIdx = lines.findIndex((l, i) => i > hIdx && /^#{1,2}\s/.test(l));
    if (endIdx === -1) endIdx = lines.length;
    let seen = 0;
    for (let i = hIdx + 1; i < endIdx; i++) {
      if (lines[i] !== rawLine) continue;
      if (seen === occIdx) {
        lines.splice(i, 1);
        return { content: lines.join(eol), removed: true };
      }
      seen++;
    }
    return { content, removed: false };
  };

  const deleteLedgerLine = async (app, walletFile, rawLine, occIdx = 0) => {
    let removed = false;
    await app.vault.process(walletFile, (content) => {
      const res = removeLedgerLineFromContent(content, rawLine, occIdx);
      removed = res.removed;
      return res.content;
    });
    return removed;
  };

  const mountCashFlowChart = ({
    container,
    prefix = "wl",
    currency = "USD",
    months12 = [],
    curMonth = "",
    windows = ["3m", "6m"],
    defaultWin = "3m",
    stateKey = "__lifeosWalletChartWindow",
    heading = "Cash Flow",
    headClass = null,
    headingClass = null,
    bodyClass = null
  }) => {
    const chartHead = container.createDiv({ cls: headClass || `${prefix}-chart-head` });
    chartHead.createSpan({ cls: headingClass || `${prefix}-section-title`, text: heading });
    const chartCtrl = chartHead.createDiv({ cls: `${prefix}-chart-controls` });
    const legend = chartCtrl.createDiv({ cls: `${prefix}-legend` });
    legend.createSpan({ cls: `${prefix}-legend-item is-inc`, text: "Income" });
    legend.createSpan({ cls: `${prefix}-legend-item is-exp`, text: "Expense" });
    const winWrap = chartCtrl.createDiv({ cls: `${prefix}-win-switch`, attr: { role: "group", "aria-label": "Cash flow window" } });
    const winBtns = new Map();
    for (const w of windows) {
      winBtns.set(w, winWrap.createEl("button", { cls: `${prefix}-win-btn`, text: w, attr: { type: "button" } }));
    }

    const stage = bodyClass ? container.createDiv({ cls: bodyClass }) : container.createDiv({ cls: `${prefix}-chart-stage` });
    const svg = svgEl("svg", { class: `${prefix}-chart-svg`, "aria-hidden": "true" }, stage);
    const defs = svgEl("defs", {}, svg);
    const addVGrad = (id, stops) => {
      const g = svgEl("linearGradient", { id, x1: "0%", y1: "0%", x2: "0%", y2: "100%" }, defs);
      for (const [offset, color, opacity] of stops) {
        svgEl("stop", { offset, "stop-color": color, "stop-opacity": opacity }, g);
      }
    };
    const gradUid = Math.random().toString(36).slice(2, 8);
    const gradIncId = `${prefix}-grad-inc-${gradUid}`;
    const gradExpId = `${prefix}-grad-exp-${gradUid}`;
    const gradSlotId = `${prefix}-grad-slot-${gradUid}`;
    const gradSlotCurId = `${prefix}-grad-slot-cur-${gradUid}`;
    addVGrad(gradIncId, [["0%", "var(--wl-inc, #7dcfff)", "0.95"], ["100%", "var(--wl-inc-deep, #3d59a1)", "0.62"]]);
    addVGrad(gradExpId, [["0%", "var(--wl-exp, #f7768e)", "0.95"], ["100%", "var(--wl-exp-deep, #c53b53)", "0.62"]]);
    addVGrad(gradSlotId, [["0%", "#a9b1d6", "0.032"], ["100%", "#a9b1d6", "0.006"]]);
    addVGrad(gradSlotCurId, [["0%", "#7dcfff", "0.075"], ["100%", "#7dcfff", "0.012"]]);

    const chartLayer = svgEl("g", { class: `${prefix}-chart-layer` }, svg);
    const chartTip = container.createDiv({ cls: `${prefix}-chart-tip` });
    chartTip.hidden = true;

    const winObj = typeof window !== "undefined" ? window : null;
    const saved = winObj ? winObj[stateKey] : null;
    let activeWin = windows.includes(saved) ? saved : windows.includes(defaultWin) ? defaultWin : windows[0];
    let lastW = 0, lastH = 0;

    const renderChart = (nextWin = activeWin) => {
      activeWin = windows.includes(nextWin) ? nextWin : windows[0];
      if (winObj) winObj[stateKey] = activeWin;
      for (const [w, btn] of winBtns.entries()) {
        const isAct = w === activeWin;
        btn.classList.toggle("is-active", isAct);
        btn.setAttribute("aria-pressed", String(isAct));
      }
      chartTip.hidden = true;
      chartLayer.textContent = "";

      const rect = stage.getBoundingClientRect();
      const W = Math.max(260, Math.round(rect.width || 640));
      const H = Math.max(120, Math.round(rect.height || 168));
      lastW = W;
      lastH = H;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);

      const n = parseInt(activeWin, 10) || 3;
      const winMonths = months12.slice(-n);
      const peak = Math.max(0, ...winMonths.map((m) => Math.max(m.inc, m.exp)));

      const topY = 12;
      const baseY = H - 24;
      const maxH = Math.max(48, baseY - topY);

      if (peak <= 0) {
        const plotL = 12, plotR = W - 12;
        svgEl("line", { class: `${prefix}-base-line`, x1: plotL, x2: plotR, y1: baseY + 0.5, y2: baseY + 0.5 }, chartLayer);
        const colW = (plotR - plotL) / Math.max(1, winMonths.length);
        winMonths.forEach((m, i) => {
          const cx = plotL + colW * i + colW / 2;
          const isCurrent = m.key === curMonth;
          svgEl("line", {
            class: `${prefix}-grid-line`,
            x1: cx.toFixed(1),
            x2: cx.toFixed(1),
            y1: baseY - 3,
            y2: baseY + 1
          }, chartLayer);
          svgEl("text", {
            class: isCurrent ? `${prefix}-month-lbl is-current` : `${prefix}-month-lbl`,
            x: cx.toFixed(1),
            y: H - 6,
            "text-anchor": "middle"
          }, chartLayer).textContent = m.label;
        });
        svgEl("text", {
          class: `${prefix}-chart-empty-lbl`,
          x: (W / 2).toFixed(1),
          y: Math.round(topY + maxH * 0.48),
          "text-anchor": "middle"
        }, chartLayer).textContent = "No cash flow recorded yet";
        return;
      }

      const maxVal = computeNiceCeiling(peak);
      const avgExp = computeAvgExpRef(winMonths);
      const plotL = 46, plotR = W - 10;
      const midY = Math.round(topY + maxH / 2) + 0.5;

      svgEl("line", { class: `${prefix}-grid-line`, x1: plotL, x2: plotR, y1: topY + 0.5, y2: topY + 0.5 }, chartLayer);
      svgEl("line", { class: `${prefix}-grid-line`, x1: plotL, x2: plotR, y1: midY, y2: midY }, chartLayer);
      svgEl("line", { class: `${prefix}-base-line`, x1: plotL, x2: plotR, y1: baseY + 0.5, y2: baseY + 0.5 }, chartLayer);
      svgEl("text", { class: `${prefix}-axis-lbl`, x: plotL - 8, y: topY + 4, "text-anchor": "end" }, chartLayer).textContent = fmtAxis(maxVal, currency);
      svgEl("text", { class: `${prefix}-axis-lbl`, x: plotL - 8, y: midY + 3, "text-anchor": "end" }, chartLayer).textContent = fmtAxis(maxVal / 2, currency);

      const colW = (plotR - plotL) / Math.max(1, winMonths.length);
      const maxBarW = n <= 3 ? 34 : n <= 6 ? 22 : 12;
      const pairGap = n <= 3 ? 8 : n <= 6 ? 6 : 3;
      const maxFitW = Math.floor((colW - pairGap - 2) / 2);
      const barW = Math.max(3, Math.min(maxBarW, maxFitW, Math.floor(colW * 0.28)));
      const slotPad = Math.max(2, Math.min(12, Math.floor(colW * 0.1)));

      winMonths.forEach((m, i) => {
        const colX = plotL + colW * i;
        const cx = colX + colW / 2;
        const isCurrent = m.key === curMonth;
        const net = round2(m.inc - m.exp);
        const tip = `${m.fullLabel} · In ${fmtMoney(m.inc, currency, true)} · Out ${m.exp > 0 ? fmtMoney(-m.exp, currency) : fmtMoney(0, currency)} · Net ${fmtMoney(net, currency, true)}`;
        const colG = svgEl("g", { class: `${prefix}-col` }, chartLayer);
        const slot = svgEl("rect", {
          class: isCurrent ? `${prefix}-slot is-current` : `${prefix}-slot`,
          x: (colX + slotPad).toFixed(1),
          y: topY,
          width: Math.max(8, colW - slotPad * 2).toFixed(1),
          height: maxH,
          rx: 6,
          fill: `url(#${isCurrent ? gradSlotCurId : gradSlotId})`
        }, colG);
        slot.dataset.tip = tip;

        const drawBar = (val, x, gradId) => {
          const h = val > 0 ? Math.max(4, Math.round((val / maxVal) * maxH)) : 2;
          const y = baseY - h;
          const rectEl = svgEl("rect", {
            class: val > 0 ? `${prefix}-bar` : `${prefix}-bar-stub`,
            x: x.toFixed(1),
            y: y.toFixed(1),
            width: barW,
            height: h,
            rx: val > 0 ? 3 : 1,
            fill: val > 0 ? `url(#${gradId})` : "rgba(169, 177, 214, 0.18)"
          }, colG);
          rectEl.dataset.tip = tip;
          if (val > 0 && h >= 6) {
            svgEl("line", {
              class: `${prefix}-bar-glint`,
              x1: (x + 2).toFixed(1),
              x2: (x + barW - 2).toFixed(1),
              y1: (y + 0.75).toFixed(1),
              y2: (y + 0.75).toFixed(1)
            }, colG);
          }
        };
        drawBar(m.inc, cx - barW - pairGap / 2, gradIncId);
        drawBar(m.exp, cx + pairGap / 2, gradExpId);
        svgEl("text", {
          class: isCurrent ? `${prefix}-month-lbl is-current` : `${prefix}-month-lbl`,
          x: cx.toFixed(1),
          y: H - 6,
          "text-anchor": "middle"
        }, colG).textContent = m.label;
      });

      if (avgExp !== null) {
        const rawAvgY = Math.max(topY + 1, Math.min(baseY - 2, baseY - (avgExp / maxVal) * maxH));
        const avgY = Math.round(rawAvgY) + 0.5;
        svgEl("line", { class: `${prefix}-avg-line`, x1: plotL, x2: plotR, y1: avgY, y2: avgY }, chartLayer);
        svgEl("text", {
          class: `${prefix}-avg-lbl`,
          x: plotR,
          y: Math.max(topY + 10, avgY - 4),
          "text-anchor": "end"
        }, chartLayer).textContent = `avg out ${fmtAxis(avgExp, currency)}`;
      }
    };

    for (const [w, btn] of winBtns.entries()) {
      btn.addEventListener("click", () => renderChart(w));
    }
    renderChart(activeWin);

    if (typeof ResizeObserver === "function") {
      if (winObj) {
        winObj.__lifeosWalletObservers = winObj.__lifeosWalletObservers || {};
        try { winObj.__lifeosWalletObservers[prefix]?.disconnect(); } catch {}
      }
      const ro = new ResizeObserver(() => {
        if (!stage.isConnected) { ro.disconnect(); return; }
        const r = stage.getBoundingClientRect();
        const w = Math.round(r.width), h = Math.round(r.height);
        if (w > 40 && h > 40 && (Math.abs(w - lastW) > 1 || Math.abs(h - lastH) > 1)) {
          renderChart(activeWin);
        }
      });
      ro.observe(stage);
      if (winObj) winObj.__lifeosWalletObservers[prefix] = ro;
    }

    svg.addEventListener("pointermove", (e) => {
      const tip = e.target?.closest?.("[data-tip]")?.dataset?.tip;
      if (!tip) { chartTip.hidden = true; return; }
      chartTip.textContent = tip;
      chartTip.hidden = false;
      const box = container.getBoundingClientRect();
      const halfW = (chartTip.offsetWidth || 120) / 2;
      chartTip.style.left = `${Math.max(halfW + 6, Math.min(box.width - halfW - 6, e.clientX - box.left)).toFixed(1)}px`;
      chartTip.style.top = `${Math.max(28, e.clientY - box.top - 10).toFixed(1)}px`;
    });
    svg.addEventListener("pointerleave", () => { chartTip.hidden = true; });
    return { renderChart };
  };

  const api = {
    WALLET_PATH,
    MONTHS_SHORT,
    pad2,
    round2,
    getCurrencyMeta,
    fmtNum,
    fmtMoney,
    fmtCompact,
    fmtAxis,
    svgEl,
    refreshView,
    computeNiceCeiling,
    computeAvgExpRef,
    formatLedgerComment,
    groupLedgerByMonth,
    parseWalletContent,
    appendLedgerToContent,
    appendLedger,
    removeLedgerLineFromContent,
    deleteLedgerLine,
    mountCashFlowChart
  };
  if (typeof module === "object" && module && module.exports) module.exports = api;
  else if (root) root.__lifeosWalletCore = api;
  return api;
})(typeof globalThis !== "undefined" ? globalThis : this);
