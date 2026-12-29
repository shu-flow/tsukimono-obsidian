const isHoverPopover = Boolean(dv.container.closest(".popover.hover-popover"));
if (!isHoverPopover && window.__lifeosHeaderTimer) {
  clearTimeout(window.__lifeosHeaderTimer);
  window.__lifeosHeaderTimer = null;
}
if (!isHoverPopover && window.__lifeosVisibilityHandler) {
  document.removeEventListener("visibilitychange", window.__lifeosVisibilityHandler);
  window.__lifeosVisibilityHandler = null;
}

dv.container.textContent = "";
const bar = dv.container.createDiv({ cls: "bento-topbar" });
const greetingGroup = bar.createDiv({ cls: "bento-greeting-group" });
const actions = bar.createDiv({ cls: "bento-actions" });

const EN_WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];
const EN_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];

const greetingEl = greetingGroup.createDiv({ cls: "bento-greeting" });
greetingGroup.createSpan({ cls: "bento-header-divider", attr: { "aria-hidden": "true" } });
const metaInline = greetingGroup.createDiv({ cls: "bento-meta-inline" });
const dateEl = metaInline.createSpan({ cls: "bento-date" });

const updateGreetingAndDate = () => {
  const now = new Date();
  const hr = now.getHours();
  const greeting =
    hr < 6 ? "Good Night" :
    hr < 12 ? "Good Morning" :
    hr < 18 ? "Good Afternoon" :
    "Good Evening";
  const dateStr = `${EN_WEEKDAYS[now.getDay()]} · ${now.getDate()} ${EN_MONTHS[now.getMonth()]}`;
  greetingEl.textContent = greeting;
  dateEl.textContent = dateStr;
};

const getCurrentLocalIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
let lastRenderedDayKey = getCurrentLocalIso();

const triggerDataviewViewsRefresh = () => {
  try {
    app.commands.executeCommandById("dataview:dataview-force-refresh-views");
  } catch {}
};

const scheduleNextHeaderBoundary = () => {
  if (isHoverPopover) return;
  if (window.__lifeosHeaderTimer) {
    clearTimeout(window.__lifeosHeaderTimer);
    window.__lifeosHeaderTimer = null;
  }
  const now = new Date();
  const nextHour = (Math.floor(now.getHours() / 6) + 1) * 6;
  const nextBoundary = new Date(now);
  nextBoundary.setHours(nextHour, 0, 1, 0);
  const delayMs = Math.max(1000, nextBoundary.getTime() - now.getTime());
  window.__lifeosHeaderTimer = setTimeout(() => {
    if (!bar.isConnected) {
      window.__lifeosHeaderTimer = null;
      return;
    }
    const curDayKey = getCurrentLocalIso();
    const dayChanged = curDayKey !== lastRenderedDayKey;
    lastRenderedDayKey = curDayKey;
    updateGreetingAndDate();
    scheduleNextHeaderBoundary();
    if (dayChanged) {
      window.__lifeosRhythmCache = null;
      window.__lifeosRhythm?.invalidate?.();
      triggerDataviewViewsRefresh();
    }
  }, delayMs);
};

if (!isHoverPopover) {
  const onVisibilityChange = () => {
    if (!bar.isConnected) {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (window.__lifeosVisibilityHandler === onVisibilityChange) {
        window.__lifeosVisibilityHandler = null;
      }
      return;
    }
    if (document.hidden) return;
    const curDayKey = getCurrentLocalIso();
    if (curDayKey !== lastRenderedDayKey) {
      lastRenderedDayKey = curDayKey;
      updateGreetingAndDate();
      scheduleNextHeaderBoundary();
      window.__lifeosRhythmCache = null;
      window.__lifeosRhythm?.invalidate?.();
      triggerDataviewViewsRefresh();
    }
  };
  window.__lifeosVisibilityHandler = onVisibilityChange;
  document.addEventListener("visibilitychange", onVisibilityChange);
}

updateGreetingAndDate();
scheduleNextHeaderBoundary();

const refreshDataview = () => {
  try {
    const cmds =
      typeof app.commands.listCommands === "function"
        ? app.commands.listCommands()
        : Object.values(app.commands.commands || {});
    const rebuildCmd = cmds.find((c) => {
      const id = String(c?.id || "").toLowerCase();
      return id.startsWith("dataview:") && id.includes("rebuild");
    });
    if (rebuildCmd) {
      app.commands.executeCommandById(rebuildCmd.id);
    }
    app.commands.executeCommandById("dataview:dataview-force-refresh-views");
  } catch (err) {
    console.error("LifeOS Dataview refresh error:", err);
    new Notice(`Dataview refresh error: ${err?.message || err}`, 3500);
  }
};

const openModalSafe = (method, opts) => {
  const svc = window.__lifeosModals;
  if (svc && typeof svc[method] === "function") {
    svc[method](opts);
  } else {
    new Notice("Modal service is not initialized yet.", 3000);
  }
};

const addActionBtn = (label, cls, onClick, attrs = {}) => {
  const btn = actions.createEl("button", {
    cls,
    text: label,
    attr: { type: "button", ...attrs }
  });
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    onClick(btn);
  });
  return btn;
};

addActionBtn(
  "+ Task",
  "bento-btn bento-btn--primary",
  (btn) =>
    openModalSafe("openTask", {
      defaultDest: "__today__",
      defaultArea: "",
      invoker: btn
    }),
  { "aria-label": "New task", "data-tooltip-position": "bottom" }
);
actions.createSpan({ cls: "bento-header-divider", attr: { "aria-hidden": "true" } });
const refreshBtn = addActionBtn(
  "",
  "bento-btn bento-btn--secondary bento-btn--icon",
  () => {
    updateGreetingAndDate();
    scheduleNextHeaderBoundary();
    window.__lifeosRhythmCache = null;
    window.__lifeosRhythm?.invalidate?.();
    refreshDataview();
  },
  { "aria-label": "Refresh data", "data-tooltip-position": "bottom" }
);
const refreshSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
refreshSvg.setAttribute("width", "14");
refreshSvg.setAttribute("height", "14");
refreshSvg.setAttribute("viewBox", "0 0 24 24");
refreshSvg.setAttribute("fill", "none");
refreshSvg.setAttribute("stroke", "currentColor");
refreshSvg.setAttribute("stroke-width", "1.9");
refreshSvg.setAttribute("stroke-linecap", "round");
refreshSvg.setAttribute("stroke-linejoin", "round");
refreshSvg.setAttribute("aria-hidden", "true");
for (const d of [
  "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8",
  "M21 3v5h-5",
  "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16",
  "M8 16H3v5"
]) {
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", d);
  refreshSvg.appendChild(p);
}
refreshBtn.appendChild(refreshSvg);
