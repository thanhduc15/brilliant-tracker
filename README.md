# Brilliant Tracker

**Public website:** https://thanhduc15.github.io/brilliant-tracker/

The public web edition runs Stockfish 19 Lite (WebAssembly) directly in each visitor's browser. It supports PGN/FEN input, legal board exploration, replay, individual move checks, whole-game scans, a browser-local collection and JSON downloads. Its Chess.com library imports every available public monthly archive without an application limit on games/months, and scans all of the account’s own standard-chess moves. Games, per-move checkpoints and automatic findings are persisted in IndexedDB, with pause/resume, cancellation, pagination and incremental synchronization. The site also hosts an owner-authorized published collection: verified findings and only their related public PGNs, with native-engine provenance. Local databases, complete runtime exports and other visitors’ libraries remain excluded from publication.

The Windows edition below uses Python, FastAPI, SQLite and the full native Stockfish engine for long-running, complete-history analysis. The Lite browser engine uses a smaller neural network, so its evaluations can differ. Both editions make independent estimates, not official Chess.com classifications.

## Public web development and deployment

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev:web
# Production build and real browser/engine tests:
npm.cmd run build:web
npm.cmd run test:web
```

The public build is written to `frontend/dist-web/`. Its base path defaults to `/brilliant-tracker/`; set `WEB_BASE` when hosting under another path. The normal `npm run build` continues to build the Windows frontend. Generated browser-engine assets are copied from pinned `stockfish@19.0.2` at build time and are ignored in the source tree.

Pushes to `main` run `.github/workflows/pages.yml`: install dependencies, run frontend tests, build the public edition, and deploy to GitHub Pages. Pages must use the GitHub Actions publishing source. The build includes the upstream GPL license and the corresponding Stockfish.js source archive at commit `6ab3d63f7fe06d609b113f1caff2eac039542843`; visitors can download them from the website's guide.

Live browser analysis has no shared analysis server; its PGNs, saved analysis and local collections stay in the visitor’s browser storage. Explicitly published read-only result snapshots are available separately in Kết quả. Large Chess.com libraries and their automatic Brilliant/Great findings use IndexedDB; the existing manual collection and single-game workspace use localStorage. Chess.com API requests are sent only when a visitor asks to fetch public games. Long scans can be stopped and continued with the same settings; completed move results remain saved locally. Keep the tab open and the device awake while scanning: there is no analysis server running after the tab closes, and browsers may throttle background tabs. Reopening the page never starts work automatically; select the saved account and continue. Browser storage is device-specific and may be cleared or reach the device quota, so download findings JSON to keep a copy.

## Published results and replay

Open https://thanhduc15.github.io/brilliant-tracker/?results=dlok000000 or select **Kết quả**. The account owner explicitly requested public publication of this snapshot. It contains 188 verified Brilliant and 3,188 verified Great estimates, plus the 1,467 related games needed for replay. These are native Stockfish 19 results verified from depth 18, separate from each browser’s Lite engine cache. Unverified candidates are excluded.

Filter by label/color, search opponents, notation or openings, and click a move to open the full game at that exact ply. The board supports previous/next moves, autoplay and flipping. The result card identifies its source engine, and an original Chess.com game link is always available. Move links preserve the collection and selected ply across reloads. The published dataset can be downloaded without a Chess.com API request or engine run.

When viewing a classified move, the explanation panel identifies a concrete offered capture, material cost, evaluation loss and acceptance compensation for Brilliant, or compares the best and second choice for Great. Check/capture/mate facts come from legal board positions. Mate scores are described as mate distances rather than material gains. All scores in this panel use the original player’s perspective.

The board shows green arrows for the next move of the selected Stockfish variation and amber arrows for material acceptance. Arrows can be hidden and rotate with the board. Click a variation, a move token, or the variation navigation buttons to replay it. The colored notice identifies engine branches; **Trở về ván gốc** restores the exact game position. These previews never rewrite the source PGN. Return to the game before starting another engine analysis.

The published snapshot includes 3,376 main PVs, 3,372 cached alternative PVs and 189 recorded acceptance PVs (including one Great). Four Brilliant positions have exactly one legal move while in check, so no alternative exists. Their explanations explicitly identify the move as forced and explain the sacrifice-based detector label. All positions with two or more legal choices include a saved alternative. Older local Lite results without full variations still replay their saved SAN main PV. Manifest revisions invalidate outdated cached datasets.

To build an explicitly authorized public snapshot from a finished native export, run from the repository root:

```powershell
.venv\Scripts\python.exe scripts/publish_collection.py --source exports/FINISHED_EXPORT_DIRECTORY
```

To also recover alternative variations from the matching local native-engine cache, add `--cache-db data/brilliant.sqlite3 --engine-path PATH_TO_MATCHING_STOCKFISH_EXE`. This reads saved cache records and the engine identity; it does not rerun searches or change classifications. No cache keys, machine paths, job metadata or database contents are published.

Only verified Brilliant/Great rows and their related PGNs are selected. Review `frontend/public-web/collections/` before committing; these files are public website assets. The generator checks all selected moves against source PGNs. Every public build also verifies all replay positions with chess.js using `npm run validate:published`. Runtime SQLite files, logs, jobs and unrelated games are never part of the public snapshot.

### Public results, tactical explanations and filters

Open the [published collection](https://thanhduc15.github.io/brilliant-tracker/?results=dlok000000) to replay the verified native-engine snapshot without starting the Windows server. The published snapshot is updated when its owner synchronizes, analyzes and republishes it; a visitor's separate browser library stays on that visitor's device.

Each result includes an **Ý tưởng dễ hiểu** explanation. Observable patterns include double attacks, absolute pins, discovered attacks/checks, captures, promotions and checkmate. A pattern describes the actual board geometry; an attack alone does not prove a forced material win. Acceptance-line explanations identify the actual saved reply after a sacrifice is accepted. Use **Xem … trên bàn cờ** to jump to the precise position. Purple arrows identify tactical targets; green and amber still show the next engine move and sacrifice-acceptance lines. Moving away from that position clears the purple highlights. Original game moves and PGNs remain separate from variation previews.

Opening a published move link or result card automatically shows the first available tactical pattern on the actual game position. The board names that pattern, and mobile screens scroll directly to the board. Each newly opened published result enables arrows; the visibility checkbox still hides them for the current view. Purple targets resume when returning to the selected original position, while manually selected engine branches use their own arrows. Positions without a recognized source-position pattern retain the normal engine arrows. **Xem giải thích** next to the board opens the detailed explanation; the existing tactical buttons can select other illustrated positions.

The **Brilliant/Great trước** and **Brilliant/Great tiếp theo** buttons directly below the board browse verified results across games. They follow the filter and sort order used to open the result, show its position in that list, and stop at the first/last result. Each jump opens the exact source move, updates the shareable link and automatic tactical arrows, and exits any engine preview. Returning to the list shows the page containing the selected result. A deep link excluded by active filters uses the full verified collection for that browsing sequence; the counter states its scope. The ordinary previous/next game-move controls still replay individual plies.

The results list supports combined label/color/search filters, sorting by date, sacrifice or verification depth, and advanced time-control, game-result, opening/ECO, inclusive UTC date, opponent-rating, sacrifice and depth filters. Search ignores Vietnamese diacritics and accepts multiple words. Filter values are retained in the page URL across reloads and replay, so the link can be shared. **Xóa bộ lọc** restores the full collection; **Tải kết quả đang lọc** downloads only matching moves and their related public-game PGNs as a replayable JSON collection. Opponent ratings refer to the time of the game. Games with missing ratings are excluded when a rating bound is set.

Both Windows and browser synchronization compare the starting position and legal mainline moves when deciding whether analysis is still reusable. Changes to PGN links, clock comments or other non-position metadata preserve results. Changed moves, initial FEN, player side or chess variant invalidate the corresponding analysis. Browser imports migrate older revision identifiers atomically without rerunning unchanged games.

All Brilliant/Great labels are independent Brilliant Tracker estimates, not official Chess.com classifications. The displayed export date describes the published snapshot; Chess.com's [public API](https://www.chess.com/news/view/published-data-api) can lag recent games.

## Scan a complete history on the public website

1. Open **Lịch sử Chess.com**, enter a public username, and choose **Đồng bộ toàn bộ lịch sử**. All available archive months are requested serially with retries; completed months are committed atomically and game URLs are deduplicated. Interrupted imports can be continued.
2. Choose verification depth/time and **Quét toàn bộ lịch sử**. The engine checks only that account’s moves, records each completed move, and verifies candidate sacrifices/Great moves more deeply. Variants, invalid/missing PGNs and zero-move games stay in the library with a skip reason.
3. Use **Tạm dừng tác vụ** to pause or **Hủy tác vụ** to cancel. Completed data is preserved in both cases. After reopening, select the saved library and **Tiếp tục quét toàn bộ**; completed moves with the same settings are reused. Changed settings have separate results; modified source PGNs invalidate the affected game’s cached analysis.
4. Browse paginated games and automatic findings, filter labels, replay any finding with its original game link, or download all findings for the current settings as JSON. Automatic history findings have no 100-item manual-collection limit.

For incremental synchronization, recent local archive checkpoints are reused for 24 hours for past months and 5 minutes for the current UTC month. Older checkpoints are fetched again using normal browser HTTP caching. Only one library task across tabs can run at a time (Web Locks, supported by current Chrome/Edge). There is no fixed library size limit; available browser storage and processing time determine practical capacity. The 250 KB / 1,000-ply validation limit applies to each analyzed PGN, not the number of games imported.

A local-first Windows application that imports your public Chess.com history and uses local Stockfish analysis to find sound material sacrifices and potential Brilliant / Great moves. The default interface is Vietnamese.

**Every classification is an independent estimate, not an official Chess.com label.** No premium subscription, Chess.com login, API key, or cloud analysis service is required.

## Start on Windows

Prerequisites: Windows 10/11 x64, Python 3.11 or newer with `python` on PATH, and Node.js 22.12 or newer. Microsoft Edge is used for the optional browser tests.

Double-click `setup.cmd` once, then `start.cmd`. Or use PowerShell from the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\start.ps1
```

Open [Brilliant Tracker](http://127.0.0.1:8000). The startup terminal stays open; press Ctrl+C to stop the server. The production frontend and API are served together by FastAPI. No Node process is needed during normal use.

Setup creates `.venv`, installs the locked Python and npm dependencies, builds the frontend, and downloads a compatible official Stockfish release. The engine installer retains the upstream license, matching source archive, release metadata, and verifies GitHub's SHA-256 asset digest when available. Dependencies and Stockfish downloads need Internet access during setup.

To use your own Stockfish binary:

```powershell
.\scripts\setup.ps1 -StockfishPath 'C:\Tools\Stockfish\stockfish.exe'
# Or configure an existing engine before starting:
$env:STOCKFISH_PATH = 'C:\Tools\Stockfish\stockfish.exe'
.\scripts\start.ps1
```

`-SkipEngine` skips the automatic engine download. Engine discovery checks `STOCKFISH_PATH`, then PATH, then `engines/**/stockfish*.exe`. A configured path must point to a compatible UCI executable. The downloader targets Windows x64; Windows ARM users should supply the appropriate official engine manually.

## Use the application

1. Enter your public Chess.com username and select **Đồng bộ**. All available monthly archives are visited on the first sync. Watch **Tiến độ phân tích** for progress and errors.
2. Select **Phân tích ván mới**. The worker analyzes your moves, screens potential sacrifices and outstanding choices, then runs deeper checks on candidates. Import and analysis are separate jobs; if analysis is queued behind an import, it picks its game list after that import finishes.
3. Open **Bộ sưu tập** to filter Brilliant, Great, and unverified candidates by type, verification state, opponent/opening/ECO, time control, color, minimum rating, and date range. Select a board to jump directly to that move.
4. Use **Lịch sử ván đấu** to browse/search all imported games, including unsupported variants and errors. Replay with the move list, playback buttons, or left/right arrow keys. Flip the board, explore legal variations, choose promotions, download the original PGN, or open the original Chess.com game.
5. Use **Thống kê** for daily rating history by time control, results, analysis coverage, and opening statistics. The history uses the last imported game per UTC day per rating pool; it is not an average across blitz, bullet, rapid, and daily.
6. Adjust engine depth, time limits, threads, and hash memory in **Thiết lập**. Settings apply to new jobs. Select **Phân tích lại tất cả** on the progress page to include previously analyzed games. Identical settings reuse cached positions and saved move checkpoints; changed settings or a different engine produce a different analysis identity.

Importing another username creates a separate local account. Use the account selector to switch libraries. No username was assumed or automatically imported during development.

### Pause, resume, cancel, and recovery

Jobs are stored in SQLite rather than browser memory. Pause or cancel from the progress page. A control action is checked between API requests, engine searches, and saved moves. It does not forcibly kill an engine search in progress: normal latency is bounded by the configured search time; an in-flight HTTP request can take about 30 seconds (engine protocol timeout: 20 seconds).

Each analyzed player move is committed separately. After a restart, a job that was running becomes **Tạm dừng**; select Continue to resume from saved moves. Queued jobs run automatically. Failed jobs expose their error and can be resumed or cancelled. Cancelled jobs retain imported games and completed analysis; start a new job to process remaining games.

A file lock permits one worker per SQLite database, preventing a second server from disrupting the first worker's job recovery. Run one Uvicorn worker. Each process uses one background worker, one Stockfish subprocess, and serial Chess.com requests.

## How classification works

Scores always use the side making the move as the point of view. Values are centipawns: pawn 100, knight 320, bishop 330, rook 500, queen 900. Actual-move searches use a restricted root move when the played move differs from the best move; evaluation comparisons never accidentally switch to the opponent's point of view.

The default screening pass requests depth 12 with a 0.3-second limit per position and two principal variations. A search stops on whichever limit is reached first. Candidates request depth 18 with a 2-second limit per search. Increasing a depth setting alone does not guarantee that depth is reached; increase the time budget when necessary.

- **Material offer:** after the played move, an opponent must have a legal capture leaving the player at least 100 centipawns down relative to material before the move, even after the best immediate recapture on that square. Already-hanging pieces elsewhere and equal exchanges are excluded by the geometric prefilter.
- **Potential Brilliant:** the screening move loses at most 100 centipawns versus the best line and evaluates at least −150. Deep verification requires at most 80 centipawns of loss, an evaluation of at least −80, and an evaluation of at least −80 when the opponent accepts the largest identified offer. Actual play, best play, and that acceptance search must reach the requested verification depth.
- **Potential Great:** the played move is the engine's best choice and clearly better than the second choice. The screening gap is at least 120 centipawns; the deeper gap must reach 150, with at most 30 centipawns of loss and evaluation at least −80. Both deep principal variations must reach the configured depth.
- Already overwhelmingly winning choices are screened out unless the second-best line is below +200. This still permits a uniquely winning or mating sacrifice.
- A sound candidate whose searches hit the time cap before reaching verification depth is stored as **Ứng viên Brilliant / Great**, never as verified. A failed deep check removes the candidate classification and retains its ordinary quality assessment.

Stored evidence includes the FEN before/after, SAN/UCI move, scores, loss, alternative gap, material offer, actual depth, mate information, principal variation, detector version, and concrete acceptance-line evaluation. The collection is built from persisted evidence.

### Practical limits

This is a conservative, inspectable heuristic, not a reproduction of Chess.com's private algorithm or a mathematical proof. It can miss long-term, delayed, positional, or multi-stage sacrifices, and it can produce false positives. Only the largest geometric acceptance offer receives its own extra verification search. Near-equal centipawn evaluations can fluctuate across searches, hardware, and engine versions. Skill/rating-dependent Chess.com rules and opening-book exclusions are not implemented.

All public archived games are stored, but engine analysis and the standard board support **standard chess only**. Other variants, games without PGN, and invalid PGNs are preserved with a skipped/error reason. Games absent from the public archives (including private or ongoing games) cannot be obtained by this API. Opening names/ECO come from PGN headers, not a separately bundled opening book.

Large histories can take hours or days depending on the number of positions, hardware, and verification settings. One engine thread is the default; up to eight and 1 GB hash are configurable. You can pause without losing completed work.

## Incremental sync and offline behavior

The importer first loads the public archive index, then fetches months serially. Completed older months are cached; the current and preceding calendar months are revisited. **Kiểm tra lại tất cả tháng** rechecks older months too. Conditional ETag / Last-Modified requests avoid redownloading unchanged data. Games are upserted by a stable account-and-game-URL ID, so repeated syncs do not create duplicates. Changed starting positions or mainline moves invalidate that game's analysis; rating changes, link updates and non-position PGN metadata preserve it. Month insertion and its sync checkpoint use one transaction.

HTTP 429 and transient server/transport failures use bounded retries and cancellable backoff. Chess.com's API may serve cached data, so a just-finished game may not appear immediately. This application follows the documented serial-request approach. See the [Chess.com Public API reference](https://www.chess.com/news/view/published-data-api).

After setup and import, replay, collection browsing, statistics, and engine analysis work without Internet. Only a new sync contacts Chess.com. There are no external fonts, image CDNs, telemetry calls, or premium API calls. The browser must still be able to reach your locally running FastAPI server.

## Data and backups

### Export completed analysis

The export helper writes a Vietnamese HTML report and text summary, all game records, per-move analysis/evidence, the Brilliant/Great collection, original PGNs, and a validated ZIP archive. It refuses to label an export final while games remain pending.

```powershell
.\.venv\Scripts\python.exe -X utf8 scripts\export_results.py --username YOUR_USERNAME --output exports\final-results
# Wait for a specific existing analysis job, then export automatically:
.\.venv\Scripts\python.exe -X utf8 scripts\export_results.py --username YOUR_USERNAME --wait-job JOB_ID --output exports\final-results
```

The completed bundle is `exports/final-results.zip`. Open `report.html` or `summary.txt` inside it for readable results. `collection.json` includes both verified independent estimates and explicitly unverified candidates; `move_analysis.json` contains the underlying evidence. Per-game errors and skipped variants are included in the totals rather than counted as analyzed. Exports are ignored by Git.

Default database: `data/brilliant.sqlite3`, SQLite WAL mode, schema version 1. `moves` and `engine_cache` preserve analysis results and position searches. Cache identities include engine identity, detector version, limits, root restrictions, the initial position, and full move history so repetition and fifty-move state are not reduced to a FEN-only cache key.

Stop the application, then copy the **whole `data/` directory** to back it up. Copy it back while the app is stopped to restore. Do not remove an active WAL/SHM file. Browser preferences (selected account and engine settings) are stored separately in localStorage.

To choose another database directory before startup:

```powershell
$env:BRILLIANT_DATA_DIR = 'D:\Chess\BrilliantTrackerData'
.\scripts\start.ps1
```

The server binds to `127.0.0.1` and rejects untrusted Host headers and browser mutations from unrelated origins. It is designed as a local personal app, with no remote-user authentication. Keep the default loopback binding.

## Development and automated tests

```powershell
# API on :8000, Vite on :5173 (with /api proxy):
.\scripts\start.ps1 -Dev

# Unit/integration tests and production build:
.\scripts\test.ps1

# Also run Edge browser tests (port 8000 must be free):
.\scripts\test.ps1 -Browser
```

Individual commands:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
cd frontend
npm.cmd test
npm.cmd run build
npm.cmd run test:e2e
npm.cmd audit
```

Backend tests cover legal offers versus exchanges, deep verification and insufficient depth, score point of view, actual queen offers for both colors with Stockfish, resumable move checkpoints, engine caching, import idempotence and changed PGNs, conditional 304 responses, retries, URL validation, job transitions/recovery, database locking, replay, filters, and HTTP protections. Stockfish-specific tests are skipped only when an engine is absent.

Frontend tests exercise legal/illegal moves, underpromotion, replay locking, and exploration. Playwright runs the built app in Edge using an isolated temporary SQLite library, including collection filtering, replay jumps, settings persistence, invalid input, desktop/mobile layouts, and an actual queued Stockfish job. Browser fixtures never populate the normal user library. Screenshots and failure traces are written to `frontend/test-results/` (ignored by Git).

To use another installed Chromium channel, set `PW_BROWSER_CHANNEL` before the browser tests. For example, `chrome`. Playwright's test configuration is Windows-oriented, like the startup scripts.

### Repository map

```text
backend/app.py          FastAPI endpoints, validation, local browser guard, static frontend
backend/db.py           SQLite schema and transaction helpers
backend/importer.py     Chess.com serial archive synchronization
backend/analysis.py     Stockfish, caching, sacrifice detection, deep verification
backend/jobs.py         Persistent job state machine and worker
backend/locking.py      OS lock for one worker per database
backend/tests/          Unit, integration, and isolated browser fixtures
frontend/src/           React + TypeScript UI, chessboard, replay, charts, filters
frontend/e2e/           Playwright browser tests
scripts/               Setup, engine installation, startup, and test scripts
PROJECT_STATUS.md      Current implementation, validation, and future-session notes
```

Python packages are locked in `requirements.txt`; `requirements.in` records direct dependency ranges. npm versions are locked in `frontend/package-lock.json`. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), [python-chess engine documentation](https://python-chess.readthedocs.io/en/stable/engine.html), and the [official Stockfish download information](https://stockfishchess.org/download/).

## Troubleshooting

- **Python opens the Microsoft Store:** install Python and disable the conflicting Store execution alias, or make your real Python installation first on PATH.
- **Stockfish missing:** rerun `scripts/install-stockfish.ps1`, use `setup.ps1 -StockfishPath`, or set `STOCKFISH_PATH` and restart. The setting is read when the app starts a job.
- **Port 8000 is busy:** use the existing Brilliant Tracker instance or stop it before starting another or running browser tests.
- **403/429 from Chess.com:** wait and resume the failed job; check connection/VPN policy. The importer does not scrape or bypass access restrictions.
- **No candidates:** verify the correct account is selected and jobs completed. A history may contain no moves passing these conservative rules. Check candidate filters, actual depth, and time budgets.
- **Engine fails partway:** completed moves remain saved; resume the failed job after fixing the engine path. Invalid individual PGNs are marked in the game list and do not stop the whole batch.
- **PowerShell execution policy:** the supplied `.cmd` launchers apply `-ExecutionPolicy Bypass` to their own PowerShell process; no persistent machine policy change is made.
