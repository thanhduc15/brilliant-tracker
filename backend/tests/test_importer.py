import json
from datetime import datetime, timezone

import httpx
import pytest

from backend.db import now
from backend.importer import PublicAPI, equivalent_analysis, normalize_username, record_game, sync_history, upsert_games, valid_archive
from backend.jobs import JobManager, ControlledStop


@pytest.mark.parametrize("name", ["../x", "a/b", "user@example.com", "a b", "x"*26, ""])
def test_bad_username(name):
    with pytest.raises(ValueError):
        normalize_username(name)


def test_normalize_and_archive_url_safety():
    assert normalize_username(" TeSTer ") == "tester"
    assert valid_archive("https://api.chess.com/pub/player/tester/games/2025/01", "tester")
    assert not valid_archive("https://evil.test/pub/player/tester/games/2025/01", "tester")
    assert not valid_archive("https://api.chess.com/pub/player/other/games/2025/01", "tester")


def test_game_records_and_incremental_upsert(db,raw_game):
    first=record_game("tester",raw_game)
    assert first["opening"]=="Kings Pawn Game"
    assert first["result"]=="win" and first["rating"]==1500
    with db.connect() as conn:
        assert upsert_games(conn,"tester",[raw_game])==1
        assert upsert_games(conn,"tester",[raw_game])==0
    db.execute("UPDATE games SET status='analyzed',analysis_key='v1'")
    raw_game['white']['rating']=1511
    with db.connect() as conn:
        upsert_games(conn,'tester',[raw_game])
    assert db.one("SELECT * FROM games")["status"]=="analyzed"
    raw_game['pgn']=raw_game['pgn'].replace('Bc5','Nf6')
    with db.connect() as conn:
        upsert_games(conn,'tester',[raw_game])
    row=db.one("SELECT * FROM games")
    assert row['status']=='pending' and row['analysis_key'] is None
    assert record_game('stranger',raw_game) is None
    raw_game['rules']='chess960'
    assert record_game('tester',raw_game)['status']=='skipped'


def test_sync_full_incremental_etag_and_304(db,raw_game):
    current=datetime.now(timezone.utc).strftime('%Y/%m')
    urls=["https://api.chess.com/pub/player/tester/games/2020/01",f"https://api.chess.com/pub/player/tester/games/{current}"]
    calls=[]
    def handle(request):
        calls.append(str(request.url))
        if request.url.path.endswith('/archives'):
            return httpx.Response(200,json={'archives':urls})
        if request.headers.get('If-None-Match')=='"cached"':
            return httpx.Response(304)
        return httpx.Response(200,json={'games':[raw_game]},headers={'ETag':'"cached"'})
    api=PublicAPI(httpx.Client(transport=httpx.MockTransport(handle)))
    def run(force=False):
        manager=JobManager(db)
        job=manager.create('tester','sync',{'force':force})
        db.execute("UPDATE jobs SET status='running' WHERE id=?",(job['id'],))
        sync_history(db,job,lambda:None,api)
        db.execute("UPDATE jobs SET status='completed' WHERE id=?",(job['id'],))
    run()
    assert len(calls)==3 and len(db.rows('SELECT * FROM games'))==1
    calls.clear();run()
    assert len(calls)==2 and urls[0] not in calls
    calls.clear();run(force=True)
    assert len(calls)==3
    api.close()


def test_metadata_only_pgn_updates_preserve_analysis(db, raw_game):
    with db.connect() as conn:
        upsert_games(conn, 'tester', [raw_game])
    db.execute("UPDATE games SET status='analyzed',analysis_key='saved',analyzed_at='original'")
    original = raw_game['pgn']
    raw_game['pgn'] = '[Link "https://www.chess.com/game/live/changed-id"]\n' + original.replace('1. e4', '1. e4 {updated clock}')
    assert equivalent_analysis(original, raw_game['pgn'])
    with db.connect() as conn:
        upsert_games(conn, 'tester', [raw_game])
    row = db.one('SELECT * FROM games')
    assert row['pgn'] == raw_game['pgn']
    assert (row['status'], row['analysis_key'], row['analyzed_at']) == ('analyzed', 'saved', 'original')
    assert not equivalent_analysis(original, 'invalid pgn without moves')
    assert not equivalent_analysis('1. e4 *', '[SetUp "1"]\n[FEN "8/8/8/8/8/8/5k2/7K w - - 0 1"]\n\n*')


def test_color_and_variant_changes_invalidate_analysis(db, raw_game):
    with db.connect() as conn:
        upsert_games(conn, 'tester', [raw_game])
    db.execute("UPDATE games SET status='analyzed',analysis_key='saved'")
    raw_game['rules'] = 'chess960'
    with db.connect() as conn:
        upsert_games(conn, 'tester', [raw_game])
    row = db.one('SELECT * FROM games')
    assert row['status'] == 'skipped' and row['analysis_key'] is None
    raw_game['rules'] = 'chess'
    with db.connect() as conn:
        upsert_games(conn, 'tester', [raw_game])
    db.execute("UPDATE games SET status='analyzed',analysis_key='saved'")
    raw_game['white'], raw_game['black'] = raw_game['black'], raw_game['white']
    with db.connect() as conn:
        upsert_games(conn, 'tester', [raw_game])
    row = db.one('SELECT * FROM games')
    assert row['player_color'] == 'black' and row['status'] == 'pending' and row['analysis_key'] is None


def test_retries_are_serial_and_cancellable():
    seen=[]
    def handle(request):
        seen.append(1)
        return httpx.Response(429,headers={'Retry-After':'0'}) if len(seen)<3 else httpx.Response(200,json={})
    api=PublicAPI(httpx.Client(transport=httpx.MockTransport(handle)))
    assert api.get('https://api.chess.com/pub/player/tester').status_code==200
    assert len(seen)==3
    with pytest.raises(ControlledStop):
        api.get('https://api.chess.com/pub/player/tester',checkpoint=lambda:(_ for _ in ()).throw(ControlledStop()))
    api.close()
