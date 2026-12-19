"""Build an explicitly authorized, replayable public collection from a final export.

Only verified Brilliant/Great rows and their related games are selected. Runtime
databases, logs, job records, account email and unrelated games are never copied.
"""
import argparse
import collections
import io
import json
import re
import hashlib
import sqlite3
from pathlib import Path

import chess.pgn
import chess.engine


def cached_profiles(summary, engine_path):
    stat = engine_path.stat()
    fingerprint = hashlib.sha256(f'{engine_path.resolve()}:{stat.st_size}:{stat.st_mtime_ns}'.encode()).hexdigest()
    with chess.engine.SimpleEngine.popen_uci(str(engine_path)) as engine:
        name = engine.id['name']
    profiles = {}
    fields = ('fast_depth', 'verify_depth', 'fast_time', 'verify_time', 'threads', 'hash_mb')
    for job in summary['jobs']:
        if job['kind'] != 'analysis':
            continue
        options = json.loads(job['options'])
        relevant = {key: options[key] for key in fields}
        identity = dict(name=name, fingerprint=fingerprint, threads=options['threads'], hash_mb=options['hash_mb'])
        key = hashlib.sha256(json.dumps(['sacrifice-v1', relevant, identity], sort_keys=True).encode()).hexdigest()
        profiles[key] = (options, identity)
    return profiles


def cache_lines(connection, profile, board, multipv=2, roots=None):
    if not connection or not profile:
        return []
    options, identity = profile
    signature = [identity, board.root().fen(), [move.uci() for move in board.move_stack],
                 options['verify_depth'], options['verify_time'], multipv, roots]
    key = hashlib.sha256(json.dumps(signature, sort_keys=True).encode()).hexdigest()
    row = connection.execute('SELECT value FROM engine_cache WHERE key=?', (key,)).fetchone()
    return json.loads(row[0]) if row else []


def legal_line(board, moves):
    copy = board.copy()
    for uci in moves:
        move = chess.Move.from_uci(uci)
        if move not in copy.legal_moves:
            raise ValueError(f'Invalid saved variation at {uci}')
        copy.push(move)
    return list(moves)


def build_collection(source, output, cache_db=None, engine_path=None):
    source, output = Path(source), Path(output)
    summary = json.loads((source / 'summary.json').read_text(encoding='utf-8'))
    username = summary['username']
    if not re.fullmatch(r'[a-z0-9_-]{1,25}', username):
        raise ValueError('Invalid collection username')
    statuses = summary['game_statuses']
    if statuses.get('analyzed', 0) + statuses.get('skipped', 0) != summary['games']:
        raise ValueError('Only a finished, error-free library can be published')
    games = {row['id']: row for row in json.loads((source / 'games.json').read_text(encoding='utf-8'))}
    selected = [row for row in json.loads((source / 'collection.json').read_text(encoding='utf-8'))
                if row['label'] in ('brilliant', 'great') and row['verified']]
    profiles = cached_profiles(summary, Path(engine_path)) if cache_db and engine_path else {}
    connection = sqlite3.connect(Path(cache_db).resolve().as_uri() + '?mode=ro', uri=True) if cache_db else None
    variations = {}
    by_game = collections.defaultdict(dict)
    for row in selected:
        if row['ply'] in by_game[row['game_id']]:
            raise ValueError('Duplicate move')
        by_game[row['game_id']][row['ply']] = row
    for game_id, rows in by_game.items():
        game = games[game_id]
        parsed = chess.pgn.read_game(io.StringIO(game['pgn']))
        if parsed is None or parsed.errors:
            raise ValueError('Invalid source PGN')
        board, found = parsed.board(), set()
        for ply, move in enumerate(parsed.mainline_moves(), 1):
            row = rows.get(ply)
            if row:
                assert row['san'] == board.san(move) and row['uci'] == move.uci()
                assert row['fen_before'] == board.fen()
                color = 'white' if board.turn else 'black'
                assert game[color].lower() == username
                assert row['evidence']['verification_depth'] >= row['evidence']['requested_depth']
                if row['label'] == 'brilliant':
                    accepted = row['evidence']['accepted_lines']
                    assert accepted and all(line['depth'] >= row['evidence']['requested_depth'] for line in accepted)
                pv_board, main_pv = board.copy(), []
                for san in row['pv']:
                    pv_move = pv_board.parse_san(san)
                    main_pv.append(pv_move.uci())
                    pv_board.push(pv_move)
                assert main_pv and main_pv[0] == row['uci']
                lines = [dict(id='played', title='Biến chính Stockfish', rootFen=board.fen(), moves=main_pv,
                              cp=row['cp_after'], mate=row['mate'], depth=row['depth'])]
                profile = profiles.get(game.get('analysis_key'))
                cached = cache_lines(connection, profile, board)
                other = next((line for line in cached if line['pv'] and line['pv'][0] != row['uci']), None)
                if other:
                    if row['label'] == 'great':
                        assert cached[0]['pv'][0] == row['uci']
                        assert cached[0]['cp'] - other['cp'] == row['gap']
                    lines.append(dict(id='alternative', title='Phương án thứ hai' if row['label'] == 'great' else 'Phương án khác',
                                      rootFen=board.fen(), moves=legal_line(board, other['pv']), cp=other['cp'],
                                      mate=other['mate'], depth=other['depth']))
                after = board.copy()
                after.push(move)
                accepted = row['evidence'].get('accepted_lines', [])
                if accepted:
                    line = accepted[0]
                    acceptance_cache = cache_lines(connection, profile, after, 1, [line['capture']])
                    acceptance_mate = acceptance_cache[0]['mate'] if acceptance_cache else None
                    lines.append(dict(id='acceptance', title='Nếu đối thủ nhận quân', rootFen=after.fen(),
                                      moves=legal_line(after, line['pv']), cp=line['cp'],
                                      mate=-acceptance_mate if acceptance_mate is not None else None, depth=line['depth']))
                variations[(game_id, ply)] = lines
                found.add(ply)
            board.push(move)
            if row:
                assert row['fen_after'] == board.fen()
        assert found == set(rows)
    if connection:
        connection.close()
    counts = dict(collections.Counter(row['label'] for row in selected))
    counts = {label: counts.get(label, 0) for label in ('brilliant', 'great')}
    for label, count in counts.items():
        assert count == summary['move_labels'].get(label, 0)
    public_games = {key: {name: game[name] for name in
                         ('id', 'url', 'pgn', 'white', 'black', 'player_color', 'end_time', 'time_class', 'opening', 'eco', 'rating', 'opponent_rating', 'result')}
                    for key, game in games.items() if key in by_game}
    fields = ('san', 'uci', 'label', 'cp_before', 'cp_after', 'mate', 'loss', 'gap', 'sacrifice', 'depth',
              'pv', 'explanation', 'fen_before', 'fen_after')
    moves = []
    for row in sorted(selected, key=lambda value: (-value['end_time'], value['ply'])):
        item = {name: row[name] for name in fields}
        item.update(id=f"{row['game_id']}:{row['ply']}", gameId=row['game_id'], ply=row['ply'], verified=True,
                    verificationDepth=row['evidence']['verification_depth'],
                    requestedDepth=row['evidence']['requested_depth'], variations=variations[(row['game_id'], row['ply'])])
        accepted = row['evidence'].get('accepted_lines')
        if accepted:
            item['acceptance'] = {key: accepted[0][source_key] for key, source_key in
                                  [('uci', 'capture'), ('cp', 'cp'), ('depth', 'depth')]}
        moves.append(item)
    data = dict(schemaVersion=1, id=username, username=username, title=f'Brilliant & Great · {username}',
                engine='Stockfish 19 · bản cục bộ', publishedAt=summary['exported_at'], independentEstimates=True,
                coverage=dict(games=summary['games'], analyzed=statuses.get('analyzed', 0),
                              skipped=statuses.get('skipped', 0), analyzedMoves=summary['analyzed_moves']),
                counts=counts, games=public_games, moves=moves)
    output.mkdir(parents=True, exist_ok=True)
    path = output / f'{username}.json'
    payload = (json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n').encode('utf-8')
    path.write_bytes(payload)
    index_path = output / 'index.json'
    index = json.loads(index_path.read_text(encoding='utf-8')) if index_path.exists() else []
    entry = {key: data[key] for key in ('id', 'username', 'title', 'publishedAt', 'counts', 'engine')}
    entry['revision'] = hashlib.sha256(payload).hexdigest()
    index = [entry] + [item for item in index if item['id'] != username]
    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return dict(file=str(path), bytes=path.stat().st_size, games=len(public_games), counts=counts,
                variations=dict(collections.Counter(line['id'] for lines in variations.values() for line in lines)))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', required=True, help='Finished native export directory')
    parser.add_argument('--output', default='frontend/public-web/collections')
    parser.add_argument('--cache-db', help='Optional local engine cache; only selected PVs are copied')
    parser.add_argument('--engine-path', help='Engine binary used for the saved cache identity')
    args = parser.parse_args()
    print(json.dumps(build_collection(args.source, args.output, args.cache_db, args.engine_path), ensure_ascii=False))
