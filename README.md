# B-Task 🚀

A lightweight, single-user task and worship tracker: static HTML, vanilla JavaScript and browser `localStorage`. There are **no accounts, application server, cloud backup or cross-device sync**.

## Features

- Daily and weekly task buckets; Essence, Work, Purchases, Health, Interests and Finance categories; completion/deletion and basic task totals.
- A 25-minute focus timer based on elapsed time. Pause/resume retains the remaining time; closing the timer ends that session. Reloading the page does not restore a running timer.
- Morning/evening Athkar and Tasbih counters, reading history, Al-Kahf text and a Mushaf with locally bundled Quran text in [quran_data.js](quran_data.js).
- Quran audio from EveryAyah. Pause/resume keeps the current position. After a load/play failure, Play retries the current verse. Changing page, leaving the reader or rerendering its playlist stops obsolete playback.
- Light/dark themes and English/Arabic navigation with RTL support. Some controls and recovery messages are English-only.

## Run locally

Use a current Node.js LTS release (reconstruction checks used Node 24) and a modern browser:

```powershell
npm ci --ignore-scripts
npm run serve
```

Open `http://127.0.0.1:4187`. The dependency-free local server binds to loopback only. There is no production build step; GitHub Pages can serve [index.html](index.html), [main.js](main.js), [storage.js](storage.js), [style.css](style.css), the logo and bundled data directly. Prefer HTTP/HTTPS over opening a `file:` URL: browser storage permissions/origins differ.

## Local data, migration and recovery

The current schema stores tasks, preferences, theme/language, worship history and counters in **one versioned JSON snapshot**, `beltagy_state_v1` (`version: 1`). Each successful save uses one `localStorage.setItem`, rather than separately writing parts of the state. This prevents mixed partial snapshots within a save; it is not cloud durability, encryption, multi-tab conflict resolution or a backup. Concurrent tabs use last-writer-wins behavior. Browser clearing, private browsing restrictions, origin/port changes and disk failure can make local data unavailable.

On first load without the new key, valid legacy data is validated and migrated. Personal/Ideas categories become Essence. Migration is complete only after the new snapshot is successfully stored. These **six original legacy strings remain byte-for-byte unchanged**, including whitespace:

```text
beltagy_todos
beltagy_prefs
beltagy_ibadah
beltagy_counts
beltagy_lang
beltagy_theme
```

Malformed JSON/shapes, unsupported versions, duplicate/nonstring IDs, denied access or quota/write failures show a recovery panel. Invalid existing storage is not automatically replaced. Task input is retained when a new save fails; keep the tab open, resolve browser storage permissions/free space, then choose **Retry saving**. A failed initial load/migration retries reading the original storage; a failed later save retries the in-memory changes. Navigation can still work, but changes are not durable while the warning is present.

The recovery panel offers **Download private backup**. The JSON contains the raw new-key and six legacy strings (including malformed strings/nulls), plus available in-memory state under `unsaved`. Treat it as private: task text, reminders and worship history may be sensitive. Keep the downloaded file somewhere safe; there is no automatic import/reconciliation UI. If storage cannot be read, backup fails visibly and reset is blocked.

**Reset local data** asks first to download a backup, then separately asks you to confirm that you saved it before replacing the new snapshot with empty data. Cancel at either confirmation leaves storage untouched. Browsers do not tell the app whether you actually saved or cancelled a download; verify the file before the final confirmation. Reset does not delete the six legacy strings or other sites' data. A failed reset write leaves the prior snapshot intact.

### Rollback warning

Old versions read/write only the six legacy keys; they do not understand `beltagy_state_v1`. Reverting source code will expose the preserved **old** data, not later changes. Switching between old/new versions can therefore show divergent histories. Before any rollback or manual restore, export a private backup and retain both generations. Do not simply delete the new key to force migration: that would discard post-migration changes. Restore/reconcile on a separate browser profile/origin first; do not paste an untrusted backup into browser developer tools.

## Network and privacy limitations

The app does not intentionally upload task/history records, but it is **not network-isolated**:

- The existing page loads Tailwind's CDN runtime, Lucide via UNPKG, Chart.js via jsDelivr and Google Fonts. These runtime URLs are not pinned here. Third-party JavaScript executes in the page and can access same-origin local storage; trust, blocking and availability of those services matter.
- EveryAyah supplies verse audio; Quran.com APIs supply on-demand tafsir/word information; Mixkit supplies reminder sound. Requests disclose ordinary connection metadata (such as IP address) and requested resources to those providers.
- Browser notifications require permission and an open, executing page. Browsers may throttle background tabs; there is no service-worker alarm or guaranteed background notification delivery.

Core Quran text is bundled locally, not fetched from an API. That does **not** guarantee the whole app works offline: styling/fonts/scripts may require the network or cache, and audio/tafsir/word meanings are not bundled for offline use. No live CDN, mobile-device or background-media certification is claimed.

## Reproducible checks

Development dependencies are exactly pinned in [package.json](package.json) and [package-lock.json](package-lock.json). Application code has no npm runtime dependencies.

```powershell
npm ci --ignore-scripts
$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD/.playwright-browsers"
npx playwright install chromium --only-shell
npm run check
npm test
npm run test:controls
```

- [scripts/check.cjs](scripts/check.cjs) runs JavaScript syntax checks and validates local README links. This plain-JavaScript project has no TypeScript compiler, app bundler or separate lint configuration.
- [tests](tests) run real Chromium DOM/events, controlled clocks for timer throttling, and storage-access/quota exceptions. CSS is generated locally with pinned Tailwind; it retains interaction/pointer-event utility behavior. Lucide/Chart.js are explicit no-op fixtures and remote fonts are empty fixtures. These are behavior checks, not visual/CDN integration certification.
- Native audio tests do **not** replace `play()` or fake media error events. A controlled HTTP 503 causes a real `HTMLMediaElement` error; a loopback byte-Range-enabled PCM WAV then proves retry/seek/playback. Later-verse repeated errors, unchanged normal resume position/load count, and cancellation are checked. This does not verify production MP3 availability or all browser codecs/devices.
- `test:controls` serves isolated mutated copies to prove the critical regressions fail without their fixes; it never changes the app's source files. Output defaults to ignored `test-results/`; `TODO_OUTPUT` and `TODO_WORK` can put browser/control evidence elsewhere. Tests use no retries or skipped expectations.
- Tests start a fresh loopback server on port 4187; stop any other server on that port first. They intercept external resources rather than making live third-party calls. An outdated Browserslist-data warning may be printed by Tailwind; it is not suppressed.

The original one-off download/patch scripts are historical maintenance utilities, not required startup or migration steps. Do not run them as part of these checks; they may fetch external data or rewrite source.

---
*Built with ❤️ by Beltagy*

