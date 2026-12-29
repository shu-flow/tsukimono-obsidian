# Tsukimono Obsidian

A local-first desktop Obsidian workspace template built on vanilla Obsidian **Default Dark** with no external themes, 3 lightweight community plugins (`Dataview`, `Templater`, `Task Count`), 5 ordered OKLCH CSS snippets, DataviewJS views, and a zero-dependency **44-check** Node.js regression validator.

> **Platform Scope:** Calibrated for desktop **1920x1080 at 100% scale** (English Obsidian UI, built-in `Default Dark`). Mobile layouts and third-party themes are intentionally excluded.

## Core Modules

- **Home Bento (`00_Home.md`)**: Three flat callouts (`bento-header`, `bento-today`, `bento-wallet`) powered by `99_Meta/Views/home-{header,today,wallet}/view.js` — daily cockpit with a **28-day** SVG `Rhythm` chart, 4-sphere **14-day** resonance rings, inline multi-step tasks, and a unified `Wallet` card with quick-add, recurring bills, and a dynamic Cash Flow chart.
- **4 Area Hubs (`01_Areas/`)**: `Tech`, `Career`, `Health`, and `Life` — single-column hubs with local WebP covers (`99_Meta/Covers/area-*.webp`), `area-header` and `area-tasks` views, and automatic Reading View switching.
- **Multi-Step Tasks (`02_Tasks/`)**: Flat-YAML task notes (`type: task`, statuses `Active` / `Paused` / `Done` / `Archived`, priorities `P1`–`P3` mapped to `Max` / `High` / `Medium`, optional `due: YYYY-MM-DD`, `## Tasks`). Surfaced inline inside `Today` and created via the `+ Task` modal (`Alt+T`).
- **Single-File Wallet (`03_Wallet/Wallet.md`)**: Personal finance ledger (`type: wallet`, `currency: USD` default — configurable via YAML for `USD` / `EUR` / `GBP` / `RUB` or any 3-letter ISO code, `opening_balance`, `## Recurring`, `## Ledger`) backed by shared `99_Meta/Views/wallet-core.js`, `home-wallet`, and `wallet-hub` views.
- **Monthly Daily Notes (`04_Daily/`)**: Stored as `04_Daily/YYYY-MM/YYYY-MM-DD.md` (`Alt+D`), rendered with a non-editable `.lifeos-daily-nav` masthead (`## Tasks` and `## Notes`) and automatic **14-day carryover** of unfinished tasks in `startup-lifeos.md` (with a brief summary `Notice`).
- **Review & Hygiene**: `98_Bases/Weekly_Review.md` (weekly review checklist) and `99_Meta/Audit_Attachments.md` (unused/orphan attachment audit, excluding `99_Meta/Attachments/Heavy/`).

## Progression (`step-1500`) & Priority Weights

Task completion feeds the 4-sphere `step-1500` progression curve (`Lv.100 = 1500`, `resonanceCap = 4` pts per 14 days):

| Priority | Daily Weight | Multi-Step Tier (`02_Tasks/`) |
| :--- | :---: | :--- |
| **P1** (first 3/day; extra `P1` = `0.65`) | `1.00` | `Max` |
| **P2** | `0.65` | `High` |
| **P3** | `0.30` | `Medium` |
| **P4** | `0.15` | — |
| **Unprioritized (daily, top-level)** | `0.15` | — |
| **Unprioritized (subtask / `02_Tasks/` step)** | `0.00` | — |

Completing a multi-step task in `02_Tasks/` (`Done` or `Archived` with a valid `completed` date and `>= 3` eligible steps) awards capped completion XP directly to its sphere total without skewing the 28-day `Rhythm` chart or 14-day resonance rings.

## Vault Structure

```text
.
├── .obsidian/                # Pre-wired JSON configs, hotkeys, plugin data.json, 5 CSS snippets
├── 00_Home.md                # Home Bento dashboard (Reading View)
├── 01_Areas/                 # 4 Area hubs: Tech, Career, Health, Life
├── 02_Tasks/                 # Multi-step task notes (clean via .gitkeep)
├── 03_Wallet/                # Single-file Wallet.md ledger
├── 04_Daily/                 # Monthly daily notes YYYY-MM/YYYY-MM-DD.md (clean via .gitkeep)
├── 06_Archive/               # Archive folder (clean via .gitkeep; 05_* intentionally reserved)
├── 98_Bases/                 # Weekly_Review.md checklist
├── 99_Meta/
│   ├── Attachments/          # Vault attachments (clean via .gitkeep)
│   ├── Audit_Attachments.md  # Attachment hygiene DataviewJS audit
│   ├── Covers/               # 4 local WebP area covers (<= 100 KB each)
│   ├── Scripts/              # validate-lifeos.mjs (44-check Node.js validator)
│   ├── Templates/            # startup-lifeos.md, tpl-daily.md, dispatcher-new-task.md
│   └── Views/                # wallet-core.js + 6 DataviewJS view modules
├── LICENSE                   # MIT License
└── README.md
```

## CSS Architecture

All styling lives in 5 strictly ordered snippets in `.obsidian/appearance.json` on top of Obsidian `Default Dark`:

| Order | Snippet | Role | `!important` Budget |
| :---: | :--- | :--- | :---: |
| 1 | `00-wallpaper.css` | Embedded Tokyo Night Base64 WebP backdrop | `0` |
| 2 | `10-lifeos-core.css` | OKLCH/APCA tokens for 4 spheres & priorities, modals, sidebar folder hiding | `0` |
| 3 | `15-lifeos-typography.css` | `IBM Plex Sans Var` / `IBM Plex Mono Var` cascade and Reading View scale | `0` |
| 4 | `20-bento-home.css` | 2D Bento Grid layout and dark-glass cockpit optics for `00_Home.md` | `<= 15` (`11` used) |
| 5 | `40-lifeos-notes.css` | Area hubs, `Wallet`, `Daily` navigation, and internal note polish | `0` |

## Quick Start

### Prerequisites

- **Obsidian 1.15.1+** (verified on **1.16.2**, English UI, built-in `Default Dark` theme)
- **Node.js 18+** (for the regression validator)
- **Local Variable Fonts**: Download `IBM Plex Sans Var` (Roman & Italic) and `IBM Plex Mono Var` (Roman & Italic) from [IBM/plex releases](https://github.com/IBM/plex/releases) (`complete/ttf/`) and install them system-wide. Leave all 3 font fields empty in *Settings -> Appearance -> Font* so `15-lifeos-typography.css` controls the font stack cleanly.

### Setup Steps

1. Clone this repository or click **Use this template** on GitHub, then run the validator from the vault root:

   ```sh
   node 99_Meta/Scripts/validate-lifeos.mjs
   ```

   Expected output: `LifeOS Validation: 44 passed, 0 failed.`

2. Open the folder as a vault in **Obsidian**.
3. Go to *Settings -> Community plugins*, turn off **Restricted Mode**, and install + enable the 3 required plugins (pre-configured via `.obsidian/plugins/*/data.json`; binaries are gitignored):
   - **Dataview** (verified on `0.5.68`)
   - **Templater** (verified on `2.27.0`)
   - **Task Count** (verified on `1.0.9`)
4. Verify that all 5 CSS snippets (`00` through `40`) are active under *Settings -> Appearance -> CSS snippets*.
5. Reload Obsidian (`Ctrl+R`) and open `00_Home.md` in **Reading View**.

## Keyboard Shortcuts

Pre-wired in `.obsidian/hotkeys.json`:

| Shortcut | Action |
| :--- | :--- |
| `Alt+D` | Open / create today's Daily Note (`04_Daily/YYYY-MM/YYYY-MM-DD.md`) |
| `Alt+T` | Open the `+ Task` modal (daily task or multi-step note in `02_Tasks/`) |
| `Alt+Left` | Navigate back |
| `Alt+Right` | Navigate forward |

## Validation

`99_Meta/Scripts/validate-lifeos.mjs` runs **44 static and structural checks** with zero npm dependencies:

- Active CSS snippet count, load order (`00 -> 10 -> 15 -> 20 -> 40`), `!important` budgets, and zero nested `backdrop-filter` rules
- Binary WebP validation (`RIFF....WEBP` magic bytes and `<= 100 KB` budget) for all 4 area covers
- JS syntax and safety invariants across all views, templates, and startup scripts
- `step-1500` progression math, YAML schema contracts (`02_Tasks/`, `03_Wallet/`, `04_Daily/`), and zero Cyrillic across system files
- Strict zero-network enforcement across all views and Wallet files (100% offline)

## Privacy & Network

The workspace is **100% local-first and offline** — zero outbound network calls, zero telemetry, zero external fonts/CDNs, and no third-party sync services. The validator enforces `0` `fetch()` calls, `0` `requestUrl()` calls, and `0` external URLs across Home and Wallet views.

## License

Released under the [MIT License](./LICENSE).
