import json

import pytest

from backend.db import Database
from backend.importer import upsert_games

PGN = '''[Event "Test"]
[White "tester"]
[Black "opponent"]
[Result "1-0"]
[ECO "C20"]
[ECOUrl "https://www.chess.com/openings/Kings-Pawn-Game"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 1-0
'''


@pytest.fixture
def db(tmp_path):
    return Database(tmp_path / "test.sqlite3")


@pytest.fixture
def raw_game():
    return {"url": "https://www.chess.com/game/live/123", "pgn": PGN, "end_time": 1760000000,
            "time_class": "blitz", "rules": "chess", "white": {"username": "Tester", "rating": 1500, "result": "win"},
            "black": {"username": "Opponent", "rating": 1510, "result": "resigned"}}


@pytest.fixture
def game(db, raw_game):
    with db.connect() as conn:
        upsert_games(conn, "tester", [raw_game])
    return db.one("SELECT * FROM games")


@pytest.fixture
def options():
    return {"fast_depth": 8, "verify_depth": 12, "fast_time": 0.05, "verify_time": 0.2, "threads": 1, "hash_mb": 16}
