"""抓取维基文库《三国演义》120 回简体正文，保存到 data/raw/。

python scripts/fetch_chapters.py          # 只下载缺失的回目
python scripts/fetch_chapters.py --force  # 全部重新下载
"""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import quote
import argparse
import hashlib
import json
import re
import subprocess
import time

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data' / 'raw'
BASE = 'https://zh.wikisource.org/zh-hans/'


class ContentParser(HTMLParser):
    """只保留正文段落和诗词，跳过页眉导航表格、注释上标和脚本。"""
    VOID = {'br', 'hr', 'img', 'input', 'meta', 'link', 'wbr', 'source', 'area', 'embed'}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack, self.parts = [], []
        self.root_depth = self.skip_depth = None

    def handle_starttag(self, tag, attrs):
        cls = dict(attrs).get('class', '') or ''
        if tag not in self.VOID:
            self.stack.append(tag)
        if self.root_depth is None and 'mw-parser-output' in cls.split():
            self.root_depth = len(self.stack)
        if self.root_depth is not None and self.skip_depth is None:
            if tag in {'table', 'style', 'script', 'sup'}:
                self.skip_depth = len(self.stack)
            elif tag in {'p', 'br', 'blockquote'}:
                self.parts.append('\n')

    def handle_endtag(self, tag):
        if tag in self.VOID or tag not in self.stack:
            return
        if self.root_depth is not None and self.skip_depth is None and tag in {'p', 'blockquote'}:
            self.parts.append('\n')
        depth = len(self.stack) - self.stack[::-1].index(tag)
        if self.skip_depth is not None and depth <= self.skip_depth:
            self.skip_depth = None
        if self.root_depth is not None and depth <= self.root_depth:
            self.root_depth = None
        self.stack = self.stack[:depth - 1]

    def handle_data(self, text):
        if self.root_depth is not None and self.skip_depth is None:
            self.parts.append(text)

    def text(self):
        lines = ''.join(self.parts).splitlines()
        return '\n'.join(re.sub(r'\s+', '', s) for s in lines if s.strip())


def fetch(n):
    url = BASE + quote(f'三國演義/第{n:03d}回', safe='/')
    html = subprocess.run(['curl', '-f', '-sS', '-L', '--max-time', '60', url],
                          check=True, capture_output=True).stdout.decode('utf-8')
    parser = ContentParser()
    parser.feed(html)
    body = parser.text()
    m = re.search(r'<td style="width:70%; text-align:center">(第[^<]*?回)\s*<b>(.*?)</b>', html)
    title = f'{m.group(1)} {re.sub(r"<[^>]+>", "", m.group(2))}' if m else f'第{n}回'
    rev = re.search(r'"wgRevisionId":(\d+)', html)
    if len(body) < 1500:
        raise RuntimeError(f'第{n}回正文过短（{len(body)} 字），请检查页面')
    return {'number': n, 'title': title.replace('\u3000', ' '), 'url': url,
            'revision_id': rev.group(1) if rev else None}, body


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--force', action='store_true')
    args = ap.parse_args()
    RAW.mkdir(parents=True, exist_ok=True)
    manifest_path = RAW / 'manifest.json'
    manifest = json.loads(manifest_path.read_text('utf-8')) if manifest_path.exists() else {}
    for n in range(1, 121):
        path = RAW / f'{n:03d}.txt'
        if path.exists() and str(n) in manifest and not args.force:
            continue
        for attempt in range(6):
            try:
                info, body = fetch(n)
                break
            except Exception as exc:  # 网络波动或限流时逐次加长等待
                print(f'第{n}回失败（{type(exc).__name__}），{10 * (attempt + 1)} 秒后重试 {attempt + 1}/6')
                time.sleep(10 * (attempt + 1))
        else:
            raise SystemExit(f'第{n}回连续失败，已停止')
        path.write_text(body + '\n', 'utf-8')
        info['sha256'] = hashlib.sha256(body.encode('utf-8')).hexdigest()
        info['chars'] = len(body)
        manifest[str(n)] = info
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=1), 'utf-8')
        print(n, info['title'], info['chars'])
        time.sleep(0.8)  # 控制请求频率
    print('完成，共', len(manifest), '回')


if __name__ == '__main__':
    main()
