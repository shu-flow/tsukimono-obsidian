const getRuntime = () => window.__lifeos || null;

const cur = dv.current();
if (!cur || !cur.file) {
  return;
}

const isHoverPopover = Boolean(dv.container.closest(".popover.hover-popover"));
dv.container.textContent = "";
if (isHoverPopover) {
  return;
}

const fileSlug = String(cur.file.name || "").trim();
const slug = fileSlug.toLowerCase();
const DAILY_BASENAME_RE = /^(\d{4}-\d{2}-\d{2})$/;
const PRIO_RE = /^\[P([1-4])\](?=\s+)(?!\()/i;
const DONE_DATE_RE = /✅\s*(\d{4}-\d{2}-\d{2})/;
const SPHERE_TAG_RE = new RegExp(`(?:^|\\s)#${slug}(?=$|[\\s/.,;:!?\\)\\]])`, "i");

const PRIO_META = {
  1: { code: "P1", key: "max" },
  2: { code: "P2", key: "high" },
  3: { code: "P3", key: "medium" },
  4: { code: "P4", key: "low" }
};

const getShiftedIso = (offsetDays = 0) => {
  const fn = getRuntime()?.utils?.getShiftedIso;
  if (typeof fn === "function") return fn(offsetDays);
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  const yyyy = String(d.getFullYear());
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

const formatShortDate = (iso) => {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}.${m[2]}` : String(iso || "");
};

const toIsoDate = (val) => {
  if (!val) return "";
  if (typeof val === "string") {
    const s = val.trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
  }
  if (typeof val.toFormat === "function" && val.isValid !== false) {
    const f = String(val.toFormat("yyyy-MM-dd") || "").trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : "";
  }
  if (typeof val.toISODate === "function" && val.isValid !== false) {
    const f = String(val.toISODate() || "").trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : "";
  }
  const s = String(val).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
};

const resolveMultiStepSphere = (areaVal, cssClasses) => {
  const rt = getRuntime();
  const resolveSphere = rt?.utils?.resolveSphere || rt?.schema?.resolveSphere;
  if (typeof resolveSphere === "function") {
    return resolveSphere(areaVal, cssClasses) || "";
  }
  const raw =
    typeof areaVal === "object" && areaVal !== null && typeof areaVal.path === "string"
      ? areaVal.path
      : String(areaVal || "");
  const m = raw.match(/01_Areas\/([A-Za-z]+)/i);
  return m ? m[1].toLowerCase() : "";
};

const parseMultiStepPrio = (rawPrio) => {
  const norm = String(rawPrio || "").trim().toLowerCase();
  if (norm === "max" || norm === "critical" || norm === "p1") return { rank: 1, code: "P1", key: "max" };
  if (norm === "high" || norm === "p2") return { rank: 2, code: "P2", key: "high" };
  if (norm === "medium" || norm === "p3") return { rank: 3, code: "P3", key: "medium" };
  if (norm === "low" || norm === "p4") return { rank: 4, code: "P4", key: "low" };
  return { rank: 9, code: "", key: "" };
};

const collectSphereMultiStep = () => {
  const activeMultiStep = [];
  const doneMultiStep = [];
  const msPages = dv.pages('"02_Tasks"');
  for (const page of msPages) {
    if (!page || page.type !== "task") continue;
    const msSphere = resolveMultiStepSphere(page.area, page.cssclasses);
    if (msSphere !== slug) continue;
    const statusNorm = String(page.status || "").trim().toLowerCase();
    if (statusNorm !== "active" && statusNorm !== "paused" && statusNorm !== "done") continue;
    const filePath = String(page.file?.path || "");
    const title = String(page.title || page.file?.name || "").trim();
    const prio = parseMultiStepPrio(page.priority);
    const tasksDone = Number(page.tasks_done) || 0;
    const tasksTotal = Number(page.tasks_total) || 0;
    const completedIso = toIsoDate(page.completed);
    const entry = {
      filePath,
      title,
      status: statusNorm,
      prioRank: prio.rank,
      prioCode: prio.code,
      prioKey: prio.key,
      tasksDone,
      tasksTotal,
      completedIso
    };
    if (statusNorm === "done") {
      doneMultiStep.push(entry);
    } else {
      activeMultiStep.push(entry);
    }
  }
  activeMultiStep.sort(
    (a, b) =>
      (a.status === "active" ? 0 : 1) - (b.status === "active" ? 0 : 1) ||
      a.prioRank - b.prioRank ||
      a.title.localeCompare(b.title, "en")
  );
  doneMultiStep.sort(
    (a, b) =>
      b.completedIso.localeCompare(a.completedIso) ||
      a.title.localeCompare(b.title, "en")
  );
  return { activeMultiStep, doneMultiStep };
};

const buildProjLookup = () => {
  const map = new Map();
  const resolveSphere = getRuntime()?.utils?.resolveSphere;
  if (typeof resolveSphere !== "function") return map;
  const files = app.vault.getMarkdownFiles();
  for (const file of files) {
    if (!file.path.startsWith("02_Tasks/")) continue;
    const fm = app.metadataCache.getFileCache(file)?.frontmatter;
    if (!fm) continue;
    const sp = resolveSphere(fm.area, fm.cssclasses);
    if (!sp) continue;
    const pathKey = file.path.toLowerCase().replace(/\.md$/, "");
    const baseKey = file.basename.toLowerCase();
    const titleKey = String(fm.title || "").trim().toLowerCase();
    map.set(pathKey, sp);
    map.set(baseKey, sp);
    if (titleKey) map.set(titleKey, sp);
  }
  return map;
};

const matchesSphereTask = (task, projLookup) => {
  const resolver = getRuntime()?.utils?.resolveDailyTaskSphere;
  if (typeof resolver === "function") {
    return resolver(task.text, projLookup) === slug;
  }
  const tags = Array.isArray(task.tags) ? task.tags : [];
  for (const tag of tags) {
    const norm = String(tag || "").replace(/^#/, "").toLowerCase();
    if (norm === slug || norm.startsWith(`${slug}/`)) return true;
  }
  return SPHERE_TAG_RE.test(String(task.text || ""));
};

const cleanTaskText = (rawText) => {
  return String(rawText || "")
    .trimStart()
    .replace(PRIO_RE, "")
    .replace(new RegExp(`(^|\\s)#${slug}(?:/[^\\s]+)?(?=$|[\\s.,;:!?\\)\\]])`, "gi"), "$1")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, (_, target) => String(target || "").split("/").pop().trim())
    .replace(/\s*⏳\s*\d{4}-\d{2}-\d{2}/g, "")
    .replace(/\s*📅\s*\d{4}-\d{2}-\d{2}/g, "")
    .replace(/\s*✅\s*\d{4}-\d{2}-\d{2}/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
};

const parsePrioRank = (rawText) => {
  const m = String(rawText || "").trimStart().match(PRIO_RE);
  return m ? Number(m[1]) : 9;
};

const collectSphereTasks = () => {
  const todayIso = getShiftedIso(0);
  const cutoff14Iso = getShiftedIso(-13);
  const openMinIso = getShiftedIso(-14);
  const projLookup = buildProjLookup();
  const openTasks = [];
  const done14Tasks = [];
  const seenDoneKeys = new Set();

  const dailyEntries = [];
  const dailyPages = dv.pages('"04_Daily"');
  for (const page of dailyPages) {
    const baseName = String(page?.file?.name || "").trim();
    const dm = baseName.match(DAILY_BASENAME_RE);
    if (!dm) continue;
    const fileDate = dm[1];
    dailyEntries.push({ page, fileDate });
  }

  for (const { page, fileDate } of dailyEntries) {
    const filePath = String(page.file.path || "");
    const tasks = page?.file?.tasks;
    if (!tasks || tasks.length === 0) continue;

    for (const t of tasks) {
      if (!t) continue;
      const status = String(t.status || (t.completed ? "x" : " "));
      const isOpen = status === " ";
      const isDone = status === "x" || status === "X";
      if (!isOpen && !isDone) continue;
      if (!matchesSphereTask(t, projLookup)) continue;

      const rawText = String(t.text || "");
      const prioRank = parsePrioRank(rawText);
      const displayText = cleanTaskText(rawText) || rawText.trim();
      const line = Number(t.line) || 0;

      if (isOpen) {
        if (fileDate >= openMinIso && fileDate <= todayIso) {
          openTasks.push({
            filePath,
            dateIso: fileDate,
            prioRank,
            text: displayText,
            line
          });
        }
      } else {
        const doneMatch = rawText.match(DONE_DATE_RE);
        const effDate = doneMatch ? doneMatch[1] : fileDate;
        if (effDate >= cutoff14Iso && effDate <= todayIso) {
          const dedupeKey = `${effDate}|${displayText.toLowerCase()}`;
          if (!seenDoneKeys.has(dedupeKey)) {
            seenDoneKeys.add(dedupeKey);
            done14Tasks.push({
              filePath,
              dateIso: effDate,
              prioRank,
              text: displayText,
              line
            });
          }
        }
      }
    }
  }

  openTasks.sort(
    (a, b) =>
      a.prioRank - b.prioRank ||
      b.dateIso.localeCompare(a.dateIso) ||
      a.filePath.localeCompare(b.filePath) ||
      a.line - b.line
  );
  done14Tasks.sort(
    (a, b) =>
      b.dateIso.localeCompare(a.dateIso) ||
      a.prioRank - b.prioRank ||
      a.filePath.localeCompare(b.filePath) ||
      a.line - b.line
  );

  const { activeMultiStep, doneMultiStep } = collectSphereMultiStep();

  const fingerprint = JSON.stringify([
    todayIso,
    activeMultiStep.map((x) => [x.filePath, x.status, x.prioRank, x.title, x.tasksDone, x.tasksTotal]),
    doneMultiStep.map((x) => [x.filePath, x.title, x.tasksDone, x.tasksTotal, x.completedIso]),
    openTasks.map((x) => [x.filePath, x.line, x.prioRank, x.text]),
    done14Tasks.map((x) => [x.filePath, x.line, x.dateIso, x.text])
  ]);

  return { activeMultiStep, doneMultiStep, openTasks, done14Tasks, fingerprint };
};

const createMultiStepRow = (ms, { isDone = false } = {}) => {
  const li = document.createElement("li");
  li.className = isDone ? "at-row at-ms-row is-done" : "at-row at-ms-row";

  const link = document.createElement("a");
  link.className = "internal-link at-row-link at-ms-link";
  link.setAttribute("href", ms.filePath);
  link.setAttribute("data-href", ms.filePath);
  link.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    app.workspace.openLinkText(ms.filePath, cur.file.path, e.ctrlKey || e.metaKey);
  });

  if (isDone) {
    const dot = document.createElement("span");
    dot.className = "at-bullet is-done";
    dot.setAttribute("aria-hidden", "true");
    link.appendChild(dot);
  } else {
    if (ms.prioKey && ms.prioCode) {
      const prioBadge = document.createElement("span");
      prioBadge.className = "lo-badge at-prio";
      prioBadge.dataset.prio = ms.prioKey;
      prioBadge.textContent = ms.prioCode;
      link.appendChild(prioBadge);
    }
    const statusBadge = document.createElement("span");
    statusBadge.className = "lo-badge at-ms-status";
    statusBadge.dataset.status = ms.status;
    statusBadge.textContent = ms.status === "paused" ? "Paused" : "Active";
    link.appendChild(statusBadge);
  }

  const textEl = document.createElement("span");
  textEl.className = "at-text";
  textEl.textContent = ms.title;
  link.appendChild(textEl);

  const progEl = document.createElement("span");
  progEl.className = "at-ms-prog";
  progEl.textContent = `${ms.tasksDone}/${ms.tasksTotal}`;
  link.appendChild(progEl);

  if (isDone && ms.completedIso) {
    const dateEl = document.createElement("span");
    dateEl.className = "at-date";
    dateEl.textContent = formatShortDate(ms.completedIso);
    link.appendChild(dateEl);
  }

  li.appendChild(link);
  return li;
};

const createTaskRow = (item, { isDone = false } = {}) => {
  const li = document.createElement("li");
  li.className = isDone ? "at-row is-done" : "at-row";

  const link = document.createElement("a");
  link.className = "internal-link at-row-link";
  link.setAttribute("href", item.filePath);
  link.setAttribute("data-href", item.filePath);
  link.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    app.workspace.openLinkText(item.filePath, cur.file.path, e.ctrlKey || e.metaKey);
  });

  const dot = document.createElement("span");
  dot.className = isDone ? "at-bullet is-done" : "at-bullet";
  dot.setAttribute("aria-hidden", "true");
  link.appendChild(dot);

  const prio = PRIO_META[item.prioRank];
  if (prio && !isDone) {
    const badge = document.createElement("span");
    badge.className = "lo-badge at-prio";
    badge.dataset.prio = prio.key;
    badge.textContent = prio.code;
    link.appendChild(badge);
  }

  const textEl = document.createElement("span");
  textEl.className = "at-text";
  textEl.textContent = item.text;
  link.appendChild(textEl);

  const dateEl = document.createElement("span");
  dateEl.className = "at-date";
  dateEl.textContent = formatShortDate(item.dateIso);
  link.appendChild(dateEl);

  li.appendChild(link);
  return li;
};

let lastFingerprint = "";

const renderTasks = ({ force = false } = {}) => {
  const { activeMultiStep, doneMultiStep, openTasks, done14Tasks, fingerprint } = collectSphereTasks();
  if (!force && fingerprint === lastFingerprint && dv.container.childElementCount > 0) {
    return;
  }
  const existingDailyDone = dv.container.querySelector(".at-daily-done-details");
  const preserveDoneOpen = Boolean(existingDailyDone && existingDailyDone.open);
  const existingMsDone = dv.container.querySelector(".at-ms-done-details");
  const preserveMsDoneOpen = Boolean(existingMsDone && existingMsDone.open);
  lastFingerprint = fingerprint;

  const frag = document.createDocumentFragment();
  const card = document.createElement("section");
  card.className = "at-card";
  card.dataset.sphere = slug;

  const hasMultiStep = activeMultiStep.length > 0 || doneMultiStep.length > 0;
  const hasDaily = openTasks.length > 0 || done14Tasks.length > 0;

  if (!hasMultiStep && !hasDaily) {
    card.classList.add("is-empty");
    const emptyRow = document.createElement("div");
    emptyRow.className = "at-empty-row";

    const titleEl = document.createElement("span");
    titleEl.className = "at-empty-title";
    titleEl.textContent = "Sphere Tasks";

    const msgEl = document.createElement("span");
    msgEl.className = "at-empty-msg";
    msgEl.textContent = `No open or recent 14d tasks for #${slug}`;

    emptyRow.appendChild(titleEl);
    emptyRow.appendChild(msgEl);
    card.appendChild(emptyRow);
  } else {
    const head = document.createElement("div");
    head.className = "at-head";

    const titleEl = document.createElement("span");
    titleEl.className = "at-title";
    titleEl.textContent = "Sphere Tasks";
    head.appendChild(titleEl);

    const counts = document.createElement("div");
    counts.className = "at-counts";
    if (activeMultiStep.length > 0) {
      const msPill = document.createElement("span");
      msPill.className = "at-count-pill is-open";
      msPill.textContent = `${activeMultiStep.length} multi-step`;
      counts.appendChild(msPill);
    } else if (doneMultiStep.length > 0 && !hasDaily) {
      const msDonePill = document.createElement("span");
      msDonePill.className = "at-count-pill";
      msDonePill.textContent = `${doneMultiStep.length} multi-step done`;
      counts.appendChild(msDonePill);
    }
    if (openTasks.length > 0) {
      const openPill = document.createElement("span");
      openPill.className = "at-count-pill is-open";
      openPill.textContent = `${openTasks.length} open`;
      counts.appendChild(openPill);
    }
    if (done14Tasks.length > 0) {
      const donePill = document.createElement("span");
      donePill.className = "at-count-pill";
      donePill.textContent = `${done14Tasks.length} done · 14d`;
      counts.appendChild(donePill);
    }
    head.appendChild(counts);
    card.appendChild(head);

    const body = document.createElement("div");
    body.className = "at-body";

    if (hasMultiStep) {
      const msBlock = document.createElement("div");
      msBlock.className = "at-ms-block";

      if (activeMultiStep.length > 0) {
        const msLabel = document.createElement("div");
        msLabel.className = "at-ms-label";
        msLabel.textContent = "Multi-step";
        msBlock.appendChild(msLabel);

        const msList = document.createElement("ul");
        msList.className = "at-list at-ms-list";
        for (const ms of activeMultiStep) {
          msList.appendChild(createMultiStepRow(ms, { isDone: false }));
        }
        msBlock.appendChild(msList);
      }

      if (doneMultiStep.length > 0) {
        const msDetails = document.createElement("details");
        msDetails.className = "at-done-details at-ms-done-details";
        if (preserveMsDoneOpen) {
          msDetails.open = true;
        }
        const msSummary = document.createElement("summary");
        msSummary.className = "at-done-summary";

        const msSumText = document.createElement("span");
        msSumText.textContent = "Completed multi-step";
        msSummary.appendChild(msSumText);

        const msSumCount = document.createElement("span");
        msSumCount.className = "at-done-count";
        msSumCount.textContent = String(doneMultiStep.length);
        msSummary.appendChild(msSumCount);

        msDetails.appendChild(msSummary);

        const msDoneList = document.createElement("ul");
        msDoneList.className = "at-list at-list--done at-ms-list";
        for (const ms of doneMultiStep) {
          msDoneList.appendChild(createMultiStepRow(ms, { isDone: true }));
        }
        msDetails.appendChild(msDoneList);
        msBlock.appendChild(msDetails);
      }

      body.appendChild(msBlock);
    }

    if (openTasks.length > 0) {
      const list = document.createElement("ul");
      list.className = "at-list";
      for (const item of openTasks) {
        list.appendChild(createTaskRow(item, { isDone: false }));
      }
      body.appendChild(list);
    }

    if (done14Tasks.length > 0) {
      const details = document.createElement("details");
      details.className = "at-done-details at-daily-done-details";
      if (preserveDoneOpen) {
        details.open = true;
      }
      const summary = document.createElement("summary");
      summary.className = "at-done-summary";

      const sumText = document.createElement("span");
      sumText.textContent = "Completed in last 14 days";
      summary.appendChild(sumText);

      const sumCount = document.createElement("span");
      sumCount.className = "at-done-count";
      sumCount.textContent = String(done14Tasks.length);
      summary.appendChild(sumCount);

      details.appendChild(summary);

      const doneList = document.createElement("ul");
      doneList.className = "at-list at-list--done";
      for (const item of done14Tasks) {
        doneList.appendChild(createTaskRow(item, { isDone: true }));
      }
      details.appendChild(doneList);
      body.appendChild(details);
    }

    card.appendChild(body);
  }

  frag.appendChild(card);
  dv.container.textContent = "";
  dv.container.appendChild(frag);
};

renderTasks({ force: true });

const registerWinListener = (eventName, handler, options) => {
  if (dv.component && typeof dv.component.registerDomEvent === "function") {
    dv.component.registerDomEvent(window, eventName, handler, options);
    return true;
  }
  window.addEventListener(eventName, handler, options);
  return false;
};

let rerenderTimer = null;
const scheduleRerender = () => {
  if (!dv.container.isConnected) {
    window.removeEventListener("lifeos:rhythm-invalidated", scheduleRerender);
    window.removeEventListener("lifeos:rhythm-ready", scheduleRerender);
    if (rerenderTimer !== null) {
      clearTimeout(rerenderTimer);
      rerenderTimer = null;
    }
    return;
  }
  if (rerenderTimer !== null) {
    clearTimeout(rerenderTimer);
  }
  rerenderTimer = setTimeout(() => {
    rerenderTimer = null;
    if (!dv.container.isConnected) return;
    renderTasks();
  }, 150);
};

registerWinListener("lifeos:rhythm-ready", scheduleRerender, { once: true });
registerWinListener("lifeos:rhythm-invalidated", scheduleRerender);
