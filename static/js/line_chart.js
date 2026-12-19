// 布局一：主要人物出场次数折线图（每 10 回一组）
(async function () {
  const [rows, meta, all] = await Promise.all([
    d3.csv('data/appearance_by_decade.csv', d3.autoType),
    d3.json('data/appearance_meta.json'),
    d3.json('data/appearance_all.json'),
  ]);
  const people = meta.characters;               // 11 位主角：[{name, faction, total, ...}]
  const names = people.map(p => p.name);
  // 全部登场 2 回及以上的人物（按提及次数降序）；主角默认高亮，其余画成阵营色细线
  const everyone = all.people;
  const byName = new Map(everyone.map(p => [p.name, p]));
  const fColor = f => all.factions[f] || '#999';

  // 同一阵营用同一色系的不同深浅，读图时能先看出阵营
  const palette = {
    '刘备': '#2f6b3f', '诸葛亮': '#5c9a5a', '关羽': '#8a3b2e', '张飞': '#3a3a3a',
    '赵云': '#7fb3a0', '姜维': '#a3b86c',
    '曹操': '#2c4a7a', '司马懿': '#6c8ebf',
    '孙权': '#b5432f', '周瑜': '#e08a4e',
    '吕布': '#8c6d46',
  };
  const color = n => palette[n] || '#999';

  const W = 1100, H = 520;
  const M = { top: 40, right: 30, bottom: 56, left: 64 };
  const iw = W - M.left - M.right, ih = H - M.top - M.bottom;

  const svg = d3.select('#line-chart').append('svg').attr('viewBox', `0 0 ${W} ${H}`);
  const g = svg.append('g').attr('transform', `translate(${M.left},${M.top})`);

  // x 轴用章回号，每组画在组中点（如 1-10 回画在 5.5）；这样大事件可以按具体回数标注
  const mid = d => d.start + 4.5;
  const x = d3.scaleLinear().domain([1, 120]).range([0, iw]);
  const yMax = d3.max(rows, r => d3.max(names, n => r[n]));
  const y = d3.scaleLinear().domain([0, yMax * 1.08]).nice().range([ih, 0]);

  g.append('g').attr('class', 'grid')
    .call(d3.axisLeft(y).ticks(6).tickSize(-iw).tickFormat(''));

  // 大事件竖线
  const ev = g.append('g');
  meta.events.forEach((e, i) => {
    const ex = x(e.chapter);
    ev.append('line').attr('class', 'event-line').attr('x1', ex).attr('x2', ex).attr('y1', -8).attr('y2', ih);
    ev.append('text').attr('class', 'event-label').attr('x', ex).attr('y', i % 2 ? -12 : -26)
      .attr('text-anchor', e.chapter < 5 ? 'start' : e.chapter > 115 ? 'end' : 'middle')
      .text(`${e.label}·第${e.chapter}回`);
  });

  g.append('g').attr('class', 'axis').attr('transform', `translate(0,${ih})`)
    .call(d3.axisBottom(x).tickValues(rows.map(mid)).tickFormat((_, i) => rows[i].group));
  g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(6));
  g.append('text').attr('class', 'axis-title').attr('x', iw / 2).attr('y', ih + 44)
    .attr('text-anchor', 'middle').text('章回（每 10 回一组）');
  g.append('text').attr('class', 'axis-title').attr('transform', 'rotate(-90)')
    .attr('x', -ih / 2).attr('y', -46).attr('text-anchor', 'middle').text('提及次数');

  const line = d3.line().x(d => x(d.x)).y(d => y(d.y)).curve(d3.curveMonotoneX);
  const series = names.map(n => ({ name: n, values: rows.map(r => ({ x: mid(r), y: r[n], group: r.group })) }));

  // 其余人物：先画在底层，阵营色细线；悬停或在下方名录中点选后加粗显示
  const others = everyone.filter(p => !names.includes(p.name))
    .map(p => ({ ...p, values: p.decades.map((v, i) => ({ x: mid(rows[i]), y: v })) }));
  const picked = new Set();
  const tipOther = d => `<div class="tt-title">${d.name}</div><div>${all.faction_names[d.faction]} · ${d.role}</div>
    <div>全书提及 ${d.total} 次 · 登场 ${d.chapters} 回</div><div>第 ${d.first}–${d.last} 回</div>`;
  const otherPaths = g.append('g').attr('class', 'others').selectAll('path').data(others).join('path')
    .attr('fill', 'none').attr('stroke', d => fColor(d.faction)).attr('d', d => line(d.values));
  function styleOthers() {
    otherPaths.attr('stroke-width', d => picked.has(d.name) ? 2.2 : 0.8)
      .attr('stroke-opacity', d => picked.has(d.name) ? 1 : picked.size ? 0.06 : 0.22);
    otherPaths.filter(d => picked.has(d.name)).raise();
  }
  styleOthers();

  const lines = g.append('g').selectAll('g.series').data(series).join('g').attr('class', 'series');
  lines.append('path')
    .attr('fill', 'none').attr('stroke', d => color(d.name)).attr('stroke-width', 2.4)
    .attr('stroke-linejoin', 'round').attr('d', d => line(d.values))
    .each(function () {                      // 入场动画：线条从左往右画出来
      const len = this.getTotalLength();
      d3.select(this).attr('stroke-dasharray', `${len} ${len}`).attr('stroke-dashoffset', len)
        .transition().duration(1600).ease(d3.easeCubicOut).attr('stroke-dashoffset', 0)
        .on('end', function () { d3.select(this).attr('stroke-dasharray', null); });
    });
  lines.selectAll('circle').data(d => d.values.map(v => ({ ...v, name: d.name }))).join('circle')
    .attr('cx', d => x(d.x)).attr('cy', d => y(d.y)).attr('r', 3)
    .attr('fill', '#fff').attr('stroke', d => color(d.name)).attr('stroke-width', 1.6);

  // ---- 图例：点击切换显示，“全部显示”恢复 ----
  const visible = new Set(names);
  const legend = d3.select('#line-legend');
  const items = legend.selectAll('span.legend-item').data(people).join('span')
    .attr('class', 'legend-item')
    .html(p => `<i class="swatch" style="background:${color(p.name)}"></i>${p.name}<small style="color:#999">${p.faction}</small>`)
    .on('click', (_, p) => {
      visible.has(p.name) ? visible.delete(p.name) : visible.add(p.name);
      refresh();
    });
  legend.append('span').attr('class', 'legend-item legend-reset').text('全部显示')
    .on('click', () => { names.forEach(n => visible.add(n)); refresh(); });

  function refresh() {
    items.classed('off', p => !visible.has(p.name));
    lines.transition().duration(300).style('opacity', d => visible.has(d.name) ? 1 : 0.06);
  }

  // ---- 其余人物名录：按阵营分组，点击名字加粗显示该人物折线，可多选 ----
  const box = d3.select('#line-others');
  box.select('summary').text(`其余人物 ${others.length} 位（登场 2 回及以上，点击名字在图中显示折线）`);
  const tools = box.append('div').attr('class', 'others-tools');
  const pickedInfo = tools.append('span');
  tools.append('span').attr('class', 'legend-item legend-reset').text('清除选择')
    .on('click', () => { picked.clear(); updatePicked(); });
  const groups = box.append('div').attr('class', 'roster-groups').selectAll('div')
    .data(all.order.map(f => ({ f, list: others.filter(d => d.faction === f) })).filter(d => d.list.length))
    .join('div').attr('class', 'roster-group');
  groups.append('div').attr('class', 'roster-head')
    .html(d => `<i style="background:${fColor(d.f)}"></i>${all.faction_names[d.f]} <span>${d.list.length} 人</span>`);
  const chips = groups.append('div').attr('class', 'roster-names').selectAll('span').data(d => d.list).join('span')
    .attr('class', 'roster-name').attr('title', d => `${d.role} · 登场 ${d.chapters} 回 · 第 ${d.first}–${d.last} 回`)
    .html(d => `${d.name}<small>${d.total}</small>`)
    .on('click', (e, d) => { picked.has(d.name) ? picked.delete(d.name) : picked.add(d.name); updatePicked(); });
  function updatePicked() {
    chips.classed('picked', d => picked.has(d.name));
    pickedInfo.text(picked.size ? `已选 ${picked.size} 人：${[...picked].join('、')}` : '未选择');
    styleOthers();
  }
  updatePicked();

  // ---- 悬停：竖向参考线 + 提示框，列出该组所有可见人物的数值 ----
  const tip = d3.select('#tooltip');
  const guide = g.append('line').attr('y1', 0).attr('y2', ih)
    .attr('stroke', '#2b2620').attr('stroke-width', 1).style('opacity', 0);
  g.append('rect').attr('width', iw).attr('height', ih).attr('fill', 'transparent')
    .on('mousemove', (event) => {
      const [mx] = d3.pointer(event);
      const r = rows[d3.leastIndex(rows, r => Math.abs(x(mid(r)) - mx))];
      guide.attr('x1', x(mid(r))).attr('x2', x(mid(r))).style('opacity', 0.35);
      const gi = rows.indexOf(r);
      const list = names.filter(n => visible.has(n)).map(n => [n, r[n], color(n)])
        .concat(others.filter(d => picked.has(d.name)).map(d => [d.name, d.decades[gi], fColor(d.faction)]))
        .sort((a, b) => b[1] - a[1]);
      tip.style('opacity', 1)
        .style('left', `${event.clientX + 16}px`).style('top', `${event.clientY - 20}px`)
        .html(`<div class="tt-title">第 ${r.group} 回</div>` + list.map(([n, v, c]) =>
          `<div class="tt-row"><span><i class="tt-dot" style="background:${c}"></i>${n}</span><b>${v}</b></div>`).join(''));
    })
    .on('mouseleave', () => { tip.style('opacity', 0); guide.style('opacity', 0); });

  // ---- 结论：全部由数据计算得到，不写死数字 ----
  const byTotal = [...people].sort((a, b) => b.total - a.total);
  const p = Object.fromEntries(people.map(d => [d.name, d]));
  const sumIn = (n, from, to) => d3.sum(rows.filter(r => r.start >= from && r.start <= to), r => r[n]);
  const pct = (a, b) => Math.round(a / b * 100);
  const g91 = rows.find(r => r.start === 91);
  const findings = [
    `<b>出场最多：</b>${byTotal[0].name}（${byTotal[0].total} 次），其次是${byTotal[1].name}（${byTotal[1].total} 次）和${byTotal[2].name}（${byTotal[2].total} 次）。`,
    `<b>主角交接：</b>刘备的峰值在第 ${p['刘备'].peak_group} 回，诸葛亮的峰值在第 ${p['诸葛亮'].peak_group} 回。到第 91-100 回，刘备 ${g91['刘备']} 次，诸葛亮 ${g91['诸葛亮']} 次。`,
    `<b>昙花与接棒：</b>吕布 ${pct(sumIn('吕布', 1, 11), p['吕布'].total)}% 的提及集中在前 20 回；最后 20 回里姜维 ${sumIn('姜维', 101, 111)} 次、司马懿 ${sumIn('司马懿', 101, 111)} 次，接替了孔明之后的叙事。`,
  ];
  d3.select('#line-findings').selectAll('div').data(findings).join('div').attr('class', 'finding').html(d => d);
})();
