import json
import time

import pytest
from fastapi.testclient import TestClient

from backend.app import create_app
from backend.db import now
from backend.jobs import ControlledStop,JobManager


def test_job_transitions_duplicates_and_restart(db):
    manager=JobManager(db)
    job=manager.create('tester','sync',{})
    with pytest.raises(ValueError):manager.create('tester','sync',{})
    assert manager.control(job['id'],'pause')['status']=='paused'
    assert manager.control(job['id'],'resume')['status']=='queued'
    db.execute("UPDATE jobs SET status='running' WHERE id=?",(job['id'],))
    manager.start()
    try:
        assert db.one('SELECT * FROM jobs')['status']=='paused'
        with pytest.raises(ControlledStop):manager.checkpoint(job['id'])
        assert manager.control(job['id'],'cancel')['status']=='cancelled'
        with pytest.raises(ValueError):manager.control(job['id'],'resume')
    finally:manager.close()


def test_worker_executes_job_and_persists_failure(db,monkeypatch):
    def sync(db,job,checkpoint):
        checkpoint()
        db.job_progress(job['id'],total=2,completed=2,detail='Done')
    monkeypatch.setattr('backend.jobs.sync_history',sync)
    manager=JobManager(db)
    job=manager.create('tester','sync',{})
    manager.start()
    try:
        deadline=time.monotonic()+3
        while time.monotonic()<deadline:
            row=db.one('SELECT * FROM jobs')
            if row['status']=='completed':break
            time.sleep(.02)
        assert row['status']=='completed' and row['completed']==2
    finally:manager.close()


def test_second_worker_cannot_change_live_jobs(db):
    first=JobManager(db)
    second=JobManager(db)
    first.start()
    try:
        with pytest.raises(RuntimeError,match="Brilliant Tracker"):
            second.start()
    finally:
        first.close()
    second.start()
    second.close()


def test_api_game_replay_stats_filters_and_security(db,game,monkeypatch):
    app=create_app(db.path,start_worker=False)
    with TestClient(app) as client:
        assert client.get('/api/health').status_code==200
        rows=client.get('/api/games?username=tester').json()
        assert rows['total']==1 and rows['items'][0]['id']==game['id']
        detail=client.get('/api/games/'+game['id']).json()
        assert len(detail['frames'])==7 and detail['frames'][1]['san']=='e4'
        stats=client.get('/api/stats?username=tester').json()
        assert stats['wins']==1 and stats['openings'][0]['eco']=='C20'
        assert len(stats['rating_history'])==1
        assert client.get('/api/games?username=tester&status=analyzed').json()['total']==0
        assert client.get('/api/games?username=tester&page=0').status_code==422
        assert client.get('/api/games?username=../bad').status_code==422
        assert client.get('/api/collection?username=tester').json()['total']==0
        assert client.get('/api/games/'+game['id']+'/pgn').text==game['pgn']
        assert client.get('/api/games/missing').status_code==404
        assert client.post('/api/sync',json={'username':'tester'},headers={'Origin':'https://evil.example'}).status_code==403
        assert client.get('/api/health',headers={'host':'evil.example'}).status_code==400
        created=client.post('/api/sync',json={'username':'Tester'},headers={'Origin':'http://127.0.0.1:8000'})
        assert created.status_code==202
        assert client.post('/api/sync',json={'username':'tester'}).status_code==409
        assert client.post(f"/api/jobs/{created.json()['id']}/pause",json={}).json()['status']=='paused'
        assert client.post('/api/analysis',json={'username':'tester','fast_depth':12,'verify_depth':12}).status_code==422
        monkeypatch.setattr('backend.config.engine_path',lambda:None)
        assert client.post('/api/analysis',json={'username':'tester'}).status_code==503


def test_collection_filters_include_only_candidates(db,game):
    values={'game_id':game['id'],'ply':1,'san':'e4','uci':'e2e4','fen_before':'before','fen_after':'after',
            'label':'brilliant','verified':1,'cp_before':20,'cp_after':20,'loss':0,'gap':20,'sacrifice':200,'depth':18,
            'mate':None,'pv':json.dumps(['e4']),'explanation':'test','evidence':json.dumps({'version':'test'})}
    db.execute(f"INSERT INTO moves({','.join(values)}) VALUES({','.join('?' for _ in values)})",tuple(values.values()))
    with TestClient(create_app(db.path,start_worker=False)) as client:
        result=client.get('/api/collection?username=tester&verified=true&color=white&time_class=blitz&rating_min=1400&q=C20').json()
        assert result['total']==1 and result['items'][0]['verified'] is True
        assert result['items'][0]['pv']==['e4']
        assert client.get('/api/collection?username=tester&verified=false').json()['total']==0
        assert client.get('/api/collection?username=tester&rating_min=1600').json()['total']==0
        assert client.get('/api/collection?username=tester&date_from=2000000000').json()['total']==0
