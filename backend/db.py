import contextlib
import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from . import config


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


SCHEMA = """
CREATE TABLE IF NOT EXISTS accounts (
 username TEXT PRIMARY KEY, created_at TEXT NOT NULL, synced_at TEXT
);
CREATE TABLE IF NOT EXISTS archives (
 username TEXT NOT NULL, url TEXT NOT NULL, etag TEXT, modified TEXT,
 synced_at TEXT NOT NULL, PRIMARY KEY(username,url)
);
CREATE TABLE IF NOT EXISTS games (
 id TEXT PRIMARY KEY, username TEXT NOT NULL, url TEXT NOT NULL,
 pgn TEXT NOT NULL, white TEXT NOT NULL, black TEXT NOT NULL,
 player_color TEXT NOT NULL, rating INTEGER, opponent_rating INTEGER,
 result TEXT NOT NULL, end_time INTEGER NOT NULL, time_class TEXT NOT NULL,
 rules TEXT NOT NULL, opening TEXT NOT NULL, eco TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending', error TEXT,
 analysis_key TEXT, analyzed_at TEXT, UNIQUE(username,url)
);
CREATE INDEX IF NOT EXISTS games_user_date ON games(username,end_time DESC);
CREATE INDEX IF NOT EXISTS games_status ON games(username,status);
CREATE TABLE IF NOT EXISTS moves (
 game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
 ply INTEGER NOT NULL, san TEXT NOT NULL, uci TEXT NOT NULL,
 fen_before TEXT NOT NULL, fen_after TEXT NOT NULL,
 label TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0,
 cp_before INTEGER NOT NULL, cp_after INTEGER NOT NULL,
 loss INTEGER NOT NULL, gap INTEGER NOT NULL,
 sacrifice INTEGER NOT NULL, depth INTEGER NOT NULL,
 mate INTEGER, pv TEXT NOT NULL, explanation TEXT NOT NULL,
 evidence TEXT NOT NULL, PRIMARY KEY(game_id,ply)
);
CREATE INDEX IF NOT EXISTS moves_label ON moves(label,verified);
CREATE TABLE IF NOT EXISTS jobs (
 id TEXT PRIMARY KEY, username TEXT NOT NULL, kind TEXT NOT NULL,
 status TEXT NOT NULL, options TEXT NOT NULL, completed INTEGER NOT NULL DEFAULT 0,
 total INTEGER NOT NULL DEFAULT 0, detail TEXT NOT NULL DEFAULT '',
 error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS engine_cache (
 key TEXT PRIMARY KEY, value TEXT NOT NULL, created_at TEXT NOT NULL
);
PRAGMA user_version=1;
"""


class Database:
    def __init__(self, path: Path | str | None = None):
        self.path = Path(path or config.DB_PATH)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as conn:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.executescript(SCHEMA)

    @contextlib.contextmanager
    def connect(self):
        conn = sqlite3.connect(self.path, timeout=30)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def rows(self, sql: str, args=()) -> list[dict]:
        with self.connect() as conn:
            return [dict(row) for row in conn.execute(sql, args).fetchall()]

    def one(self, sql: str, args=()) -> dict | None:
        rows = self.rows(sql, args)
        return rows[0] if rows else None

    def execute(self, sql: str, args=()):
        with self.connect() as conn:
            conn.execute(sql, args)

    def cache_get(self, key):
        row = self.one("SELECT value FROM engine_cache WHERE key=?", (key,))
        return json.loads(row["value"]) if row else None

    def cache_put(self, key, value):
        self.execute("INSERT OR REPLACE INTO engine_cache VALUES(?,?,?)", (key, json.dumps(value), now()))

    def job_progress(self, job_id, **values):
        allowed = {"completed", "total", "detail", "options"}
        fields = {key: value for key, value in values.items() if key in allowed}
        fields["updated_at"] = now()
        self.execute(
            "UPDATE jobs SET " + ",".join(f"{key}=?" for key in fields) + " WHERE id=? AND status='running'",
            (*fields.values(), job_id),
        )
