import json
import logging
import threading
import uuid

from . import config
from .analysis import StockfishEngine, analyze_game
from .db import Database, now
from .importer import sync_history
from .locking import WorkerLock

logger = logging.getLogger(__name__)


class ControlledStop(Exception):
    pass


class JobManager:
    """One persistent worker, serial HTTP requests, and one Stockfish child at a time."""
    def __init__(self, db: Database):
        self.db = db
        self.stop_event = threading.Event()
        self.wake = threading.Event()
        self.thread = None
        self.lock = WorkerLock(db.path)

    def start(self):
        self.lock.acquire()
        self.db.execute("UPDATE jobs SET status='paused',detail='Đã dừng do ứng dụng khởi động lại; hãy tiếp tục.',updated_at=? WHERE status='running'", (now(),))
        self.thread = threading.Thread(target=self.run, daemon=True, name="brilliant-worker")
        self.thread.start()

    def close(self):
        self.stop_event.set()
        self.wake.set()
        if self.thread:
            self.thread.join(timeout=40)
        if not self.thread or not self.thread.is_alive():
            self.lock.release()

    def create(self, username, kind, options):
        job_id = uuid.uuid4().hex
        with self.db.connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            existing = conn.execute("SELECT id FROM jobs WHERE username=? AND kind=? AND status IN ('queued','running','paused')", (username, kind)).fetchone()
            if existing:
                raise ValueError("Đã có tác vụ cùng loại. Hãy tiếp tục hoặc hủy tác vụ đó.")
            conn.execute("INSERT OR IGNORE INTO accounts(username,created_at) VALUES(?,?)", (username, now()))
            conn.execute("INSERT INTO jobs(id,username,kind,status,options,created_at,updated_at) VALUES(?,?,?,'queued',?,?,?)",
                         (job_id, username, kind, json.dumps(options), now(), now()))
        self.wake.set()
        return self.db.one("SELECT * FROM jobs WHERE id=?", (job_id,))

    def control(self, job_id, action):
        transitions = {"pause": ({"queued", "running"}, "paused"),
                       "resume": ({"paused", "failed"}, "queued"),
                       "cancel": ({"queued", "running", "paused", "failed"}, "cancelled")}
        if action not in transitions:
            raise ValueError("Lệnh không hợp lệ.")
        with self.db.connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
            if row is None:
                raise KeyError(job_id)
            allowed, status = transitions[action]
            if row["status"] not in allowed:
                raise ValueError("Trạng thái hiện tại không cho phép thao tác này.")
            if action == "resume":
                other = conn.execute("SELECT id FROM jobs WHERE username=? AND kind=? AND id<>? AND status IN ('queued','running','paused')",
                                     (row["username"], row["kind"], job_id)).fetchone()
                if other:
                    raise ValueError("Hãy hoàn tất hoặc hủy tác vụ cùng loại trước.")
            conn.execute("UPDATE jobs SET status=?,error=NULL,updated_at=? WHERE id=?", (status, now(), job_id))
        self.wake.set()
        return self.db.one("SELECT * FROM jobs WHERE id=?", (job_id,))

    def checkpoint(self, job_id):
        row = self.db.one("SELECT status FROM jobs WHERE id=?", (job_id,))
        if self.stop_event.is_set():
            self.db.execute("UPDATE jobs SET status='paused',updated_at=? WHERE id=? AND status='running'", (now(), job_id))
            raise ControlledStop()
        if row is None or row["status"] != "running":
            raise ControlledStop()

    def analyze(self, job):
        options = json.loads(job["options"])
        checkpoint = lambda: self.checkpoint(job["id"])
        path = config.engine_path()
        if not path:
            raise ValueError("Không tìm thấy Stockfish. Chạy setup.ps1 hoặc đặt STOCKFISH_PATH rồi khởi động lại.")
        if "game_ids" not in options:
            rows = self.db.rows("SELECT id FROM games WHERE username=? AND rules='chess' AND "
                                + ("status<>'skipped'" if options.get("force") else "status IN ('pending','error')")
                                + " ORDER BY end_time DESC", (job["username"],))
            options["game_ids"] = [row["id"] for row in rows]
            self.db.job_progress(job["id"], options=json.dumps(options), total=len(rows))
        ids = options["game_ids"]
        self.db.job_progress(job["id"], total=len(ids))
        if not ids:
            self.db.job_progress(job["id"], detail="Không có ván mới cần phân tích.")
            return
        engine = StockfishEngine(path, self.db, options["threads"], options["hash_mb"])
        try:
            start = job["completed"]
            for index in range(start, len(ids)):
                checkpoint()
                game = self.db.one("SELECT * FROM games WHERE id=?", (ids[index],))
                try:
                    if game:
                        analyze_game(self.db, game, engine, options, checkpoint,
                                     lambda text: self.db.job_progress(job["id"], detail=text))
                except ValueError as error:
                    self.db.execute("UPDATE games SET status='error',error=? WHERE id=?", (str(error), ids[index]))
                self.db.job_progress(job["id"], completed=index + 1)
            errors = self.db.one("SELECT count(*) AS n FROM games WHERE username=? AND status='error'", (job["username"],))["n"]
            self.db.job_progress(job["id"], detail=f"Hoàn tất. {errors} ván lỗi (xem Lịch sử ván đấu)." if errors else "Phân tích hoàn tất.")
        finally:
            engine.close()

    def run(self):
        while not self.stop_event.is_set():
            job = None
            with self.db.connect() as conn:
                conn.execute("BEGIN IMMEDIATE")
                row = conn.execute("SELECT * FROM jobs WHERE status='queued' ORDER BY created_at LIMIT 1").fetchone()
                if row:
                    job = dict(row)
                    conn.execute("UPDATE jobs SET status='running',updated_at=? WHERE id=?", (now(), job["id"]))
            if not job:
                self.wake.wait(0.5)
                self.wake.clear()
                continue
            try:
                if job["kind"] == "sync":
                    sync_history(self.db, job, lambda: self.checkpoint(job["id"]))
                else:
                    self.analyze(job)
                self.checkpoint(job["id"])
                self.db.execute("UPDATE jobs SET status='completed',updated_at=? WHERE id=? AND status='running'", (now(), job["id"]))
            except ControlledStop:
                pass
            except Exception as error:
                logger.exception("Job %s failed", job["id"])
                self.db.execute("UPDATE jobs SET status='failed',error=?,updated_at=? WHERE id=? AND status='running'",
                                (str(error), now(), job["id"]))
