// 布局四：Sunburst 旭日图（d3.partition + d3.arc），点击扇区可放大该层
(async function () {
  const data = await d3.json('data/sunburst.json');
  const roleShade = { 君主: 0, 文臣: 0.35, 武将: 0.18, 其他: 0.5 };

  // 半径不等分：最外圈人物环最宽，留出竖排人名的空间；整体不超出 R，避免压到标题
  const W = 680, R = W / 2, FS = 12;
  // 放大后可见层数变少，各环重新分配半径，人物环始终在最外圈且最宽
  const RANGES = [
    [0, 0.24, 0.42, 0.58, 0.985],
    [0, 0.24, 0.46, 0.985, 0.985],
    [0, 0.24, 0.985, 0.985, 0.985],
  ].map(a => a.map(k => k * R));
  const rad = d3.scaleLinear().domain([0, 1, 2, 3, 4]).range(RANGES[0]).clamp(true);
  const ring = rad(1);
  const root = d3.hierarchy(data.tree).sum(d => d.value || 0)
    .sort((a, b) => b.value - a.value);
  d3.partition().size([2 * Math.PI, root.height + 1])(root);
  root.each(d => (d.current = d));
  const total = root.value;

  // 颜色：阵营定色相，身份决定深浅，人物在身份色上略作区分
  function color(d) {
    if (d.depth === 0) return '#fbf8f1';
    const f = d.ancestors().find(a => a.depth === 1);
    const base = d3.hsl(data.factions[f.data.key]);
    if (d.depth === 1) return base.formatHex();
    const role = d.depth === 2 ? d : d.parent;
    const c = d3.interpolateRgb(base, '#fbf8f1')(roleShade[role.data.name]);
    return d.depth === 2 ? c : d3.interpolateRgb(c, '#fbf8f1')(0.12 + 0.18 * (d.parent.children.indexOf(d) % 3) / 2);
  }

  const arc = d3.arc()
    .startAngle(d => d.x0).endAngle(d => d.x1)
    .padAngle(d => Math.min((d.x1 - d.x0) / 2, 0.003)).padRadius(R * 0.6)
    .innerRadius(d => rad(d.y0)).outerRadius(d => Math.max(rad(d.y0), rad(d.y1) - 1.5));

  const svg = d3.select('#sunburst-chart').append('svg').attr('viewBox', `${-R} ${-R} ${W} ${W}`);
  const visible = d => d.y1 <= 4 && d.y0 >= 1 && d.x1 > d.x0;
  // 标签沿半径方向排：字长须小于环宽，扇区在内径处的弧长须大于字高，保证文字完全落在自己的扇区里
  // 文字框高约 1.4 倍字号，再留 4px 间隙
  const labelVisible = (node, b, sc = rad) => {
    if (!(b.y1 <= 4 && b.y0 >= 1)) return false;
    const thick = sc(b.y1) - sc(b.y0) - 8;
    const span = 2 * Math.sin(Math.min(b.x1 - b.x0, Math.PI) / 2) * sc(b.y0);
    return node.data.name.length * FS <= thick && span >= FS * 1.4 + 4;
  };
  const labelTransform = d => {
    const x = (d.x0 + d.x1) / 2 * 180 / Math.PI, y = (rad(d.y0) + rad(d.y1)) / 2;
    return `rotate(${x - 90}) translate(${y},0) rotate(${x < 180 ? 0 : 180})`;
  };

  const path = svg.append('g').selectAll('path').data(root.descendants().slice(1)).join('path')
    .attr('fill', color).attr('fill-opacity', d => visible(d.current) ? 1 : 0)
    .attr('pointer-events', d => visible(d.current) ? 'auto' : 'none')
    .attr('d', d => arc(d.current))
    .style('cursor', d => d.children ? 'pointer' : 'default');

  const label = svg.append('g').attr('class', 'sun-label').attr('pointer-events', 'none').attr('text-anchor', 'middle')
    .selectAll('text').data(root.descendants().slice(1)).join('text')
    .attr('dy', '0.35em').attr('fill-opacity', d => +labelVisible(d, d.current))
    .attr('transform', d => labelTransform(d.current))
    .attr('fill', d => d.depth === 1 ? '#fff' : '#2b2620')
    .text(d => d.data.name);

  // 中心圆：显示当前层级，点击返回上一层
  const centerG = svg.append('g').style('cursor', 'pointer');
  centerG.append('circle').attr('r', ring).attr('fill', '#fbf8f1');
  const centerText = centerG.append('text').attr('class', 'sun-center').attr('text-anchor', 'middle');
  function setCenter(p) {
    const lines = p.depth === 0
      ? [`${data.people} 位人物`, `共 ${total.toLocaleString()} 次`, '点击扇区放大']
      : [p.ancestors().reverse().slice(1).map(a => a.data.name).join(' · '),
         `${p.value.toLocaleString()} 次 · ${(p.value / total * 100).toFixed(1)}%`, '点击中心返回'];
    centerText.selectAll('tspan').data(lines).join('tspan')
      .attr('x', 0).attr('dy', (d, i) => i ? '1.5em' : '-0.9em')
      .attr('class', (d, i) => i === 2 ? 'sun-hint' : null).text(d => d);
  }
  setCenter(root);
  let focus = root;

  function zoom(event, p) {
    if (!p.children && p !== root) return;
    focus = p;
    root.each(d => (d.target = {
      x0: Math.max(0, Math.min(1, (d.x0 - p.x0) / (p.x1 - p.x0))) * 2 * Math.PI,
      x1: Math.max(0, Math.min(1, (d.x1 - p.x0) / (p.x1 - p.x0))) * 2 * Math.PI,
      y0: Math.max(0, d.y0 - p.depth),
      y1: Math.max(0, d.y1 - p.depth),
    }));
    const t = svg.transition().duration(750);
    const toRange = RANGES[Math.min(p.depth, 2)], rangeI = d3.interpolate(rad.range(), toRange);
    const target = rad.copy().range(toRange);
    svg.transition(t).tween('radius', () => x => rad.range(rangeI(x)));
    path.transition(t)
      .tween('data', d => { const i = d3.interpolate(d.current, d.target); return x => (d.current = i(x)); })
      .filter(function (d) { return +this.getAttribute('fill-opacity') || visible(d.target); })
      .attr('fill-opacity', d => visible(d.target) ? 1 : 0)
      .attr('pointer-events', d => visible(d.target) ? 'auto' : 'none')
      .attrTween('d', d => () => arc(d.current));
    label.filter(function (d) { return +this.getAttribute('fill-opacity') || labelVisible(d, d.target, target); })
      .transition(t).attr('fill-opacity', d => +labelVisible(d, d.target, target))
      .attrTween('transform', d => () => labelTransform(d.current));
    setCenter(p);
    renderRoster(p);
  }

  // 人物名录：扇区太窄放不下名字的人物在这里按身份列出，随放大层级同步，保证每个人都能看到
  const roster = d3.select('#sunburst-roster');
  function renderRoster(p) {
    const roleNodes = p.depth === 2 ? [p] : p.depth === 3 ? [p.parent] : p.descendants().filter(d => d.depth === 2);
    const title = p.depth === 0 ? '全部人物' : p.ancestors().reverse().slice(1).map(a => a.data.name).join(' · ');
    roster.html('').append('div').attr('class', 'roster-title')
      .text(`${title} · ${d3.sum(roleNodes, r => r.children.length)} 人（按提及次数排序，悬停名字可在图中定位）`);
    const groups = roster.append('div').attr('class', 'roster-groups').selectAll('div').data(roleNodes).join('div').attr('class', 'roster-group');
    groups.append('div').attr('class', 'roster-head')
      .html(r => `<i style="background:${color(r)}"></i>${r.parent.data.name} · ${r.data.name} <span>${r.children.length} 人</span>`);
    groups.append('div').attr('class', 'roster-names').selectAll('span').data(r => r.children).join('span')
      .attr('class', 'roster-name').html(d => `${d.data.name}<small>${d.value}</small>`)
      .on('mouseenter', (e, d) => path.attr('stroke', x => x === d ? '#2b2620' : null).attr('stroke-width', x => x === d ? 2 : null))
      .on('mouseleave', () => path.attr('stroke', null));
  }
  renderRoster(root);
  path.on('click', zoom);
  centerG.on('click', e => zoom(e, focus.parent || root));

  // 悬停提示：路径、次数、占上一级和全书的比例
  const tip = d3.select('#tooltip');
  path.on('mousemove', (e, d) => {
    const crumbs = d.ancestors().reverse().slice(1).map(a => a.data.name).join(' › ');
    tip.style('opacity', 1).style('left', `${e.clientX + 16}px`).style('top', `${e.clientY - 10}px`)
      .html(`<div class="tt-title">${crumbs}</div>
        <div>全书提及 ${d.value.toLocaleString()} 次</div>
        <div>占${d.parent.data.name === '三国' ? '全部' : d.parent.data.name} ${(d.value / d.parent.value * 100).toFixed(1)}% · 占全书 ${(d.value / total * 100).toFixed(1)}%</div>`);
  }).on('mouseleave', () => tip.style('opacity', 0));

  // ---- 结论：由数据计算 ----
  const factions = root.children;
  const pct = (a, b) => (a / b * 100).toFixed(0);
  const shu = factions.find(f => f.data.name === '蜀汉');
  const top2 = root.leaves().sort((a, b) => b.value - a.value).slice(0, 2);
  const roleOf = (f, r) => (f.children.find(c => c.data.name === r) || { value: 0 }).value;
  const wuWu = factions.find(f => f.data.name === '东吴');
  const qun = factions.find(f => f.data.name === '群雄');
  const n = data.people, heads = f => f.leaves().length;
  const byHeads = factions.slice().sort((a, b) => heads(b) - heads(a))[0];
  const findings = [
    `<b>蜀汉为主角：</b>蜀汉 ${heads(shu)} 人只占 ${n} 人的 ${pct(heads(shu), n)}%，提及次数却占 ${pct(shu.value, total)}%；仅${top2.map(d => `${d.data.name}（${d.value.toLocaleString()}）`).join('和')}两人就占全部提及的 ${pct(top2[0].value + top2[1].value, total)}%。`,
    `<b>东吴重武：</b>东吴武将被提及 ${roleOf(wuWu, '武将').toLocaleString()} 次，是其文臣 ${roleOf(wuWu, '文臣')} 次的 ${(roleOf(wuWu, '武将') / roleOf(wuWu, '文臣')).toFixed(1)} 倍，周瑜、陆逊等都督都以统兵出场。`,
    `<b>群雄人多戏少：</b>${byHeads.data.name}人数最多（${heads(byHeads)} 人），其中君主（各路诸侯、南蛮洞主）占提及的 ${pct(roleOf(qun, '君主'), qun.value)}%；多数人只在一两场战事中露面便退场。`,
  ];
  d3.select('#sunburst-findings').selectAll('div').data(findings).join('div').attr('class', 'finding').html(d => d);
})();
