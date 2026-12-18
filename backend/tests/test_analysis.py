import json

import chess
import pytest

from backend import config
from backend.analysis import StockfishEngine, analyze_game, classify_move, sacrifice_offers
from backend.jobs import ControlledStop

GREEK_GIFT = "r1bq1rk1/ppp2ppp/2nbpn2/3p4/3P4/2NBPN2/PPP2PPP/R1BQ1RK1 w - - 0 7"


class EngineStub:
    identity = {"name": "test-engine", "fingerprint": "test"}

    def __init__(self, chosen, shallow=False, unsafe=False, gap=20):
        self.chosen, self.shallow, self.unsafe, self.gap = chosen, shallow, unsafe, gap
        self.calls = []

    def evaluate(self, board, depth, seconds, multipv=2, root_moves=None):
        self.calls.append((board.fen(), depth, root_moves))
        if root_moves and root_moves[0].uci() == "g8h7":
            return [{"cp": 200 if self.unsafe else -30, "mate": None, "depth": depth, "pv": ["g8h7"]}]
        actual_depth = 8 if self.shallow else depth
        primary = {"cp": 30, "mate": None, "depth": actual_depth, "pv": [self.chosen]}
        return [primary, {"cp": 30-self.gap, "mate": None, "depth": actual_depth, "pv": []}]


def test_material_sacrifice_and_non_sacrifice():
    board = chess.Board(GREEK_GIFT)
    offers = sacrifice_offers(board, chess.Move.from_uci("d3h7"))
    assert offers and offers[0]["material"] == 230
    assert offers[0]["capture"] == "g8h7"
    assert sacrifice_offers(chess.Board(), chess.Move.from_uci("e2e4")) == []


def test_equal_trade_is_not_sacrifice():
    board = chess.Board("6k1/8/8/3p4/4P3/8/8/6K1 w - - 0 1")
    assert sacrifice_offers(board, chess.Move.from_uci("e4d5")) == []


def test_deep_sound_sacrifice_verified(options):
    board = chess.Board(GREEK_GIFT)
    engine = EngineStub("d3h7")
    result = classify_move(board, chess.Move.from_uci("d3h7"), engine, options)
    assert result["label"] == "brilliant" and result["verified"] == 1
    assert result["sacrifice"] == 230
    assert len(engine.calls) == 3
    assert json.loads(result["evidence"])["accepted_lines"][0]["cp"] == 30


def test_insufficient_depth_remains_candidate(options):
    result = classify_move(chess.Board(GREEK_GIFT), chess.Move.from_uci("d3h7"), EngineStub("d3h7", shallow=True), options)
    assert result["label"] == "candidate_brilliant"
    assert not result["verified"]


def test_unsafe_acceptance_is_rejected(options):
    result = classify_move(chess.Board(GREEK_GIFT), chess.Move.from_uci("d3h7"), EngineStub("d3h7", unsafe=True), options)
    assert result["label"] == "best"
    assert not result["verified"]


def test_great_requires_unique_move(options):
    board = chess.Board()
    result = classify_move(board, chess.Move.from_uci("e2e4"), EngineStub("e2e4", gap=200), options)
    assert result["label"] == "great" and result["verified"]
    result = classify_move(board, chess.Move.from_uci("e2e4"), EngineStub("e2e4", gap=100), options)
    assert result["label"] == "best"


def test_restricted_move_search_and_black_pov(options):
    board = chess.Board()
    board.push_san("e4")
    class BlackEngine(EngineStub):
        def evaluate(self, board, depth, seconds, multipv=2, root_moves=None):
            self.calls.append(root_moves)
            return [{"cp": 10 if root_moves else 200,"mate":None,"depth":depth,"pv":["e7e5" if root_moves else "c7c5"]},
                    {"cp":-10,"mate":None,"depth":depth,"pv":[]}]
    engine=BlackEngine("c7c5")
    row=classify_move(board,chess.Move.from_uci("e7e5"),engine,options)
    assert row["loss"] == 190 and row["label"] == "mistake"
    assert engine.calls[-1] == [chess.Move.from_uci("e7e5")]


def test_checkpoint_resume_does_not_repeat_saved_moves(db, game, options):
    class SequenceEngine(EngineStub):
        def evaluate(self, board, depth, seconds, multipv=2, root_moves=None):
            chosen = root_moves[0] if root_moves else next(iter(board.legal_moves))
            return [{"cp":0,"mate":None,"depth":depth,"pv":[chosen.uci()]}]
    engine=SequenceEngine("e2e4")
    calls=[0]
    def checkpoint():
        calls[0]+=1
        if calls[0]==6:
            raise ControlledStop()
    with pytest.raises(ControlledStop):
        analyze_game(db,game,engine,options,checkpoint)
    saved=db.rows("SELECT * FROM moves")
    assert len(saved) == 1
    updated=db.one("SELECT * FROM games")
    analyze_game(db,updated,engine,options,lambda:None)
    assert db.one("SELECT status FROM games")["status"] == "analyzed"
    assert len(db.rows("SELECT * FROM moves")) == 3
    assert db.one("SELECT evidence FROM moves WHERE ply=1")["evidence"] == saved[0]["evidence"]


def test_engine_cache_and_terminal_position(db):
    path=config.engine_path()
    if not path:
        pytest.skip("Stockfish is not installed")
    engine=StockfishEngine(path,db,hash_mb=16)
    try:
        board=chess.Board()
        first=engine.evaluate(board,8,0.1)
        assert first and first[0]["pv"] and first[0]["depth"]>0
        engine.evaluate(board,8,0.1)
        assert db.one("SELECT count(*) AS n FROM engine_cache")["n"] == 1
        for san in ['f3','e5','g4','Qh4#']:
            board.push_san(san)
        assert engine.evaluate(board,8,0.1)[0]["cp"] == -100000
    finally:
        engine.close()


def test_zero_move_abandonment_is_skipped_not_engine_error(db, game, options):
    game['pgn']='[White "tester"]\n[Black "opponent"]\n[Result "1-0"]\n\n1-0\n'
    engine=EngineStub('e2e4')
    analyze_game(db,game,engine,options,lambda:None)
    assert db.one('SELECT status FROM games')['status']=='skipped'
    assert not engine.calls
