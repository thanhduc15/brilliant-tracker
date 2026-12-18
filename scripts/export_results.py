"""Wait for an existing local analysis job and export its completed results."""
import argparse
import collections
import html
import json
import sqlite3
import sys
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.db import Database
from backend.importer import normalize_username


def export_results(db, username, directory):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    # A consistent SQLite snapshot avoids mixing counts and rows while the UI is open.
    with db.connect() as source:
        snapshot = sqlite3.connect(':memory:')
        source.backup(snapshot)
    snapshot.row_factory = sqlite3.Row
    games = [dict(row) for row in snapshot.execute('SELECT * FROM games WHERE username=? ORDER BY end_time,id', (username,))]
    if not games or any(g['status'] == 'pending' for g in games):
        snapshot.close()
        raise ValueError('Library still has pending games; refusing to call this a final export.')
    moves = [dict(row) for row in snapshot.execute('SELECT m.*,g.url,g.white,g.black,g.player_color,g.rating,g.end_time,g.opening,g.eco FROM moves m JOIN games g ON m.game_id=g.id WHERE g.username=? ORDER BY g.end_time,m.ply', (username,))]
    jobs = [dict(row) for row in snapshot.execute('SELECT * FROM jobs WHERE username=? ORDER BY created_at', (username,))]
    snapshot.close()
    for move in moves:
        move['pv'] = json.loads(move['pv'])
        move['evidence'] = json.loads(move['evidence'])
        move['verified'] = bool(move['verified'])
    statuses = collections.Counter(g['status'] for g in games)
    labels = collections.Counter(m['label'] for m in moves)
    collection = [m for m in moves if m['label'] in ('brilliant', 'great', 'candidate_brilliant', 'candidate_great')]
    metadata = dict(username=username, exported_at=datetime.now(timezone.utc).isoformat(),
                    games=len(games), game_statuses=dict(statuses), analyzed_moves=len(moves),
                    move_labels=dict(labels), collection_moves=len(collection),
                    classification='Independent Stockfish estimates; not official Chess.com labels.',
                    point_of_view='cp_before/cp_after: side making the move; 100 centipawns = 1 pawn',
                    jobs=jobs)
    datasets = {'summary.json':metadata, 'games.json':games, 'move_analysis.json':moves, 'collection.json':collection}
    for name, payload in datasets.items():
        (directory/name).write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding='utf-8')
    (directory/'games.pgn').write_text('\n\n'.join(g['pgn'].strip() for g in games if g['pgn'])+'\n', encoding='utf-8')
    summary = (f'Brilliant Tracker — {username}\n'
               f'Tổng số ván: {len(games)}\nĐã phân tích: {statuses["analyzed"]}\n'
               f'Lỗi: {statuses["error"]}\nBỏ qua: {statuses["skipped"]}\n'
               f'Nước đã phân tích: {len(moves)}\n'
               f'Brilliant ước tính đã xác minh: {labels["brilliant"]}\n'
               f'Great ước tính đã xác minh: {labels["great"]}\n'
               f'Ứng viên Brilliant chưa xác minh: {labels["candidate_brilliant"]}\n'
               f'Ứng viên Great chưa xác minh: {labels["candidate_great"]}\n\n'
               'Nhãn là ước tính độc lập của Brilliant Tracker, không phải nhãn chính thức Chess.com.\n'
               'Đạt độ sâu cấu hình không phải bảo đảm toán học hay nhãn chính thức.\n'
               'games.json: toàn bộ ván và trạng thái; move_analysis.json: từng nước với bằng chứng.\n'
               'collection.json: toàn bộ Brilliant/Great và ứng viên; games.pgn: lịch sử PGN gốc.\n'
               'summary.json: thống kê và cấu hình các tác vụ. report.html: báo cáo đọc trong trình duyệt.\n')
    (directory/'summary.txt').write_text(summary, encoding='utf-8')
    rows = []
    for move in sorted(collection, key=lambda m:(not m['verified'], m['label'], -m['end_time'])):
        link = html.escape(move['url'], quote=True)
        notation = f'{(move["ply"]+1)//2}{"." if move["ply"]%2 else "..."}{move["san"]}'
        cells = [move['label'], notation, f'{move["white"]} vs {move["black"]}',
                 str(move['depth']), 'Có' if move['verified'] else 'Chưa', move['explanation']]
        rows.append('<tr>'+''.join('<td>'+html.escape(cell)+'</td>' for cell in cells)+f'<td><a href="{link}">Ván gốc</a></td></tr>')
    report = ('<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
              '<title>Brilliant Tracker — Kết quả cuối</title><style>body{font:16px system-ui;margin:32px;color:#172b24;background:#f8faf9}'
              'pre{white-space:pre-wrap;font:inherit;line-height:1.7}table{border-collapse:collapse;width:100%}td,th{padding:12px;text-align:left;border-bottom:1px solid #cbd8d1}'
              'th{background:#def0e6}a{color:#126545}.table{overflow:auto}h1{color:#126545}</style>'
              '<h1>Brilliant Tracker — Kết quả cuối</h1><pre>'+html.escape(summary)+'</pre><h2>Bộ sưu tập đầy đủ</h2>'
              '<div class="table"><table><thead><tr><th>Phân loại ước tính</th><th>Nước đi</th><th>Ván</th><th>Độ sâu</th><th>Đã xác minh</th><th>Giải thích</th><th>Liên kết</th></tr></thead><tbody>'
              +''.join(rows)+'</tbody></table></div></html>')
    (directory/'report.html').write_text(report, encoding='utf-8')
    # Re-read saved JSON and reconcile counts before creating the deliverable bundle.
    assert len(json.loads((directory/'games.json').read_text(encoding='utf-8'))) == len(games)
    assert len(json.loads((directory/'move_analysis.json').read_text(encoding='utf-8'))) == len(moves)
    assert len(json.loads((directory/'collection.json').read_text(encoding='utf-8'))) == len(collection)
    bundle = directory.parent/(directory.name+'.zip')
    with zipfile.ZipFile(bundle, 'w', zipfile.ZIP_DEFLATED) as archive:
        for name in [*datasets, 'games.pgn', 'summary.txt', 'report.html']:
            archive.write(directory/name, arcname=name)
    with zipfile.ZipFile(bundle) as archive:
        assert archive.testzip() is None
    return dict(summary=metadata, directory=str(directory.resolve()), bundle=str(bundle.resolve()))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--username', required=True)
    parser.add_argument('--wait-job')
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    username = normalize_username(args.username)
    db = Database()
    if args.wait_job:
        while True:
            job = db.one('SELECT * FROM jobs WHERE id=? AND username=?', (args.wait_job, username))
            if not job:
                raise ValueError('Job not found')
            print(json.dumps({k:job[k] for k in ['id','status','completed','total','detail','error']}, ensure_ascii=False), flush=True)
            if job['status']=='completed':
                break
            if job['status'] in ('failed','paused','cancelled'):
                raise RuntimeError(f'Job needs attention: {job["status"]}: {job["error"]}')
            time.sleep(60)
    result = export_results(db, username, args.output)
    print(json.dumps(result, ensure_ascii=False), flush=True)


if __name__=='__main__':
    main()
