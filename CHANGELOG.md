# Changelog

All notable releases of **Rocko App Manager** are documented here.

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
