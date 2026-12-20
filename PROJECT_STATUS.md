# Brilliant Tracker — Project Status

## Overview

Brilliant Tracker is a personal Windows application for reviewing public Chess.com game history with local Stockfish analysis. The default interface is Vietnamese. Brilliant and Great classifications are independent estimates, not official Chess.com labels.

The repository is public at https://github.com/thanhduc15/brilliant-tracker. The public browser edition is live at https://thanhduc15.github.io/brilliant-tracker/ using GitHub Pages. It runs Stockfish 19 Lite in a Web Worker, so public use does not expose the owner's local server or database. No Railway services or paid hosting resources were created.

## Implemented

- React, TypeScript, Vite and Tailwind interface with account selection, responsive navigation, progress indicators and request error handling.
- FastAPI API and production frontend served together at http://127.0.0.1:8000.
- SQLite WAL storage for accounts, games, archive checkpoints, analysis results, persistent jobs and engine cache.
- Serial Chess.com Public API import with retries, conditional requests, duplicate prevention and incremental synchronization.
- Stockfish screening, material-sacrifice detection, deeper candidate verification and saved evaluation evidence.
- Replay, move navigation, autoplay, board flipping, legal exploration, underpromotion, PGN download and original game links.
- Searchable game history and a Brilliant/Great collection with verification, date, rating, opening, opponent, color and time-control filters.
- Rating history by time control, opening statistics and analysis coverage.
- Pause, resume, cancellation, startup recovery and one worker per database enforced by an OS file lock.
- Windows setup, startup, engine installation and test scripts.
- Final-result export to JSON, PGN, a Vietnamese HTML report, text summary and validated ZIP archive.
- Games abandoned before the first move are preserved as skipped, with an explicit reason.
- Public browser edition: PGN/FEN input, complete Chess.com public archive import, interactive board/replay, move and position evaluation, cancellable game scanning, persistent browser preferences/workspace, saved collection and JSON downloads.
- Pinned browser engine, GPL license and exact corresponding upstream source are included by the public build. Source assets are generated from npm at build time rather than committed as binaries.

## Verification

- Backend: 27 tests passed, including real Stockfish tactics for both colors, checkpoint recovery, import caching, job controls, export reconciliation and zero-move games.
- Frontend: 4 component tests passed.
- Browser: 3 Microsoft Edge end-to-end tests passed for collection filters, replay, settings persistence, responsive layout and a queued engine job.
- TypeScript and Vite production build passed.
- The Windows setup script completed successfully; installed npm dependencies reported no known vulnerabilities at validation time.
- A full-library analysis was completed locally. Saved moves, SAN/UCI notation and FEN positions were checked against source PGNs, and the exported ZIP passed CRC verification. User-specific results remain outside version control.

## Development

Read README.md for setup, usage, classification thresholds, practical limits, backups and troubleshooting.

Run scripts/setup.ps1 to install, scripts/start.ps1 to launch, and scripts/test.ps1 to test. Add -Browser to run browser tests.

Production entry point: backend.app:app. Browser-test fixtures in backend/tests/e2e_server.py use a temporary database and must not be used as the production entry point. Browser tests require a free port 8000 and Microsoft Edge.

Data defaults to data/brilliant.sqlite3; BRILLIANT_DATA_DIR can override it. STOCKFISH_PATH selects a custom engine. Stop the application before restoring backups. Keep one application worker per database.

## Repository boundaries

The repository contains application source, tests, documentation and dependency lock files. Local databases, exports, engine downloads, virtual environments, dependencies, logs, generated builds and browser artifacts are ignored. Preserve existing local data when maintaining the project. Keep upstream library and engine license notices intact.

## Known limits and next steps

- Only standard-chess games are analyzed. Unsupported variants remain imported with a reason.
- Detection is conservative and may miss delayed, positional or multi-stage sacrifices.
- Verification records achieved depth; a time-limited candidate remains unverified if it does not reach the requested depth.
- The server is designed for personal loopback use, without remote-user authentication.
- Potential improvements include opening-book-aware filtering, cache retention controls, delayed-sacrifice detection and a desktop installer.

## Public web validation and release

Public entry: frontend/src/WebApp.tsx; UCI worker adapter: frontend/src/web/engine.ts; detector: frontend/src/web/chess.ts. The native backend remains unchanged. Build with npm run build:web; test with npm run test:web. The public and Windows builds use separate output directories.

Frontend unit tests pass 11 cases, including browser UCI parsing, history preservation, material offers, verification depth, unsafe acceptance, PGN validation and cancellation. Real Stockfish WASM browser tests passed for PGN replay, move analysis, collection persistence, preference restoration, legal play, FEN validation, cancellation and mobile width. Both public and Windows production builds passed. Desktop and mobile screenshots were reviewed. The GitHub Pages workflow publishes the public build on frontend changes to main; personal runtime data is excluded.

All 3 public-browser end-to-end tests passed, including serial Chess.com archive loading. GitHub Actions run 50360780166 successfully deployed application commit d2569c04c16ec5b3ab03fe2ac4e6946ee1becfa0. The unauthenticated public page, engine JavaScript/WASM, GPL license and corresponding-source archive returned HTTP 200; WASM is served with application/wasm. A live-browser smoke test on the published URL analyzed the Legall sample Nxe5 at depth 14 and returned a verified independent Brilliant estimate (+2.33). The public site works without the local Windows server.

## Complete-history browser upgrade

Implemented an uncapped public-history library in frontend/src/web/HistoryPanel.tsx and history.ts. IndexedDB stores accounts, monthly archive checkpoints, deduplicated games, per-game/settings summaries and every completed move. Archive imports are serial, retry transient failures with abortable backoff, checkpoint each month and reuse fresh archive cache. Game revisions use SHA-256; changed PGNs invalidate dependent analysis. The runner checks only the selected account’s moves and persists after each move, allowing pause/cancel/reload/resume without redoing completed work. Variants and invalid/empty PGNs are retained with skip reasons. Web Locks prevent concurrent library workers across tabs.

Games and automatic Brilliant/Great/candidate findings are paginated. Findings have no fixed collection cap, support filtering/replay/original links and JSON export. Runtime libraries remain browser-local and are never added to this repository. A tab must remain open and the device awake while processing; there is no closed-tab/background server. Browser disk quota is the practical storage bound. The single-game workspace/manual collection remain compatible.

Validation: all 17 frontend unit tests and 7 public browser end-to-end tests pass. Coverage includes more than 30 games across four months, deduplication, cache reuse, interrupted imports, durable per-move resume, both colors, changed-setting separation, invalidation, uncapped findings, abortable rate-limit waits, real WASM analysis, automatic verified findings, JSON export, replay, mobile layout and cross-tab exclusion. Both public and Windows production builds passed. Fixed Stockfish UCI restricted-root commands to put searchmoves after depth/movetime; Stockfish otherwise consumes those limits as move tokens, causing unbounded searches. The browser-history engine is recreated after non-cancellation errors. Released through successful GitHub Actions run 50388745318 (application commit 3ba650b3018dac4d2e41b86ea175eafe031134de). Live verification at the public URL imported a real complete library of more than 2,000 games through the actual Chess.com API. A real Stockfish scan persisted completed moves, paused successfully, and restored the same counts and continue button after reload. The live test was left paused; it did not run a full-library analysis. User-specific PGNs/results remain only in browser storage and are excluded from the repository.

## Active local analysis session

The user-requested complete-account native scan has completed and its final lists were validated against the current source PGNs, including notation, FEN, player color, achieved verification depth and archive integrity. Delivery state and paths are recorded in the ignored runtime notes data/ACTIVE_ANALYSIS.md and exports completion metadata. The separate browser Lite scan had been started; its final state could not be confirmed after browser access became unavailable. Do not represent native labels as browser-engine results. Runtime results remain excluded from version control.

## Published verified results and replay

The user explicitly requested publication of the completed results on the public website, superseding earlier default exclusion of this curated snapshot. Added frontend/public-web/collections/ with only verified Brilliant/Great rows and the related public-game PGNs, not the runtime database, full export, logs or job records. The collection contains 188 Brilliant and 3,188 Great estimates and 1,467 related games. It records native Stockfish 19 provenance and verification depths; it is separate from browser Lite analysis caches.

The Kết quả view has label/color/search filters, paginated cards, JSON/PGN download, original game links, and exact-ply replay with previous/next, autoplay and board flipping. Direct links use ?results=COLLECTION and &move=GAME_ID:PLY; replay validates SAN/UCI/FEN and player identity against the PGN before applying imported labels. Read-only published replay can be used while the separate history worker is running. scripts/publish_collection.py builds selected snapshots; frontend/scripts/validate-published.mjs validates every selected position with chess.js during each public build. All 3,376 exact positions passed this interoperability check. Local validation passed: 20 frontend unit tests, 9 browser end-to-end tests, public and Windows builds, and all 3,376 native-to-chess.js replay checks. Desktop replay and mobile listing screenshots were reviewed. Published successfully through GitHub Pages run 50403224604 (application commit ca57d5f80519d9e25d123304be40e8612da69f4b). Public HTML, manifest and dataset returned HTTP 200; the downloaded JSON exactly matches the authorized local snapshot after JSON decoding. Both published-result end-to-end tests passed against the live public URL, covering counts, filters, exact-ply Brilliant/Great replay, original links, previous/next navigation, deep-link reload, mobile width and corrupted-PGN rejection. Use https://thanhduc15.github.io/brilliant-tracker/?results=dlok000000 to open the list directly. Remote browser tests allow longer network waits for the first dataset download.

## Per-move explanations and board variations

Added evidence-based Vietnamese explanations in frontend/src/web/explain.ts and MoveExplanation.tsx. Brilliant descriptions show the legal offered capture, net immediate material cost, loss versus the best move, acceptance continuation/compensation and achieved depth. Great descriptions identify the compared alternative and evaluation gap. Legal captures, checks and mate facts are derived from board positions; no speculative tactical narrative is generated. Mate evaluations are kept separate from centipawn material comparisons. Every classification remains an independent estimate.

Board supports non-intercepting SVG arrows that rotate with orientation. Green marks the next PV move; amber marks an acceptance line. An isolated preview state replays selected PV branches with move buttons and navigation, labels them as analysis, leaves original frames/PGN unchanged and restores the exact source game position. New engine requests are disabled while previewing a branch. Arrow preference persists locally. Lite analyses now store UCI main/alternative/acceptance lines; legacy SAN-only results remain supported.

The authorized public snapshot was enriched from the existing native cache, without new searches or relabeling: 3,376 main lines, 3,372 alternative lines and 189 acceptance lines. The four rows without an alternative are forced check evasions with exactly one legal move, all Brilliant estimates. Their explanations identify the forced nature and the sacrifice-based label explicitly. All positions with a legal alternative have that cached line. No cache identities or machine metadata are included. The publisher validates each recovered line; the public build validates all 6,937 branches with chess.js. A manifest revision prevents reuse of the older dataset from browser cache. Validation passed: 27 frontend unit tests, the full 11-test public browser suite, additional targeted mobile/variation checks, both production builds and all 6,937 saved-branch legality checks. Desktop/mobile screenshots were reviewed. Released successfully through GitHub Pages run 50410321656 (application commit 0ee9dc05fc4bc4a0ad09728e95833b016b36e9ad). Public manifest and revisioned dataset returned HTTP 200, matching the authorized local JSON and revision digest. Both explanation/variation end-to-end tests passed against the live site, including acceptance compensation, green/amber arrows, flipped geometry, isolated branch stepping, unchanged PGN, return to game, mobile scroll/board controls, Great comparison and mate-score wording.

## Exhaustive live web recheck

Rechecked the published URL on 2026-12-19 with headless Microsoft Edge/Playwright. All 3,376 published cards (188 Brilliant and 3,188 Great) were opened through the actual live interface. Every move matched its URL, all 64 board squares, Vietnamese explanation points, available branch titles and source PGN. All 6,937 saved variations passed legal replay preparation. All 3,561 non-main branches (3,372 alternatives and 189 acceptance lines) were opened at their root and final positions; SVG arrows and restoration to the exact source-game position were checked. There were 35 orientation-flip geometry checks, 113 mate-score results, four explicitly explained forced moves, and no JavaScript errors or failed rows. The live manifest/dataset still match revision 65bb55b4a0a7f656065913ecf2403293215584affd32595ba388dedc0101b576.

All four exhaustive live audit groups and both focused live explanation/variation browser tests passed. The focused tests also cover intermediate branch steps, hide/show arrows, mobile width and scrolling/board controls, unchanged PGN, original-game return and mate wording. Desktop/mobile screenshots were reviewed. This verifies saved evidence and interface behavior; classifications remain independent engine estimates. The scan and engine searches were not rerun.

Detailed per-move evidence is retained locally in ignored data/web-ui-audit.json and data/web-ui-audit-1.json through data/web-ui-audit-4.json. The local exhaustive driver is frontend/.local-audit/published.audit.spec.ts with audit.config.ts (locally ignored); use npx.cmd playwright test --config .local-audit/audit.config.ts from frontend for a fresh audit after archiving/removing its previous report checkpoints. Prefer two workers on this 8 GB machine to avoid memory pressure. The committed focused suite can be rerun with PW_WEB_BASE_URL set to the public URL and npm.cmd run test:web -- --grep "Brilliant explanations|Great compares".

## Incremental refresh, plain-language tactics and advanced public filters

On 2026-12-19, revisited all nine public Chess.com monthly archives for dlok000000. The public API still exposes 2,222 games: 2,221 analyzed and one zero-move skipped, with no pending/error games or newly available games. The incremental analysis job completed with zero games requiring searches. The snapshot remains 61,433 analyzed own moves, 188 verified Brilliant and 3,188 verified Great; 6,937 saved variations across 1,467 related games. Refreshed publication metadata/PGNs and added public game result, player rating and opponent rating for filtering. Runtime exports and backups stay ignored.

Fixed metadata-only PGN invalidation in both native and browser sync. Chess.com changed Link headers on 1,709 existing PGNs. Before publication, all 2,222 updated PGNs and all 61,433 original analysis positions were validated against the prior native export, preserving the original cached results for unchanged games. Native sync now compares initial FEN, legal mainline and player side/rules. Browser revisions use canonical positions/mainlines; imports atomically migrate legacy analysis/move revision identifiers when only metadata changed. Changed moves, initial FEN, player side or variants still invalidate analysis. The public snapshot retains native provenance and does not overwrite Lite caches. CLI export JSON output is ASCII-safe on Windows terminals.

Added frontend/src/web/tactics.ts and an always-visible Vietnamese easy-explanation panel. It identifies observable double attacks, absolute pins, discovered attacks/checks, captures, promotions and checkmate, including saved acceptance replies. It does not assert that a geometric attack necessarily wins material. Forced moves are stated explicitly. Buttons open the precise saved branch position; purple arrows show tactical targets only at their matching preview index and clear when stepping away. Original PGN/frame isolation and existing green/amber arrows remain intact.

Added publishedFilters.ts: combined accent-insensitive multiword search, label/color, time control, game outcome, opening/ECO, inclusive UTC date interval, opponent-rating interval, minimum sacrifice/depth, measurable move properties and newest/oldest/sacrifice/depth sorting. Filters persist in shareable URL parameters across reloads/replay. Reset clears them. Filtered JSON includes only matching verified moves and related PGNs, with reconciled counts; range validation and missing-rating behavior are explicit. Advanced filters collapse on mobile. Published-game optional metadata remains compatible with older snapshots.

Local validation passed: 29 backend tests; 38 frontend tests including every published move's tactical targets/readability; all 13 public-browser end-to-end tests; both public and Windows production builds; all 3,376 exact native-to-chess.js replay positions and 6,937 legal saved branches. New browser tests cover combined filters, persistence, replay return, filtered downloads, invalid ranges, sorting, mobile width, exact tactical positions and purple-arrow orientation/lifetime. Reviewed mobile screenshots. Frontend tests use at most two workers for stable memory use on this 8 GB machine. Older exhaustive UI audit reports describe the previous release/revision; this release has the validation listed here.

The first release run50504739029 passed tests/build/upload but failed when Pages immediately listed zero artifacts after a successful upload. Split build and publish into separate jobs and added bounded publish-only retries with15/30-second waits, preserving a single uploaded artifact. This addresses the documented artifact-visibility race (https://github.com/actions/deploy-pages/issues/451); failed publishing can now be retried without uploading a duplicate artifact.

Released successfully through GitHub Pages run50505168009 (https://github.com/thanhduc15/brilliant-tracker/actions/runs/50505168009), release commitced8541a9e325c5525bae8ea0f65d32e74ed8bdd, application changes in c583d6d96b5189d3823f399ebf8808f49b087794. Both build and publish jobs succeeded; the separate publish job succeeded on its first attempt. Live HTML, manifest and revisioned dataset returnedHTTP200; downloaded data exactly match local JSON and revisionbafc2e35a1c5fea53197cacb695034572f71b34437e90955a107ada3eea992bb. All six focused live-URL browser tests passed, covering prior explanations/replay as well as combined advanced filters, persisted/shared filters, exact filtered downloads, invalid ranges, mobile layout, plain-language tactical position buttons and purple-arrow geometry/lifetime. Public entry remains https://thanhduc15.github.io/brilliant-tracker/?results=dlok000000 . Runtime release/refresh evidence is in ignored data/upgrade-*.json.

## Live desktop and mobile tactical/filter recheck

Verified the public website with a dedicated desktop profile (1024/1440px) and Chromium mobile/touch emulation (320/390/430px portrait, 844px landscape). These are browser emulation checks, not tests on physical handsets. Nine distinct scenarios passed (four desktop, five mobile), including a separate run using actual Playwright tap events. Strict exact-count checks and the tap case also passed in the focused follow-up run: eleven successful scenario executions in total, with no skipped/flaky/failed cases or JavaScript errors.

The live revision bafc2e35a1c5fea53197cacb695034572f71b34437e90955a107ada3eea992bb passed digest/schema verification. Real published examples covered forks, absolute pins, discovered attacks, captures, promotion and checkmate. Checked all 64 displayed squares, explanation text, purple arrow color/source/end geometry, overlay alignment, board flipping, visibility toggling, clearing when stepping away, restoration when stepping back, and unchanged source PGN. Every filter category was exercised on both profiles, including combinations, minimum material/depth, mate/check/capture/quiet properties, dates/ratings, invalid ranges, sorting, reset, pagination, share/reload/replay persistence and exact filtered JSON/PGN contents. Narrow and rotated layouts had no horizontal overflow. Reviewed six focused desktop/mobile screenshots.

Expanded frontend/e2e-web/upgrades.spec.ts from two mixed-layout tests to nine explicit desktop/mobile/tap scenarios. It reads the actual served collection and verifies its manifest digest, so the same suite works against local preview and the live URL. Local evidence: ignored data/cross-device-verification.json, cross-device-recheck.json, cross-device-touch-recheck.json and cross-device-screens/. Run with PW_WEB_BASE_URL set to the public URL and npx.cmd playwright test --config playwright.web.config.ts upgrades.spec.ts.

Verification-suite commit a5916835b6ac866e5b4348aeda86e34b42737858 also passed the automatic frontend tests/build and Pages publication in run50546401590. Post-publication checks returnedHTTP200 for HTML/manifest/dataset; HTML bytes and the revisioned dataset match the version used in the live cross-device tests. Detailed result is data/cross-device-verification.json. No functional or layout defects were found in the scenarios exercised.

## Automatic purple arrows when opening published moves

Published deep links and result cards now immediately show the first available source-position tactical pattern in purple. WebApp anchors this default to the selected result's analysis identity and exact original FEN. It shows the original game position with a named tactical note and a Xem giải thích button. Mobile openings scroll directly to the board after rendering. Each newly opened published result enables arrows; the existing checkbox can hide them in the current view. Manual engine previews use their own arrows, and returning to the selected original position restores its automatic purple targets. A position with no recognized source-position target retains normal engine arrows; future acceptance-line geometry is never drawn on the wrong board.

Added initialTacticalFact in tactics.ts and four dedicated automatic-tactics browser cases. The four shared examples (13.Qe6,10.Qa4,16.Nd6,33.dxc6+) are covered on desktop and mobile/touch, including initial load and reload with no tactical-button click, original 64-square positions/PGNs, original-game analysis availability, mobile board visibility, explicit hiding, opening another result after hiding, board flip, main-game navigation, engine-branch isolation and no-target fallback. Updated earlier regression expectations for automatic restoration on returning to the source position.

Local validation passed: 40 frontend unit tests (including all existing per-move tactical checks), all 17 published-result/explanation/filter/automatic-arrow browser tests, both public and Windows production builds, and the public build's 3,376 exact replay positions / 6,937 legal saved variations. Reviewed desktop/mobile first-screen screenshots, preserved privately in data/automatic-tactics/. README and the Vietnamese arrow legend describe the automatic behavior. Native analysis and the published dataset revision are unchanged.

Automatic-arrow release bb34629668d9879fc6e22bb3c173dc223ac47087 deployed successfully through Pages run 50591437918 (https://github.com/thanhduc15/brilliant-tracker/actions/runs/50591437918). Live HTML matched the new production build; HTML/manifest/dataset returned HTTP 200, with the unchanged dataset digest verified. All four dedicated live-browser cases passed on desktop and mobile/touch, covering the four shared links on initial load and reload, automatic source-position arrows without button clicks, mobile board focus, visibility overrides when opening another result, replay/branch isolation and fallback. Current release evidence and first-screen screenshots are in ignored data/automatic-tactics-*.json and data/automatic-tactics/.

## Follow-up mobile check of all four shared links

Repeated the four exact public links in a 390x844 Chromium/Edge mobile-touch context, checking both initial opening and a normal page reload without clicking tactical buttons. All eight checks passed: 13.Qe6 (e6 to g8/d7),10.Qa4 (a4 to e8),16.Nd6 (d6 to c8/e8),33.dxc6+ (d1 to d8). Independently asserted purple color and SVG coordinates, all64 original board squares, original PGN, automatic tactical caption, enabled arrow visibility, correct move URL and at least95% of the board in the viewport. No preview branch, JavaScript errors or horizontal overflow appeared. Reviewed all four reload screenshots. This is touch/mobile browser emulation, not a physical-handset test. Current dataset revision remained bafc2e35a1c5fea53197cacb695034572f71b34437e90955a107ada3eea992bb. Detailed per-link/per-phase proof and eight screenshots are retained privately in data/mobile-four-links-recheck/.

## Previous/next published result controls below the board

Added two large Brilliant/Great navigation buttons immediately below the board, with a current/total counter and disabled list boundaries. Navigation follows the active filters and sorting, validates the target PGN before updating the board or URL, loads its exact source ply, clears any engine preview, restores automatic tactical arrows and focuses the board on mobile. Returning to the collection preserves the current result's page. A deep link excluded by the selected filters uses the whole collection consistently. Manual games, FEN, saved games and local history clear published navigation; ordinary PGN replay controls remain separate. Target errors are displayed beside the buttons without changing the current board or URL.

Local validation passed:42 frontend unit tests, both Windows/public production builds,3376 exact source positions and6937 legal saved branches. The23-case published replay/explanation/filter/automatic-arrow/navigation suite passed; an additional mobile regression also passed for consecutive results with identical FEN and engine evidence. The final7-case navigation suite passed on the final build, covering desktop and mobile/touch, cross-game transitions, preview reset, deep-link reload, filtered order, pagination, boundaries, singleton results, corrupt neighboring PGNs and identical-position mobile focus. Widths320/390/430/844 were checked for overflow; desktop/mobile screenshots were reviewed. Mobile checks use browser touch emulation, not a physical handset. Dataset and native analysis are unchanged. Deployment/live verification pending.
