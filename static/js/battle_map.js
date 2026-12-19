// 布局二：战役地图（d3.geoMercator + d3.geoPath）
(async function () {
  const [china, data] = await Promise.all([d3.json('data/china.json'), d3.json('data/battles.json')]);
  const battles = data.battles.map((b, i) => ({ ...b, id: i, start: b.chapters[0] }))
    .sort((a, b) => a.start - b.start || a.id - b.id);
  const fc = data.factions;
  const factionName = { 魏: '曹魏', 蜀: '蜀汉', 吴: '东吴', 群: '群雄', 晋: '西晋' };

  const W = 820, H = 640;
  const svg = d3.select('#battle-map').append('svg').attr('viewBox', `0 0 ${W} ${H}`);

  // 只放大三国主要活动区域（经度 98°-123°，纬度 22°-41°），用一个矩形范围让投影自动适配
  // 用四个角点（MultiPoint）而不是多边形：d3 的球面多边形对顶点顺序敏感，逆时针会被当成“除此之外的全球”
  const focus = { type: 'MultiPoint', coordinates: [[98, 22], [123, 22], [123, 41], [98, 41]] };
  const projection = d3.geoMercator().fitExtent([[10, 10], [W - 10, H - 10]], focus);
  const path = d3.geoPath(projection);

  svg.append('clipPath').attr('id', 'map-clip').append('rect').attr('width', W).attr('height', H);
  const root = svg.append('g').attr('clip-path', 'url(#map-clip)');
  root.append('rect').attr('width', W).attr('height', H).attr('fill', '#e9e2d3');

  // 省界底图
  root.append('g').selectAll('path').data(china.features).join('path')
    .attr('d', path).attr('fill', '#f7f2e7').attr('stroke', '#c9bea9').attr('stroke-width', 0.7);
  root.append('g').selectAll('text').data(china.features.filter(f => f.properties.centroid)).join('text')
    .attr('class', 'province-label')
    .attr('transform', f => `translate(${projection(f.properties.centroid)})`)
    .text(f => f.properties.name.replace(/(省|市|壮族自治区|回族自治区|维吾尔自治区|自治区)$/, ''));

  // 按章回顺序把战役连起来，看战火如何转移
  const route = root.append('path').attr('class', 'battle-route')
    .attr('fill', 'none').attr('stroke', '#a3322a').attr('stroke-width', 1.2).attr('stroke-dasharray', '4 4');

  const r = d3.scaleSqrt().domain([0, d3.max(battles, b => b.chars)]).range([0, 24]);
  const xy = b => projection([b.lon, b.lat]);

  // 大气泡先画、小气泡后画，避免小战役被盖住
  const nodes = root.append('g').selectAll('g').data(battles.slice().sort((a, b) => b.chars - a.chars)).join('g')
    .attr('class', b => b.major ? 'battle major' : 'battle').attr('transform', b => `translate(${xy(b)})`);
  nodes.append('circle').attr('r', b => r(b.chars))
    .attr('fill', b => fc[b.winner]).attr('fill-opacity', b => b.major ? 0.5 : 0.35)
    .attr('stroke', b => fc[b.winner]).attr('stroke-width', 1.5);
  nodes.append('circle').attr('r', 2).attr('fill', '#2b2620');
  // 只给 major 大战常驻标签，其余战役悬停查看；相邻战役挤在一起时，个别标签改放左侧或上方
  const labelPos = { 虎牢关之战: 'top', 宛城之战: 'left', 夷陵之战: 'left', 灭蜀之战: 'left' };
  nodes.filter(b => b.major).append('text').attr('class', 'battle-label')
    .each(function (b) {
      const pos = labelPos[b.name] || 'right', rr = r(b.chars);
      d3.select(this)
        .attr('x', pos === 'right' ? rr + 3 : pos === 'left' ? -rr - 3 : 0)
        .attr('y', pos === 'top' ? -rr - 4 : 4)
        .attr('text-anchor', pos === 'right' ? 'start' : pos === 'left' ? 'end' : 'middle');
    })
    .text(b => b.name.replace(/之战|对峙/, ''));

  // ---- 图例：颜色 = 书中胜方，大小 = 篇幅 ----
  const lg = svg.append('g').attr('transform', `translate(${W - 150}, ${H - 190})`);
  lg.append('rect').attr('x', -12).attr('y', -22).attr('width', 152).attr('height', 200).attr('fill', '#fbf8f1').attr('opacity', 0.9);
  lg.append('text').attr('class', 'map-legend-title').attr('y', -4).text('颜色：书中胜方');
  Object.keys(fc).forEach((k, i) => {
    const row = lg.append('g').attr('transform', `translate(0, ${14 + i * 18})`);
    row.append('circle').attr('r', 6).attr('cx', 6).attr('fill', fc[k]).attr('fill-opacity', 0.6).attr('stroke', fc[k]);
    row.append('text').attr('class', 'map-legend-text').attr('x', 18).attr('y', 4)
      .text(`${factionName[k]}（${battles.filter(b => b.winner === k).length} 场）`);
  });
  lg.append('text').attr('class', 'map-legend-title').attr('y', 120).text('大小：所跨章回字数');
  [5000, 25000].forEach((v, i) => {
    lg.append('circle').attr('cx', 20 + i * 60).attr('cy', 150).attr('r', r(v))
      .attr('fill', 'none').attr('stroke', '#6b6157');
    lg.append('text').attr('class', 'map-legend-text').attr('x', 20 + i * 60).attr('y', 150 + r(v) + 12)
      .attr('text-anchor', 'middle').text(`${v / 10000} 万字`);
  });

  // ---- 右侧战役列表 + 章回滑块 ----
  const side = d3.select('#battle-list');
  side.html(`<label class="slider-label">显示到第 <b id="ch-value">120</b> 回</label>
    <input type="range" id="ch-slider" min="1" max="120" value="120">
    <button id="ch-play" class="play-btn">▶ 按章回播放</button>
    <ol class="battle-items"></ol>`);
  const items = side.select('.battle-items').selectAll('li').data(battles).join('li')
    .html(b => `<i style="background:${fc[b.winner]}"></i><span>${b.name}</span><small>第${b.chapters[0]}${b.chapters[1] > b.chapters[0] ? '-' + b.chapters[1] : ''}回</small>`);

  const tip = d3.select('#tooltip');
  function showTip(event, b) {
    tip.style('opacity', 1).style('left', `${event.clientX + 16}px`).style('top', `${event.clientY - 10}px`)
      .html(`<div class="tt-title">${b.name}</div>
        <div>第 ${b.chapters[0]}–${b.chapters[1]} 回 · ${b.place}</div>
        <div>${b.sides}</div>
        <div>书中胜方：<b style="color:${fc[b.winner]}">${factionName[b.winner]}</b></div>
        <div>篇幅：${b.chars.toLocaleString()} 字</div>
        <div style="margin-top:4px;opacity:.8">${b.note}</div>`);
  }
  function highlight(id) {
    nodes.classed('dim', b => id !== null && b.id !== id);
    items.classed('active', b => b.id === id);
  }
  nodes.on('mousemove', (e, b) => { showTip(e, b); highlight(b.id); })
    .on('mouseleave', () => { tip.style('opacity', 0); highlight(null); });
  items.on('mouseenter', (e, b) => highlight(b.id)).on('mouseleave', () => highlight(null));

  function update(ch) {
    d3.select('#ch-value').text(ch);
    const shown = battles.filter(b => b.start <= ch);
    nodes.style('display', b => b.start <= ch ? null : 'none');
    items.classed('hidden', b => b.start > ch);
    // 70 场全部连线会乱成一团，路线只连大战
    const majors = shown.filter(b => b.major);
    route.attr('d', majors.length > 1 ? d3.line().curve(d3.curveCatmullRom.alpha(0.5))(majors.map(xy)) : null);
  }
  const slider = d3.select('#ch-slider').on('input', function () { update(+this.value); });
  let timer = null;
  d3.select('#ch-play').on('click', function () {
    if (timer) { timer.stop(); timer = null; this.textContent = '▶ 按章回播放'; return; }
    let ch = 1;
    this.textContent = '■ 停止';
    timer = d3.interval(() => {
      slider.property('value', ch); update(ch);
      if (++ch > 120) { timer.stop(); timer = null; d3.select('#ch-play').text('▶ 按章回播放'); }
    }, 80);
  });
  update(120);

  // ---- 结论：由数据计算 ----
  const biggest = d3.greatest(battles, b => b.chars);
  const count = k => battles.filter(b => b.winner === k).length;
  const avgLon = list => d3.mean(list, b => b.lon).toFixed(1);
  const early = battles.filter(b => b.start <= 50), late = battles.filter(b => b.start > 50);
  const perHalf = [battles.filter(b => b.start <= 60).length, battles.filter(b => b.start > 60).length];
  const findings = [
    `<b>战事不断：</b>全书共收录 ${battles.length} 场战役，前 60 回 ${perHalf[0]} 场，后 60 回 ${perHalf[1]} 场。平均每 ${(120 / battles.length).toFixed(1)} 回就有一场。`,
    `<b>篇幅最长：</b>${biggest.name}横跨第 ${biggest.chapters[0]}–${biggest.chapters[1]} 回，共 ${biggest.chars.toLocaleString()} 字，是书中写得最长的一场战役。`,
    `<b>胜负分布：</b>${battles.length} 场战役中，曹魏胜 ${count('魏')} 场，蜀汉胜 ${count('蜀')} 场，东吴胜 ${count('吴')} 场。蜀汉是书中主角，但大战胜绩不占多数。`,
    `<b>战场西移：</b>前 50 回的 ${early.length} 场战役平均位于东经 ${avgLon(early)}°，集中在中原；后 70 回的 ${late.length} 场平均东经 ${avgLon(late)}°，转向荆州、汉中和西南。`,
  ];
  d3.select('#map-findings').selectAll('div').data(findings).join('div').attr('class', 'finding').html(d => d);
})();
