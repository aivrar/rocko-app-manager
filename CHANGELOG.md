# Changelog

All notable releases of **Rocko App Manager** are documented here.

## `v1.4.0`

- **Full 22-App Official MIT Fleet Catalog Sync:** Updated all 22 official app catalog entries across `ui/app.js`, `README.md`, `docs/SKILL.md`, and automated test suites to their latest fleet releases (`rocko-3d-studio v0.5.0`, `rocko-daw v2.2.0`, `rocko-game-studio v0.4.0`, `rocko-motion-studio v0.4.0`, `rocko-cad-studio v0.3.6`, `rocko-code-ide v0.1.7`, `rocko-lora-studio v0.3.2`, `rocko-talking-studio v0.3.5`, `rocko-torrent v0.1.8`, `rocko-train-studio v0.2.7`, `rocko-model-arena v0.2.2`, all 10 studio apps at `v0.1.2`, and `rocko-app-manager v1.4.0`).
- **Native MIT Engine Catalog Highlights:** Updated `Rocko 3D Studio` (`rocko_renderer` & WebGL2 PBR `rocko_viewport`), `Rocko DAW` (native MIT 48 kHz mastering & C99 DSP kernel, CC-BY-4.0 Audiobox Aesthetics critic, 12 optional packs), `Rocko Game Studio` (`rocko_3d` WebGL2 PBR & `rocko_trailer`, optional Godot 4 & JS engine packs), and `Rocko Motion Studio` (`rocko_motion`, `rocko_3d`, `rocko_montage`, `rocko_capture`, zero external indie downloads, zero `network` permission), scrubbing all retired third-party repo mentions from active catalog cards and docs.
- **Hardened Co-Drive Live-Sync (`host.state.changed`):** Added `document.hasFocus()` non-sticky focus guards so leaving focus in `#note-input` before switching to Agent Rocko chat never blocks live note sync, kept `<select>`/checkboxes/search inputs non-blocking, and added coalesced read-only `get_workspace_state` fallback refresh (`pendingSync`) with zero infinite refresh loops.
- **Contract & Lint Hardening:** Added automated Node and Python contract assertions for valid semver across all 22 catalog entries, zero retired third-party repo mentions in active catalog/docs, strict CSP with zero CDN links, and `ruff check --select E4,E7,E9,F tests` in CI.

## `v1.3.5`

- **Catalog Sync (`Rocko DAW v2.1.3`):** Updated the 22-App MIT Ecosystem Catalog and documentation to reflect `Rocko DAW v2.1.3` (10× faster C99 arrangement rendering, 80×+ faster BS.1770 metering and critic FFT/click analysis, `os.scandir` pack & catalog acceleration, `__pycache__`-safe pack verification, and automatic stale render job pruning).

## `v1.3.4`

- **Catalog Sync (`Rocko DAW v2.1.2`):** Updated the 22-App MIT Ecosystem Catalog and documentation to reflect `Rocko DAW v2.1.2` (direct 1-click upstream installers for all 12 optional packs, VST3 pipe hardening, and zero-bloat neural critic `pylib/` loaders).

## `v1.3.3`

- **Catalog Sync (`Rocko DAW v2.1.1`):** Updated the official catalog entry for **Rocko DAW** to `v2.1.1`.

## `v1.3.2`

- **Catalog Sync (`Rocko DAW v2.1.0`):** Updated the official 22-App Ecosystem catalog entry for **Rocko DAW** to `v2.1.0` with its C99 studio DSP, 19-genre composer, elastic audio, modular off-`C:` packs, and closed-loop mastering summary.

## `v1.3.1`

- **22-App Catalog Version Sync:** Updated all 22 official MIT app catalog entries to their latest release versions.
- **Clean Recipe Switching in Visual App Builder:** Switching `creative-shared -> custom-python` or `wrap-github` clears `#b-components` and `component.use` cleanly (so `custom-python` is immediately valid with 0 issues), and switching to `blank-ui` clears `component.use` cleanly.
- **Bridge Safety Guards & GitHub CI:** Guards outgoing `postMessage` payloads at `<= 256 KiB` (`262144` bytes) with clear user errors, clears `activeRequestId` via a safety timeout if the host never replies, and runs automated Python + Node CI on Linux.

## `v1.3.0`

- **Official 22-App MIT Ecosystem Catalog:** Browse all 22 official `aivrar/rocko-*` apps across 5 categories (`Creative & Media`, `Knowledge & Docs`, `Data & Research`, `Dev & Ops`, `AI & Training`) with instant search, category filter pills, 1-click **Copy Install Prompt for Rocko**, **Bookmark Repo**, and **Pin** actions.
- **Official Skills Pack Reference:** Built-in reference card for [`aivrar/rocko-ops-efficiency-skills`](https://github.com/aivrar/rocko-ops-efficiency-skills) (6 MIT operational efficiency skills for Agent Rocko `v0.1.70+`) with 1-click import prompt & repo bookmarking.
- **Zero-Bloat Tier 0 + Strict CSP & Automated Verification:** Stays strictly Tier 0 (`uses_rocko_components: []`, `isolate_from_shared: false`, zero venv), ships external `ui/styles.css` with strict CSP (zero inline JS/styles), and includes both Python (`tests/test_app_manager.py`) and Node (`tests/app.test.mjs`) automated test suites.
