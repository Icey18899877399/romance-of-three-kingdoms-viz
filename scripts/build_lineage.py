"""生成径向层次树数据：魏蜀吴君主、重臣和后代的谱系。

输入：data/lineage_source.json、data/faction_lexicon.json、data/raw/*.txt
输出：data/lineage.json
每个人物节点补充 mentions（全书提及次数），用于节点大小；
别名优先用 faction_lexicon.json，谱系新增人物用 extra_aliases。
"""
from collections import Counter
from pathlib import Path
import json
import re

from build_sunburst import load_people

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'


def walk(node, faction=None):
    faction = node.get('faction', faction)
    yield node, faction
    for c in node.get('children', []):
        yield from walk(c, faction)


def main():
    src = json.loads((DATA / 'lineage_source.json').read_text('utf-8'))
    lex = json.loads((DATA / 'faction_lexicon.json').read_text('utf-8'))
    roles = json.loads((DATA / 'roles.json').read_text('utf-8'))
    extra = json.loads((DATA / 'sunburst_people.json').read_text('utf-8'))
    # 全书人物表与旭日图一致（447 人，正文查不到的会被剔除）
    everyone = load_people(lex, roles, extra)

    people = [n for n, _ in walk(src['tree']) if 'role' in n]
    names = [n['name'] for n in people]
    dup = [x for x, k in Counter(names).items() if k > 1]
    if dup:
        raise ValueError(f'谱系里人物重复：{dup}')

    # 别名表：全书人物 + 谱系独有人物（如曹霖、刘谌），别名冲突时以先到者为准
    alias_to_name = {}
    for p in everyone:
        for a in p['aliases']:
            alias_to_name.setdefault(a, p['name'])
    listed = {p['name'] for p in everyone}
    for name in names:
        if name in listed:
            continue
        aliases = src['extra_aliases'].get(name)
        if not aliases:
            raise ValueError(f'缺少别名：{name}')
        for a in aliases:
            alias_to_name.setdefault(a, name)
    for a in lex['ignore']:
        if a not in extra['unignore'] and a not in src['extra_aliases']:
            alias_to_name.setdefault(a, None)
    pattern = re.compile('|'.join(map(re.escape, sorted(alias_to_name, key=lambda a: (-len(a), a)))))

    counts = Counter()
    for n in range(1, 121):
        text = (DATA / 'raw' / f'{n:03d}.txt').read_text('utf-8')
        counts.update(alias_to_name[m.group()] for m in pattern.finditer(text))

    for node, faction in walk(src['tree']):
        if 'role' in node:
            node['mentions'] = counts[node['name']]
            node['faction'] = faction

    # 谱系之外的其余人物：按「阵营 → 身份」挂在各阵营下，正文查不到的剔除
    in_tree = set(names)
    faction_nodes = {f['faction']: f for f in src['tree']['children']}
    faction_names = {**lex['names'], **extra['names']}
    for key in extra['order']:
        if key not in faction_nodes:
            faction_nodes[key] = {'name': faction_names[key], 'faction': key, 'children': []}
            src['tree']['children'].append(faction_nodes[key])
        for role in ['君主', '文臣', '武将', '其他']:
            rest = [p for p in everyone if p['faction'] == key and p['role'] == role
                    and p['name'] not in in_tree and counts[p['name']]]
            if not rest:
                continue
            rest.sort(key=lambda p: -counts[p['name']])
            faction_nodes[key]['children'].append({'name': role, 'group': True, 'faction': key, 'children': [
                {'name': p['name'], 'role': role, 'extra': True, 'faction': key,
                 'mentions': counts[p['name']]} for p in rest]})
            in_tree.update(p['name'] for p in rest)

    out = {'note': src['note'], 'relations': src['relations'],
           'factions': {**lex['factions'], **extra['factions']}, 'tree': src['tree']}
    (DATA / 'lineage.json').write_text(json.dumps(out, ensure_ascii=False, indent=1), 'utf-8')
    print('谱系', len(people), '人；全树', len(in_tree), '人')


if __name__ == '__main__':
    main()
