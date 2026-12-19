"""统计书中人物全书提及次数，按 阵营 → 身份 → 人物 组织成层次数据，供旭日图使用。

输入：data/raw/*.txt、data/faction_lexicon.json、data/roles.json、data/sunburst_people.json
输出：data/sunburst.json
65 位主要人物沿用弦图的别名表和身份表；sunburst_people.json 补充其余人物（只按本名或少量别名匹配）。
匹配规则与弦图相同（build_chord.build_pattern）：最长优先、不重叠。正文中一次都没出现的名字会被剔除并打印出来。
"""
from collections import Counter
from pathlib import Path
import json

from build_chord import build_pattern

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'


def load_people(lex, roles, extra):
    people = [dict(c, role=roles['roles'][c['name']]) for c in lex['characters']]
    known = {c['name'] for c in people}
    for key, names in extra['extra'].items():
        faction, role = key.split('|')
        for item in names.split():
            name, _, alias = item.partition('=')
            if name in known:
                raise ValueError(f'人物重复：{name}')
            known.add(name)
            people.append({'name': name, 'faction': faction, 'role': role,
                           'aliases': [name] + [a for a in alias.split('/') if a]})
    return people


def main():
    lex = json.loads((DATA / 'faction_lexicon.json').read_text('utf-8'))
    roles = json.loads((DATA / 'roles.json').read_text('utf-8'))
    extra = json.loads((DATA / 'sunburst_people.json').read_text('utf-8'))
    missing = [c['name'] for c in lex['characters'] if c['name'] not in roles['roles']]
    if missing:
        raise ValueError(f'roles.json 缺少人物：{missing}')

    people = load_people(lex, roles, extra)
    ignore = [w for w in lex['ignore'] if w not in extra['unignore']]
    pattern, alias_to_name = build_pattern(people, ignore)
    counts = Counter()
    for n in range(1, 121):
        text = (DATA / 'raw' / f'{n:03d}.txt').read_text('utf-8')
        counts.update(alias_to_name[m.group()] for m in pattern.finditer(text))
    counts.pop(None, None)
    absent = [p['name'] for p in people if not counts[p['name']]]
    people = [p for p in people if counts[p['name']]]

    factions = {**lex['factions'], **extra['factions']}
    names = {**lex['names'], **extra['names']}
    tree = {'name': '三国', 'children': []}
    for f in extra['order']:
        role_nodes = []
        for r in roles['order']:
            group = sorted((p['name'] for p in people if p['faction'] == f and p['role'] == r),
                           key=lambda p: -counts[p])
            if group:
                role_nodes.append({'name': r, 'children': [{'name': p, 'value': counts[p]} for p in group]})
        tree['children'].append({'name': names[f], 'key': f, 'children': role_nodes})

    out = {'note': extra['note'], 'factions': factions, 'people': len(people), 'tree': tree}
    (DATA / 'sunburst.json').write_text(json.dumps(out, ensure_ascii=False, indent=1), 'utf-8')
    print('人物数', len(people), '未出现', absent)
    for fnode in tree['children']:
        print(fnode['name'], {r['name']: (len(r['children']), sum(c['value'] for c in r['children']))
                              for r in fnode['children']})


if __name__ == '__main__':
    main()
