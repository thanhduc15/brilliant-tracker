"""Known sound and unsound offers, with real Stockfish when installed."""
import chess
import pytest

from backend import config
from backend.analysis import StockfishEngine, classify_move


def test_real_engine_finds_legal_queen_offer_for_white_and_black(db):
    path=config.engine_path()
    if not path:
        pytest.skip("Stockfish is not installed")
    board=chess.Board()
    for san in ['e4','e5','Nf3','d6','Bc4','Bg4','Nc3','g6']:
        board.push_san(san)
    options=dict(fast_depth=10,verify_depth=14,fast_time=.3,verify_time=2)
    engine=StockfishEngine(path,db,hash_mb=32)
    try:
        for position,uci in [(board,'f3e5'),(board.mirror(),'f6e4')]:
            result=classify_move(position,chess.Move.from_uci(uci),engine,options)
            assert result['label']=='brilliant'
            assert result['verified'] and result['sacrifice']>=400
            assert result['cp_after']>=-80 and result['loss']<=80
    finally:
        engine.close()
