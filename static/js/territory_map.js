// 布局三：州郡势力随章回变化（d3.geoMercator + d3.geoPath + 章回时间轴）
// 疆域多边形与州界取自谭其骧《中国历史地图集》数字化矢量（jiangshan-map），按章回对应到地图集时段
(async function () {
  const [china, data, titles] = await Promise.all([
    d3.json('data/china.json'), d3.json('data/territory.json'),
    d3.json('data/title_words.json').then(d => d.titles).catch(() => []),
  ]);
  const C = data.controllers, S = data.snapshots, shapes = data.shapes;
  const color = k => C[k][1];
  const titleOf = ch => (titles.find(t => t.chapter === ch) || {}).title || '';
  const snapOf = ch => S[data.chapters[ch - 1]];
  const phaseOf = ch => data.phases.find(p => ch >= p.from && ch <= p.to);

  const W = 820, H = 600;
  const svg = d3.select('#territory-map').append('svg').attr('viewBox', `0 0 ${W} ${H}`);
  const focus = { type: 'MultiPoint', coordinates: [[95, 18], [125, 18], [125, 43], [95, 43]] };
  const projection = d3.geoMercator().fitExtent([[6, 6], [W - 6, H - 6]], focus);
  const path = d3.geoPath(projection);
  svg.append('clipPath').attr('id', 'terr-clip').append('rect').attr('width', W).attr('height', H);
  const root = svg.append('g').attr('clip-path', 'url(#terr-clip)');
  root.append('rect').attr('width', W).attr('height', H).attr('fill', '#e4ddcd');
  // 今日国界轮廓只作淡色参照，不画省界，避免与汉代州界混淆
  root.append('g').selectAll('path').data(china.features).join('path')
    .attr('d', path).attr('fill', '#f1ece0').attr('stroke', '#f1ece0').attr('stroke-width', 0.6);
  const gOther = root.append('g'), gPol = root.append('g'), gReg = root.append('g'), gLab = root.append('g');

  // ---- 右侧：章回滑块、地图集时段说明、各势力面积 ----
  const side = d3.select('#territory-side');
  side.html(`<label class="slider-label">第 <b id="terr-ch">1</b> 回 / 120</label>
    <input type="range" id="terr-slider" min="1" max="120" value="1">
    <button id="terr-play" class="play-btn">▶ 按章回播放</button>
    <div class="terr-title" id="terr-title"></div>
    <div class="terr-event" id="terr-event"></div>
    <ul class="terr-legend" id="terr-legend"></ul>`);

  // ---- 地图下方：各势力控制面积堆叠图，兼作可点击时间轴 ----
  const keys = Object.keys(C);
  const rows = d3.range(1, 121).map(ch => {
    const o = { ch };
    keys.forEach(k => { o[k] = 0; });
    snapOf(ch).polities.forEach(p => { o[p.f] += p.area; });
    return o;
  });
  const total = ch => d3.sum(keys, k => rows[ch - 1][k]);
  const SW = 820, SH = 160, m = { l: 40, r: 10, t: 12, b: 26 };
  const sx = d3.scaleLinear().domain([1, 120]).range([m.l, SW - m.r]);
  const sy = d3.scaleLinear().domain([0, d3.max(rows, r => total(r.ch))]).nice().range([SH - m.b, m.t]);
  const strip = d3.select('#territory-strip').append('svg').attr('viewBox', `0 0 ${SW} ${SH}`);
  strip.append('g').selectAll('path').data(d3.stack().keys(keys)(rows)).join('path')
    .attr('fill', s => color(s.key)).attr('opacity', 0.9)
    .attr('d', d3.area().curve(d3.curveStepAfter).x(d => sx(d.data.ch)).y0(d => sy(d[0])).y1(d => sy(d[1])));
  // 时段分界：地图集换图的章回
  strip.append('g').selectAll('line').data(data.phases.slice(1)).join('line')
    .attr('x1', p => sx(p.from)).attr('x2', p => sx(p.from)).attr('y1', m.t).attr('y2', SH - m.b)
    .attr('stroke', '#fbf8f1').attr('stroke-width', 0.8);
  strip.append('g').attr('class', 'axis').attr('transform', `translate(0,${SH - m.b})`)
    .call(d3.axisBottom(sx).tickValues([1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]).tickFormat(d => `${d}回`));
  strip.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(sy).ticks(4));
  strip.append('text').attr('class', 'axis-title').attr('x', m.l + 6).attr('y', m.t + 10)
    .text('各势力控制面积（万 km²，按地图集多边形计算；点击跳转章回）');
  const cursor = strip.append('line').attr('class', 'terr-cursor').attr('y1', m.t).attr('y2', SH - m.b);

  const tip = d3.select('#tooltip');
  let current = 1, shownSnap = null;
  function drawSnapshot(snap, animate) {
    const t = animate ? 500 : 0;
    gOther.selectAll('path').data(snap.others, d => d.g).join(
      e => e.append('path').attr('d', d => path(shapes[d.g])).attr('fill', '#d3cbbb').attr('stroke', '#bfb5a2')
        .attr('stroke-width', 0.5).attr('opacity', 0).call(s => s.transition().duration(t).attr('opacity', 1)),
      u => u, x => x.transition().duration(t).attr('opacity', 0).remove());
    gPol.selectAll('path').data(snap.polities, d => d.f + d.g).join(
      e => e.append('path').attr('class', 'polity').attr('d', d => path(shapes[d.g])).attr('fill', d => color(d.f))
        .attr('stroke', '#fbf8f1').attr('stroke-width', 0.9).attr('opacity', 0)
        .call(s => s.transition().duration(t).attr('opacity', 0.92)),
      u => u, x => x.transition().duration(t).attr('opacity', 0).remove());
    const regs = data.regionSets[snap.regions];
    gReg.selectAll('path').data(regs, d => d.name + JSON.stringify(d.geometry.coordinates[0][0][0])).join('path')
      .attr('class', 'zhou-border').attr('d', d => path(d.geometry));
    const labels = [
      ...regs.filter(r => r.anchor).map(r => ({ k: 'r' + r.name, cls: 'zhou-label', text: r.name, at: r.anchor })),
      ...snap.polities.filter(p => p.anchor && p.area > 6).map(p => ({ k: 'p' + p.name, cls: 'polity-label', text: p.name, at: p.anchor })),
    ];
    gLab.selectAll('text').data(labels, d => d.k).join('text').attr('class', d => d.cls)
      .attr('transform', d => `translate(${projection(d.at)})`).text(d => d.text);
    // 州名与势力名重叠时让位给势力名
    const boxes = gLab.selectAll('.polity-label').nodes().map(n => n.getBBox && n.getBoundingClientRect());
    gLab.selectAll('.zhou-label').attr('display', null).attr('display', function () {
      const a = this.getBoundingClientRect();
      return boxes.some(b => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) ? 'none' : null;
    });
  }
  gPol.on('mousemove', e => {
    const d = d3.select(e.target).datum();
    if (!d || d.f === undefined) return;
    const pct = (d.area / total(current) * 100).toFixed(1);
    tip.style('opacity', 1).style('left', `${e.clientX + 16}px`).style('top', `${e.clientY - 10}px`)
      .html(`<div class="tt-title" style="color:${color(d.f)}">${d.name}</div>
        <div>约 ${d.area} 万 km²，占当时群雄总面积 ${pct}%</div>
        <div style="opacity:.75">地图集时段：${snapOf(current).from}–${snapOf(current).to} 年</div>`);
  }).on('mouseleave', () => tip.style('opacity', 0));

  function update(ch, animate = true) {
    current = ch;
    const snap = snapOf(ch), ph = phaseOf(ch);
    if (snap !== shownSnap) { drawSnapshot(snap, animate && shownSnap !== null); shownSnap = snap; }
    d3.select('#terr-ch').text(ch);
    d3.select('#terr-title').text(`第 ${ch} 回 · ${titleOf(ch)}`);
    d3.select('#terr-event').html(`<div><span>地图时段</span>${snap.caption}</div>
      <div class="terr-why"><span>对应章回</span>${ph.why}</div>`);
    cursor.attr('x1', sx(ch)).attr('x2', sx(ch));
    const T = total(ch);
    const active = keys.map(k => ({ k, a: rows[ch - 1][k] })).filter(d => d.a > 0).sort((a, b) => b.a - a.a);
    d3.select('#terr-legend').selectAll('li').data(active, d => d.k).join('li')
      .html(d => `<i style="background:${color(d.k)}"></i><span>${C[d.k][0]}</span>
        <small>${d.a.toFixed(1)} 万km² · ${Math.round(d.a / T * 100)}%</small>`);
  }

  const slider = d3.select('#terr-slider').on('input', function () { stop(); update(+this.value); });
  const go = ch => { slider.property('value', ch); update(ch); };
  strip.on('click', e => { stop(); go(Math.round(Math.max(1, Math.min(120, sx.invert(d3.pointer(e)[0]))))); });
  let timer = null;
  const btn = d3.select('#terr-play');
  function stop() { if (timer) { timer.stop(); timer = null; btn.text('▶ 按章回播放'); } }
  btn.on('click', () => {
    if (timer) return stop();
    let ch = current >= 120 ? 1 : current;
    btn.text('■ 暂停');
    timer = d3.interval(() => { go(ch); if (++ch > 120) stop(); }, 300);
  });
  update(1, false);

  // ---- 结论：由数据计算 ----
  const nF = r => keys.filter(k => r[k] > 0).length;
  const most = d3.greatest(rows, nF);
  const jumps = rows.slice(1).map((r, i) => ({ ch: r.ch, d: r.魏 - rows[i].魏 })).filter(j => j.ch < 118);
  const jump = d3.greatest(jumps, j => j.d);
  const shuPeak = d3.greatest(rows, r => r.蜀);
  const wuOverWei = rows.filter(r => r.吴 > r.魏 && r.魏 > 0);
  const tri = rows.filter(r => keys.every(k => !r[k] || ['魏', '蜀', '吴', '公孙氏'].includes(k)) && r.魏 && r.蜀 && r.吴);
  const findings = [
    `<b>群雄最多：</b>第 ${most.ch} 回前后地图上同时有 ${nF(most)} 方势力；到第 ${tri[0].ch} 回只剩曹、刘、孙三家（及辽东公孙氏）。`,
    `<b>曹操最大一次扩张：</b>灭蜀之前，曹操一方面积增长最多的是第 ${jump.ch} 回（${phaseOf(jump.ch).why}），一次增加 ${jump.d.toFixed(1)} 万 km²。`,
    `<b>蜀汉最盛：</b>第 ${shuPeak.ch} 回刘备"跨有荆益"，约 ${shuPeak.蜀.toFixed(1)} 万 km²；关羽失荆州后降到 ${rows[79].蜀.toFixed(1)} 万 km²。`,
    `<b>面积不等于国力：</b>从第 ${wuOverWei[0].ch} 回起有 ${wuOverWei.length} 回孙吴面积大于曹魏，但吴地多为人口稀少的岭南、交州。`,
  ];
  d3.select('#territory-findings').selectAll('div').data(findings).join('div').attr('class', 'finding').html(d => d);
})();
