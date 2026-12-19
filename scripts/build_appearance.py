"""统计主要人物在 120 回中的出场次数，输出折线图数据。

输入：data/raw/001.txt ~ 120.txt、data/lexicon.json
输出：
  data/appearance_by_chapter.csv  每回每人提及次数（明细，便于核对）
  data/appearance_by_decade.csv   每 10 回汇总（折线图直接使用）
  data/appearance_meta.json       数据说明、总数、峰值
"""
from collections import Counter
from pathlib import Path
import csv
import json
import re

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'


def build_pattern(characters):
    alias_to_name = {}
    for ch in characters:
        for alias in ch['aliases']:
            if alias in alias_to_name:
                raise ValueError(f'别名重复：{alias}')
            alias_to_name[alias] = ch['name']
    # 最长优先，避免“刘玄德”被拆成“玄德”再计一次
    ordered = sorted(alias_to_name, key=lambda a: (-len(a), a))
    return re.compile('|'.join(map(re.escape, ordered))), alias_to_name


def main():
    lexicon = json.loads((DATA / 'lexicon.json').read_text('utf-8'))
    manifest = json.loads((DATA / 'raw' / 'manifest.json').read_text('utf-8'))
    characters = lexicon['characters']
    names = [c['name'] for c in characters]
    pattern, alias_to_name = build_pattern(characters)

    per_chapter, alias_total = [], Counter()
    for n in range(1, 121):
        text = (DATA / 'raw' / f'{n:03d}.txt').read_text('utf-8')
        counts = Counter()
        for hit in pattern.finditer(text):
            counts[alias_to_name[hit.group()]] += 1
            alias_total[hit.group()] += 1
        per_chapter.append(counts)

    with open(DATA / 'appearance_by_chapter.csv', 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(['chapter', 'title', *names])
        for n, counts in enumerate(per_chapter, 1):
            w.writerow([n, manifest[str(n)]['title'], *[counts[x] for x in names]])

    rows = []
    for start in range(1, 121, 10):
        block = Counter()
        for c in per_chapter[start - 1:start + 9]:
            block.update(c)
        rows.append({'group': f'{start}-{start + 9}', 'start': start, **{x: block[x] for x in names}})
    with open(DATA / 'appearance_by_decade.csv', 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=['group', 'start', *names])
        w.writeheader()
        w.writerows(rows)

    totals = {x: sum(c[x] for c in per_chapter) for x in names}
    peaks = {x: max(rows, key=lambda r: r[x])['group'] for x in names}
    last_seen = {x: max((i for i, c in enumerate(per_chapter, 1) if c[x]), default=None) for x in names}
    meta = {
        'source': '维基文库《三国演义》简体显示版（zh.wikisource.org/zh-hans/三國演義）',
        'chapters': 120,
        'total_chars': sum(v['chars'] for v in manifest.values()),
        'method': '按别名表最长优先、不重叠精确匹配，别名合并到本名；以每 10 回为一组求和。',
        'limitations': '不计“备”“操”等单字指代和“丞相”“主公”等共用称呼，因此数值是提及次数的下限。',
        'characters': [{**c, 'total': totals[c['name']], 'peak_group': peaks[c['name']],
                        'last_chapter': last_seen[c['name']],
                        'alias_counts': {a: alias_total[a] for a in c['aliases']}} for c in characters],
        'events': lexicon['events'],
        'factions': lexicon['factions'],
    }
    (DATA / 'appearance_meta.json').write_text(json.dumps(meta, ensure_ascii=False, indent=1), 'utf-8')
    for c in sorted(meta['characters'], key=lambda c: -c['total']):
        print(c['name'], c['total'], '峰值', c['peak_group'], '末次', c['last_chapter'])


if __name__ == '__main__':
    main()
