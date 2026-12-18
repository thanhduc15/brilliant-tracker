import hashlib
import io
import json
from pathlib import Path

import chess
import chess.engine
import chess.pgn

from .config import DETECTOR_VERSION
from .db import Database, now

VALUES = {chess.PAWN: 100, chess.KNIGHT: 320, chess.BISHOP: 330, chess.ROOK: 500, chess.QUEEN: 900, chess.KING: 0}


def balance(board: chess.Board, color: chess.Color) -> int:
    return sum(value * (len(board.pieces(piece, color)) - len(board.pieces(piece, not color)))
               for piece, value in VALUES.items())


def sacrifice_offers(board: chess.Board, move: chess.Move) -> list[dict]:
    """Legal acceptance lines that lose material even after the best immediate recapture.

    Excludes automatic trades, en-passant exchanges, and pieces already hanging elsewhere.
    The material baseline precedes the played move (so captured material offsets the offer).
    This is a geometric prefilter, not an engine verdict.
    """
    color = board.turn
    baseline = balance(board, color)
    after = board.copy()
    after.push(move)
    offers = []
    for reply in list(after.legal_moves):
        if not after.is_capture(reply):
            continue
        captured = after.piece_at(reply.to_square)
        if not captured or captured.color != color:
            continue
        if reply.to_square != move.to_square and board.is_attacked_by(not color, reply.to_square):
            continue
        accepted = after.copy()
        accepted.push(reply)
        best_balance = balance(accepted, color)
        for recapture in list(accepted.legal_moves):
            if recapture.to_square == reply.to_square and accepted.is_capture(recapture):
                recaptured = accepted.copy()
                recaptured.push(recapture)
                best_balance = max(best_balance, balance(recaptured, color))
        loss = baseline - best_balance
        if loss >= 100:
            offers.append({"capture": reply.uci(), "material": loss, "piece": captured.symbol()})
    return sorted(offers, key=lambda item: item["material"], reverse=True)


class StockfishEngine:
    def __init__(self, path: str, db: Database, threads=1, hash_mb=128):
        self.db = db
        stat = Path(path).stat()
        self.fingerprint = hashlib.sha256(f"{Path(path).resolve()}:{stat.st_size}:{stat.st_mtime_ns}".encode()).hexdigest()
        self.engine = chess.engine.SimpleEngine.popen_uci(path, timeout=20)
        self.engine.configure({"Threads": threads, "Hash": hash_mb})
        self.identity = {"name": self.engine.id.get("name", "Stockfish"), "fingerprint": self.fingerprint,
                         "threads": threads, "hash_mb": hash_mb}

    def close(self):
        try:
            self.engine.quit()
        except (chess.engine.EngineError, TimeoutError):
            self.engine.close()

    def evaluate(self, board, depth, seconds, multipv=2, root_moves=None):
        if board.is_game_over(claim_draw=False):
            outcome = board.outcome()
            score = 0 if outcome.winner is None else 100000 if outcome.winner == board.turn else -100000
            return [{"cp": score, "mate": 0 if outcome.winner is not None else None, "depth": depth, "pv": []}]
        roots = sorted(move.uci() for move in root_moves) if root_moves is not None else None
        # Include history for repetition/fifty-move rules, not just a transposition's FEN.
        signature = [self.identity, board.root().fen(), [m.uci() for m in board.move_stack],
                     depth, seconds, multipv, roots]
        key = hashlib.sha256(json.dumps(signature, sort_keys=True).encode()).hexdigest()
        cached = self.db.cache_get(key)
        if cached is not None:
            return cached
        info = self.engine.analyse(board, chess.engine.Limit(depth=depth, time=seconds),
                                   multipv=multipv, root_moves=root_moves, game=key)
        lines = [{"cp": line["score"].pov(board.turn).score(mate_score=100000),
                  "mate": line["score"].pov(board.turn).mate(),
                  "depth": line.get("depth", 0), "pv": [move.uci() for move in line.get("pv", [])]}
                 for line in info if "score" in line]
        if not lines:
            raise RuntimeError("Stockfish không trả về đánh giá.")
        self.db.cache_put(key, lines)
        return lines


def played_line(engine, board, move, lines, depth, seconds):
    if lines[0]["pv"] and lines[0]["pv"][0] == move.uci():
        return lines[0]
    # A separate restricted search evaluates the actual played move from the SAME POV.
    return engine.evaluate(board, depth, seconds, multipv=1, root_moves=[move])[0]


def classify_move(board, move, engine, options, checkpoint=lambda: None):
    quick = engine.evaluate(board, options["fast_depth"], options["fast_time"])
    checkpoint()
    actual = played_line(engine, board, move, quick, options["fast_depth"], options["fast_time"])
    loss = max(0, quick[0]["cp"] - actual["cp"])
    best = bool(quick[0]["pv"] and quick[0]["pv"][0] == move.uci())
    gap = quick[0]["cp"] - quick[1]["cp"] if len(quick) > 1 and best else 0
    offers = sacrifice_offers(board, move)
    sacrifice = offers[0]["material"] if offers else 0
    nontrivial = quick[0]["cp"] < 600 or (len(quick) > 1 and quick[1]["cp"] < 200)
    sac_candidate = bool(offers and loss <= 100 and actual["cp"] >= -150 and nontrivial)
    great_candidate = best and gap >= 120 and len(quick) > 1 and actual["cp"] >= -150 and nontrivial
    label = "best" if best else "good" if loss <= 50 else "inaccuracy" if loss <= 150 else "mistake" if loss <= 300 else "blunder"
    explanation = "Nước tốt nhất của động cơ." if best else f"Mất khoảng {loss / 100:.2f} tốt so với nước tốt nhất."
    verified = False
    evidence = {"version": DETECTOR_VERSION, "offers": offers, "quick_depth": actual["depth"]}
    if sac_candidate or great_candidate:
        checkpoint()
        deep = engine.evaluate(board, options["verify_depth"], options["verify_time"])
        checkpoint()
        actual = played_line(engine, board, move, deep, options["verify_depth"], options["verify_time"])
        loss = max(0, deep[0]["cp"] - actual["cp"])
        best = bool(deep[0]["pv"] and deep[0]["pv"][0] == move.uci())
        gap = deep[0]["cp"] - deep[1]["cp"] if len(deep) > 1 and best else 0
        reached = min(actual["depth"], deep[0]["depth"]) >= options["verify_depth"]
        evidence.update({"verification_depth": min(actual["depth"], deep[0]["depth"]),
                         "requested_depth": options["verify_depth"], "accepted_lines": []})
        # Inspect the largest concrete acceptance line as additional sacrifice evidence.
        accepted_sound = False
        if offers and sac_candidate:
            after = board.copy()
            after.push(move)
            reply = chess.Move.from_uci(offers[0]["capture"])
            checkpoint()
            acceptance = engine.evaluate(after, options["verify_depth"], options["verify_time"],
                                         multipv=1, root_moves=[reply])[0]
            accepted_cp = -acceptance["cp"]
            evidence["accepted_lines"].append({"capture": reply.uci(), "cp": accepted_cp,
                                                 "depth": acceptance["depth"], "pv": acceptance["pv"]})
            reached = reached and acceptance["depth"] >= options["verify_depth"]
            accepted_sound = accepted_cp >= -80
        deep_nontrivial = deep[0]["cp"] < 600 or (len(deep) > 1 and deep[1]["cp"] < 200)
        if offers and sac_candidate and loss <= 80 and actual["cp"] >= -80 and deep_nontrivial and accepted_sound:
            verified = reached
            label = "brilliant" if reached else "candidate_brilliant"
            explanation = (f"Thí khoảng {sacrifice / 100:g} tốt; mất {loss / 100:.2f} tốt so với nước tốt nhất. "
                           + ("Đã kiểm tra sâu cả nước đi và nhánh nhận quân." if reached else "Chưa đạt độ sâu yêu cầu; cần kiểm tra thêm."))
        elif best and len(deep) > 1 and gap >= 150 and actual["cp"] >= -80 and deep_nontrivial and loss <= 30:
            verified = reached and deep[1]["depth"] >= options["verify_depth"]
            label = "great" if verified else "candidate_great"
            explanation = f"Lựa chọn nổi bật: hơn phương án thứ hai {gap / 100:.2f} tốt. " + ("Đã kiểm tra sâu." if verified else "Chưa đạt độ sâu yêu cầu.")
        else:
            label = "best" if best else "good" if loss <= 50 else "inaccuracy" if loss <= 150 else "mistake" if loss <= 300 else "blunder"
            explanation = f"Kiểm tra sâu không xác nhận ứng viên; mất {loss / 100:.2f} tốt."
    after = board.copy()
    after.push(move)
    pv_board, pv_san = board.copy(), []
    for uci in actual["pv"]:
        pv_move = chess.Move.from_uci(uci)
        if pv_move not in pv_board.legal_moves:
            break
        pv_san.append(pv_board.san(pv_move))
        pv_board.push(pv_move)
    return dict(san=board.san(move), uci=move.uci(), fen_before=board.fen(), fen_after=after.fen(),
                label=label, verified=int(verified), cp_before=quick[0]["cp"] if not (sac_candidate or great_candidate) else deep[0]["cp"],
                cp_after=actual["cp"], loss=loss, gap=gap, sacrifice=sacrifice, depth=actual["depth"],
                mate=actual["mate"], pv=json.dumps(pv_san), explanation=explanation, evidence=json.dumps(evidence))


def analysis_key(options, identity):
    # Limits and engine identity are part of the result identity: upgrades never reuse stale labels.
    relevant = {key: options[key] for key in ("fast_depth", "verify_depth", "fast_time", "verify_time", "threads", "hash_mb")}
    return hashlib.sha256(json.dumps([DETECTOR_VERSION, relevant, identity], sort_keys=True).encode()).hexdigest()


def analyze_game(db: Database, game: dict, engine, options: dict, checkpoint, progress=lambda text: None):
    parsed = chess.pgn.read_game(io.StringIO(game["pgn"]))
    if parsed is None or parsed.errors:
        raise ValueError("PGN không hợp lệ hoặc có nước đi không hợp lệ.")
    board = parsed.board()
    if board.chess960 or type(board) is not chess.Board or not board.is_valid():
        raise ValueError("Chỉ hỗ trợ cờ tiêu chuẩn với vị trí hợp lệ.")
    moves = list(parsed.mainline_moves())
    if not moves:
        db.execute("UPDATE games SET status='skipped',error=?,analyzed_at=NULL WHERE id=?",
                   ("Ván kết thúc trước nước đi đầu tiên; không có nước cờ để phân tích.", game["id"]))
        return
    key = analysis_key(options, engine.identity)
    if game["analysis_key"] != key:
        with db.connect() as conn:
            conn.execute("DELETE FROM moves WHERE game_id=?", (game["id"],))
            conn.execute("UPDATE games SET analysis_key=?,status='pending',error=NULL WHERE id=?", (key, game["id"]))
    completed = {row["ply"] for row in db.rows("SELECT ply FROM moves WHERE game_id=?", (game["id"],))}
    player = chess.WHITE if game["player_color"] == "white" else chess.BLACK
    for ply, move in enumerate(moves, 1):
        checkpoint()
        if board.turn == player and ply not in completed:
            progress(f"{game['white']} – {game['black']} · nước {(ply + 1) // 2} · {board.san(move)}")
            row = classify_move(board, move, engine, options, checkpoint)
            checkpoint()
            row = {"game_id": game["id"], "ply": ply, **row}
            db.execute(f"INSERT OR REPLACE INTO moves({','.join(row)}) VALUES({','.join('?' for _ in row)})", tuple(row.values()))
        board.push(move)
    checkpoint()
    db.execute("UPDATE games SET status='analyzed',error=NULL,analyzed_at=? WHERE id=?", (now(), game["id"]))
