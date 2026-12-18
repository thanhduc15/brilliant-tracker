# Third-party components

Brilliant Tracker uses independent open-source components. It is not affiliated with Chess.com and does not reproduce Chess.com premium classifications or proprietary piece artwork.

| Component | License / upstream |
| --- | --- |
| Stockfish | GPL-3.0, https://github.com/official-stockfish/Stockfish |
| Stockfish.js 19.0.2 | GPL-3.0, https://github.com/nmrugg/stockfish.js/tree/6ab3d63f7fe06d609b113f1caff2eac039542843 |
| python-chess / chess | GPL-3.0-or-later, https://github.com/niklasf/python-chess |
| React | MIT, https://github.com/facebook/react |
| Vite | MIT, https://github.com/vitejs/vite |
| TypeScript | Apache-2.0, https://github.com/microsoft/TypeScript |
| Tailwind CSS | MIT, https://github.com/tailwindlabs/tailwindcss |
| FastAPI | MIT, https://github.com/fastapi/fastapi |
| Uvicorn | BSD-3-Clause, https://github.com/encode/uvicorn |
| HTTPX | BSD-3-Clause, https://github.com/encode/httpx |
| Pydantic | MIT, https://github.com/pydantic/pydantic |
| chess.js | BSD-2-Clause, https://github.com/jhlywa/chess.js |
| Lucide | ISC, https://github.com/lucide-icons/lucide |
| SQLite | Public domain, https://sqlite.org/copyright.html |

Engine binaries are excluded from Git. The installer downloads the official release archive with its upstream license, the matching source archive, and release metadata into `engines/`. Preserve the applicable upstream license and corresponding source when redistributing Stockfish. Python and JavaScript dependency licenses remain in their installed distributions. The board uses system-font Unicode chess glyphs; it downloads no remote piece images or fonts.

The public web build distributes unmodified Stockfish 19 Lite single-threaded JS/WASM files from npm `stockfish@19.0.2`. Its `engine/` directory includes `COPYING.txt`, `SOURCE.txt`, and `corresponding-source.tar.gz` for the exact upstream release commit. The complete public frontend source is available in this repository. The browser engine is distinct from the full native engine used by the Windows application.
