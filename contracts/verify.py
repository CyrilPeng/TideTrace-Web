from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent / 'v1'


def require(condition: bool, reason: str) -> None:
    if not condition:
        raise ValueError(reason)


def read(path: str) -> dict:
    return json.loads((ROOT / path).read_text(encoding='utf-8'))


def main() -> None:
    names = {'edition.schema.json', 'fixtures/edition.json', 'fixtures/cases.json'}
    for row in (ROOT / 'SHA256SUMS').read_text(encoding='utf-8').splitlines():
        digest, name = row.split('  ')
        names.remove(name)
        require(hashlib.sha256((ROOT / name).read_bytes()).hexdigest() == digest, name)
    require(not names, 'incomplete contract inventory')
    data = read('fixtures/edition.json')
    manifest, home, removed = (data[key] for key in ('manifest', 'home', 'withdrawals'))
    require(manifest['major'] == 1, 'wrong major')
    require(manifest['sequence'] == home['sequence'] == removed['sequence'], 'mixed snapshots')
    for name in ('home', 'withdrawals'):
        require(manifest[name] == f"/v1/releases/{home['sequence']}/{name}.json", name)
    ids = {item['id'] for item in home['items']}
    require(len(ids) == len(home['items']) and ids == set(data['details']), 'missing or duplicated item')
    require(not ids.intersection(row['id'] for row in removed['entries']), 'removed item')
    for item in home['items']:
        detail = data['details'][item['id']]
        require(detail['id'] == item['id'] and detail['revision'] == item['revision'], 'wrong item revision')
        require(item['kind'] != 'brief' or detail['references'], 'missing attribution')
    for case in read('fixtures/cases.json')['cases']:
        target = data
        for key in case['path'].strip('/').split('/'):
            target = target[int(key) if isinstance(target, list) else key]
        require(target != case['value'], 'unchanged negative case: ' + case['name'])
    print(f"TideTrace v1: {len(ids)} items, fixture checks passed")


if __name__ == '__main__':
    main()
