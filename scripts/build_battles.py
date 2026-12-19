"""生成战役地图数据。

输入：data/battles_source.json、data/raw/*.txt
输出：data/battles.json
每场战役补充两个由正文算出的字段：
  chars    所跨章回的正文总字数（气泡大小）
  mentions 关键地名在这些章回中出现的次数（用来核对章回范围是否选对）
"""
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'


def main():
    src = json.loads((DATA / 'battles_source.json').read_text('utf-8'))
    manifest = json.loads((DATA / 'raw' / 'manifest.json').read_text('utf-8'))
    out = []
    for b in src['battles']:
        start, end = b['chapters']
        texts = [(DATA / 'raw' / f'{n:03d}.txt').read_text('utf-8') for n in range(start, end + 1)]
        mentions = sum(t.count(b['keyword']) for t in texts)
        if mentions == 0:
            raise ValueError(f"{b['name']}：关键词“{b['keyword']}”在第{start}-{end}回没有出现，请检查")
        titles = [manifest[str(n)]['title'] for n in range(start, end + 1)]
        out.append({**b, 'chars': sum(len(t) for t in texts), 'mentions': mentions, 'titles': titles})
        print(f"{b['name']:<6} 第{start}-{end}回 {out[-1]['chars']:>6} 字  “{b['keyword']}”×{mentions}")
    result = {'note': src['note'], 'factions': src['factions'], 'battles': out}
    (DATA / 'battles.json').write_text(json.dumps(result, ensure_ascii=False, indent=1), 'utf-8')


if __name__ == '__main__':
    main()
