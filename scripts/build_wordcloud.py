"""统计 120 回回目（章节标题）里的高频词，供词云使用。

输入：data/raw/manifest.json（回目）、data/faction_lexicon.json（人物别名）
输出：data/title_words.json
做法：去掉“第X回”，每个回目分成上下两句；把人物别名加入 jieba 词典，
保证“张翼德”“关云长”不被切开，并合并到本名；去掉虚词后计数。
"""
from collections import Counter, defaultdict
from pathlib import Path
import json
import re

import jieba

jieba.setLogLevel(60)

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'

# 回目里没有实际含义的虚词和数量词
STOP = set('之 于 而 以 与 其 乃 也 者 为 一 二 三 两 大 小 再 又 复 遂 自 不 中 上 下 前 后 处 时 各 却 皆 将 对 出 渡 原 托 儿'.split())
# 第 70 回回目在维基文库里是繁体，先转成简体
TRAD = str.maketrans('黃計奪蕩', '黄计夺荡')
# jieba 切不对的回目词：人名、地名和固定说法；值不为空的同时合并到本名
TITLE_WORDS = {
    '曹阿瞒': '曹操', '刘先主': '刘备', '诸葛': '诸葛亮', '吉平': None, '于吉': None, '诸葛诞': None,
    '汉中王': None, '金阙': None, '南阙': None, '天荡山': None, '托孤': None, '逸待劳': None,
    '五丈原': None, '炎刘': None, '南蛮王': None, '番王': None, '对山': None,
}


def main():
    manifest = json.loads((DATA / 'raw' / 'manifest.json').read_text('utf-8'))
    lex = json.loads((DATA / 'faction_lexicon.json').read_text('utf-8'))
    alias_to_name, faction_of = {}, {}
    for c in lex['characters']:
        faction_of[c['name']] = c['faction']
        for a in c['aliases']:
            if len(a) >= 2:
                alias_to_name[a] = c['name']
                jieba.add_word(a, freq=100000)
    for w, name in TITLE_WORDS.items():
        jieba.add_word(w, freq=200000)
        if name:
            alias_to_name[w] = name

    count, chapters, surfaces = Counter(), defaultdict(set), defaultdict(set)
    titles = []
    for k in sorted(manifest, key=int):
        title = re.sub(r'^第\S+回\s*', '', manifest[k]['title']).translate(TRAD)
        titles.append({'chapter': int(k), 'title': title})
        for half in title.split():
            for raw in jieba.lcut(half):
                w = alias_to_name.get(raw, raw)
                surfaces[w].add(raw)  # 回目里的原写法，如“玄德”，前端高亮用
                if w in STOP or not re.fullmatch(r'[\u4e00-\u9fff]+', w):
                    continue
                count[w] += 1
                chapters[w].add(int(k))

    words = [{'text': w, 'count': n, 'chapters': sorted(chapters[w]), 'aliases': sorted(surfaces[w] - {w}),
              'type': 'person' if w in faction_of else 'word', 'faction': faction_of.get(w)}
             for w, n in count.most_common()]
    out = {'titles': titles, 'factions': lex['factions'], 'words': words,
           'total_tokens': sum(count.values()), 'distinct': len(count)}
    (DATA / 'title_words.json').write_text(json.dumps(out, ensure_ascii=False, indent=1), 'utf-8')
    print(len(titles), '回', out['total_tokens'], '词次', out['distinct'], '个不同词，出现≥2次的', len(words))
    print(' '.join(f"{w['text']}{w['count']}" for w in words[:80]))


if __name__ == '__main__':
    main()
