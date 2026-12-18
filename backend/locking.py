"""OS-owned lock: prevents two app instances from recovering each other's jobs."""
import os
from pathlib import Path


class WorkerLock:
    def __init__(self, path: Path):
        self.path = path.with_suffix(path.suffix + ".worker.lock")
        self.file = None

    def acquire(self):
        handle = self.path.open("a+b")
        try:
            handle.seek(0, 2)
            if handle.tell() == 0:
                handle.write(b"0")
                handle.flush()
            handle.seek(0)
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as error:
            handle.close()
            raise RuntimeError("Brilliant Tracker đang chạy với cơ sở dữ liệu này. Hãy dùng cửa sổ đang mở.") from error
        self.file = handle

    def release(self):
        if self.file is not None:
            # Closing the descriptor releases the lock even after a process crash.
            self.file.close()
            self.file = None
