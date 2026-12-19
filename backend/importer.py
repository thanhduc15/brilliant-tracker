import hashlib
import io
import re
import time
from datetime import datetime, timezone
from urllib.parse import urlparse, unquote

import chess.pgn
import httpx

from .db import Database, now

USERNAME = re.compile(r"^[a-zA-Z0-9_-]{1,25}$")
BASE = "https://api.chess.com/pub"


def normalize_username(value: str) -> str:
    value = value.strip().lower()
    if not USERNAME.fullmatch(value):
        raise ValueError("Tên Chess.com phải gồm 1–25 chữ cái, số, dấu gạch ngang hoặc gạch dưới.")
    return value


def valid_archive(url: str, username: str) -> bool:
    parsed = urlparse(url)
    return (parsed.scheme == "https" and parsed.netloc == "api.chess.com" and not parsed.query
            and bool(re.fullmatch(rf"/pub/player/{re.escape(username)}/games/\d{{4}}/(0[1-9]|1[0-2])", parsed.path)))


def record_game(username: str, raw: dict) -> dict | None:
    white, black = raw.get("white", {}), raw.get("black", {})
    if white.get("username", "").lower() == username:
        color, player, opponent = "white", white, black
    elif black.get("username", "").lower() == username:
        color, player, opponent = "black", black, white
    else:
        return None
    url, pgn = raw.get("url", ""), raw.get("pgn", "")
    if not url.startswith("https://www.chess.com/game/"):
        return None
    headers = {}
    try:
        headers = chess.pgn.read_headers(io.StringIO(pgn)) or {} if pgn else {}
    except (ValueError, TypeError):
        pass
    eco_url = headers.get("ECOUrl", "")
    opening = headers.get("Opening") or unquote(eco_url.rsplit("/", 1)[-1]).replace("-", " ") or headers.get("ECO", "Chưa xác định")
    result_code = player.get("result", "unknown")
    draws = {"agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"}
    result = "win" if result_code == "win" else "draw" if result_code in draws else "loss" if opponent.get("result") == "win" else "unknown"
    rules = raw.get("rules", "chess")
    unsupported = rules != "chess" or not pgn
    return dict(id=hashlib.sha256(f"{username}:{url}".encode()).hexdigest()[:24], username=username,
                url=url, pgn=pgn, white=white.get("username", "?"), black=black.get("username", "?"),
                player_color=color, rating=player.get("rating"), opponent_rating=opponent.get("rating"),
                result=result, end_time=int(raw.get("end_time", 0)), time_class=raw.get("time_class", "unknown"),
                rules=rules, opening=opening, eco=headers.get("ECO", ""),
                status="skipped" if unsupported else "pending",
                error="Biến thể chưa hỗ trợ hoặc thiếu PGN." if unsupported else None)


def analysis_signature(pgn: str):
    """Ignore metadata/comments, but preserve the exact initial position and moves."""
    try:
        game = chess.pgn.read_game(io.StringIO(pgn))
        if game is None or game.errors:
            return None
        return game.board().fen(), tuple(move.uci() for move in game.mainline_moves())
    except (ValueError, TypeError, KeyError):
        return None


def equivalent_analysis(first: str, second: str) -> bool:
    signature = analysis_signature(first)
    return signature is not None and signature == analysis_signature(second)


def upsert_games(conn, username: str, games: list[dict]) -> int:
    added = 0
    for raw in games:
        row = record_game(username, raw)
        if not row:
            continue
        existing = conn.execute("SELECT pgn,rules,player_color FROM games WHERE id=?", (row["id"],)).fetchone()
        changed = existing and (existing["rules"] != row["rules"] or existing["player_color"] != row["player_color"]
                                or (existing["pgn"] != row["pgn"] and not equivalent_analysis(existing["pgn"], row["pgn"])))
        if changed:
            conn.execute("DELETE FROM moves WHERE game_id=?", (row["id"],))
        columns = list(row)
        # Completed-game updates (including rating corrections) must not discard engine results.
        updates = [f"{c}=excluded.{c}" for c in columns if c not in {"id", "status", "error"}]
        if changed:
            updates += ["status=excluded.status", "error=excluded.error", "analysis_key=NULL", "analyzed_at=NULL"]
        conn.execute(f"INSERT INTO games ({','.join(columns)}) VALUES ({','.join('?' for _ in columns)}) "
                     f"ON CONFLICT(id) DO UPDATE SET {','.join(updates)}", tuple(row.values()))
        added += int(existing is None)
    return added


class PublicAPI:
    def __init__(self, client: httpx.Client | None = None):
        self.client = client or httpx.Client(timeout=30, follow_redirects=False, headers={
            "User-Agent": "BrilliantTracker/1.0 (local personal chess-history analysis)",
            "Accept": "application/json",
        })

    def close(self):
        self.client.close()

    def get(self, url, headers=None, checkpoint=lambda: None):
        for attempt in range(5):
            checkpoint()
            try:
                response = self.client.get(url, headers=headers or {})
            except httpx.TransportError:
                if attempt == 4:
                    raise
                self.wait(2 ** attempt, checkpoint)
                continue
            if response.status_code in {429, 500, 502, 503, 504}:
                if attempt == 4:
                    response.raise_for_status()
                retry = response.headers.get("Retry-After", "")
                delay = min(int(retry), 120) if retry.isdigit() else min(2 ** (attempt + 1), 30)
                self.wait(delay, checkpoint)
                continue
            if response.status_code == 404:
                raise ValueError("Không tìm thấy tài khoản hoặc kho lưu trữ Chess.com công khai.")
            if response.status_code == 304:
                return response
            response.raise_for_status()
            return response
        raise RuntimeError("Không thể tải dữ liệu Chess.com.")

    @staticmethod
    def wait(seconds, checkpoint):
        until = time.monotonic() + seconds
        while time.monotonic() < until:
            checkpoint()
            time.sleep(min(0.2, max(0, until - time.monotonic())))


def sync_history(db: Database, job: dict, checkpoint, api: PublicAPI | None = None):
    import json
    own_api = api is None
    api = api or PublicAPI()
    username = job["username"]
    options = json.loads(job["options"])
    try:
        response = api.get(f"{BASE}/player/{username}/games/archives", checkpoint=checkpoint)
        archives = response.json().get("archives", [])
        if not isinstance(archives, list) or any(not isinstance(url, str) or not valid_archive(url, username) for url in archives):
            raise ValueError("Danh sách kho lưu trữ không hợp lệ.")
        db.execute("INSERT OR IGNORE INTO accounts(username,created_at) VALUES(?,?)", (username, now()))
        archives = sorted(set(archives))
        db.job_progress(job["id"], total=len(archives))
        # Revisit the two most recent calendar months; older archives remain cached unless forced.
        today = datetime.now(timezone.utc)
        month_index = today.year * 12 + today.month
        for index, url in enumerate(sorted(set(archives))):
            checkpoint()
            old = db.one("SELECT * FROM archives WHERE username=? AND url=?", (username, url))
            year, month = map(int, url.rsplit("/", 2)[-2:])
            stale_month = year * 12 + month < month_index - 1
            if old and stale_month and not options.get("force"):
                db.job_progress(job["id"], completed=index + 1, detail=f"Đã có trong bộ nhớ: {year}/{month:02}")
                continue
            headers = {}
            if old:
                if old["etag"]:
                    headers["If-None-Match"] = old["etag"]
                if old["modified"]:
                    headers["If-Modified-Since"] = old["modified"]
            db.job_progress(job["id"], detail=f"Đang tải tháng {year}/{month:02}")
            response = api.get(url, headers=headers, checkpoint=checkpoint)
            checkpoint()
            if response.status_code != 304:
                payload = response.json()
                if not isinstance(payload.get("games"), list):
                    raise ValueError("Dữ liệu kho lưu trữ không hợp lệ.")
                with db.connect() as conn:
                    upsert_games(conn, username, payload["games"])
                    conn.execute("INSERT OR REPLACE INTO archives VALUES(?,?,?,?,?)",
                                 (username, url, response.headers.get("ETag"), response.headers.get("Last-Modified"), now()))
            db.job_progress(job["id"], completed=index + 1, detail=f"Đã đồng bộ tháng {year}/{month:02}")
        db.execute("UPDATE accounts SET synced_at=? WHERE username=?", (now(), username))
    finally:
        if own_api:
            api.close()
