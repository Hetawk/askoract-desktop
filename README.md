# AskOrAct Desktop

The desktop client is a separate Tauri application inside the AskOrAct research
repository. It uses a Vue + TypeScript frontend and a small Rust/Tauri shell.
AskOrAct's Python API remains the source of agent policy and runtime behavior;
Go is deferred until a separate service responsibility is established.

The primary screen is a fixed-height conversation workspace: the live transcript
fills the left side, while wake/Talk controls, a compact circular camera, and
the Response / Review / Workflow tools stay together on the right. The page
itself does not scroll; long conversation and tool content scroll inside their
panels. Use synthetic, non-sensitive demo text only. This prototype is not
clinical decision support and does not control a robot.

## Start it with one command

From this folder (`askoract/desktop`):

```sh
npm run acuract
```

Or double-click **`Acuract.command`** (macOS), **`Acuract.bat`** (Windows) or
run **`./Acuract.sh`** (Linux). `./commands` does the same thing.

What it does, in order:

1. Checks the tools it needs (Node.js 22, Python 3.10+, Rust, CMake) and
   prints the fix for anything missing.
2. Installs missing local dependencies, and says so first: `npm ci` here, and
   the AskOrAct API into `../.venv`. It never installs system software.
3. Starts the local API on `127.0.0.1:8765`, which opens the SSH tunnel to the
   Spark (`ssh askoract`): local ports 18800–18802 for the models and 15433
   for the AskOrAct database. It prints whether the database is reachable.
   The database setting is read from the core repo's `.env`; a `DATABASE_URL`
   line in `desktop/.env` is ignored when the core has one.
4. Reports whether a Spark model is answering.
5. Opens the desktop window. The first build takes a few minutes; after that
   it opens in a few seconds unless the code changed (`--rebuild` forces a
   build).

**Camera and microphone on Mac.** The launcher builds and opens a real app
bundle, so macOS asks once under the name "AskOrAct Desktop". Click **Allow**.
To change it later: System Settings > Privacy & Security > Camera (and
Microphone) > switch on "AskOrAct Desktop", then reopen the app. The bundle is
signed for this Mac only, so macOS may ask again after the app is rebuilt.
Developers who want hot reload can run `./commands --hot`; that window has no
identity of its own and macOS files its permissions under the terminal app.

Close the window or press Ctrl+C and it stops what it started: the API and the
tunnel. An API that was already running is reused and left alone.

**Models.** Replies come from our own Qwen3-8B on the Spark. Speech uses
Whisper on this computer by default; Whisper Base and Kokoro on the Spark can
be picked in **Advanced settings** when the Spark voice service is running.
**Response model** (top right) lists the models that passed testing and shows
which one is running.
The launcher **does not start or stop model services on the Spark**. They are
on demand: start one with `../ops/spark-models/serve-chat-model.sh start qwen3-8b`
(one model at a time). If no model answers, the app shows a clear
"not reachable" notice with a **Check again** button, and sends nothing
anywhere else.

**Using the camera.** With the camera live, press **Capture picture** under
the camera circle. The picture appears in the transcript: **Use picture**
attaches it to the conversation, **Retake** discards it. It stays in memory on
this computer and is not saved. **Ask about this picture** sends that one
picture to our own vision model on the Spark for a plain description (never a
diagnosis). Until a vision model is running the app says "No vision model is
running" and sends nothing. To connect one later, set
`ASKORACT_SPARK_VISION_PORT` (the port the Spark vision service listens on)
and, if needed, `ASKORACT_VISION_MODEL` in `.env`.

**No paid API by default.** An external endpoint (`QWEN_API_URL`,
`QWEN_API_KEY`) is used only if you also set `ASKORACT_ALLOW_EXTERNAL_MODEL=1`
in `.env` and then pick "External endpoint" in Advanced settings.

## Synthetic recommendation review (F-2)

Use this **separate** entry to review four synthetic cases without starting
the conversation workspace, an API server, voice capture, or the camera.
With Node 22 (as in CI), run `npm ci` once, then choose one:

- `npm run review` — open <http://127.0.0.1:1425/> in a browser.
- `npm run review:desktop` — launch the same screen in Tauri with the
  [native prerequisites](#frontend-checks-and-playwright) installed.
  On Windows this bypasses the launcher's automatic `LIBCLANG_PATH` setup:
  run `./commands doctor` first and set `LIBCLANG_PATH` to the path it prints.

Pick a case in the queue to see a proposed question (`ask`), candidate label
(`commit`), withheld label (`abstain`), or suggested handoff (`escalate`).
On SYN-01, **Cited only** narrows three turns to T2 and T3. **Review later**
adds a bookmark until reload; it never approves a proposal or sends anything.
Switching EN / 中文 preserves the current case and its sources.

`npm run check` type-checks, runs unit tests and builds both `dist/` and
`dist-review/`. With Playwright Chromium installed, run
`npm run test:e2e -- e2e/review.spec.ts` for the review flow.
The normal launcher and installer still use the conversation workspace.
Live recommendations and CSP/API integration remain separate gates; see
[the project brief](docs/PROJECT_BRIEF.md#synthetic-review-f-2).

## Desktop screenshot

Playwright preview at a 1440 × 900 viewport. The camera preview uses a virtual
test device; no real camera footage or patient data is included.

![AskOrAct Desktop workspace](screenshots/desktop-workspace.png)

## Language (English ↔ Chinese)

In-app UI is bilingual via `vue-i18n` (`en` + `zh-CN`). Use the **EN / 中文**
control in the header to switch at runtime (dev and packaged installs). The
choice is stored in `localStorage` under `askoract.desktop.locale` and also
updates `document.title` / the Tauri window title when available. Completed
conversation turns (transcript text + recommend-only responses, timestamps, and
mode — not raw audio/video) are stored locally: SQLite in the Tauri app data
directory, or `localStorage` under `askoract.desktop.conversationTurns` for
intentional `--web` mode.

**Wake phrase:** the spoken default is English **`Hey Acuract`** (agent name;
pronunciation Ah-KYUR-akt / uh-cure-act). Product UI brand stays **AskOrAct**.
Override with `VITE_WAKE_PHRASE`. Chinese UI chrome wraps that phrase (e.g.
`请说 Hey Acuract`). No separate Chinese wake variants are shipped in this
repo; keep English wake recognition stable across locales.

**Installer / Tauri metadata:** `productName` and the NSIS/DMG installer copy
stay English brand strings (`AskOrAct Desktop`). Full OS-installer locale
bundles are limited in Tauri; post-install in-app switching is the supported
bilingual path. Message catalogs live under `src/i18n/locales/`.

## Development

From the repository root, enter this directory and install the locked
JavaScript dependencies:

```sh
cd askoract/desktop
npm ci
```

Run `npm ci` after a fresh checkout, or if startup reports a missing local
command such as `tauri: command not found`. The Tauri CLI is a project-local
dev dependency (`@tauri-apps/cli`), not a globally installed command. In the
Dec 2026 macOS setup, Node.js/npm were already installed; the failure happened
because `desktop/node_modules` (including the local Tauri CLI) was absent.
Running `npm ci` from the repository root is not equivalent: the lockfile is
in `askoract/desktop`, so install from this directory. You do not need to
install Tauri globally or repeat `npm ci` before every launch.

Then start the app from `askoract/desktop`:

```sh
./commands
```

### Startup prerequisites and troubleshooting

Before native development, check the machine-specific prerequisites and
suggested fixes with:

```sh
./commands doctor
```

The native Tauri build requires Node.js/npm, Rust/Cargo, the platform's C/C++
build tools, CMake, libclang, and the platform WebView (WebKit on macOS).
Prefer Node.js 22 LTS. The doctor reports which required tool is missing and
prints its fix; `./commands --setup` offers guided setup. On macOS, the native
requirements include Xcode Command Line Tools, CMake, and libclang. The
`ggml-tiny` Whisper model is needed for local voice transcription, but is not
required just to compile and open the native window.

If `./commands` reports missing Python/FastAPI/API dependencies, that affects
the local feedback API, not the Tauri CLI. Create the AskOrAct virtual
environment and install the API extras from this directory:

```sh
python3 -m venv ../.venv
../.venv/bin/python -m pip install -e '..[api,database]'
```

The launcher can reuse a healthy API already listening on `127.0.0.1:8765`;
otherwise it starts the API using the configured Python environment. Do not
start a duplicate API or Vite server if the launcher reports that it is
reusing one.

### Launch and build (any OS)

One entry point on every OS: **`./commands`** (plus Windows companions
`commands.ps1` / `commands.cmd` so PowerShell and cmd.exe do not need
“Open with”). That family calls `node run/commands.mjs` (subcommands
below). Same strings on Windows PowerShell, macOS, and Linux. There are
no separate root `commands-backend*` / `commands-build*` stubs — use
subcommands.

| Goal | Command |
|---|---|
| API + native Tauri window (or Vite fallback + doctor if tools missing) | `./commands` |
| Same, explicit | `./commands dev` |
| Preflight toolchain & Whisper doctor | `./commands doctor` |
| Guided setup (asks confirmation, or `--yes`) | `./commands --setup` |
| API + Vite (browser only) | `./commands --web` (or `--vite`) |
| API + native Tauri window (strict, fails if tools missing) | `./commands --tauri` |
| API only | `./commands backend` |
| Release installer | `./commands build` |
| Frontend check | `./commands check` |
| Clean dev Rust cache (`src-tauri/target/dev`) | `./commands clean` |
| Vitest unit tests | `npm run test` |
| Playwright e2e | `npm run test:e2e` |
| Playwright headed | `npm run test:e2e:headed` |
| Typecheck + Vitest + build + e2e | `npm run check:all` |
| Help | `./commands --help` |

Also: `npm run acuract` / `npm run start` → `node run/commands.mjs`. Optional npm aliases:
`start:vite`, `start:tauri`, `backend`, `build:installer`.

On Windows PowerShell, `./commands` resolves to `commands.ps1` (not the
extensionless Unix stub), so it does not open the “Select an app” picker.
`commands.cmd` covers cmd.exe. Git Bash / macOS / Linux use the extensionless
`commands` shell stub.

**Same behaviour on Windows, macOS, and Linux:** plain `./commands` runs the
preflight doctor (`Node/npm`, `Python/API`, `Rust`, `libclang`, `MSVC/C++`,
`CMake`, `WebView2/WebKitGTK`, and `Whisper model`), starts or reuses the local
API (`:8765`), and launches the **native Tauri window** whenever the toolchain
is ready (reusing a healthy running Vite dev server on `:1420` instead of
double-starting it, and auto-injecting `LIBCLANG_PATH` on Windows if LLVM is
installed). If Tauri prerequisites are missing, `./commands` prints the doctor
`PASS` / `MISSING` checklist with exact fix commands (plus `./commands --setup`)
and falls back to browser Vite at <http://127.0.0.1:1420>. Pass `--web` (or
`--vite`) for browser-only mode, or `--tauri` to require the native window.

**Production users:** end-users do not run `./commands` or install Rust/LLVM —
they download and install the packaged desktop installer from
[GitHub Releases](https://github.com/Hetawk/askoract-desktop/releases) or the
AskOrAct website Download page (`./commands build` is only for developers
building installers).

The launcher reuses a healthy local feedback API or starts it via
`./commands backend` → `run/backend.mjs` → `scripts/run_backend.py`
(allowlisted env from `desktop/.env`, then parent `.env`). When the desktop
process exits, it stops only a backend it started. The Tauri dev cache under
`src-tauri/target/dev` is preserved across runs so launches stay fast (run
`./commands clean` to remove it). Do not start a second Vite server on port
1420 at the same time.

**Camera ownership:** Prefer the native Tauri window from plain `./commands`.
Browser/Cursor previews of <http://127.0.0.1:1420> must not hold the camera
while the desktop app needs it — shared Vite tabs do not auto-start the camera
unless you intentionally run `./commands --web` / `--vite`. If the native window
shows “camera in use”, close the preview tab (and other apps), then Retry.

### Frontend checks and Playwright

```sh
npm run check          # typecheck + vitest + vite build
npm run test:e2e       # Playwright against http://127.0.0.1:1420
npm run test:e2e:headed
```

Playwright starts Vite via `webServer` in `playwright.config.ts` (or reuses an
already-running `./commands` / `npm run dev` on port 1420). E2E covers language
toggle, layout smoke at 1280×800 and a narrower viewport, stable wake-status
chrome, and critical controls. Mic / Qwen are not required.

To run only the frontend in a browser (no API launcher):

```sh
npm run dev
```

Alternatively, run the desktop app directly with:

```sh
npm run tauri -- dev
```

Native builds require Rust/Cargo and the platform's Tauri prerequisites. If
`tauri dev` fails on Windows with a missing **libclang** (or other MSVC/LLVM)
error, use the Vite path above for UI work and install the Tauri prerequisites
before retrying the native window.

To build a release installer, run `./commands build` (or
`npm run build:installer`). The script keeps the installer available while you
install and close the app; press Enter in that terminal to remove the generated
Tauri and frontend build outputs. If you stop before confirming, the installer
remains available. The Whisper model and other per-user app data are outside
these build directories and are not removed.

### Syncing and publishing desktop changes

The desktop client has its own repository and GitHub identity. Run these
commands from the `desktop/` repository root, review `git status` before
staging, and stage only the intended desktop files:

```sh
gsu hetawk
git fetch origin
git pull --ff-only origin main
./commands check
git add <reviewed-desktop-files>
git commit -m "Describe the desktop change"
git push origin main
```

Pushing `main` runs CI; it does not publish installers. After the versions in
`package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml` agree
and checks pass, push a matching version tag to start the release workflow:

```sh
git tag v0.1.3
git push origin v0.1.3
```

Replace `v0.1.3` with the new version before running those tag commands. The
tagged workflow builds and publishes the installers and signed updater assets.

### CI and publishing desktop downloads

Pushes and pull requests to `main` run frontend checks and native Rust tests on
macOS, Windows, and Linux. Installer publishing is version-tagged so that each
download has a matching release version: update the versions in `package.json`,
`src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml` together, then push a
matching tag such as `v0.1.3`. The release workflow builds macOS Apple Silicon
and Intel DMGs, a Windows x64 installer, and Linux x64 and ARM64 AppImages,
then publishes them with SHA-256 checksums in this repository's GitHub Release.
Intel macOS requires Catalina (10.15) or later; Apple Silicon requires macOS
11 or later.

The release also publishes the signed Tauri updater bundles and `latest.json`.
Keep the private updater key outside the repository. To set or replace the
GitHub Actions secret without printing the key, switch to the desktop identity
and pipe the key file into GitHub CLI:

```sh
gsu hetawk
gh secret set TAURI_SIGNING_PRIVATE_KEY \
  --repo Hetawk/askoract-desktop \
  < "$HOME/.tauri/askoract-updater.key"
```

The secret name must be exactly `TAURI_SIGNING_PRIVATE_KEY`. If using an
encrypted key, also set `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Never paste the
private key into source files, logs, or chat.

The website's Downloads page reads published releases from this repository;
installer files appear there automatically after the GitHub Release is
published, without a separate website code change.

The first updater-capable version is `0.1.3`. Users on earlier desktop builds
must install the `0.1.3` release manually once; later signed releases can be
checked and installed from inside the app. macOS notarization and Windows
code-signing are not configured, so operating systems may show first-run
security warnings.

## Backend, Qwen feedback, and database

The desktop uses synthetic content. Local push-to-talk transcription runs
through Whisper.cpp; raw audio stays on-device and is not saved. Qwen feedback
is optional: the user must confirm the transcript contains no patient or other
sensitive information and then request feedback. Only transcript text is sent
to the configured Qwen endpoint. Do not assume provider retention/training
terms; use synthetic demo content only.

When the Whisper model is missing, the Voice panel shows **Install model**
(primary) and **Download model** (backup). **Download** fetches the verified
`ggml-tiny` weights (~74 MiB) into `desktop/models/` (Vite preview) or app data
(Tauri). **Install** places the verified file into the per-user app-data path
Tauri uses for capture. The panel shows status (not downloaded / downloading /
downloaded / installed / error) with progress while a transfer runs. Keep the
app open until installation finishes. Browser/Vite preview can prepare files but
cannot run Whisper.cpp — local capture still needs the Tauri desktop app (and
libclang/Rust on Windows when building from source).

**Voice modes.** The Voice card has a **Wake phrase** / **Direct talk** switch
(saved per user). *Wake phrase* is hands-free: the app waits for "Hey Acuract"
and shows a short "Heard …" hint when speech was heard but did not match.
*Direct talk* is push-to-talk: **Talk** starts an active turn immediately,
**Stop** (or `Esc`) ends it, and no idle wake decoding runs. Interim words
appear in the Live transcript while you speak. Native logging is quiet by
default; set `ASKORACT_WHISPER_VERBOSE=1` to see full whisper.cpp output and the
heard text in `[voice]` log lines.

Accuracy note: `ggml-tiny` is fast but weak on the coined name "Acuract"; the
wake decode is primed with a glossary prompt and a phonetic matcher
(`src-tauri/src/voice/filter.rs`). A larger model such as `ggml-base` is the
next accuracy step if tiny is still not enough; it is not offered yet.

CLI helper (same paths): `node scripts/whisper-model.mjs status|download|install`.

On macOS, the verified model is kept at
`~/Library/Application Support/com.askoract.desktop/ggml-tiny.bin`; Windows uses
`%APPDATA%\com.askoract.desktop\ggml-tiny.bin`. The model is not stored in the
Git repository.

Replies use the Spark models through the SSH tunnel and need no key. The
optional external endpoint and `DATABASE_URL` belong to the Python backend,
never the packaged Vue/Tauri client. Variable **names** (see `.env.example`):

- `ASKORACT_SPARK_SSH_TARGET` — SSH alias for the Spark (default `askoract`)
- `ASKORACT_QWEN_8B_API_URL`, `ASKORACT_QWEN_32B_API_URL` — loopback tunnel
  endpoints (defaults `http://127.0.0.1:18800/v1` and `:18801/v1`)
- `ASKORACT_ALLOW_EXTERNAL_MODEL` — set to `1` to allow the external endpoint
  below; off by default
- `QWEN_API_URL` — HTTPS OpenAI-compatible base (HTTP allowed only for localhost)
- `QWEN_API_KEY` — server-side bearer token (never put in `VITE_*`)
- `QWEN_MODEL` — optional; defaults to `qwen3.8-max`
- `DATABASE_URL` — optional metadata DB only

For local development (API + desktop + camera):

1. Optional: copy `.env.example` to `.env`. The Spark models need no values
   there. Only fill `QWEN_*` if you mean to use the external endpoint.
   Keep `.env` private; never paste secret values into source files, chat, or logs.
   `./commands backend` / `run/backend.mjs` loads allowlisted names from
   `desktop/.env` first, then the parent `askoract/.env` for any still-unset
   keys (via `scripts/run_backend.py`). Prefer putting demo Qwen credentials in
   `desktop/.env`.
2. From the AskOrAct parent root, install the backend extras in a virtual
   environment:
   - Unix: `python3 -m venv .venv && .venv/bin/python -m pip install -e '.[api,database]'`
   - Windows: `py -3 -m venv .venv` then
     `.\.venv\Scripts\python.exe -m pip install -e ".[api,database]"`
3. Optionally verify config without printing secrets (from `desktop/`):
   - `./commands backend --check-config`
   - Or: `npm run backend -- --check-config`
   Booleans only; exit `0` when a Spark endpoint is set or the external
   endpoint is switched on. `GET /health` reports `qwen_feedback_configured`
   and `external_model_enabled`; `GET /v1/feedback/models` reports which
   Spark models answer right now.
4. From `desktop/`, run `./commands` / `npm run start`.
   It starts the local API if one is not already responding. To run only the
   API, use `./commands backend` or `npm run backend`.
5. Open <http://127.0.0.1:1420> (Windows Vite default) or the Tauri window.
   Camera works via `getUserMedia` on localhost / desktop even when the Whisper
   native build is blocked — use **Start camera** / **Stop camera** (never
   ambient). Capture still runs a local quality cue; vision API upload is not
   enabled in this build.
6. To apply the additive, metadata-only PostgreSQL schema, run
   `./commands backend --migrate`.
   The migration is not automatic.

The development API binds to `127.0.0.1:8765`; do not expose this unauthenticated
demo endpoint publicly. PostgreSQL stores only fixed workflow states and
allowlisted error codes—never transcript text, audio, or feedback. The desktop
`.gitignore` excludes `.env` and `.env.*` except `.env.example`.

### Inspecting the PostgreSQL metadata tables

After applying the migration, the `askoract` schema contains three tables:

- `schema_migrations` records which migration has been applied.
- `workflow_sessions` stores session ID, kind, status, and start/end timestamps.
- `workflow_events` stores event type, status, error code, and occurrence time.

These are metadata-only tables. They contain no transcript, audio, feedback,
patient-content, or credentials fields.

Run the commands below from a shell where `DATABASE_URL` is securely available.
`psql` does not automatically load `desktop/.env`; do not paste or print the
connection string in a terminal transcript.

```sh
# List the tables in the AskOrAct schema.
psql "$DATABASE_URL" -c '\dt askoract.*'

# Inspect each table's columns, indexes, and constraints.
psql "$DATABASE_URL" -c '\d+ askoract.schema_migrations'
psql "$DATABASE_URL" -c '\d+ askoract.workflow_sessions'
psql "$DATABASE_URL" -c '\d+ askoract.workflow_events'

# See which migration versions are applied.
psql "$DATABASE_URL" -c \
  'SELECT version, applied_at FROM askoract.schema_migrations ORDER BY applied_at;'

# View recent sessions.
psql "$DATABASE_URL" -c \
  'SELECT session_id, session_kind, status, started_at, ended_at
   FROM askoract.workflow_sessions
   ORDER BY started_at DESC LIMIT 50;'

# View recent events; error_code is an allowlisted code, not free text.
psql "$DATABASE_URL" -c \
  'SELECT event_id, session_id, event_type, status, error_code, occurred_at
   FROM askoract.workflow_events
   ORDER BY occurred_at DESC LIMIT 100;'
```

If `\dt` reports no tables, verify that `DATABASE_URL` points to the intended
database and rerun the documented migration command. The app does not migrate
the database automatically.

## Repository boundary

`desktop/` is ignored by the parent Askoract Git repository and has its own Git
repository. Run Git commands from this directory. The parent repository keeps
the Python research/runtime and its API; this app owns only the desktop
presentation and native shell.

## Workflow and skills

Follow [AGENTS.md](AGENTS.md) for the standard implementation, verification,
accessibility, and handoff workflow. The developer environment already has
`lean-context`, `design-ui`, `accessibility-review`, `skill-safe-install`,
`askoract-desktop-workflow`, and `git-identity-push` synced to both Copilot and
Cursor at the user level. The shared skill sources live in
[`../../skills/packages/`](../../skills/packages/); sync them with its
`sync.ps1` rather than copying skills into this app.

Use synthetic or otherwise approved non-sensitive data during development.
This project is not a medical device and is not approved for clinical use.

## Project documentation

- [Project brief and open decisions](docs/PROJECT_BRIEF.md)
- [App icon assets and platform variants](docs/ICON_ASSETS.md)
- [Quality, testing, visual review, and accessibility workflow](docs/QUALITY_WORKFLOW.md)
- [Accepted desktop architecture decision](docs/decisions/ADR-0001-desktop-stack-and-repository.md)
- [Mock-first recommendation-review decision](docs/decisions/ADR-0002-recommendation-review-prototype.md)
