"""折线图扩展：书中所有登场 2 回及以上的人物，每 10 回一组的提及次数。

输入：data/raw/*.txt，人物表与匹配规则沿用旭日图（build_sunburst.load_people + build_chord.build_pattern）
输出：data/appearance_all.json
只在 1 回中出现的人物不收录。
"""
from collections import Counter
import json

from build_chord import build_pattern
from build_sunburst import load_people, DATA


def main():
    lex = json.loads((DATA / 'faction_lexicon.json').read_text('utf-8'))
    roles = json.loads((DATA / 'roles.json').read_text('utf-8'))
    extra = json.loads((DATA / 'sunburst_people.json').read_text('utf-8'))
    people = load_people(lex, roles, extra)
    ignore = [w for w in lex['ignore'] if w not in extra['unignore']]
    pattern, alias_to_name = build_pattern(people, ignore)

    per_chapter = []
    for n in range(1, 121):
        text = (DATA / 'raw' / f'{n:03d}.txt').read_text('utf-8')
        c = Counter(alias_to_name[m.group()] for m in pattern.finditer(text))
        c.pop(None, None)
        per_chapter.append(c)

    out = []
    for p in people:
        name = p['name']
        chapters = [i for i, c in enumerate(per_chapter, 1) if c[name]]
        if len(chapters) < 2:
            continue
        decades = [sum(c[name] for c in per_chapter[s:s + 10]) for s in range(0, 120, 10)]
        out.append({'name': name, 'faction': p['faction'], 'role': p['role'], 'total': sum(decades),
                    'chapters': len(chapters), 'first': chapters[0], 'last': chapters[-1], 'decades': decades})
    out.sort(key=lambda d: -d['total'])
    factions = {**lex['factions'], **extra['factions']}
    names = {**lex['names'], **extra['names']}
    data = {'note': '登场 2 回及以上的人物；按本名与别名最长优先匹配，数值为提及次数下限。',
            'order': extra['order'], 'factions': factions, 'faction_names': names, 'people': out}
    (DATA / 'appearance_all.json').write_text(json.dumps(data, ensure_ascii=False), 'utf-8')
    print('收录人物', len(out))


if __name__ == '__main__':
    main()
