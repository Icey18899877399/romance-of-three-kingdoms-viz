"""统计阵营之间的同段共现，输出弦图数据。

输入：data/raw/001.txt ~ 120.txt、data/faction_lexicon.json
输出：data/faction_chord.json

规则：
  以自然段为单位。一段里出现了哪些阵营的人物，就记这些阵营“同段”一次。
  matrix[i][j]（i≠j）：阵营 i 和阵营 j 的人物同时出现的段落数。
  matrix[i][i]：只出现阵营 i 一方人物的段落数（阵营内部的戏份）。
  同时记录每对阵营之间共现最多的人物组合，供鼠标提示使用。
"""
from collections import Counter
from itertools import combinations
from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'


def build_pattern(characters, ignore):
    alias_to_name = {a: None for a in ignore}  # ignore 里的词先匹配掉，不计入任何人
    for ch in characters:
        for alias in ch['aliases']:
            if alias in alias_to_name:
                raise ValueError(f'别名重复：{alias}')
            alias_to_name[alias] = ch['name']
    ordered = sorted(alias_to_name, key=lambda a: (-len(a), a))
    return re.compile('|'.join(map(re.escape, ordered))), alias_to_name


def faction_at(ch, chapter):
    early = ch.get('early')
    if early and chapter <= early[0]:
        return early[1]
    return ch['faction']


def main():
    lex = json.loads((DATA / 'faction_lexicon.json').read_text('utf-8'))
    order = lex['order']
    idx = {f: i for i, f in enumerate(order)}
    chars = {c['name']: c for c in lex['characters']}
    pattern, alias_to_name = build_pattern(lex['characters'], lex['ignore'])

    # 逐回逐段扫描，记录每段出现的人物
    paragraphs = []  # (chapter, {人物: 阵营})
    for n in range(1, 121):
        for line in (DATA / 'raw' / f'{n:03d}.txt').read_text('utf-8').splitlines():
            people = {alias_to_name[m.group()] for m in pattern.finditer(line)} - {None}
            if people:
                paragraphs.append((n, {p: faction_at(chars[p], n) for p in people}))

    periods = []
    for p in lex['periods']:
        lo, hi = p['range']
        matrix = [[0] * len(order) for _ in order]
        pairs = {}
        mentions = Counter()
        count = 0
        for n, people in paragraphs:
            if not lo <= n <= hi:
                continue
            count += 1
            fs = sorted(set(people.values()), key=idx.get)
            mentions.update(fs)  # 每段每阵营只计一次
            if len(fs) == 1:
                matrix[idx[fs[0]]][idx[fs[0]]] += 1
            for a, b in combinations(fs, 2):
                matrix[idx[a]][idx[b]] += 1
                matrix[idx[b]][idx[a]] += 1
            for x, y in combinations(sorted(people), 2):
                fx, fy = people[x], people[y]
                if fx != fy:
                    if idx[fx] > idx[fy]:
                        x, y, fx, fy = y, x, fy, fx
                    pairs.setdefault(f'{fx}|{fy}', Counter())[f'{x}—{y}'] += 1
        periods.append({
            **p, 'paragraphs': count, 'matrix': matrix,
            'faction_paragraphs': {f: mentions[f] for f in order},
            'top_pairs': {k: v.most_common(3) for k, v in pairs.items()},
        })
        print(p['label'], count, '段')
        for f, row in zip(order, matrix):
            print('  ', f, row)

    out = {k: lex[k] for k in ('note', 'order', 'names', 'factions')}
    out['periods'] = periods
    (DATA / 'faction_chord.json').write_text(json.dumps(out, ensure_ascii=False, indent=1), 'utf-8')


if __name__ == '__main__':
    main()
