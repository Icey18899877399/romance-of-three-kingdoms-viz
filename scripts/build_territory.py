"""第 3 部分：州郡势力随章回变化 —— 由谭其骧《中国历史地图集》数字化矢量生成 data/territory.json。

数据来源：jiangshan-map（https://github.com/DeanChensj/jiangshan-map，GPL-3.0）。
该项目以谭其骧《中国历史地图集》第二、三册为底本绘制东汉末至三国各时段的
割据势力范围与州（刺史部）界，并逐条附《三国志》《后汉书》《资治通鉴》出处。
先在 data/jiangshan/repo 下运行其官方导出脚本：
    node scripts/export_geojson.js out
再运行本脚本。只使用"势力(polity)"和"州(region)"两层；郡级层源自 CHGIS，
其许可禁止再分发，所以不使用。
"""
import json
from pathlib import Path

from shapely.geometry import mapping, shape
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'data' / 'jiangshan' / 'repo' / 'out'
OUT = ROOT / 'data' / 'territory.json'
BBOX = (88, 16, 132, 47)          # 只保留中国及周边，去掉安息、贵霜等远方政权
TOL = 0.02                        # 简化容差（度），约 2 km

# 章回 -> 地图集时段。年份依据各回所叙事件（见注释），时段边界取地图集原有划分。
PHASES = [
    (1, 3, 's_donghan_123', '第1–3回 黄巾起事至何进被杀（184–189），州郡仍属汉廷'),
    (4, 13, 's_donghan_d1', '第4回 董卓废立（189）、第5回 关东讨董（190）至第13回 献帝东归（195）'),
    (14, 18, 's_donghan_d2', '第14回 曹操迎献帝都许（196）'),
    (19, 23, 's_donghan_198', '第19回 白门楼吕布殒命（198）'),
    (24, 31, 's_donghan_200', '第24–30回 官渡之战（200）'),
    (32, 39, 's_donghan_d', '第32回 曹操取冀州（204）'),
    (40, 57, 's_donghan_e0', '第40回 刘琮献荆州、第49回 赤壁之战（208）'),
    (58, 64, 's_donghan_e1', '第58回 马超起兵、潼关之战（211）'),
    (65, 66, 's_donghan_e', '第65回 刘备自领益州牧（214）'),
    (67, 74, 's_donghan_e2', '第67回 曹操平定汉中（215）'),
    (75, 79, 's_donghan_f', '第75回 吕蒙白衣渡江（219）'),
    (80, 80, 's_sanguo_220', '第80回 曹丕篡汉（220）'),
    (81, 97, 's_sanguo_221', '第80–81回 刘备称帝（221）'),
    (98, 105, 's_sanguo_a', '第98回前后 孙权称帝（229）'),
    (106, 117, 's_sanguo', '第106回 司马懿平辽东（238）'),
    (118, 118, 's_sanguo_b', '第118回 蜀汉灭亡（263）'),
    (119, 119, 's_sanguo_c', '第119回 司马炎受禅建晋（265）'),
    (120, 120, 's_xijin_a', '第120回 王濬下建业、孙皓出降（280）'),
]

# 地图集里的政权名 -> 统一势力代号，便于跨时段用同一颜色、同一条面积带
FACTION = {
    '东汉': '汉', '董卓': '董卓', '马腾': '马韩', '马腾、韩遂': '马韩', '袁绍': '袁绍',
    '公孙瓒': '公孙瓒', '公孙氏（辽东）': '公孙氏', '曹操': '魏', '魏': '魏',
    '陶谦 · 刘备': '陶谦', '袁术': '袁术', '刘表': '刘表', '刘焉': '刘璋', '刘璋': '刘璋',
    '刘繇 · 孙氏': '江东', '孙策': '吴', '孙权': '吴', '吴': '吴', '士燮': '士燮',
    '吕布': '吕布', '张鲁': '张鲁', '刘备': '蜀', '蜀汉': '蜀', '晋': '晋',
}
COLORS = {
    '汉': ['东汉朝廷', '#cdbf9f'], '董卓': ['董卓·李傕郭汜', '#5b4636'], '袁绍': ['袁绍', '#9a7b4f'],
    '袁术': ['袁术', '#c9a46a'], '公孙瓒': ['公孙瓒', '#7d8f69'], '吕布': ['吕布', '#8e5a7d'],
    '陶谦': ['陶谦·刘备', '#a9a27c'], '刘表': ['刘表', '#6e9690'], '刘璋': ['刘焉·刘璋', '#a68d5c'],
    '张鲁': ['张鲁', '#c08850'], '马韩': ['马腾·韩遂', '#7a6d93'], '公孙氏': ['辽东公孙氏', '#a3b393'],
    '江东': ['刘繇·孙氏', '#c98a74'], '士燮': ['士燮（交州）', '#b9a07a'],
    '魏': ['曹操·曹魏', '#3d5a80'], '蜀': ['刘备·蜀汉', '#4a7c59'], '吴': ['孙氏·东吴', '#b5432f'],
    '晋': ['司马氏·西晋', '#6b4c7a'],
}


def clean(geom):
    """裁剪到研究范围、简化，并转成 D3 要求的顺时针外环。返回 (GeoJSON, 面积万km²)。"""
    g = shape(geom).buffer(0).intersection(shape({'type': 'Polygon', 'coordinates': [[
        (BBOX[0], BBOX[1]), (BBOX[2], BBOX[1]), (BBOX[2], BBOX[3]), (BBOX[0], BBOX[3]), (BBOX[0], BBOX[1])]]}))
    g = g.simplify(TOL, preserve_topology=True)
    polys = [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 0.002]
    if not polys:
        return None, 0
    polys = [orient(p, sign=-1.0) for p in polys]
    out = mapping(unary_union(polys) if len(polys) > 1 else polys[0])
    if out['type'] == 'Polygon':
        out = {'type': 'MultiPolygon', 'coordinates': [out['coordinates']]}
    # D3 的球面判定要求外环顺时针；unary_union 可能改回逆时针，这里逐个再定向
    out['coordinates'] = [mapping(orient(shape({'type': 'Polygon', 'coordinates': c}), sign=-1.0))['coordinates']
                          for c in out['coordinates']]
    return round_coords(out), equal_area(polys)


def equal_area(polys):
    import math
    tot = 0
    for p in polys:
        for k, r in enumerate([p.exterior, *p.interiors]):
            c = list(r.coords)
            a = sum((x2 - x1) * (math.sin(math.radians(y1)) + math.sin(math.radians(y2)))
                    for (x1, y1), (x2, y2) in zip(c, c[1:]))
            a = abs(a) / 2 * (math.pi / 180) * 6371 ** 2
            tot += a if k == 0 else -a
    return round(tot / 1e4, 1)


def round_coords(g):
    r = lambda c: [round(c[0], 3), round(c[1], 3)]
    g['coordinates'] = [[[r(c) for c in ring] for ring in poly] for poly in g['coordinates']]
    return g


def load(snap):
    return json.loads((SRC / 'snapshots' / f'{snap}.geojson').read_text(encoding='utf-8'))


def main():
    snaps, region_sets, shared = {}, {}, {}
    for _, _, key, _ in PHASES:
        j = load(key)
        polities, others = [], []
        for f in j['features']:
            p = f['properties']
            if p['layer'] != 'polity':
                continue
            geom, area = clean(f['geometry'])
            if not geom:
                continue
            code = FACTION.get(p['title'])
            if code:
                sid = shared.setdefault(json.dumps(geom), len(shared))
                polities.append({'f': code, 'name': p['title'], 'area': area, 'anchor': p.get('anchor'), 'g': sid})
            else:  # 鲜卑、南匈奴、高句丽等周边政权：灰色底，只作参照
                sid = shared.setdefault(json.dumps(geom), len(shared))
                others.append({'name': p['title'], 'g': sid, 'anchor': p.get('anchor')})
        regions = []
        for f in j['features']:
            if f['properties']['layer'] == 'region':
                geom, _ = clean(f['geometry'])
                if geom:
                    regions.append({'name': f['properties']['title'], 'anchor': f['properties'].get('anchor'), 'geometry': geom})
        rid = next((k for k, v in region_sets.items() if v == regions), None)
        if rid is None:
            rid = f'R{len(region_sets)}'
            region_sets[rid] = regions
        snaps[key] = {'caption': j.get('caption'), 'note': j.get('note'), 'from': j.get('from'), 'to': j.get('to'),
                      'regions': rid, 'polities': polities, 'others': others}
    chapters = [None] * 120
    for a, b, key, why in PHASES:
        for c in range(a, b + 1):
            chapters[c - 1] = key
    assert all(chapters), '有章回未映射到地图时段'
    data = {
        'source': '谭其骧主编《中国历史地图集》第二、三册；矢量据 jiangshan-map 数字化（GPL-3.0），'
                  '州界与割据范围附《三国志》《后汉书》《资治通鉴》出处',
        'controllers': COLORS,
        'phases': [{'from': a, 'to': b, 'snap': k, 'why': w} for a, b, k, w in PHASES],
        'chapters': chapters,
        'snapshots': snaps,
        'regionSets': region_sets,
        'shapes': [json.loads(s) for s in shared],
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'{OUT.name}: {OUT.stat().st_size // 1024} KB, {len(snaps)} 时段, {len(region_sets)} 套州界, {len(shared)} 个去重后的势力形状')
    for k, s in snaps.items():
        print(k, s['from'], s['to'], [(p['f'], p['area']) for p in s['polities']])


if __name__ == '__main__':
    main()
