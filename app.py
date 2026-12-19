"""《三国演义》数据可视化大作业 Flask 入口。

运行：python app.py  然后访问 http://127.0.0.1:5000
"""
from pathlib import Path

from flask import Flask, abort, render_template, send_from_directory

ROOT = Path(__file__).resolve().parent
DATA = ROOT / 'data'
ALLOWED = {
    'appearance_by_decade.csv', 'appearance_by_chapter.csv', 'appearance_meta.json',
    'appearance_all.json', 'battles.json', 'china.json', 'territory.json', 'sunburst.json', 'lineage.json', 'title_words.json',
}

app = Flask(__name__)


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/data/<name>')
def data_file(name):
    # 只开放白名单里的数据文件，避免通过路径访问 data/ 以外的内容
    if name not in ALLOWED:
        abort(404)
    return send_from_directory(DATA, name)


if __name__ == '__main__':
    app.run(debug=True)
