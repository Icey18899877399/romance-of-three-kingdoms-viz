"""把 Flask 页面导出成静态网站，供 GitHub Pages 托管。

运行：python scripts/build_site.py  输出到 _site/
页面用相对路径 data/xxx 读取数据，所以放在任意子路径下都能访问。
"""
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app import ALLOWED, DATA, app  # noqa: E402

OUT = ROOT / '_site'


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / 'data').mkdir(parents=True)
    html = app.test_client().get('/').get_data(as_text=True)
    # url_for 生成的是 /static/...，改成相对路径
    html = html.replace('"/static/', '"static/')
    (OUT / 'index.html').write_text(html, 'utf-8')
    shutil.copytree(ROOT / 'static', OUT / 'static', ignore=shutil.ignore_patterns('img'))
    for name in sorted(ALLOWED):
        if (DATA / name).exists():
            shutil.copy2(DATA / name, OUT / 'data' / name)
    (OUT / '.nojekyll').write_text('')
    print('已导出到', OUT)


if __name__ == '__main__':
    main()
