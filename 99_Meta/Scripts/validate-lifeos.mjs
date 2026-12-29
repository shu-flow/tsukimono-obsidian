import fs from "node:fs";
import path from "node:path";

const VAULT_ROOT = process.cwd();
const hasAgentsMd = fs.existsSync(path.join(VAULT_ROOT, "AGENTS.md"));
const errors = [];
const checks = [];

const ok = (name) => checks.push(`OK: ${name}`);
const fail = (name, detail) => errors.push(`FAIL: ${name} -> ${detail}`);

const readRel = (relPath) => {
  const full = path.join(VAULT_ROOT, relPath);
  if (!fs.existsSync(full)) {
    fail("File exists", `Missing ${relPath}`);
    return null;
  }
  return fs.readFileSync(full, "utf8");
};

const listRelFiles = (relDir, ext) => {
  const full = path.join(VAULT_ROOT, relDir);
  if (!fs.existsSync(full)) return [];
  return fs
    .readdirSync(full)
    .filter((f) => f.endsWith(ext))
    .map((f) => path.posix.join(relDir, f));
};

const walkRelFiles = (relDir) => {
  const full = path.join(VAULT_ROOT, relDir);
  if (!fs.existsSync(full)) return [];
  const out = [];
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const childRel = path.posix.join(relDir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkRelFiles(childRel));
    } else {
      out.push(childRel);
    }
  }
  return out;
};

const stripCssComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");

const extractCssRules = (css) => {
  const rules = [];
  let i = 0;
  const len = css.length;
  const walk = (endLimit) => {
    while (i < endLimit) {
      while (i < endLimit && /\s/.test(css[i])) i++;
      if (i >= endLimit) break;
      const start = i;
      while (i < endLimit && css[i] !== "{" && css[i] !== ";" && css[i] !== "}") i++;
      if (i >= endLimit) break;
      if (css[i] === "}") {
        i++;
        return;
      }
      if (css[i] === ";") {
        i++;
        continue;
      }
      const prelude = css.slice(start, i).trim();
      i++;
      let depth = 1;
      const bodyStart = i;
      while (i < endLimit && depth > 0) {
        if (css[i] === "{") depth++;
        else if (css[i] === "}") depth--;
        if (depth > 0) i++;
      }
      const bodyEnd = i;
      if (i < endLimit && css[i] === "}") i++;
      if (/^@(?:media|container|supports|layer)\b/i.test(prelude)) {
        const savedI = i;
        i = bodyStart;
        walk(bodyEnd);
        i = savedI;
      } else if (!prelude.startsWith("@")) {
        rules.push({ selector: prelude, body: css.slice(bodyStart, bodyEnd) });
      }
    }
  };
  walk(len);
  return rules;
};

const parseBaseViews = (txt) => {
  const viewsMatch = txt.match(/(?:^|\r?\n)views:\r?\n([\s\S]*)$/);
  if (!viewsMatch) return [];
  const section = viewsMatch[1];
  const chunks = section.split(/(?=^  - type:\s*)/m).filter((c) => /^\s*-\s+type:/.test(c));
  return chunks.map((raw) => {
    const typeM = raw.match(/^\s*-\s+type:\s*(\S+)/m);
    const nameM = raw.match(/^\s+name:\s*(.+?)\s*$/m);
    const type = typeM ? typeM[1].trim() : "";
    const name = nameM ? nameM[1].trim().replace(/^["']|["']$/g, "") : "";
    const extractList = (key) => {
      const m = raw.match(new RegExp(`^    ${key}:\\r?\\n((?:      -[^\\r\\n]*\\r?\\n?)*)`, "m"));
      if (!m) return [];
      return m[1]
        .split(/\r?\n/)
        .filter((line) => /^\s*-\s*/.test(line))
        .map((line) => {
          const val = line.replace(/^\s*-\s*/, "").trim().replace(/^["']|["']$/g, "");
          return val === "" ? "null" : val;
        });
    };
    return {
      type,
      name,
      raw,
      hasGroupBy: /^    groupBy:/m.test(raw),
      groupOrder: extractList("groupOrder"),
      order: extractList("order")
    };
  });
};

const parseBaseProperties = (txt) => {
  const propsMatch = txt.match(/(?:^|\r?\n)properties:\r?\n([\s\S]*?)(?:\r?\nviews:|\s*$)/);
  if (!propsMatch) return [];
  const entries = [];
  const re = /^  ([a-zA-Z0-9_.-]+):\r?\n    displayName:\s*(.+?)\s*$/gm;
  let m;
  while ((m = re.exec(propsMatch[1])) !== null) {
    entries.push({ key: m[1].trim(), displayName: m[2].trim().replace(/^["']|["']$/g, "") });
  }
  return entries;
};

const extractFrontmatter = (md) => {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  return m ? m[1] : "";
};

const getFmVal = (fm, key) => {
  const m = fm.match(new RegExp(`^${key}:(?:[ \\t]+(.*?))?[ \\t]*$`, "m"));
  if (!m) return null;
  const raw = m[1] !== undefined ? m[1].trim() : "";
  return raw.replace(/^["']|["']$/g, "");
};

const hasFmKey = (fm, key) => new RegExp(`^${key}:`, "m").test(fm);

const countMarkdownTasks = (md, { onlyTasksSection = false } = {}) => {
  const lines = String(md || "").split(/\r?\n/);
  let startIdx = 0;
  if (lines[0] === "---") {
    for (let i = 1; i < lines.length; i++) {
      if (lines[i] === "---" || lines[i] === "...") {
        startIdx = i + 1;
        break;
      }
    }
  }

  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;
  const checkFence = (line) => {
    const m = String(line || "").match(/^\s*(`{3,}|~{3,})/);
    if (!m) return false;
    const marker = m[1];
    if (!inFence) {
      inFence = true;
      fenceChar = marker[0];
      fenceLen = marker.length;
      return true;
    }
    if (marker[0] === fenceChar && marker.length >= fenceLen && line.trim().length === marker.length) {
      inFence = false;
      fenceChar = "";
      fenceLen = 0;
      return true;
    }
    return false;
  };

  let scanStart = startIdx;
  let scanEnd = lines.length;
  if (onlyTasksSection) {
    let tasksStart = -1;
    let tasksEnd = lines.length;
    for (let i = startIdx; i < lines.length; i++) {
      if (checkFence(lines[i]) || inFence) continue;
      if (tasksStart === -1) {
        if (/^##\s+Tasks\s*$/i.test(lines[i])) {
          tasksStart = i;
        }
      } else if (/^#{1,2}\s/.test(lines[i])) {
        tasksEnd = i;
        break;
      }
    }
    if (tasksStart === -1) {
      return { done: 0, open: 0, total: 0 };
    }
    scanStart = tasksStart + 1;
    scanEnd = tasksEnd;
    inFence = false;
    fenceChar = "";
    fenceLen = 0;
  }

  let done = 0;
  let open = 0;
  for (let i = scanStart; i < scanEnd; i++) {
    const line = lines[i];
    if (checkFence(line) || inFence) continue;
    const tm = line.match(/^\s*[-*+]\s+\[(.)\]\s+/);
    if (!tm) continue;
    const st = tm[1];
    if (st === "x" || st === "X") done++;
    else if (st === " ") open++;
  }
  return { done, open, total: done + open };
};

const extractDataviewJsBlocks = (md) => {
  const blocks = [];
  const re = /(?:^|\r?\n)>?\s*```dataviewjs\r?\n([\s\S]*?)\r?\n>?\s*```/g;
  let m;
  while ((m = re.exec(md)) !== null) {
    const code = m[1]
      .split(/\r?\n/)
      .map((line) => line.replace(/^>\s?/, ""))
      .join("\n");
    blocks.push(code);
  }
  return blocks;
};

// 1. Snippets order & appearance.json
const expectedSnippets = [
  "00-wallpaper.css",
  "10-lifeos-core.css",
  "15-lifeos-typography.css",
  "20-bento-home.css",
  "40-lifeos-notes.css"
];
const retiredSnippets = new Set(["30-bases-clean.css"]);
const snippetsDir = path.join(VAULT_ROOT, ".obsidian/snippets");
const actualSnippets = fs.existsSync(snippetsDir)
  ? fs.readdirSync(snippetsDir).filter((f) => f.endsWith(".css")).sort()
  : [];
const activeDiskSnippets = actualSnippets.filter((f) => !retiredSnippets.has(f));

if (JSON.stringify(activeDiskSnippets) === JSON.stringify(expectedSnippets)) {
  ok("Exactly 5 active expected CSS snippets exist");
} else {
  fail("CSS snippets list", `Expected ${expectedSnippets.join(", ")}, got ${activeDiskSnippets.join(", ")}`);
}

const appearanceRaw = readRel(".obsidian/appearance.json");
if (appearanceRaw) {
  const appearance = JSON.parse(appearanceRaw);
  const expectedIds = expectedSnippets.map((s) => s.replace(/\.css$/, ""));
  if (JSON.stringify(appearance.enabledCssSnippets) === JSON.stringify(expectedIds)) {
    ok("appearance.json enabledCssSnippets order matches 00 -> 10 -> 15 -> 20 -> 40");
  } else {
    fail("appearance.json order", `Got ${JSON.stringify(appearance.enabledCssSnippets)}`);
  }
}

// 2. CSS !important limits, forbidden properties & nested backdrop-filter
const importantLimits = {
  "00-wallpaper.css": 0,
  "10-lifeos-core.css": 0,
  "15-lifeos-typography.css": 0,
  "20-bento-home.css": 15,
  "40-lifeos-notes.css": 0
};

const forbiddenCssPatterns = [
  { name: "mobile selector", re: /\b(?:is-mobile|is-phone)\b/i },
  { name: "will-change", re: /\bwill-change\s*:/i },
  { name: "-webkit-font-smoothing", re: /-webkit-font-smoothing\s*:/i },
  { name: "scrollbar-width: thin", re: /\bscrollbar-width\s*:\s*thin\b/i },
  { name: "144Hz forbidden transition (box-shadow/width)", re: /\btransition\s*:[^;]*(?<![-\w])(?:box-shadow|width)(?![-\w])/i }
];

const cssContents = {};
let scrollbarThinFailed = false;
for (const file of expectedSnippets) {
  const rel = `.obsidian/snippets/${file}`;
  const raw = readRel(rel);
  if (!raw) continue;
  cssContents[file] = raw;
  const clean = stripCssComments(raw);
  const impCount = (clean.match(/!important/g) || []).length;
  const limit = importantLimits[file];
  if (impCount <= limit) {
    ok(`${file} !important count (${impCount} <= ${limit})`);
  } else {
    fail(`${file} !important limit`, `${impCount} > ${limit}`);
  }
  for (const pat of forbiddenCssPatterns) {
    if (pat.re.test(clean)) {
      if (pat.name === "scrollbar-width: thin") scrollbarThinFailed = true;
      fail(`${file} forbidden ${pat.name}`, `Matched ${pat.re}`);
    }
  }
}
if (!scrollbarThinFailed) {
  ok("css.noScrollbarWidthThin: 0 scrollbar-width: thin across all 5 active CSS snippets");
}

// Regression check: container-query grid overrides on .markdown-preview-sizer must match base specificity
{
  const bentoClean = stripCssComments(cssContents["20-bento-home.css"] || "");
  const sizerRe = /([^{}]*\.markdown-preview-view\.home-bento\s*>\s*\.markdown-preview-sizer)\s*\{([^}]*)\}/g;
  let badSizer = null;
  let m;
  while ((m = sizerRe.exec(bentoClean)) !== null) {
    const sel = m[1].split(",").pop().trim();
    const body = m[2];
    if (/grid-template/.test(body) && !sel.startsWith("body.theme-dark ")) {
      badSizer = sel;
      break;
    }
  }
  if (badSizer) {
    fail("bento.sizerSpecificity", `Grid override selector lacks body.theme-dark prefix: ${badSizer}`);
  } else {
    ok("bento.sizerSpecificity: container-query grid overrides match base specificity");
  }
}

// Check nested backdrop-filter in 20-bento-home.css / 40-lifeos-notes.css (unwrapping @media / @container / @supports)
const nestedBlurSelectors = [
  ".callout-content",
  ".lo-badge",
  ".bento-task-badge",
  ".bento-task-row",
  ".lifeos-prio-popover"
];
const nestedBlurErrBefore = errors.length;
for (const file of ["20-bento-home.css", "40-lifeos-notes.css"]) {
  const clean = stripCssComments(cssContents[file] || "");
  for (const { selector, body } of extractCssRules(clean)) {
    if (!/backdrop-filter\s*:\s*(?!none)/i.test(body)) continue;
    if (nestedBlurSelectors.some((ns) => selector.includes(ns))) {
      fail(`${file} nested backdrop-filter`, `Selector ${selector.trim()} uses backdrop-filter`);
    }
  }
}
if (errors.length === nestedBlurErrBefore) {
  ok("0 nested backdrop-filter rules on inner cards/badges/chips (including @media/@container)");
}

// 3. 10-lifeos-core.css required tokens, components & v1.5 modal invariants
const coreErrBefore = errors.length;
const coreCss = cssContents["10-lifeos-core.css"] || "";
const coreCssClean = stripCssComments(coreCss);
for (const token of [
  "--lifeos-bg-deep",
  "--lifeos-bg-base",
  "--lifeos-bg-elev",
  "--prio-max",
  "--status-active",
  "--res-inbox",
  "--due-overdue",
  "--ease-ui: cubic-bezier(0.2, 0, 0, 1)",
  "--ease-spring-snappy: linear(",
  "--lo-ico-prio-max",
  "--lo-ico-status-active",
  ".lo-badge",
  ".lo-dash",
  ".lo-empty",
  ".lifeos-modal-row[hidden]",
  ":focus-visible",
  ":focus:not(:focus-visible)",
  "data-daily-label"
]) {
  if (!coreCss.includes(token)) {
    fail("10-lifeos-core.css token/component", `Missing ${token}`);
  }
}
if (/scrollbar-width\s*:\s*thin/i.test(coreCssClean)) {
  fail("10-lifeos-core.css scrollbar", "Forbidden scrollbar-width: thin (use ::-webkit-scrollbar)");
}
if (/#(?:4c58be|5e6ad2)\b/i.test(coreCssClean)) {
  fail("10-lifeos-core.css legacy modal hex", "Forbidden hardcoded #4c58be / #5e6ad2");
}
if (/rgba\(\s*15\s*,\s*20\s*,\s*34\b/i.test(coreCssClean)) {
  fail("10-lifeos-core.css legacy modal surface", "Forbidden hardcoded rgba(15, 20, 34, ...)");
}
for (const m of coreCssClean.matchAll(/\.lifeos-modal-backdrop[^{]*\{([^}]*)\}/g)) {
  if (/backdrop-filter\s*:/i.test(m[1])) {
    fail("10-lifeos-core.css modal backdrop", "Forbidden backdrop-filter on .lifeos-modal-backdrop");
  }
}
for (const m of coreCssClean.matchAll(/\.lifeos-modal-label[^{]*\{([^}]*)\}/g)) {
  if (/text-transform\s*:\s*uppercase/i.test(m[1])) {
    fail("10-lifeos-core.css modal label", "Forbidden text-transform: uppercase on .lifeos-modal-label");
  }
}
if (errors.length === coreErrBefore) {
  ok("10-lifeos-core.css tokens, --lo-ico-* masks, v1.5 modals, .lo-badge, .lo-dash, .lo-empty, :focus-visible & 144Hz curves verified");
}

// 4. 20-bento-home.css layout, optics & reduced-transparency
const homeCssErrBefore = errors.length;
const homeCss = cssContents["20-bento-home.css"] || "";
for (const req of [
  "--lo-badge-alpha: 86%",
  "container-name: home-bento",
  "@container home-bento (min-width: 1220px)",
  "minmax(0, 1fr) minmax(0, 1fr)",
  "@container home-bento (min-width: 780px) and (max-width: 1219px)",
  "@container home-bento (max-width: 779px)",
  "overscroll-behavior: contain",
  "scrollbar-gutter: stable",
  "prefers-reduced-transparency: reduce"
]) {
  if (!homeCss.includes(req)) {
    fail("20-bento-home.css requirement", `Missing ${req}`);
  }
}
if (!/@container\s+home-bento\s*\(\s*min-width:\s*1220px\s*\)\s*\{[\s\S]*?minmax\(0,\s*1fr\)\s+minmax\(0,\s*1fr\)/.test(stripCssComments(homeCss))) {
  fail("20-bento-home.css 2-column grid", "Expected minmax(0, 1fr) minmax(0, 1fr) inside @container home-bento (min-width: 1220px)");
}
if (homeCss.includes("max-width: 0")) {
  fail("20-bento-home.css table cell regression", "Forbidden max-width: 0 breaks Bases table column rendering");
}
if (errors.length === homeCssErrBefore) {
  ok("20-bento-home.css container queries, scrim optics, scroll & overflow guards verified");
}

// 6. 40-lifeos-notes.css Area Hub showcase, Home header isolation & reduced transparency
const notesCssErrBefore = errors.length;
const notesCss = cssContents["40-lifeos-notes.css"] || "";
const notesCssClean = stripCssComments(notesCss);
if (/backdrop-filter\s*:/i.test(notesCssClean)) {
  fail("40-lifeos-notes.css backdrop-filter", "Forbidden backdrop-filter in 40-lifeos-notes.css");
}
for (const req of [
  '[data-property-key="tasks_uncompleted"]',
  '[data-property-key="cssclasses"]',
  ':not(:has(.home-bento)) > .view-header',
  "container-name: area-hub",
  ".popover.hover-popover:has(.markdown-preview-view.area-hub)",
  ".ah-action-btn",
  "prefers-reduced-transparency: reduce"
]) {
  if (!notesCss.includes(req)) {
    fail("40-lifeos-notes.css requirement", `Missing ${req}`);
  }
}
let propGuardFailed = false;
for (const { selector, body } of extractCssRules(notesCssClean)) {
  if (
    selector.includes(".area-hub") &&
    selector.includes(".markdown-source-view") &&
    (
      (selector.includes(".metadata-container") && /display\s*:\s*none\b/i.test(body)) ||
      /--metadata-display-editing\s*:\s*none\b/i.test(body)
    )
  ) {
    propGuardFailed = true;
    fail("css.propertiesEditingGuard", `.area-hub Live Preview hides Properties: ${selector}`);
  }
}
if (!propGuardFailed) {
  ok("css.propertiesEditingGuard: .area-hub Live Preview Properties unblocked");
}
const rtFiles = ["20-bento-home.css", "40-lifeos-notes.css"];
let rtFailed = false;
for (const rf of rtFiles) {
  if (!stripCssComments(cssContents[rf] || "").includes("prefers-reduced-transparency: reduce")) {
    rtFailed = true;
    fail("css.reducedTransparencyCoverage", `${rf} missing prefers-reduced-transparency: reduce`);
  }
}
if (!rtFailed) {
  ok("css.reducedTransparencyCoverage: 20- and 40- include prefers-reduced-transparency: reduce");
}
if (!coreCss.includes(".popover.hover-popover:has(.bases-view):not(:has(.markdown-preview-view))")) {
  fail("10-lifeos-core.css Hover Preview", "Missing narrowed :not(:has(.markdown-preview-view)) selector");
}
const typoCss = cssContents["15-lifeos-typography.css"] || "";
if (!typoCss.includes('[data-property-key="tasks_uncompleted"]')) {
  fail("15-lifeos-typography.css", 'Missing [data-property-key="tasks_uncompleted"]');
}
if (errors.length === notesCssErrBefore) {
  ok("40-lifeos-notes.css Area Hub showcase, 0 backdrop-filter & Hover Preview isolation verified");
}

// 7. No legacy sphere hex outside 10-lifeos-core.css, binary WebP covers & zero stale area-*.svg refs
const legacyHexRe = /#(?:38bdf8|a855f7|f59e0b|22c55e|ec4899|94a3b8)\b/i;
const filesToScanHex = [
  "00_Home.md",
  ...listRelFiles("01_Areas", ".md"),
  ...listRelFiles("99_Meta/Templates", ".md"),
  ...walkRelFiles("99_Meta/Views"),
  ".obsidian/snippets/15-lifeos-typography.css",
  ".obsidian/snippets/20-bento-home.css",
  ".obsidian/snippets/40-lifeos-notes.css"
];
for (const rel of filesToScanHex) {
  const txt = readRel(rel);
  if (txt && legacyHexRe.test(txt)) {
    fail(`${rel} legacy sphere hex`, "Found hardcoded sphere hex color");
  }
}
const expectedWebpCovers = [
  "99_Meta/Covers/area-tech.webp",
  "99_Meta/Covers/area-career.webp",
  "99_Meta/Covers/area-health.webp",
  "99_Meta/Covers/area-life.webp"
];
const MAX_COVER_BYTES = 100 * 1024;
let coversFailed = false;
for (const rel of expectedWebpCovers) {
  const full = path.join(VAULT_ROOT, rel);
  if (!fs.existsSync(full)) {
    coversFailed = true;
    fail("covers.webpBinary", `Missing ${rel}`);
    continue;
  }
  const buf = fs.readFileSync(full);
  const isRiffWebp =
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP";
  if (!isRiffWebp) {
    coversFailed = true;
    fail("covers.webpBinary", `${rel} has invalid RIFF....WEBP header`);
  }
  if (buf.length > MAX_COVER_BYTES) {
    coversFailed = true;
    fail("covers.webpBinary", `${rel} exceeds 100 KB (${buf.length} bytes)`);
  }
}
if (!coversFailed) {
  ok("covers.webpBinary: all 4 area-*.webp covers exist, pass RIFF....WEBP magic bytes & <= 100 KB");
}

const staleAreaSvgRe = /area-(?:tech|career|health|life|<slug>)\.svg/i;
const filesToScanStaleSvg = [
  ...(hasAgentsMd ? ["AGENTS.md"] : []),
  "00_Home.md",
  ...listRelFiles("01_Areas", ".md"),
  ...listRelFiles("02_Tasks", ".md"),
  ...walkRelFiles("98_Bases"),
  ...walkRelFiles("99_Meta/Templates"),
  ...walkRelFiles("99_Meta/Views"),
  "99_Meta/Audit_Attachments.md",
  ...expectedSnippets.map((s) => `.obsidian/snippets/${s}`)
];
let staleSvgFailed = false;
for (const rel of filesToScanStaleSvg) {
  const txt = readRel(rel);
  if (txt && staleAreaSvgRe.test(txt)) {
    staleSvgFailed = true;
    fail("covers.noStaleAreaSvg", `Stale area-*.svg reference found in ${rel}`);
  }
}
if (!staleSvgFailed) {
  ok("covers.noStaleAreaSvg: 0 stale area-*.svg references & 0 legacy sphere hex colors across system files");
}

// 8. JS checks: 0 forbidden DOM contains calls, 0 inline style.color/backgroundColor, syntax check
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const forbiddenContainsRe = new RegExp("\\.con" + "tains\\(");
const forbiddenSvgAriaLabelRe = /svg\.setAttribute\(\s*["']aria-label["']|<svg\b[^>]*\baria-label\s*=/i;
const homeMd = readRel("00_Home.md") || "";
const homeHeaderJs = readRel("99_Meta/Views/home-header/view.js") || "";
const homeTodayJs = readRel("99_Meta/Views/home-today/view.js") || "";
const walletCoreJs = readRel("99_Meta/Views/wallet-core.js") || "";
const homeWalletJs = readRel("99_Meta/Views/home-wallet/view.js") || "";
const homeBlocks = extractDataviewJsBlocks(homeMd);
if (homeBlocks.length !== 3) {
  fail("00_Home.md dataviewjs blocks", `Expected 3 blocks, found ${homeBlocks.length}`);
} else {
  const homeJsTargets = [
    ...homeBlocks.map((code, idx) => ({ label: `00_Home.md dataviewjs[${idx}]`, code })),
    { label: "99_Meta/Views/home-header/view.js", code: homeHeaderJs },
    { label: "99_Meta/Views/home-today/view.js", code: homeTodayJs },
    { label: "99_Meta/Views/wallet-core.js", code: walletCoreJs },
    { label: "99_Meta/Views/home-wallet/view.js", code: homeWalletJs }
  ];
  const homeJsErrBefore = errors.length;
  for (const { label, code } of homeJsTargets) {
    try {
      new AsyncFunction(code);
    } catch (err) {
      fail(`${label} syntax`, err.message);
    }
    if (forbiddenContainsRe.test(code)) {
      fail(label, "Forbidden DOM contains() call");
    }
    if (/\.style\.(?:color|backgroundColor)\s*=/.test(code)) {
      fail(label, "Forbidden inline style.color / style.backgroundColor");
    }
    if (forbiddenSvgAriaLabelRe.test(code)) {
      fail(label, "Forbidden aria-label on SVG");
    }
  }
  const walletLineCount = homeWalletJs.split(/\r?\n/).length;
  if (walletLineCount > 450) {
    fail("99_Meta/Views/home-wallet/view.js line budget", `${walletLineCount} > 450 lines`);
  }
  if (errors.length === homeJsErrBefore) {
    ok(`00_Home.md + home-{header,today,wallet}/view.js syntax, 0 contains(), 0 inline sphere colors, 0 aria-label on SVG (wallet ${walletLineCount} lines <= 450)`);
  }
}

const auditMd = readRel("99_Meta/Audit_Attachments.md") || "";
const auditBlocks = extractDataviewJsBlocks(auditMd);
if (auditBlocks.length !== 1) {
  fail("Audit_Attachments.md dataviewjs", `Expected 1 block, found ${auditBlocks.length}`);
} else {
  const auditErrBefore = errors.length;
  const code = auditBlocks[0];
  try {
    new Function(`return (async () => {\n${code}\n})`);
  } catch (err) {
    fail("Audit_Attachments.md dataviewjs syntax", err.message);
  }
  if (forbiddenContainsRe.test(code)) {
    fail("Audit_Attachments.md dataviewjs", "Forbidden DOM contains() call");
  }
  if (/\.style\.(?:color|backgroundColor)\s*=/.test(code)) {
    fail("Audit_Attachments.md dataviewjs", "Forbidden inline style.color / style.backgroundColor");
  }
  if (errors.length === auditErrBefore) {
    ok("Audit_Attachments.md dataviewjs syntax, 0 contains(), 0 inline sphere colors");
  }
}

const runtimeViewsErrBefore = errors.length;
for (const rel of [...listRelFiles("99_Meta/Templates", ".md"), ...listRelFiles("99_Meta/Scripts", ".mjs")]) {
  const txt = readRel(rel);
  if (!txt) continue;
  if (forbiddenContainsRe.test(txt)) {
    fail(`${rel} JS check`, "Forbidden DOM call");
  }
  if (/\.style\.(?:color|backgroundColor)\s*=/.test(txt)) {
    fail(`${rel} inline style check`, "Forbidden inline style.color / style.backgroundColor");
  }
}

const startupMd = readRel("99_Meta/Templates/startup-lifeos.md") || "";
const startupMatch = startupMd.match(/^<%\*([\s\S]*?)-?%>\s*$/);
if (!startupMatch) {
  fail("startup-lifeos.md", "Expected single Templater <%* ... -%> script block");
} else {
  try {
    new Function(`return (async () => {\n${startupMatch[1]}\n})`);
  } catch (err) {
    fail("startup-lifeos.md syntax", err.message);
  }
  for (const req of [
    "window.LIFEOS_SCHEMA",
    "window.__lifeos",
    "window.__lifeosModals",
    "window.__lifeosRhythm",
    "tasks_uncompleted:",
    "dataview:index-ready",
    "lifeos:rhythm-ready",
    'app.workspace.on("file-open"',
    "data-daily-label",
    "window.__lifeosDailyNavCleanup",
    'label: "P1"',
    'label: "P2"',
    'label: "P3"',
    'label: "P4"',
    "schemaVersion: 5",
    "dailyTargetPts",
    "pts28",
    "daySpherePts28",
    "todayP1Done",
    'curveId: "step-1500"',
    "resonanceCap: 4",
    "lifeos:rhythm-invalidated",
    "computeLevelInfo,",
    "formatRingValue,",
    "formatPts",
    "window.__lifeosCarryoverState",
    "CARRYOVER_LOOKBACK_DAYS"
  ]) {
    if (!startupMd.includes(req)) {
      fail("startup-lifeos.md content", `Missing ${req}`);
    }
  }
  if (startupMd.includes("Math.max(safeFmDone")) {
    fail("startup-lifeos.md task-count", "Forbidden Math.max(safeFmDone, ...) fallback");
  }
  if (forbiddenSvgAriaLabelRe.test(startupMd)) {
    fail("startup-lifeos.md SVG", "Forbidden aria-label on SVG");
  }
  if (/\b(?:fetch|requestUrl)\s*\(/.test(startupMd)) {
    fail("startup-lifeos.md network", "Forbidden external fetch()/requestUrl() call");
  }
  if (/extractDateByIcon\(raw,\s*["']⏳["']\)/.test(startupMd)) {
    fail("startup-lifeos.md project XP", "Forbidden ⏳ fallback on completed project task date");
  }
  if (/extractDateByIcon\(raw,\s*["']📅["']\)/.test(startupMd)) {
    fail("startup-lifeos.md project XP", "Forbidden 📅 fallback on completed project task date");
  }
  if (/["'`][^"'`]*\u0438\u0434\u0435[\u044f\u0438][^"'`]*["'`]/i.test(startupMd)) {
    fail("startup-lifeos.md copy", "Forbidden legacy Russian idea string literal");
  }
  const rhythmPubIdx = startupMd.indexOf("window.__lifeosRhythm = {");
  const coldStartBranchRe = /if\s*\(\s*!isDvIndexReady\(\)\s*\)\s*\{[\s\S]*?\}\s*else\s*\{\s*dispatchReadyOnce\(\);\s*\}/;
  const coldStartMatch = coldStartBranchRe.exec(startupMd);
  if (!coldStartMatch) {
    fail("startup.coldStartReadyDispatch", "startup-lifeos.md must call dispatchReadyOnce() in else branch when index is already ready");
  } else if (rhythmPubIdx === -1 || rhythmPubIdx > coldStartMatch.index) {
    fail("startup.coldStartReadyDispatch", "window.__lifeosRhythm must be published before cold-start dispatchReadyOnce()");
  } else {
    ok("startup.coldStartReadyDispatch: window.__lifeosRhythm published before cold-start lifeos:rhythm-ready dispatch");
  }

  // Progression curve, weights, resonanceCap & cacheFingerprint invariants
  {
    let progFailed = false;
    const progBlockMatch = startupMd.match(/progression:\s*\{[\s\S]*?\n\s*\}\s*\n\};/);
    const progBlock = progBlockMatch ? progBlockMatch[0] : "";
    if (!progBlock) {
      progFailed = true;
      fail("progression.config", "Could not locate LIFEOS_SCHEMA.progression block in startup-lifeos.md");
    } else {
      if (!/curveId:\s*"step-1500"/.test(progBlock)) {
        progFailed = true;
        fail("progression.config", 'Expected curveId: "step-1500" in startup-lifeos.md');
      }
      if (!/resonanceCap:\s*4\b/.test(progBlock)) {
        progFailed = true;
        fail("progression.config", "Expected resonanceCap: 4 in startup-lifeos.md");
      }
      const weightsMatch = progBlock.match(/weights:\s*\{([^}]+)\}/);
      const weightsSrc = weightsMatch ? weightsMatch[1] : "";
      const wP1 = weightsSrc.match(/\bP1:\s*([0-9.]+)/);
      const wP2 = weightsSrc.match(/\bP2:\s*([0-9.]+)/);
      const wP3 = weightsSrc.match(/\bP3:\s*([0-9.]+)/);
      const wP4 = weightsSrc.match(/\bP4:\s*([0-9.]+)/);
      const hasNoneKey = /\bnone\s*:/.test(weightsSrc);
      if (
        Number(wP1?.[1]) !== 1 ||
        Number(wP2?.[1]) !== 0.65 ||
        Number(wP3?.[1]) !== 0.3 ||
        Number(wP4?.[1]) !== 0.15 ||
        hasNoneKey
      ) {
        progFailed = true;
        fail(
          "progression.weights",
          `Expected weights { P1: 1.0, P2: 0.65, P3: 0.3, P4: 0.15 } (no none key), got {${weightsSrc.trim()}}`
        );
      }
    }
    if (/step-2000/.test(startupMd)) {
      progFailed = true;
      fail("progression.config", "Stale step-2000 curveId found in startup-lifeos.md");
    }
    const curveSliceMatch = startupMd.match(/const deltaForLevel[\s\S]*?const computeLevelInfo[\s\S]*?\n\};/);
    if (!curveSliceMatch) {
      progFailed = true;
      fail("progression.curve", "Expected deltaForLevel + LEVEL_PTS + computeLevelInfo in startup-lifeos.md");
    } else {
      const dfMatch = startupMd.match(/const deltaForLevel\s*=\s*\(lv\)\s*=>\s*\{[\s\S]*?\n\};/);
      if (!dfMatch) {
        progFailed = true;
        fail("progression.curve", "Could not extract deltaForLevel function");
      } else {
        const deltaFn = new Function(`${dfMatch[0]}\nreturn deltaForLevel;`)();
        let sum = 0;
        const checkpoints = { 5: 10, 10: 30, 25: 150, 50: 450, 75: 900, 100: 1500 };
        for (let lv = 2; lv <= 100; lv++) {
          sum += deltaFn(lv);
          if (checkpoints[lv] !== undefined && Math.abs(sum - checkpoints[lv]) > 1e-9) {
            progFailed = true;
            fail("progression.curve", `deltaForLevel cumulative sum at Lv ${lv}: expected ${checkpoints[lv]}, got ${sum}`);
          }
        }
      }
    }
    if (/step-2000/.test(homeTodayJs)) {
      progFailed = true;
      fail("progression.config", "Stale step-2000 curveId found in home-today/view.js");
    }
    if (!homeTodayJs.includes("resonanceCap: 4")) {
      progFailed = true;
      fail("progression.config", "home-today/view.js fallback PROGRESSION missing resonanceCap: 4");
    }
    if (!progBlock.includes("projectXp:")) {
      progFailed = true;
      fail("progression.projectXp", "Missing projectXp config in LIFEOS_SCHEMA.progression");
    }
    const fpMatch = homeTodayJs.match(/const progCurveId[\s\S]*?const cacheFingerprint\s*=\s*`[^`]+`/);
    if (!fpMatch || !fpMatch[0].includes("curveId") || !fpMatch[0].includes("RESONANCE_CAP") || !fpMatch[0].includes("progProjXpSig")) {
      progFailed = true;
      fail("progression.cacheFingerprint", "home-today/view.js cacheFingerprint must include curveId, resonanceCap, and progProjXpSig");
    }
    if (!progFailed) {
      ok('progression.step1500: curveId="step-1500", resonanceCap=4, weights(1/0.65/0.3/0.15, no none), Lv100=1500 & cacheFingerprint verified');
    }
  }
}

const projAppendMatch = startupMd.match(/const appendTaskToProjectContent\s*=\s*\([\s\S]*?\n\};/);
if (!projAppendMatch) {
  fail("dispatcher.projectHeadingBoundary", "appendTaskToProjectContent not found in startup-lifeos.md");
} else if (!projAppendMatch[0].includes("/^#{1,2}\\s/") || projAppendMatch[0].includes("/^#{1,6}\\s/")) {
  fail("dispatcher.projectHeadingBoundary", "appendTaskToProjectContent must stop at /^#{1,2}\\s/ (not #{1,6})");
} else {
  ok("dispatcher.projectHeadingBoundary: appendTaskToProjectContent in startup-lifeos.md stops at /^#{1,2}\\s/ (keeps ### safe)");
}

const dispatcherMd = readRel("99_Meta/Templates/dispatcher-new-task.md") || "";
if (!dispatcherMd.includes("window.__lifeos")) {
  fail("dispatcher.runtimeDelegation", "dispatcher-new-task.md must delegate to window.__lifeos");
} else {
  ok("dispatcher.runtimeDelegation: dispatcher-new-task.md delegates to window.__lifeos");
}

const areaHeaderJs = readRel("99_Meta/Views/area-header/view.js") || "";
if (areaHeaderJs) {
  try {
    new Function(`return (async () => {\n${areaHeaderJs}\n})`);
  } catch (err) {
    fail("99_Meta/Views/area-header/view.js syntax", err.message);
  }
  if (forbiddenContainsRe.test(areaHeaderJs)) {
    fail("99_Meta/Views/area-header/view.js", "Forbidden DOM call");
  }
  if (/\.style\.(?:color|backgroundColor)\s*=/.test(areaHeaderJs)) {
    fail("99_Meta/Views/area-header/view.js", "Forbidden inline style.color / style.backgroundColor");
  }
  if (forbiddenSvgAriaLabelRe.test(areaHeaderJs)) {
    fail("99_Meta/Views/area-header/view.js", "Forbidden aria-label on SVG");
  }
  if (/\b(?:fetch|requestUrl)\s*\(/.test(areaHeaderJs)) {
    fail("99_Meta/Views/area-header/view.js", "Forbidden external fetch()/requestUrl() call");
  }
  for (const req of [
    "createDocumentFragment",
    'aria-hidden", "true"',
    "ah-slot-actions",
    "window.__lifeosModals",
    "defaultArea",
    'openLinkText("00_Home"',
    "lifeos:rhythm-ready",
    "lifeos:rhythm-invalidated",
    "recentPts",
    "totalPts"
  ]) {
    if (!areaHeaderJs.includes(req)) {
      fail("99_Meta/Views/area-header/view.js", `Missing ${req}`);
    }
  }
}

const areaTasksJs = readRel("99_Meta/Views/area-tasks/view.js") || "";
if (areaTasksJs) {
  try {
    new Function(`return (async () => {\n${areaTasksJs}\n})`);
  } catch (err) {
    fail("99_Meta/Views/area-tasks/view.js syntax", err.message);
  }
  if (forbiddenContainsRe.test(areaTasksJs)) {
    fail("99_Meta/Views/area-tasks/view.js", "Forbidden DOM call");
  }
  if (/\.style\.(?:color|backgroundColor)\s*=/.test(areaTasksJs)) {
    fail("99_Meta/Views/area-tasks/view.js", "Forbidden inline style.color / style.backgroundColor");
  }
  if (forbiddenSvgAriaLabelRe.test(areaTasksJs)) {
    fail("99_Meta/Views/area-tasks/view.js", "Forbidden aria-label on SVG");
  }
  if (/\b(?:fetch|requestUrl)\s*\(/.test(areaTasksJs)) {
    fail("99_Meta/Views/area-tasks/view.js", "Forbidden external fetch()/requestUrl() call");
  }
  if (/\bdv\.pages\s*\(\s*\)/.test(areaTasksJs)) {
    fail("99_Meta/Views/area-tasks/view.js", "Forbidden bare dv.pages() call (must scope to 04_Daily)");
  }
  for (const req of [
    'dv.pages(\'"04_Daily"\')',
    "createDocumentFragment",
    ".popover.hover-popover",
    "lifeos:rhythm-invalidated"
  ]) {
    if (!areaTasksJs.includes(req)) {
      fail("99_Meta/Views/area-tasks/view.js", `Missing ${req}`);
    }
  }
}

const walletHubJs = readRel("99_Meta/Views/wallet-hub/view.js") || "";
if (walletHubJs) {
  try {
    new Function(`return (async () => {\n${walletHubJs}\n})`);
  } catch (err) {
    fail("99_Meta/Views/wallet-hub/view.js syntax", err.message);
  }
  const walletHubLines = walletHubJs.split(/\r?\n/).length;
  if (walletHubLines > 220) {
    fail("99_Meta/Views/wallet-hub/view.js line budget", `${walletHubLines} > 220 lines`);
  }
  if (forbiddenContainsRe.test(walletHubJs)) {
    fail("99_Meta/Views/wallet-hub/view.js", "Forbidden DOM contains() call");
  }
  if (/\.style\.(?:color|backgroundColor)\s*=/.test(walletHubJs)) {
    fail("99_Meta/Views/wallet-hub/view.js", "Forbidden inline style.color / style.backgroundColor");
  }
  if (forbiddenSvgAriaLabelRe.test(walletHubJs)) {
    fail("99_Meta/Views/wallet-hub/view.js", "Forbidden aria-label on SVG");
  }
  if (/\b(?:fetch|requestUrl)\s*\(/.test(walletHubJs)) {
    fail("99_Meta/Views/wallet-hub/view.js", "Forbidden external fetch()/requestUrl() call");
  }
}

if (!startupMd.includes('"Multi-step"') || !startupMd.includes("openTask")) {
  fail("startup-lifeos.md openTask", 'startup-lifeos.md openTask() must include "Multi-step" mode');
}

{
  const viewResetTargets = [
    { rel: "99_Meta/Views/home-header/view.js", src: homeHeaderJs, mountToken: "dv.container.createDiv" },
    { rel: "99_Meta/Views/home-today/view.js", src: homeTodayJs, mountToken: "dv.container.createDiv" },
    { rel: "99_Meta/Views/home-wallet/view.js", src: homeWalletJs, mountToken: "dv.container.createDiv" },
    { rel: "99_Meta/Views/area-header/view.js", src: areaHeaderJs, mountToken: "dv.container.appendChild" },
    { rel: "99_Meta/Views/area-tasks/view.js", src: areaTasksJs, mountToken: "dv.container.appendChild" },
    { rel: "99_Meta/Views/wallet-hub/view.js", src: walletHubJs, mountToken: "dv.container.createDiv" }
  ];
  let resetFailed = false;
  for (const { rel, src, mountToken } of viewResetTargets) {
    const resetIdx = src.indexOf('dv.container.textContent = ""');
    const mountIdx = src.indexOf(mountToken);
    if (resetIdx === -1 || (mountIdx !== -1 && resetIdx > mountIdx)) {
      resetFailed = true;
      fail("views.containerReset", `${rel} must clear dv.container.textContent = "" before mounting`);
    }
  }
  if (!resetFailed) {
    ok('views.containerReset: home-header, home-today, home-wallet, area-header, area-tasks & wallet-hub clear dv.container.textContent = "" before mounting');
  }
}
if (errors.length === runtimeViewsErrBefore) {
  const walletHubLines = walletHubJs ? walletHubJs.split(/\r?\n/).length : 0;
  ok(`Templates, Scripts, startup-lifeos, area-header, area-tasks & wallet-hub (${walletHubLines} lines <= 220) syntax and invariants verified`);
}

// 9. 00_Home.md + home-{header,today}/view.js required blocks, schema, empty states & headings
const homeSurfaceErrBefore = errors.length;
const homeSurface = `${homeMd}\n${homeHeaderJs}\n${homeTodayJs}`;
for (const req of [
  "> [!bento-header]",
  "> [!bento-today] Today",
  "> [!bento-wallet] Wallet",
  'dv.view("99_Meta/Views/home-header")',
  'dv.view("99_Meta/Views/home-today")',
  'dv.view("99_Meta/Views/home-wallet")'
]) {
  if (!homeMd.includes(req)) {
    fail("00_Home.md layout", `Missing ${req}`);
  }
}
for (const req of [
  "LIFEOS_SCHEMA",
  "window.__lifeosModals",
  "No tasks for today",
  "All tasks for today are done",
  "lo-empty--done",
  "bento-task-badge--prio",
  "Rhythm",
  "schemaVersion: 5",
  "dailyTargetPts",
  "pts28",
  "daySpherePts28",
  "todayP1Done",
  'curveId: "step-1500"'
]) {
  if (!homeSurface.includes(req)) {
    fail("Home surface content", `Missing ${req}`);
  }
}
for (const forbidden of ["\u0420\u0438\u0442\u043c", "\u0422\u0435\u043c\u043f", "Pace", "active14", "rhythmPct", "03_Knowledge", "Knowledge.base", "bento-ideas", "sao-piecewise"]) {
  if (homeSurface.includes(forbidden)) {
    fail("Home surface cleanup", `Forbidden leftover "${forbidden}" in Home surface`);
  }
}
const homeCallouts = Array.from(homeMd.matchAll(/^>\s*\[!([^\]]+)\]/gm), (m) => m[1].trim());
const expectedHomeCallouts = ["bento-header", "bento-today", "bento-wallet"];
if (JSON.stringify(homeCallouts) !== JSON.stringify(expectedHomeCallouts)) {
  fail("00_Home.md callouts", `Expected strictly ${expectedHomeCallouts.join(", ")}, got ${homeCallouts.join(", ")}`);
}
if (/\b(?:fetch|requestUrl)\s*\(/.test(homeSurface)) {
  fail("Home surface network", "Forbidden external fetch()/requestUrl() call in Home surface");
}
{
  const fxErrBefore = errors.length;
  const walletSources = [
    { label: "wallet-core.js", src: walletCoreJs },
    { label: "home-wallet/view.js", src: homeWalletJs },
    { label: "wallet-hub/view.js", src: walletHubJs }
  ];
  for (const { label, src } of walletSources) {
    if (/\bfetch\s*\(/.test(src) || /\brequestUrl\s*\(/.test(src)) {
      fail("wallet.zeroNetwork", `Forbidden network call (fetch/requestUrl) in ${label}`);
    }
    const urls = src.match(/https?:\/\/[^\s"'`<>)]+/g) || [];
    for (const u of urls) {
      if (u === "http://www.w3.org/2000/svg") continue;
      fail("wallet.zeroNetwork", `Unexpected external URL in ${label}: ${u}`);
    }
  }
  if (errors.length === fxErrBefore) {
    ok("wallet.zeroNetwork: 0 fetch(), 0 requestUrl(), and 0 external URLs across all 3 wallet JS files (100% offline)");
  }
}
if (homeSurface.includes("openLifeosModal")) {
  fail("Home surface dedup", "Forbidden duplicated openLifeosModal in Home surface");
}
if (homeSurface.includes("const ptsForLevel") || homeSurface.includes("const getEffectiveTaskWeight")) {
  fail("Home surface single-source-of-truth", "Forbidden duplicated progression math in Home surface");
}
if (errors.length === homeSurfaceErrBefore) {
  ok("00_Home.md 3 flat callouts + dv.view(home-{header,today,wallet}), 0 network calls across Home surface & window.__lifeosModals delegation verified");
}

// 10. Area hubs: flat showcase structure, 1-word titles, area-header/area-tasks & 0 .base embeds
const areaHubsErrBefore = errors.length;
const areaExpectations = {
  "01_Areas/Tech.md": { title: "Tech", slug: "tech" },
  "01_Areas/Career.md": { title: "Career", slug: "career" },
  "01_Areas/Health.md": { title: "Health", slug: "health" },
  "01_Areas/Life.md": { title: "Life", slug: "life" }
};
for (const [rel, exp] of Object.entries(areaExpectations)) {
  const txt = readRel(rel) || "";
  if (!txt.includes(`title: ${exp.title}`)) {
    fail(`${rel} title`, `Expected title: ${exp.title}`);
  }
  if (!txt.includes(`cssclasses: [area-hub, area-${exp.slug}]`)) {
    fail(`${rel} cssclasses`, `Expected cssclasses: [area-hub, area-${exp.slug}]`);
  }
  if (!txt.includes('await dv.view("99_Meta/Views/area-header")')) {
    fail(`${rel} header view`, 'Missing await dv.view("99_Meta/Views/area-header")');
  }
  if (!txt.includes('await dv.view("99_Meta/Views/area-tasks")')) {
    fail(`${rel} tasks view`, 'Missing await dv.view("99_Meta/Views/area-tasks")');
  }
  if (txt.includes("> [!")) {
    fail(`${rel} callout`, "Area hub must be flat Markdown without Callout wrappers");
  }
  const embeds = txt.match(/!\[\[98_Bases\/[^\]]+\.base[^\]]*\]\]/g) || [];
  if (embeds.length !== 0) {
    fail(`${rel} embeds count`, `Expected 0 .base embeds, found ${embeds.length}`);
  }
}
if (errors.length === areaHubsErrBefore) {
  ok("All 4 Area hubs have flat showcase structure, 1-word titles, area-header/area-tasks & 0 .base embeds");
}

// 11. Bases embed resolution check
const basesCheckErrBefore = errors.length;
const baseViewsMap = new Map();
for (const rel of listRelFiles("98_Bases", ".base")) {
  const txt = readRel(rel) || "";
  const views = new Set();
  const re = /^\s+name:\s*(.+?)\s*$/gm;
  let vm;
  while ((vm = re.exec(txt)) !== null) {
    views.add(vm[1].replace(/^["']|["']$/g, ""));
  }
  baseViewsMap.set(rel, views);
}
const mdFilesToCheckEmbeds = [
  "00_Home.md",
  ...listRelFiles("01_Areas", ".md"),
  ...listRelFiles("02_Tasks", ".md"),
  ...listRelFiles("98_Bases", ".md"),
  ...listRelFiles("99_Meta/Templates", ".md")
];
const embedViewRe = /!\[\[(98_Bases\/[^\]#|]+\.base)#([^\]|]+)/g;
for (const rel of mdFilesToCheckEmbeds) {
  const txt = readRel(rel) || "";
  let em;
  while ((em = embedViewRe.exec(txt)) !== null) {
    const targetBase = em[1];
    const targetView = em[2].trim();
    const knownViews = baseViewsMap.get(targetBase);
    if (!knownViews || !knownViews.has(targetView)) {
      fail(`${rel} base embed`, `View "${targetView}" not found in ${targetBase}`);
    }
  }
}
const jsBaseLinkRe = /["'](98_Bases\/[^"'#|]+\.base)#([^"'|]+)["']/g;
for (const rel of walkRelFiles("99_Meta/Views")) {
  const txt = readRel(rel) || "";
  let jm;
  while ((jm = jsBaseLinkRe.exec(txt)) !== null) {
    const targetBase = jm[1];
    const targetView = jm[2].trim();
    const knownViews = baseViewsMap.get(targetBase);
    if (!knownViews || !knownViews.has(targetView)) {
      fail(`${rel} JS base link`, `View "${targetView}" not found in ${targetBase}`);
    }
  }
}
if (errors.length === basesCheckErrBefore) {
  ok("Bases #View embeds/links verified");
}

// 11b. schema.priorityConsistency
const CANONICAL_MULTISTEP_PRIORITIES = ["Max", "High", "Medium"];
const CANONICAL_TASK_PRIORITIES = ["Max", "High", "Medium", "Low"];
let prioFailed = false;
const agentsMd = hasAgentsMd ? (readRel("AGENTS.md") || "") : "";
if (hasAgentsMd) {
  for (const p of CANONICAL_MULTISTEP_PRIORITIES) {
    if (!agentsMd.includes(p)) {
      prioFailed = true;
      fail("schema.priorityConsistency", `AGENTS.md missing canonical multi-step priority "${p}"`);
    }
  }
}
for (const p of CANONICAL_TASK_PRIORITIES) {
  if (!startupMd.includes(`value: "${p}"`)) {
    prioFailed = true;
    fail("schema.priorityConsistency", `startup-lifeos.md missing canonical task priority value "${p}"`);
  }
}
const msPrioBlockMatch = startupMd.match(/multiStepPriorities:\s*\[([\s\S]*?)\]/);
if (!msPrioBlockMatch) {
  prioFailed = true;
  fail("schema.priorityConsistency", "startup-lifeos.md missing LIFEOS_SCHEMA.multiStepPriorities");
} else {
  for (const p of CANONICAL_MULTISTEP_PRIORITIES) {
    if (!msPrioBlockMatch[1].includes(`value: "${p}"`)) {
      prioFailed = true;
      fail("schema.priorityConsistency", `startup-lifeos.md multiStepPriorities missing "${p}"`);
    }
  }
  if (msPrioBlockMatch[1].includes('value: "Low"')) {
    prioFailed = true;
    fail("schema.priorityConsistency", 'startup-lifeos.md multiStepPriorities must not include "Low"');
  }
}
if (hasAgentsMd && (agentsMd.includes("`priority` (`P1`–`P4`)") || agentsMd.includes("`Critical`|`High`|`Medium`|`Low`") || agentsMd.includes("`Critical`"))) {
  prioFailed = true;
  fail("schema.priorityConsistency", "AGENTS.md still documents legacy Critical/4-level project priority enum");
}
if (!startupMd.includes('dueValue ? `due: ${dueValue}` : "due:"')) {
  prioFailed = true;
  fail("schema.priorityConsistency", "startup-lifeos.md openTask multi-step mode must always emit due: field");
}
for (const msRel of listRelFiles("02_Tasks", ".md")) {
  const fm = extractFrontmatter(readRel(msRel) || "");
  const pm = fm.match(/^priority:\s*(.+?)\s*$/m);
  const val = pm ? pm[1].trim().replace(/^["']|["']$/g, "") : "";
  if (!CANONICAL_MULTISTEP_PRIORITIES.includes(val)) {
    prioFailed = true;
    fail("schema.priorityConsistency", `${msRel} has non-canonical priority "${val}" (expected Max/High/Medium)`);
  }
}
if (!prioFailed) {
  ok(`schema.priorityConsistency: ${hasAgentsMd ? "AGENTS.md, " : ""}startup-lifeos.md (P1-P4 daily, P1-P3 multi-step) & 02_Tasks/*.md aligned`);
}

// 13. tpl-daily.md & non-editable daily navigation bar
const tplDailyErrBefore = errors.length;
const tplDaily = readRel("99_Meta/Templates/tpl-daily.md") || "";
if (/^#\s+/m.test(tplDaily)) {
  fail("tpl-daily.md H1", "Duplicate H1 heading found");
}
for (const req of [
  "window.moment",
  "## Tasks",
  "## Notes"
]) {
  if (!tplDaily.includes(req)) {
    fail("tpl-daily.md content", `Missing ${req}`);
  }
}
if (/^#{2,3}\s+Extra\b/im.test(tplDaily)) {
  fail("tpl-daily.md forbidden", "Forbidden Extra subsection heading in tpl-daily.md");
}
for (const forbidden of ["[[00_Home|\u0413\u043b\u0430\u0432\u043d\u0430\u044f]]", "## \u0424\u043e\u043a\u0443\u0441 \u0434\u043d\u044f", "## \u0417\u0430\u043c\u0435\u0442\u043a\u0438 \u0434\u043d\u044f", "## \u0418\u0442\u043e\u0433 \u0432\u0435\u0447\u0435\u0440\u0430"]) {
  if (tplDaily.includes(forbidden)) {
    fail("tpl-daily.md forbidden", `Forbidden token "${forbidden}" in tpl-daily.md`);
  }
}
const startupDailyNavSrc = readRel("99_Meta/Templates/startup-lifeos.md") || "";
if (!startupDailyNavSrc.includes("lifeos-daily-nav")) {
  fail("startup-lifeos.md daily nav", "Missing lifeos-daily-nav injector in startup-lifeos.md");
}
const notesCssDailyNavSrc = readRel(".obsidian/snippets/40-lifeos-notes.css") || "";
if (!notesCssDailyNavSrc.includes("lifeos-daily-nav")) {
  fail("40-lifeos-notes.css daily nav", "Missing lifeos-daily-nav styles in 40-lifeos-notes.css");
}
if (errors.length === tplDailyErrBefore) {
  ok("tpl-daily.md unified format & non-editable lifeos-daily-nav verified");
}

// 14. Multi-step task notes hygiene (no Related.base / ## Related Notes), 1-word area aliases & disk tails
const projHygieneErrBefore = errors.length;
const multiStepFiles = listRelFiles("02_Tasks", ".md");
if (fs.existsSync(path.join(VAULT_ROOT, "98_Bases/Related.base"))) {
  fail("98_Bases/Related.base", "Removed base file 98_Bases/Related.base still exists");
}
for (const rel of multiStepFiles) {
  const txt = readRel(rel) || "";
  if (txt.includes("Related.base") || /^##\s+Related Notes\s*$/im.test(txt)) {
    fail(`${rel} Related Notes`, "Contains removed Related.base or ## Related Notes section");
  }
  if (/```base\b/.test(txt)) {
    fail(`${rel} local base block`, "Contains legacy inline ```base block");
  }
  if (txt.includes("\u0422\u0435\u0445\u043d\u043e\u043b\u043e\u0433\u0438\u0438 \u0438 \u043a\u043e\u0434")) {
    fail(`${rel} legacy alias`, "Contains legacy Russian sphere alias");
  }
}
if (
  fs.existsSync(path.join(VAULT_ROOT, "Untitled.md")) ||
  fs.existsSync(path.join(VAULT_ROOT, "Untitled 1.md")) ||
  fs.existsSync(path.join(VAULT_ROOT, "\u0411\u0435\u0437 \u043d\u0430\u0437\u0432\u0430\u043d\u0438\u044f.md")) ||
  fs.existsSync(path.join(VAULT_ROOT, "\u0411\u0435\u0437 \u043d\u0430\u0437\u0432\u0430\u043d\u0438\u044f 1.md"))
) {
  fail("Root untitled note", "Untitled.md or legacy untitled note still exists");
}
for (const rel of walkRelFiles("04_Daily").filter((f) => f.endsWith(".md"))) {
  const dailyTxt = readRel(rel) || "";
  const h1Count = (dailyTxt.match(/^#\s+/gm) || []).length;
  if (h1Count > 1 || dailyTxt.includes("## Inbox")) {
    fail(`${rel} format`, "Contains duplicate H1 or legacy ## Inbox");
  }
}
if (errors.length === projHygieneErrBefore) {
  ok("Multi-step notes hygiene (no Related.base), 1-word area aliases & disk cleanup verified");
}

// 15. Obsidian & plugin configs (task-count, daily-notes, templater, workspaces, appearance fonts)
const obsidianCfgErrBefore = errors.length;
const taskCountRaw = readRel(".obsidian/plugins/task-count/data.json");
if (taskCountRaw) {
  const tc = JSON.parse(taskCountRaw);
  if (tc.autoTasksCount !== true) {
    fail("task-count/data.json", "Expected autoTasksCount: true");
  }
  const doneSt = Array.isArray(tc.completedTasksStatuses) ? tc.completedTasksStatuses : [];
  if (!doneSt.includes("x") || !doneSt.includes("X")) {
    fail("task-count/data.json", 'Expected completedTasksStatuses to include "x" and "X"');
  }
}
const dailyNotesRaw = readRel(".obsidian/daily-notes.json");
const templaterRaw = readRel(".obsidian/plugins/templater-obsidian/data.json");
if (dailyNotesRaw && templaterRaw) {
  const dn = JSON.parse(dailyNotesRaw);
  const tp = JSON.parse(templaterRaw);
  if (dn.folder !== "04_Daily" || dn.template !== "" || dn.format !== "YYYY-MM/YYYY-MM-DD") {
    fail("daily-notes.json", `Expected folder=04_Daily, template="", format=YYYY-MM/YYYY-MM-DD`);
  }
  const hasDailyFolderTpl = (tp.folder_templates || []).some(
    (ft) => ft.folder === "04_Daily" && ft.template === "99_Meta/Templates/tpl-daily.md"
  );
  if (!hasDailyFolderTpl) {
    fail("templater-obsidian/data.json", "Missing 04_Daily -> tpl-daily.md folder_template");
  }
  if (!(tp.startup_templates || []).includes("99_Meta/Templates/startup-lifeos.md")) {
    fail("templater-obsidian/data.json", "Missing startup-lifeos.md in startup_templates");
  }
}
const workspacesFull = path.join(VAULT_ROOT, ".obsidian/workspaces.json");
if (fs.existsSync(workspacesFull)) {
  const workspacesRaw = fs.readFileSync(workspacesFull, "utf8");
  JSON.parse(workspacesRaw);
  if (workspacesRaw.includes("lucide-ghost")) {
    fail("workspaces.json", "Contains ghost tabs (lucide-ghost) for disabled core plugins");
  }
}
if (appearanceRaw) {
  const appearance = JSON.parse(appearanceRaw);
  for (const fk of ["interfaceFontFamily", "textFontFamily", "monospaceFontFamily"]) {
    if (appearance[fk]) {
      fail("appearance.json", `Font override ${fk} should be empty`);
    }
  }
}
if (errors.length === obsidianCfgErrBefore) {
  ok("Obsidian configs (task-count, daily-notes Single Owner, workspaces, appearance fonts) verified");
}

// 16. Patch 7: 03_Knowledge surgical removal guard
{
  let kbRemovedFailed = false;
  const removedPaths = [
    "03_Knowledge",
    "98_Bases/Knowledge.base",
    "99_Meta/Templates/tpl-note.md",
    "99_Meta/Templates/dispatcher-new-note.md"
  ];
  for (const rel of removedPaths) {
    if (fs.existsSync(path.join(VAULT_ROOT, rel))) {
      kbRemovedFailed = true;
      fail("knowledge.removed", `Removed path still exists: ${rel}`);
    }
  }
  const forbiddenKbTokens = ["03_Knowledge", "openNote", "knowledgeCount", "hub-kb", "hub-half"];
  const kbCleanFiles = [
    "99_Meta/Templates/startup-lifeos.md",
    "99_Meta/Views/area-header/view.js",
    ...listRelFiles("01_Areas", ".md"),
    ".obsidian/plugins/templater-obsidian/data.json",
    ...(hasAgentsMd ? ["AGENTS.md"] : [])
  ];
  for (const rel of kbCleanFiles) {
    const txt = readRel(rel) || "";
    for (const tok of forbiddenKbTokens) {
      if (txt.includes(tok)) {
        kbRemovedFailed = true;
        fail("knowledge.removed", `Forbidden token "${tok}" found in ${rel}`);
      }
    }
  }
  if (!kbRemovedFailed) {
    ok("knowledge.removed: 4 Knowledge paths deleted & 0 leftover tokens in JS/Bases/Areas/Templater/AGENTS");
  }
}

// 16b. Study sphere removal guard (4-sphere architecture)
{
  let studyRemovedFailed = false;
  const removedStudyPaths = [
    "01_Areas/Study.md",
    "99_Meta/Covers/area-study.webp"
  ];
  for (const rel of removedStudyPaths) {
    if (fs.existsSync(path.join(VAULT_ROOT, rel))) {
      studyRemovedFailed = true;
      fail("study.removed", `Removed path still exists: ${rel}`);
    }
  }
  const studyTokenRe = /\bstudy\b/i;
  const studyCleanFiles = [
    ...(hasAgentsMd ? ["AGENTS.md"] : []),
    ...(fs.existsSync(path.join(VAULT_ROOT, "README.md")) ? ["README.md"] : []),
    ...listRelFiles("01_Areas", ".md"),
    ...walkRelFiles("98_Bases"),
    ...walkRelFiles("99_Meta/Templates"),
    ...walkRelFiles("99_Meta/Views"),
    ...expectedSnippets.map((s) => `.obsidian/snippets/${s}`)
  ];
  for (const rel of studyCleanFiles) {
    const txt = readRel(rel) || "";
    if (studyTokenRe.test(txt)) {
      studyRemovedFailed = true;
      fail("study.removed", `Forbidden Study sphere token found in ${rel}`);
    }
  }
  if (!studyRemovedFailed) {
    ok("study.removed: Study area & cover deleted & 0 leftover tokens in CSS/JS/Bases/Areas/Templates/AGENTS");
  }
}

// 16b2. Hobby sphere removal guard (4-sphere Model C)
{
  let hobbyRemovedFailed = false;
  const removedHobbyPaths = [
    "01_Areas/Hobby.md",
    "99_Meta/Covers/area-hobby.webp"
  ];
  for (const rel of removedHobbyPaths) {
    if (fs.existsSync(path.join(VAULT_ROOT, rel))) {
      hobbyRemovedFailed = true;
      fail("hobby.removed", `Removed path still exists: ${rel}`);
    }
  }
  const hobbyTokenRe = /\bhobby\b/i;
  const hobbyCleanFiles = [
    ...(hasAgentsMd ? ["AGENTS.md"] : []),
    ...listRelFiles("01_Areas", ".md"),
    "99_Meta/Views/home-today/view.js",
    ".obsidian/snippets/10-lifeos-core.css",
    ".obsidian/snippets/20-bento-home.css",
    ".obsidian/snippets/40-lifeos-notes.css"
  ];
  for (const rel of hobbyCleanFiles) {
    const txt = readRel(rel) || "";
    if (hobbyTokenRe.test(txt)) {
      hobbyRemovedFailed = true;
      fail("hobby.removed", `Forbidden active Hobby sphere token found in ${rel}`);
    }
  }
  if (!hobbyRemovedFailed) {
    ok("hobby.removed: Hobby area & cover deleted & 0 leftover tokens in CSS/home-today/Areas/AGENTS");
  }
}

// 16c. Resources & Home Projects/Resources removal guard
{
  let resRemovedFailed = false;
  const removedResPaths = [
    "03_Resources",
    "98_Bases/Resources.base",
    "99_Meta/WebClipper"
  ];
  for (const rel of removedResPaths) {
    if (fs.existsSync(path.join(VAULT_ROOT, rel))) {
      resRemovedFailed = true;
      fail("resources.removed", `Removed path still exists: ${rel}`);
    }
  }
  const forbiddenResTokens = [
    "03_Resources",
    "Resources.base",
    "WebClipper",
    "resourcesCount",
    "hub-res",
    "bento-resources",
    "bento-projects"
  ];
  const resCleanFiles = [
    ...(hasAgentsMd ? ["AGENTS.md"] : []),
    "00_Home.md",
    ...listRelFiles("01_Areas", ".md"),
    ...walkRelFiles("98_Bases"),
    ...walkRelFiles("99_Meta/Templates"),
    ...walkRelFiles("99_Meta/Views"),
    "99_Meta/Audit_Attachments.md",
    ...expectedSnippets.map((s) => `.obsidian/snippets/${s}`),
    ".obsidian/plugins/templater-obsidian/data.json"
  ];
  for (const rel of resCleanFiles) {
    const txt = readRel(rel) || "";
    for (const tok of forbiddenResTokens) {
      if (txt.includes(tok)) {
        resRemovedFailed = true;
        fail("resources.removed", `Forbidden token "${tok}" found in ${rel}`);
      }
    }
  }
  if (!resRemovedFailed) {
    ok("resources.removed: 3 Resources paths deleted & 0 leftover tokens in active system files");
  }
}

// 16d. Phase 3: Legacy Projects removal guard
{
  let projRemovedFailed = false;
  const removedProjPaths = [
    "02_Projects",
    "98_Bases/Projects.base",
    "98_Bases/Area_Hub.base",
    "99_Meta/Views/campaign-board",
    "99_Meta/Templates/tpl-project.md"
  ];
  for (const rel of removedProjPaths) {
    if (fs.existsSync(path.join(VAULT_ROOT, rel))) {
      projRemovedFailed = true;
      fail("projects.removed", `Retired path still exists: ${rel}`);
    }
  }
  const forbiddenProjTokens = [
    "02_Projects",
    "Projects.base",
    "Area_Hub.base",
    "campaign-board",
    "tpl-project",
    "openProject"
  ];
  const projCleanFiles = [
    ...(hasAgentsMd ? ["AGENTS.md"] : []),
    "00_Home.md",
    ...listRelFiles("01_Areas", ".md"),
    ...walkRelFiles("98_Bases"),
    ...walkRelFiles("99_Meta/Templates"),
    ...walkRelFiles("99_Meta/Views"),
    "99_Meta/Audit_Attachments.md",
    ...expectedSnippets.map((s) => `.obsidian/snippets/${s}`),
    ".obsidian/plugins/templater-obsidian/data.json",
    ".gitignore"
  ].filter(
    (rel) =>
      !removedProjPaths.some(
        (rp) => rel === rp || rel.startsWith(`${rp}/`)
      )
  );
  for (const rel of projCleanFiles) {
    const txt = readRel(rel) || "";
    for (const tok of forbiddenProjTokens) {
      if (txt.includes(tok)) {
        projRemovedFailed = true;
        fail("projects.removed", `Forbidden token "${tok}" found in ${rel}`);
      }
    }
  }
  if (!projRemovedFailed) {
    ok("projects.removed: 5 retired paths deleted & 0 leftover tokens in active system files");
  }
}

// 17. L1: strict i18n.zeroCyrillic gate across all system files (zero allowlist)
{
  const cyrillicRe = /[\u0400-\u04FF]/;
  const systemFiles = [
    ...(hasAgentsMd ? ["AGENTS.md"] : []),
    ...(fs.existsSync(path.join(VAULT_ROOT, "README.md")) ? ["README.md"] : []),
    "00_Home.md",
    ".gitattributes",
    ...(fs.existsSync(path.join(VAULT_ROOT, ".stignore-shared")) ? [".stignore-shared"] : []),
    ...listRelFiles("01_Areas", ".md"),
    ...walkRelFiles("98_Bases"),
    ...walkRelFiles("99_Meta/Templates"),
    ...walkRelFiles("99_Meta/Views"),
    "99_Meta/Audit_Attachments.md",
    ...expectedSnippets.map((s) => `.obsidian/snippets/${s}`)
  ];

  const violations = [];
  for (const rel of systemFiles) {
    const txt = readRel(rel);
    if (txt == null) continue;
    const lines = txt.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (cyrillicRe.test(lines[i])) {
        violations.push(`${rel}:${i + 1} -> ${lines[i].trim().slice(0, 80)}`);
      }
    }
  }

  if (violations.length > 0) {
    for (const v of violations) {
      fail("i18n.zeroCyrillic", v);
    }
  } else {
    ok(`i18n.zeroCyrillic: strictly 0 Cyrillic characters across ${systemFiles.length} system files (zero allowlist)`);
  }
}

// 19. Syntax & P1 invariants for dispatcher-new-task & startup-lifeos
{
  const synErrBefore = errors.length;
  const dispMatch = dispatcherMd.match(/^<%\*([\s\S]*?)-?%>\s*$/);
  if (!dispMatch) {
    fail("dispatcher-new-task.md syntax", "Expected single Templater <%* ... -%> script block");
  } else {
    try {
      new Function(`return (async () => {\n${dispMatch[1]}\n})`);
    } catch (err) {
      fail("dispatcher-new-task.md syntax", err.message);
    }
  }

  const autoPreviewLineMatch = startupMd.match(/const AUTO_PREVIEW_CLASSES\s*=\s*\[[^\]]*\]/);
  if (!autoPreviewLineMatch || !autoPreviewLineMatch[0].includes('"area-hub"')) {
    fail("startup-lifeos.md autoPreview", 'AUTO_PREVIEW_CLASSES must include "area-hub"');
  }
  if (!startupMd.includes("syncTaskCountIfNeeded")) {
    fail("startup-lifeos.md task-count", "Missing syncTaskCountIfNeeded helper");
  }
  const countDailyMatch = startupMd.match(/const countDailyTasks\s*=\s*\([\s\S]*?\n\s*\};/);
  if (
    !countDailyMatch ||
    !countDailyMatch[0].includes('" "') ||
    !countDailyMatch[0].includes('"x"') ||
    !countDailyMatch[0].includes('"X"')
  ) {
    fail("startup-lifeos.md countDailyTasks", 'countDailyTasks must whitelist " ", "x", and "X"');
  }

  if (errors.length === synErrBefore) {
    ok("syntax.dispatcherAndStartup: dispatcher-new-task.md & startup P1 guards verified");
  }
}

// 20. Daily notes YAML & task count consistency
{
  const dailyErrBefore = errors.length;
  const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;
  const flatDailyFiles = listRelFiles("04_Daily", ".md");
  if (flatDailyFiles.length > 0) {
    fail("notes.dailyYamlAndTasks", `Flat root daily notes not allowed: ${flatDailyFiles.join(", ")}`);
  }
  const dailyFiles = walkRelFiles("04_Daily").filter((f) => f.endsWith(".md")).sort();
  if (dailyFiles.length === 0) {
    ok("notes.dailyYamlAndTasks: 0 daily notes present (clean template state)");
  }
  const monthlyDailyPathRe = /^04_Daily\/(\d{4}-\d{2})\/(\d{4}-\d{2}-\d{2})\.md$/;
  for (const rel of dailyFiles) {
    const pm = rel.match(monthlyDailyPathRe);
    if (!pm || !pm[2].startsWith(`${pm[1]}-`)) {
      fail("notes.dailyYamlAndTasks", `${rel} must match 04_Daily/YYYY-MM/YYYY-MM-DD.md`);
      continue;
    }
    const raw = readRel(rel) || "";
    const fm = extractFrontmatter(raw);
    if (!fm) {
      fail("notes.dailyYamlAndTasks", `${rel} missing YAML frontmatter`);
      continue;
    }
    const base = path.posix.basename(rel, ".md");
    const typeVal = getFmVal(fm, "type");
    const dateVal = getFmVal(fm, "date");
    if (typeVal !== "daily") {
      fail("notes.dailyYamlAndTasks", `${rel} expected type: daily, got "${String(typeVal)}"`);
    }
    if (!dateVal || !isoDateRe.test(dateVal) || (isoDateRe.test(base) && dateVal !== base)) {
      fail("notes.dailyYamlAndTasks", `${rel} invalid or mismatched date "${String(dateVal)}"`);
    }
    if (!/^##\s+Tasks\s*$/m.test(raw)) {
      fail("notes.dailyYamlAndTasks", `${rel} missing exact "## Tasks" heading`);
    }
    const counts = countMarkdownTasks(raw);
    for (const [k, expected] of [
      ["tasks_done", counts.done],
      ["tasks_total", counts.total],
      ["tasks_uncompleted", counts.open]
    ]) {
      const fmRaw = getFmVal(fm, k);
      if (fmRaw === null || !/^\d+$/.test(fmRaw) || Number(fmRaw) !== expected) {
        fail("notes.dailyYamlAndTasks", `${rel} ${k}="${String(fmRaw)}" does not match actual ${expected}`);
      }
    }
  }
  if (dailyFiles.length > 0 && errors.length === dailyErrBefore) {
    ok(`notes.dailyYamlAndTasks: all ${dailyFiles.length} 04_Daily/YYYY-MM/YYYY-MM-DD.md notes match YAML schema and task counts`);
  }
}

// 21. Multi-step task notes YAML, completed date & task count consistency
{
  const msErrBefore = errors.length;
  const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;
  const validStatuses = new Set(["Active", "Paused", "Done", "Archived"]);
  const validPriorities = new Set(["Max", "High", "Medium"]);
  const msFiles = listRelFiles("02_Tasks", ".md");
  for (const rel of msFiles) {
    const raw = readRel(rel) || "";
    const fm = extractFrontmatter(raw);
    if (!fm) {
      fail("notes.multiStepTaskYamlAndTasks", `${rel} missing YAML frontmatter`);
      continue;
    }
    if (/^[ \t]+\S+:/m.test(fm)) {
      fail("notes.multiStepTaskYamlAndTasks", `${rel} YAML must be flat (no nested objects)`);
    }
    if (getFmVal(fm, "type") !== "task") {
      fail("notes.multiStepTaskYamlAndTasks", `${rel} expected type: task`);
    }
    if (!getFmVal(fm, "title")) {
      fail("notes.multiStepTaskYamlAndTasks", `${rel} missing non-empty title`);
    }
    const areaVal = getFmVal(fm, "area") || "";
    if (!/^\[\[01_Areas\/[A-Za-z]+\|[A-Za-z]+\]\]$/.test(areaVal)) {
      fail("notes.multiStepTaskYamlAndTasks", `${rel} invalid area link "${areaVal}"`);
    }
    const statusVal = getFmVal(fm, "status") || "";
    if (!validStatuses.has(statusVal)) {
      fail("notes.multiStepTaskYamlAndTasks", `${rel} invalid status "${statusVal}"`);
    }
    const prioVal = getFmVal(fm, "priority") || "";
    if (!validPriorities.has(prioVal)) {
      fail("notes.multiStepTaskYamlAndTasks", `${rel} invalid priority "${prioVal}"`);
    }
    const createdVal = getFmVal(fm, "created") || "";
    if (!isoDateRe.test(createdVal)) {
      fail("notes.multiStepTaskYamlAndTasks", `${rel} invalid created date "${createdVal}"`);
    }
    if (!hasFmKey(fm, "due")) {
      fail("notes.multiStepTaskYamlAndTasks", `${rel} missing due field`);
    } else {
      const dueVal = getFmVal(fm, "due") || "";
      if (dueVal && !isoDateRe.test(dueVal)) {
        fail("notes.multiStepTaskYamlAndTasks", `${rel} invalid due date "${dueVal}"`);
      }
    }
    if (statusVal === "Done" || statusVal === "Archived") {
      const completedVal = getFmVal(fm, "completed") || "";
      if (!isoDateRe.test(completedVal)) {
        fail("notes.multiStepTaskYamlAndTasks", `${rel} status "${statusVal}" requires valid completed: YYYY-MM-DD`);
      }
    }
    if (hasFmKey(fm, "cover")) {
      fail("notes.multiStepTaskYamlAndTasks", `${rel} must not contain legacy cover key`);
    }
    if (hasFmKey(fm, "cssclasses")) {
      fail("notes.multiStepTaskYamlAndTasks", `${rel} must not contain legacy cssclasses key`);
    }
    if (raw.includes('dv.view("99_Meta/Views/campaign-board")')) {
      fail("notes.multiStepTaskYamlAndTasks", `${rel} must not contain campaign-board block`);
    }
    if (!/^##\s+Tasks\s*$/m.test(raw)) {
      fail("notes.multiStepTaskYamlAndTasks", `${rel} missing exact "## Tasks" heading`);
    }
    const counts = countMarkdownTasks(raw, { onlyTasksSection: true });
    for (const [k, expected] of [
      ["tasks_done", counts.done],
      ["tasks_total", counts.total],
      ["tasks_uncompleted", counts.open]
    ]) {
      const fmRaw = getFmVal(fm, k);
      if (fmRaw === null || !/^\d+$/.test(fmRaw) || Number(fmRaw) !== expected) {
        fail("notes.multiStepTaskYamlAndTasks", `${rel} ${k}="${String(fmRaw)}" does not match actual ${expected}`);
      }
    }
  }
  if (errors.length === msErrBefore) {
    ok(`notes.multiStepTaskYamlAndTasks: all ${msFiles.length} 02_Tasks/*.md notes match flat YAML schema, completed date & task counts`);
  }
}

// 22. Forbid legacy YAML keys & #-anchors pointing to 01_Areas/*
{
  const legacyErrBefore = errors.length;
  const legacyKeyRe = /^(?:area_code|banner|icon|deadline)\s*:/m;
  const areaAnchorRe = /\[\[01_Areas\/[^\]|#]+#[^\]]*\]\]/;
  const notesToScan = [
    "00_Home.md",
    "03_Wallet/Wallet.md",
    ...listRelFiles("01_Areas", ".md"),
    ...listRelFiles("02_Tasks", ".md"),
    ...walkRelFiles("04_Daily").filter((f) => f.endsWith(".md")),
    ...listRelFiles("06_Archive", ".md"),
    ...listRelFiles("99_Meta/Templates", ".md")
  ];
  for (const rel of notesToScan) {
    const raw = readRel(rel) || "";
    const fm = extractFrontmatter(raw);
    if (fm && legacyKeyRe.test(fm)) {
      const keyMatch = fm.match(legacyKeyRe);
      fail("notes.noLegacyKeysOrAreaAnchors", `${rel} contains forbidden YAML key "${keyMatch[0].trim()}"`);
    }
    if (areaAnchorRe.test(raw)) {
      fail("notes.noLegacyKeysOrAreaAnchors", `${rel} contains #-anchor in link targeting 01_Areas/*`);
    }
  }
  if (errors.length === legacyErrBefore) {
    ok(`notes.noLegacyKeysOrAreaAnchors: 0 legacy YAML keys (area_code/banner/icon/deadline) & 0 01_Areas/* #-anchors across ${notesToScan.length} files`);
  }
}

// 23. Wallet single-file contract (03_Wallet/Wallet.md)
{
  const walletErrBefore = errors.length;
  const walletRaw = readRel("03_Wallet/Wallet.md");
  if (walletRaw != null) {
    const fm = extractFrontmatter(walletRaw);
    if (!fm) {
      fail("wallet.contract", "03_Wallet/Wallet.md missing YAML frontmatter");
    } else {
      if (/^[ \t]+\S+:/m.test(fm)) {
        fail("wallet.contract", "03_Wallet/Wallet.md YAML must be flat (no nested objects)");
      }
      if (getFmVal(fm, "type") !== "wallet") {
        fail("wallet.contract", `Expected type: wallet, got "${String(getFmVal(fm, "type"))}"`);
      }
      const curVal = String(getFmVal(fm, "currency") || "").trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(curVal)) {
        fail("wallet.contract", `Expected 3-letter ISO currency (e.g. USD), got "${curVal}"`);
      }
      const ob = getFmVal(fm, "opening_balance");
      if (ob === null || !Number.isFinite(Number(ob))) {
        fail("wallet.contract", `Expected numeric opening_balance, got "${String(ob)}"`);
      }
      const createdVal = getFmVal(fm, "created") || "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(createdVal)) {
        fail("wallet.contract", `Expected created: YYYY-MM-DD, got "${createdVal}"`);
      }
      const hasNoteWalletClass =
        /^cssclasses:\s*\[[^\]]*\bnote-wallet\b[^\]]*\]\s*$/m.test(fm) ||
        /^cssclasses:\s*(?:\r?\n[ \t]+-[ \t]+[^\r\n]+)*\r?\n[ \t]+-[ \t]+["']?note-wallet["']?\s*$/m.test(fm);
      if (!hasNoteWalletClass) {
        fail("wallet.contract", "03_Wallet/Wallet.md must include cssclasses: [note-wallet]");
      }
    }
    if (!walletRaw.includes('dv.view("99_Meta/Views/wallet-hub")')) {
      fail("wallet.contract", '03_Wallet/Wallet.md missing dv.view("99_Meta/Views/wallet-hub") block');
    }
    if (!/^##\s+Recurring\s*$/m.test(walletRaw)) {
      fail("wallet.contract", "03_Wallet/Wallet.md missing ## Recurring section");
    }
    if (!/^##\s+Ledger\s*$/m.test(walletRaw)) {
      fail("wallet.contract", "03_Wallet/Wallet.md missing ## Ledger section");
    }
  }
  if (errors.length === walletErrBefore) {
    ok("wallet.contract: 03_Wallet/Wallet.md has flat YAML (type: wallet, ISO currency, opening_balance, cssclasses: [note-wallet]), dv.view(wallet-hub), ## Recurring & ## Ledger");
  }
}

console.log(`\nLifeOS Validation: ${checks.length} passed, ${errors.length} failed.`);
for (const line of checks) console.log("  " + line);
if (errors.length > 0) {
  console.error("\nErrors:");
  for (const err of errors) console.error("  " + err);
  process.exit(1);
}
