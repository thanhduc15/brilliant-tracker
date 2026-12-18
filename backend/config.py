import os
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = Path(os.environ.get("BRILLIANT_DATA_DIR", str(ROOT / "data")))
DB_PATH = DATA_DIR / "brilliant.sqlite3"
DETECTOR_VERSION = "sacrifice-v1"


def engine_path() -> str | None:
    configured = os.environ.get("STOCKFISH_PATH")
    if configured:
        return configured if Path(configured).is_file() else None
    found = shutil.which("stockfish")
    if found:
        return found
    files = sorted((ROOT / "engines").glob("**/stockfish*.exe"))
    return str(files[0]) if files else None
