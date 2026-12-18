import io
import json
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal
from urllib.parse import urlparse

import chess.pgn
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator, model_validator
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import config
from .db import Database
from .importer import normalize_username
from .jobs import JobManager


class SyncRequest(BaseModel):
    username: str
    force: bool = False

    @field_validator("username")
    @classmethod
    def valid_username(cls, value):
        return normalize_username(value)


class AnalysisRequest(SyncRequest):
    fast_depth: int = Field(default=12, ge=6, le=24)
    verify_depth: int = Field(default=18, ge=8, le=30)
    fast_time: float = Field(default=0.3, ge=0.05, le=5)
    verify_time: float = Field(default=2.0, ge=0.1, le=15)
    threads: int = Field(default=1, ge=1, le=8)
    hash_mb: int = Field(default=128, ge=16, le=1024)

    @model_validator(mode="after")
    def deeper_verification(self):
        if self.verify_depth < self.fast_depth + 2:
            raise ValueError("Độ sâu xác minh phải lớn hơn độ sâu quét ít nhất 2 ply.")
        return self


def decode_move(row):
    return {**row, "pv": json.loads(row["pv"]), "evidence": json.loads(row["evidence"]), "verified": bool(row["verified"])}


def create_app(db_path=None, start_worker=True):
    db = Database(db_path)
    manager = JobManager(db)

    @asynccontextmanager
    async def lifespan(app):
        if start_worker:
            manager.start()
        yield
        if start_worker:
            manager.close()

    app = FastAPI(title="Brilliant Tracker", version="1.0.0", lifespan=lifespan)
    app.state.db = db
    app.state.manager = manager
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "[::1]", "testserver"])

    @app.middleware("http")
    async def local_browser_guard(request: Request, call_next):
        origin = request.headers.get("origin")
        if request.method not in {"GET", "HEAD", "OPTIONS"} and origin:
            parsed = urlparse(origin)
            if parsed.scheme != "http" or parsed.hostname not in {"localhost", "127.0.0.1"} or parsed.port not in {8000, 5173}:
                return JSONResponse({"detail": "Chỉ cho phép thao tác từ giao diện cục bộ."}, status_code=403)
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    def username_arg(username):
        try:
            return normalize_username(username)
        except ValueError as error:
            raise HTTPException(422, str(error)) from error

    @app.get("/api/health")
    def health():
        return {"status": "ok", "engine_available": bool(config.engine_path()),
                "database": str(db.path), "detector_version": config.DETECTOR_VERSION}

    @app.get("/api/accounts")
    def accounts():
        return db.rows("SELECT a.*, (SELECT count(*) FROM games g WHERE g.username=a.username) AS games FROM accounts a ORDER BY created_at")

    @app.post("/api/sync", status_code=202)
    def sync(body: SyncRequest):
        try:
            return manager.create(body.username, "sync", {"force": body.force})
        except ValueError as error:
            raise HTTPException(409, str(error)) from error

    @app.post("/api/analysis", status_code=202)
    def analysis(body: AnalysisRequest):
        if not config.engine_path():
            raise HTTPException(503, "Chưa cài Stockfish. Chạy scripts/setup.ps1 rồi khởi động lại ứng dụng.")
        try:
            return manager.create(body.username, "analysis", body.model_dump(exclude={"username"}))
        except ValueError as error:
            raise HTTPException(409, str(error)) from error

    @app.get("/api/jobs")
    def jobs(username: str = ""):
        if username:
            return db.rows("SELECT * FROM jobs WHERE username=? ORDER BY created_at DESC LIMIT 50", (username_arg(username),))
        return db.rows("SELECT * FROM jobs ORDER BY created_at DESC LIMIT 50")

    @app.post("/api/jobs/{job_id}/{action}")
    def control(job_id: str, action: Literal["pause", "resume", "cancel"]):
        try:
            return manager.control(job_id, action)
        except KeyError as error:
            raise HTTPException(404, "Không tìm thấy tác vụ.") from error
        except ValueError as error:
            raise HTTPException(409, str(error)) from error

    @app.get("/api/games")
    def games(username: str, page: int = Query(1, ge=1), limit: int = Query(20, ge=1, le=100),
              q: str = "", status: str = "", time_class: str = ""):
        where, args = ["username=?"], [username_arg(username)]
        for key, value in (("status", status), ("time_class", time_class)):
            if value:
                where.append(f"{key}=?")
                args.append(value)
        if q:
            where.append("(white LIKE ? OR black LIKE ? OR opening LIKE ? OR eco LIKE ?)")
            args.extend([f"%{q}%"] * 4)
        clause = " AND ".join(where)
        total = db.one(f"SELECT count(*) AS n FROM games WHERE {clause}", args)["n"]
        items = db.rows(f"SELECT id,username,url,white,black,player_color,rating,opponent_rating,result,end_time,time_class,rules,opening,eco,status,error FROM games WHERE {clause} ORDER BY end_time DESC,id LIMIT ? OFFSET ?", (*args, limit, (page - 1) * limit))
        return {"items": items, "total": total, "page": page, "limit": limit}

    @app.get("/api/games/{game_id}")
    def game_detail(game_id: str):
        game = db.one("SELECT * FROM games WHERE id=?", (game_id,))
        if not game:
            raise HTTPException(404, "Không tìm thấy ván đấu.")
        analyses = {row["ply"]: decode_move(row) for row in db.rows("SELECT * FROM moves WHERE game_id=? ORDER BY ply", (game_id,))}
        frames = []
        try:
            parsed = chess.pgn.read_game(io.StringIO(game["pgn"]))
            if parsed and not parsed.errors:
                board = parsed.board()
                frames.append({"ply": 0, "fen": board.fen(), "san": "Bắt đầu", "uci": ""})
                for ply, move in enumerate(parsed.mainline_moves(), 1):
                    san = board.san(move)
                    board.push(move)
                    frames.append({"ply": ply, "fen": board.fen(), "san": san, "uci": move.uci(), "analysis": analyses.get(ply)})
        except (ValueError, TypeError):
            pass
        return {**game, "frames": frames}

    @app.get("/api/games/{game_id}/pgn")
    def pgn_export(game_id: str):
        row = db.one("SELECT pgn FROM games WHERE id=?", (game_id,))
        if not row:
            raise HTTPException(404, "Không tìm thấy ván đấu.")
        return Response(row["pgn"], media_type="application/x-chess-pgn", headers={"Content-Disposition": f'attachment; filename="{game_id}.pgn"'})

    @app.get("/api/collection")
    def collection(username: str, label: str = "", verified: bool | None = None,
                   time_class: str = "", color: str = "", q: str = "",
                   rating_min: int = Query(0, ge=0), rating_max: int = Query(4000, ge=0),
                   date_from: int = Query(0, ge=0), date_to: int = Query(9999999999, ge=0),
                   page: int = Query(1, ge=1), limit: int = Query(12, ge=1, le=100)):
        where = ["g.username=?", "m.label IN ('brilliant','great','candidate_brilliant','candidate_great')",
                 "COALESCE(g.rating,0) BETWEEN ? AND ?", "g.end_time BETWEEN ? AND ?"]
        args = [username_arg(username), rating_min, rating_max, date_from, date_to]
        for key, value in (("m.label", label), ("g.time_class", time_class), ("g.player_color", color)):
            if value:
                where.append(f"{key}=?")
                args.append(value)
        if verified is not None:
            where.append("m.verified=?")
            args.append(int(verified))
        if q:
            where.append("(g.opening LIKE ? OR g.eco LIKE ? OR g.white LIKE ? OR g.black LIKE ?)")
            args.extend([f"%{q}%"] * 4)
        clause = " AND ".join(where)
        joined = f"FROM moves m JOIN games g ON g.id=m.game_id WHERE {clause}"
        total = db.one(f"SELECT count(*) AS n {joined}", args)["n"]
        items = db.rows(f"SELECT m.*,g.url,g.white,g.black,g.player_color,g.rating,g.end_time,g.time_class,g.opening,g.eco {joined} ORDER BY g.end_time DESC,m.ply LIMIT ? OFFSET ?", (*args, limit, (page - 1) * limit))
        return {"items": [decode_move(row) for row in items], "total": total, "page": page, "limit": limit}

    @app.get("/api/stats")
    def stats(username: str):
        username = username_arg(username)
        totals = db.one("SELECT count(*) AS games, sum(status='analyzed') AS analyzed, sum(status='pending') AS pending, sum(status='error') AS errors, sum(status='skipped') AS skipped, sum(result='win') AS wins, sum(result='draw') AS draws, sum(result='loss') AS losses FROM games WHERE username=?", (username,))
        totals = {key: value or 0 for key, value in totals.items()}
        labels = db.rows("SELECT m.label,count(*) AS count FROM moves m JOIN games g ON g.id=m.game_id WHERE g.username=? GROUP BY m.label", (username,))
        # Last game per UTC day and time control, rather than averaging unrelated rating pools.
        history = db.rows("SELECT end_time,rating,time_class FROM (SELECT end_time,rating,time_class,ROW_NUMBER() OVER(PARTITION BY date(end_time,'unixepoch'),time_class ORDER BY end_time DESC,id DESC) AS rn FROM games WHERE username=? AND rating IS NOT NULL) WHERE rn=1 ORDER BY end_time", (username,))
        openings = db.rows("SELECT eco,opening,count(*) AS games,sum(result='win') AS wins,sum(result='draw') AS draws,sum(result='loss') AS losses FROM games WHERE username=? GROUP BY eco,opening ORDER BY games DESC LIMIT 20", (username,))
        return {**totals, "labels": {row["label"]: row["count"] for row in labels}, "rating_history": history, "openings": openings}

    dist = config.ROOT / "frontend" / "dist"
    if (dist / "assets").exists():
        app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def frontend(path: str):
        if path.startswith("api/"):
            raise HTTPException(404, "Không tìm thấy API.")
        if (dist / "index.html").exists():
            return FileResponse(dist / "index.html")
        return JSONResponse({"message": "Chạy scripts/setup.ps1 để build giao diện hoặc npm run dev trong frontend."})

    return app


app = create_app()
