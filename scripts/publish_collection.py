"""Build an explicitly authorized, replayable public collection from a final export.

Only verified Brilliant/Great rows and their related games are selected. Runtime
databases, logs, job records, account email and unrelated games are never copied.
"""
import argparse
import collections
import io
import json
import re
from pathlib import Path

import chess.pgn


def build_collection(source, output):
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
                found.add(ply)
            board.push(move)
            if row:
                assert row['fen_after'] == board.fen()
        assert found == set(rows)
    counts = dict(collections.Counter(row['label'] for row in selected))
    counts = {label: counts.get(label, 0) for label in ('brilliant', 'great')}
    for label, count in counts.items():
        assert count == summary['move_labels'].get(label, 0)
    public_games = {key: {name: game[name] for name in
                         ('id', 'url', 'pgn', 'white', 'black', 'player_color', 'end_time', 'time_class', 'opening', 'eco')}
                    for key, game in games.items() if key in by_game}
    fields = ('san', 'uci', 'label', 'cp_before', 'cp_after', 'mate', 'loss', 'gap', 'sacrifice', 'depth',
              'pv', 'explanation', 'fen_before', 'fen_after')
    moves = []
    for row in sorted(selected, key=lambda value: (-value['end_time'], value['ply'])):
        item = {name: row[name] for name in fields}
        item.update(id=f"{row['game_id']}:{row['ply']}", gameId=row['game_id'], ply=row['ply'], verified=True,
                    verificationDepth=row['evidence']['verification_depth'],
                    requestedDepth=row['evidence']['requested_depth'])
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
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    index_path = output / 'index.json'
    index = json.loads(index_path.read_text(encoding='utf-8')) if index_path.exists() else []
    entry = {key: data[key] for key in ('id', 'username', 'title', 'publishedAt', 'counts', 'engine')}
    index = [entry] + [item for item in index if item['id'] != username]
    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return dict(file=str(path), bytes=path.stat().st_size, games=len(public_games), counts=counts)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', required=True, help='Finished native export directory')
    parser.add_argument('--output', default='frontend/public-web/collections')
    args = parser.parse_args()
    print(json.dumps(build_collection(args.source, args.output), ensure_ascii=False))
