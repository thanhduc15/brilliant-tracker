import json
import zipfile

import pytest

from scripts.export_results import export_results


def test_export_requires_finished_library_and_reconciles_saved_files(db, game, tmp_path):
    destination = tmp_path / 'results'
    with pytest.raises(ValueError, match='pending'):
        export_results(db, 'tester', destination)
    db.execute("UPDATE games SET status='analyzed'")
    result = export_results(db, 'tester', destination)
    assert result['summary']['games'] == 1
    assert result['summary']['game_statuses'] == {'analyzed': 1}
    saved = json.loads((destination / 'games.json').read_text(encoding='utf-8'))
    assert saved[0]['url'] == game['url'] and saved[0]['pgn'] == game['pgn']
    assert (destination / 'games.pgn').read_text(encoding='utf-8').strip() == game['pgn'].strip()
    with zipfile.ZipFile(result['bundle']) as archive:
        assert archive.testzip() is None
        assert set(archive.namelist()) == {'summary.json','games.json','move_analysis.json','collection.json','games.pgn','summary.txt','report.html'}
