// 布局三：阵营弦图（d3.chord + d3.ribbon + d3.arc）
(async function () {
  const data = await d3.json('data/faction_chord.json');
  const { order, names, factions } = data;
  const color = k => factions[k];

  const W = 760, H = 700, outer = 250, inner = outer - 22;
  const svg = d3.select('#chord-chart').append('svg').attr('viewBox', `${-W / 2} ${-H / 2} ${W} ${H}`);
  const chordGen = d3.chord().padAngle(0.04).sortSubgroups(d3.descending);
  const arc = d3.arc().innerRadius(inner).outerRadius(outer);
  const ribbon = d3.ribbon().radius(inner - 2);

  const gRibbons = svg.append('g').attr('fill-opacity', 0.72);
  const gGroups = svg.append('g');
  const center = svg.append('text').attr('class', 'chord-center').attr('text-anchor', 'middle');
  const tip = d3.select('#tooltip');

  // ---- 时期切换按钮 ----
  const tabs = d3.select('#chord-tabs').selectAll('button').data(data.periods).join('button')
    .attr('class', 'period-tab').text(p => p.label)
    .on('click', (e, p) => draw(p));

  function pairText(p, a, b) {
    const key = order.indexOf(a) < order.indexOf(b) ? `${a}|${b}` : `${b}|${a}`;
    return (p.top_pairs[key] || []).map(([pair, n]) => `${pair}（${n} 段）`).join('<br>');
  }

  function draw(p) {
    tabs.classed('active', d => d === p);
    const chords = chordGen(p.matrix);
    const t = svg.transition().duration(700);

    // 外圈：每个阵营一段弧，弧长 = 该阵营参与的段落总数（含内部）
    const groups = gGroups.selectAll('g.group').data(chords.groups, d => d.index).join(enter => {
      const g = enter.append('g').attr('class', 'group');
      g.append('path').attr('fill', d => color(order[d.index])).attr('stroke', '#fbf8f1');
      g.append('text').attr('class', 'chord-label').attr('dy', '0.35em');
      return g;
    });
    groups.select('path').transition(t).attrTween('d', function (d) {
      const i = d3.interpolate(this._old || d, d);
      this._old = d;
      return x => arc(i(x));
    });
    groups.select('text').transition(t)
      .attr('transform', d => {
        const a = (d.startAngle + d.endAngle) / 2;
        return `rotate(${a * 180 / Math.PI - 90}) translate(${outer + 14}) ${a > Math.PI ? 'rotate(180)' : ''}`;
      })
      .attr('text-anchor', d => (d.startAngle + d.endAngle) / 2 > Math.PI ? 'end' : 'start')
      .text(d => `${names[order[d.index]]} ${p.faction_paragraphs[order[d.index]]}`);

    // 弦：两个阵营之间的同段次数；自环弦表示阵营内部的戏份
    gRibbons.selectAll('path').data(chords, d => `${d.source.index}-${d.target.index}`).join(
      enter => enter.append('path')
        .attr('fill', d => color(order[d.source.value >= d.target.value ? d.source.index : d.target.index]))
        .attr('stroke', '#fbf8f1').attr('stroke-width', 0.5)
        .attr('d', ribbon).attr('opacity', 0)
        .call(s => s.transition(t).attr('opacity', 1)),
      update => update.call(s => s.transition(t).attrTween('d', function (d) {
        const i = d3.interpolate(this._old || d, d);
        this._old = d;
        return x => ribbon(i(x));
      })),
      exit => exit.remove()
    ).each(function (d) { this._old = d; });

    center.selectAll('tspan').data([p.label.split(' · ')[0], `${p.paragraphs.toLocaleString()} 段`]).join('tspan')
      .attr('x', 0).attr('dy', (d, i) => i ? '1.4em' : '-0.2em').text(d => d);

    // ---- 交互：悬停阵营只看它的弦；悬停弦显示具体数值 ----
    gGroups.selectAll('g.group')
      .on('mouseenter', (e, g) => gRibbons.selectAll('path').classed('dim', d => d.source.index !== g.index && d.target.index !== g.index))
      .on('mouseleave', () => gRibbons.selectAll('path').classed('dim', false));
    gRibbons.selectAll('path')
      .on('mousemove', (e, d) => {
        const a = order[d.source.index], b = order[d.target.index];
        const html = a === b
          ? `<div class="tt-title">${names[a]}内部</div><div>只出现${names[a]}人物的段落：${d.source.value} 段</div>`
          : `<div class="tt-title">${names[a]} × ${names[b]}</div><div>两方人物同段出现：${d.source.value} 段</div>
             <div style="margin-top:4px;opacity:.85">最常同段的人物：<br>${pairText(p, a, b)}</div>`;
        tip.style('opacity', 1).style('left', `${e.clientX + 16}px`).style('top', `${e.clientY - 10}px`).html(html);
      })
      .on('mouseleave', () => tip.style('opacity', 0));
  }

  draw(data.periods[0]);

  // ---- 结论：由数据计算 ----
  const [all, p1, p2, p3] = data.periods;
  const cross = (p, a, b) => p.matrix[order.indexOf(a)][order.indexOf(b)];
  const pairs = [];
  order.forEach((a, i) => order.slice(i + 1).forEach(b => pairs.push([a, b, cross(all, a, b)])));
  const [ta, tb, tn] = pairs.sort((x, y) => y[2] - x[2])[0];
  const top = all.top_pairs[`${ta}|${tb}`][0];
  const share = p => (p.faction_paragraphs['群'] / p.paragraphs * 100).toFixed(0);
  const findings = [
    `<b>最主要的对手：</b>全书${names[ta]}与${names[tb]}人物同段出现 ${tn} 段，是所有阵营组合里最多的；其中“${top[0]}”同段 ${top[1]} 段。`,
    `<b>孙刘联盟：</b>蜀吴同段从第 1–40 回的 ${cross(p1, '蜀', '吴')} 段升到第 41–80 回的 ${cross(p2, '蜀', '吴')} 段，赤壁前后的联合与争夺荆州都集中在这一时期；到第 81–120 回又降到 ${cross(p3, '蜀', '吴')} 段。`,
    `<b>群雄退场：</b>有群雄人物出现的段落占比从第 1–40 回的 ${share(p1)}% 降到第 81–120 回的 ${share(p3)}%，后期剩下的主要是南中孟获。`,
  ];
  d3.select('#chord-findings').selectAll('div').data(findings).join('div').attr('class', 'finding').html(d => d);
})();
