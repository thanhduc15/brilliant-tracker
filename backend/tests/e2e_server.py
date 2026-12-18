"""Isolated browser-test server. Never writes to the user's actual library."""
import json
import tempfile
from pathlib import Path

from backend.analysis import classify_move
from backend.app import create_app
from backend.importer import upsert_games
from backend.tests.test_analysis import EngineStub, GREEK_GIFT
import chess

_temporary = tempfile.TemporaryDirectory(prefix="brilliant-browser-")
app = create_app(Path(_temporary.name) / "browser.sqlite3")
db = app.state.db
pgn = f'''[Event "Browser test fixture"]
[White "tester"]
[Black "opponent"]
[Result "1-0"]
[SetUp "1"]
[FEN "{GREEK_GIFT}"]
[ECO "D00"]
[Opening "Greek gift test fixture"]

7. Bxh7+ Kxh7 8. Ng5+ 1-0
'''
raw = {"url":"https://www.chess.com/game/live/123","pgn":pgn,"end_time":1760000000,
       "time_class":"blitz","rules":"chess","white":{"username":"tester","rating":1500,"result":"win"},
       "black":{"username":"opponent","rating":1510,"result":"resigned"}}
with db.connect() as conn:
    conn.execute("INSERT INTO accounts(username,created_at) VALUES('tester','2026-12-04T00:00:00Z')")
    upsert_games(conn,"tester",[raw])
game = db.one("SELECT * FROM games")
options = {"fast_depth":8,"verify_depth":12,"fast_time":.05,"verify_time":.1}
row = {"game_id":game["id"],"ply":1,**classify_move(chess.Board(GREEK_GIFT),chess.Move.from_uci('d3h7'),EngineStub('d3h7'),options)}
db.execute(f"INSERT INTO moves({','.join(row)}) VALUES({','.join('?' for _ in row)})",tuple(row.values()))
