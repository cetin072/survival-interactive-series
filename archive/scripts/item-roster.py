"""Project the ordered item register into the human reading list, without changing item IDs."""
import csv
import io
import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
base = root / 'docs/bunker_os/bag_knowledge'
register = base / 'items.json'
rows = json.loads(register.read_text())
briefs = {b['id']: b for p in (root / 'knowledge/item-briefs').glob('guide-[0-9][0-9].json') if (b := json.loads(p.read_text()))}
check = '--check' in sys.argv
columns = ['ID', '분류', '물품명', '구분', '글 주소', '질문형 제목 후보']

def project(path, content):
    if check:
        if path.read_bytes() != content.encode():
            sys.exit(f'목록 갱신 필요: {path.name}')
    else:
        path.write_bytes(content.encode())

for row in rows:
    if row['id'] in briefs:
        row['href'] = '/knowledge/bag/' + briefs[row['id']]['slug'] + '/'
    elif row.get('hold_reason'):
        row['href'] = None
project(register, json.dumps(rows, ensure_ascii=False, indent=2) + '\n')
table = []
for row in sorted(rows, key=lambda r: r['id']):
    table.append([row[k] for k in ('id', 'category', 'name', 'kind')] + [row['href'] or '없음', row['question']])
out = io.StringIO()
writer = csv.writer(out, quoting=csv.QUOTE_ALL, lineterminator='\n')
writer.writerows([columns, *table])
project(base / 'ITEM_READING_LIST.csv', '\ufeff' + out.getvalue())
count = sum(bool(r['href']) for r in rows)
lines = ['# 생존가방 물품 글 목록', '', f'{len(rows)}종 중 글 주소가 있는 물품은 {count}종입니다. 대기 브랜치의 새 주소는 승인 후 공개합니다.', '',
         '| ' + ' | '.join(columns) + ' |', '|---|---|---|---|---|---|']
for cells in table:
    cells = cells[:]
    if cells[4] != '없음':
        cells[4] = f'[{cells[4]}](https://barodaebi.pages.dev{cells[4]})'
    lines.append('| ' + ' | '.join(cells) + ' |')
existing = (base / 'ITEM_READING_LIST.md').read_text()
marker = '### 전용 그림 대신 가까운 선 아이콘을 쓴 물품'
if marker in existing:
    lines += ['', marker + existing.split(marker, 1)[1].split('### 자동화 C 연결 제안', 1)[0].rstrip()]
project(base / 'ITEM_READING_LIST.md', '\n'.join(lines) + '\n')
