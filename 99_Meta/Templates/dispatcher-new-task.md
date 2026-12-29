<%*
if (typeof window.__lifeosModals?.openTask === "function") {
  window.__lifeosModals.openTask();
  return;
}

const runtime = window.__lifeos;
if (!runtime?.ops || !runtime?.utils) {
  new Notice("LifeOS is initializing, try again in a second.", 3000);
  return;
}

const { ops, utils } = runtime;
const isFileOpenInMarkdownLeaf = (tfile) => {
  if (!tfile || typeof tfile.path !== "string") return false;
  const leaves = app.workspace?.getLeavesOfType?.("markdown") || [];
  return leaves.some((leaf) => !leaf.isDeferred && leaf.view?.file?.path === tfile.path);
};
const syncTaskCountForFile = async (tfile) => {
  if (!tfile || "children" in tfile) return;
  if (typeof ops.syncTaskCountIfNeeded === "function") {
    await ops.syncTaskCountIfNeeded(tfile);
    return;
  }
  const tc = app.plugins?.getPlugin("task-count")?.settings;
  const autoActive = Boolean(tc?.enableTasksCount && tc?.autoTasksCount);
  if (!autoActive || !isFileOpenInMarkdownLeaf(tfile)) {
    await ops.syncProjectTaskCount?.(tfile);
  }
};
const rawTask = await tp.system.prompt("New task:", "", false);
if (!rawTask || !rawTask.trim()) {
  return;
}

const task = rawTask.trim().replace(/\r?\n+/g, " ");
const today = utils.getShiftedIso(0);

const activeMultiStep = app.vault
  .getMarkdownFiles()
  .filter((f) => f.path.startsWith("02_Tasks/"))
  .map((file) => {
    const fm = app.metadataCache.getFileCache(file)?.frontmatter;
    if (!fm || fm.type !== "task" || fm.status !== "Active") return null;
    return {
      file,
      label: String(fm.title || file.basename).trim() || file.basename,
      priorityRank: utils.getPriorityRank(fm.priority)
    };
  })
  .filter(Boolean)
  .sort((a, b) => a.priorityRank - b.priorityRank || a.label.localeCompare(b.label, "en"));

let targetChoice = { kind: "daily" };

if (activeMultiStep.length > 0) {
  const labels = [
    `Today (${today} · 04_Daily/)`,
    ...activeMultiStep.map((p) => `Multi-step: ${p.label}`)
  ];
  const values = [
    { kind: "daily" },
    ...activeMultiStep.map((p) => ({ kind: "multistep", file: p.file, label: p.label }))
  ];
  targetChoice = await tp.system.suggester(labels, values, false, "Where to add this task?");
  if (!targetChoice) {
    return;
  }
}

if (targetChoice.kind === "daily") {
  const taskLine = `- [ ] ${task}`;
  const { dailyFile, createdDaily } = await ops.ensureTodayDailySingleOwner(today);
  if (!dailyFile || "children" in dailyFile) {
    new Notice(`Failed to open daily note ${today}.`, 3000);
    return;
  }
  await app.vault.process(dailyFile, (content) => ops.appendTaskToDailyContent(content, taskLine));
  await syncTaskCountForFile(dailyFile);
  new Notice(`Added to ${today} → Tasks`, 2500);
  window.__lifeosRhythmCache = null;
  window.__lifeosRhythm?.invalidate?.();
  ops.refreshDataviewSoft(createdDaily ? 280 : 160);
  return;
}

const takeTodayChoice = await tp.system.suggester(
  [`Yes — schedule for today (⏳${today})`, "No — keep in multi-step list"],
  [true, false],
  false,
  `Task for "${targetChoice.label}"`
);
if (takeTodayChoice === null || takeTodayChoice === undefined) {
  return;
}

const cleanTask = task.replace(/\s*⏳\s*\d{4}-\d{2}-\d{2}/g, "").trim();
if (!cleanTask) {
  new Notice("Enter task text.", 2500);
  return;
}
const projectTaskLine = takeTodayChoice ? `- [ ] ${cleanTask} ⏳${today}` : `- [ ] ${cleanTask}`;
await app.vault.process(targetChoice.file, (content) =>
  ops.appendTaskToProjectContent(content, projectTaskLine)
);
await syncTaskCountForFile(targetChoice.file);
new Notice(
  takeTodayChoice
    ? `Added to "${targetChoice.label}" for today`
    : `Added to "${targetChoice.label}"`,
  2500
);
window.__lifeosRhythmCache = null;
window.__lifeosRhythm?.invalidate?.();
ops.refreshDataviewSoft(220);
-%>