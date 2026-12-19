# 数说三国：《三国演义》120 回数据可视化

在线访问：https://icey18899877399.github.io/romance-of-three-kingdoms-viz/

中国传媒大学 2026 数据可视化课程大作业。技术栈：Python Flask + D3.js v7。

## 内容

1. 群雄起落：主要人物出场次数变化（折线图）
2. 烽火九州：书中主要战役分布（战役地图）
3. 此消彼长：州郡势力随章回变化（势力地图）
4. 文武百官：各阵营人物构成（旭日图）
5. 世代相承：魏蜀吴君臣谱系（径向层次树）
6. 回目有言：120 回标题高频词（词云）

## 本地运行

```bash
pip install -r requirements.txt
python app.py          # 访问 http://127.0.0.1:5000
```

`scripts/build_*.py` 从 `data/raw/` 的 120 回正文生成 `data/` 下的数据文件。
`scripts/build_site.py` 把页面导出成静态网站（`_site/`），推送到 `main` 后由 GitHub Actions 自动部署到 GitHub Pages。

## 数据来源

- 势力与州界矢量：[jiangshan-map](https://github.com/DeanChensj/jiangshan-map)（GPL-3.0），底图据谭其骧主编《中国历史地图集》。
- D3.js（ISC 许可，见 `static/vendor/D3-LICENSE.txt`）、d3-cloud。
