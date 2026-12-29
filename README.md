# Tsukimono Obsidian

A clean, **100% offline** desktop workspace template for Obsidian. Built on vanilla **Default Dark** with no third-party themes, just **3 lightweight community plugins** (`Dataview`, `Templater`, `Task Count`), 5 ordered CSS snippets, and a built-in 44-check validator.

> **Desktop-first:** Designed for **1920x1080 at 100% scale** with Obsidian's English UI and built-in `Default Dark` theme. Mobile layouts and external themes are intentionally excluded.

![Tsukimono Obsidian — Home Dashboard](./assets/home-dashboard.jpg)

## Quick Start (No Terminal Needed)

1. **Download the template**
   Click **Code -> Download ZIP** (or grab the latest ZIP from **Releases**, or click **Use this template**) and extract the folder anywhere on your computer.
2. **Open it in Obsidian**
   Launch **Obsidian** (`1.15.1+`, tested on `1.16.2`), click **Open folder as vault**, and select the extracted folder.
3. **Install the 3 required plugins**
   Go to *Settings -> Community plugins*, turn off **Restricted Mode**, then install and enable:
   - **Dataview** *(tested on `0.5.68`)*
   - **Templater** *(tested on `2.27.0`)*
   - **Task Count** *(tested on `1.0.9`)*

   All plugin settings are already pre-configured inside `.obsidian/plugins/`.
4. **Check snippets & reload**
   Open *Settings -> Appearance -> CSS snippets* and make sure all 5 snippets (`00` through `40`) are switched on. Press **`Ctrl+R`** (or restart Obsidian) and open **`00_Home.md`** in **Reading View**.
5. **Recommended fonts (optional, takes 1 minute)**
   Download `IBM Plex Sans Var` (Roman & Italic) and `IBM Plex Mono Var` (Roman & Italic) from [IBM/plex releases](https://github.com/IBM/plex/releases) (`complete/ttf/`) and install them on your system. Keep Obsidian's font fields empty (*Settings -> Appearance -> Font*) so the built-in typography snippet handles the font stack cleanly.

## What's Inside

- **Home Dashboard (`00_Home.md`)**: Two-column daily cockpit — open tasks, a **28-day** `Rhythm` activity chart, and 4 life-area rings on the left; a personal `Wallet` with 1-row quick-add, recurring bills, and a **3m/6m** Cash Flow chart on the right.
- **4 Life Areas (`01_Areas/`)**: `Tech`, `Career`, `Health`, and `Life` — each with a local WebP cover, summary header, and filtered task list in Reading View.
- **Multi-Step Tasks (`02_Tasks/`)**: Larger tasks with sub-steps, priority (`Max` / `High` / `Medium`), and optional due dates. Create them anytime with `Alt+T` and track them right inside `Today`.
- **Single-File Wallet (`03_Wallet/Wallet.md`)**: Personal finance tracker set to **USD (`$`)** out of the box. To switch to `EUR`, `GBP`, `RUB`, or any 3-letter ISO currency, change the single `currency:` line at the top of `03_Wallet/Wallet.md` — no code edits required.
- **Monthly Daily Notes (`04_Daily/`)**: Press `Alt+D` to open today's note (`04_Daily/YYYY-MM/YYYY-MM-DD.md`). Unfinished tasks from the last **14 days** automatically carry over to today.
- **Review & Cleanup**: `98_Bases/Weekly_Review.md` (simple weekly checklist) and `99_Meta/Audit_Attachments.md` (finds unused attachments while skipping `99_Meta/Attachments/Heavy/`).

## More Screenshots

**Wallet Hub (`03_Wallet/Wallet.md`)**

![Tsukimono Obsidian — Wallet Hub](./assets/wallet-hub.jpg)

**Area Hub (`01_Areas/Tech.md`)**

![Tsukimono Obsidian — Area Hub](./assets/area-hub.jpg)

## Keyboard Shortcuts

Pre-configured in `.obsidian/hotkeys.json`:

| Shortcut | Action |
| :--- | :--- |
| `Alt+D` | Open or create today's Daily Note |
| `Alt+T` | Open the `+ Task` modal (daily task or multi-step task in `02_Tasks/`) |
| `Alt+Left` | Navigate back |
| `Alt+Right` | Navigate forward |

## Scoring & Levels (`step-1500`)

Completing tasks feeds the 28-day `Rhythm` chart and the 4 life-area rings (`Lv.100 = 1500`, 14-day resonance cap of `4` pts per area):

| Priority | Daily Weight | Multi-Step Tier (`02_Tasks/`) |
| :--- | :---: | :--- |
| **P1** *(first 3/day; extra P1 = `0.65`)* | `1.00` | `Max` |
| **P2** | `0.65` | `High` |
| **P3** | `0.30` | `Medium` |
| **P4** | `0.15` | — |
| **Unprioritized (daily, top-level)** | `0.15` | — |
| **Unprioritized (subtask / `02_Tasks/` step)** | `0.00` | — |

Finishing a multi-step task in `02_Tasks/` (`Done` or `Archived` with a valid `completed` date and `>= 3` eligible steps) adds a capped completion bonus to its area total without skewing the 28-day `Rhythm` chart or 14-day rings.

---

## Technical Details (For Developers & Contributors)

### Vault Structure

```text
.
├── .obsidian/                # Pre-wired configs, hotkeys, plugin data.json, 5 CSS snippets
├── assets/                   # README preview screenshots
├── 00_Home.md                # Home Bento dashboard (Reading View)
├── 01_Areas/                 # 4 Area hubs: Tech, Career, Health, Life
├── 02_Tasks/                 # Multi-step task notes (clean via .gitkeep)
├── 03_Wallet/                # Single-file Wallet.md ledger
├── 04_Daily/                 # Monthly daily notes YYYY-MM/YYYY-MM-DD.md (clean via .gitkeep)
├── 06_Archive/               # Archive folder (clean via .gitkeep; 05_* intentionally reserved)
├── 98_Bases/                 # Weekly_Review.md checklist
├── 99_Meta/
│   ├── Attachments/          # Vault attachments (clean via .gitkeep)
│   ├── Audit_Attachments.md  # Unused attachment DataviewJS audit
│   ├── Covers/               # 4 local WebP area covers (<= 100 KB each)
│   ├── Scripts/              # validate-lifeos.mjs (44-check Node.js validator)
│   ├── Templates/            # startup-lifeos.md, tpl-daily.md, dispatcher-new-task.md
│   └── Views/                # wallet-core.js + 6 DataviewJS view modules
├── LICENSE                   # MIT License
└── README.md
```

### CSS Snippets & Budgets

All styling lives in 5 ordered snippets in `.obsidian/appearance.json` on top of Obsidian `Default Dark`:

| Order | Snippet | Role | `!important` Budget |
| :---: | :--- | :--- | :---: |
| 1 | `00-wallpaper.css` | Embedded Tokyo Night Base64 WebP backdrop | `0` |
| 2 | `10-lifeos-core.css` | OKLCH/APCA color tokens, modals, sidebar glass & folder hiding | `0` |
| 3 | `15-lifeos-typography.css` | `IBM Plex Sans Var` / `IBM Plex Mono Var` font cascade | `0` |
| 4 | `20-bento-home.css` | 2D Bento Grid and dark-glass optics for `00_Home.md` | `<= 15` (`11` used) |
| 5 | `40-lifeos-notes.css` | Area hubs, `Wallet`, `Daily` navigation, and note polish | `0` |

### Privacy & Offline Guarantee

The workspace is **100% local-first and offline** — zero outbound network calls, zero telemetry, zero external fonts/CDNs, and no third-party sync services.

### Regression Validator (Optional)

If you customize CSS, views, or schemas, run the zero-dependency **44-check** validator from the vault root (requires Node.js 18+):

```sh
node 99_Meta/Scripts/validate-lifeos.mjs
```

Expected output: `LifeOS Validation: 44 passed, 0 failed.` It checks CSS load order and `!important` budgets, 144Hz transition rules, WebP cover headers (`<= 100 KB`), JS syntax, `step-1500` math, YAML schemas, zero Cyrillic across system files, and strict zero-network enforcement across Home and Wallet views.

## License

Released under the [MIT License](./LICENSE).
