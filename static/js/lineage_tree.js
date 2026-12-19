// 布局五：径向层次树（d3.tree + 极坐标）
// 内圈是魏蜀吴君臣谱系主线；最外圈是谱系之外的全书其余人物，按「阵营 → 身份」归组
(async function () {
  const data = await d3.json('data/lineage.json');
  const { relations, factions } = data;
  const chart = d3.select('#lineage-chart');
  const tip = d3.select('#tooltip');
  const point = (x, y) => [y * Math.cos(x - Math.PI / 2), y * Math.sin(x - Math.PI / 2)];

  // 只看谱系主线时剪掉分组节点
  const lineageOnly = t => ({ ...t, children: t.children.map(f => ({ ...f, children: f.children.filter(c => !c.group) })).filter(f => f.children.length) });

  function render(full) {
    chart.selectAll('svg').remove();
    // 全部人物：画布放大一倍，外圈约 380 个名字；可滚轮缩放、拖拽平移
    const W = full ? 2000 : 1000, R = full ? W / 2 - 110 : W / 2 - 90;
    const fs = full ? { label: 15, extra: 11, faction: 26 } : { label: 12, extra: 12, faction: 15 };
    const svg = chart.append('svg').attr('viewBox', `${-W / 2} ${-W / 2} ${W} ${W}`).classed('full', full);
    const g = svg.append('g');
    svg.call(d3.zoom().scaleExtent([1, 8]).on('zoom', e => g.attr('transform', e.transform)));

    const root = d3.hierarchy(full ? data.tree : lineageOnly(data.tree));
    const isExtra = d => d.data.extra || d.data.group;
    // 谱系人物名字更大，间距给宽一些；外圈人物紧密排列
    d3.tree().size([2 * Math.PI, R]).separation((a, b) => {
      const k = !full || (isExtra(a) && isExtra(b)) ? 1 : 2.2;
      return (a.parent === b.parent ? 1 : 1.6) * k;
    })(root);
    const ringR = full ? [0, 0.1, 0.24, 0.62, 0.75, 0.88, 1] : [0, 0.12, 0.28, 0.55, 0.7, 0.85, 1];
    root.each(d => (d.y = d.data.extra ? R : R * ringR[d.depth]));
    const colorOf = d => d.depth === 0 ? '#2b2620' : factions[d.data.faction || d.ancestors().find(a => a.depth === 1).data.faction];
    const size = d3.scaleSqrt().domain([0, d3.max(root.descendants(), d => d.data.mentions || 0)]).range([2.5, full ? 16 : 12]);
    const radius = d => d.depth <= 1 ? (d.depth ? (full ? 11 : 7) : 5) : d.data.group ? 4 : d.data.extra ? Math.min(size(d.data.mentions), 6) : size(d.data.mentions);

    // 同心圆刻度：谱系第几代
    g.append('g').selectAll('circle').data(d3.range(2, root.height + 1)).join('circle')
      .attr('r', d => R * ringR[d]).attr('fill', 'none').attr('stroke', '#e3dccd').attr('stroke-dasharray', '2 4');

    const link = g.append('g').attr('fill', 'none').selectAll('path').data(root.links()).join('path')
      .attr('d', d3.linkRadial().angle(d => d.x).radius(d => d.y))
      .attr('stroke', d => d.target.depth === 1 ? '#c9bea9' : colorOf(d.target))
      .attr('stroke-width', d => isExtra(d.target) ? 0.6 : 1.4)
      .attr('stroke-opacity', d => isExtra(d.target) ? 0.3 : 0.55)
      .attr('stroke-dasharray', d => (relations[d.target.data.rel] || {}).dash);

    // 节点：大小 = 全书提及次数；君主实心，其他空心
    const node = g.append('g').selectAll('g').data(root.descendants()).join('g')
      .attr('class', 'tree-node').attr('transform', d => `translate(${point(d.x, d.y)})`);
    node.append('circle').attr('r', radius)
      .attr('fill', d => d.data.role === '君主' || d.depth <= 1 || d.data.group ? colorOf(d) : '#fbf8f1')
      .attr('stroke', colorOf).attr('stroke-width', d => d.data.extra ? 1 : 1.6);

    node.filter(d => d.depth > 0).append('text')
      .attr('class', d => d.depth === 1 ? 'tree-faction' : d.data.group ? 'tree-group' : 'tree-label')
      .style('font-size', d => `${d.depth === 1 ? fs.faction : d.data.extra ? fs.extra : d.data.group ? fs.label - 2 : fs.label}px`)
      .attr('dy', '0.32em')
      .attr('transform', d => {
        const deg = d.x * 180 / Math.PI - 90, flip = d.x >= Math.PI;
        return `rotate(${deg}) translate(${radius(d) + 4},0) rotate(${flip ? 180 : 0})`;
      })
      // 左半圈的文字转 180° 再右对齐，保证不倒着读
      .attr('text-anchor', d => (d.x < Math.PI) ? 'start' : 'end')
      .text(d => d.data.group ? `${d.data.name} ${d.children.length}` : d.data.name);

    // 悬停：高亮从根到该人物的整条路径
    node.filter(d => d.depth > 1)
      .on('mousemove', (e, d) => {
        const path = new Set(d.ancestors());
        node.classed('dim', n => !path.has(n) && n.parent !== d);
        link.classed('dim', l => !(path.has(l.target) || l.source === d));
        const fname = d.ancestors().find(a => a.depth === 1).data.name;
        let html;
        if (d.data.group) html = `<div class="tt-title">${fname} · ${d.data.name}</div><div>谱系之外 ${d.children.length} 人，合计提及 ${d3.sum(d.children, c => c.data.mentions)} 次</div>`;
        else if (d.data.extra) html = `<div class="tt-title">${d.data.name}</div><div>${fname} · ${d.data.role}</div><div>全书提及 ${d.data.mentions} 次</div>`;
        else {
          const chain = d.ancestors().reverse().slice(2).map(a => a.data.name).join(' → ');
          const rel = d.data.rel ? `与${d.parent.data.name}：${relations[d.data.rel].label}` : '一方之主';
          html = `<div class="tt-title">${d.data.name}</div><div>${d.data.title}</div>
            <div>${rel} · 第 ${d.depth - 1} 层</div><div>全书提及 ${d.data.mentions} 次</div>
            <div style="margin-top:4px;opacity:.8">${chain}</div>`;
        }
        tip.style('opacity', 1).style('left', `${e.clientX + 16}px`).style('top', `${e.clientY - 10}px`).html(html);
      })
      .on('mouseleave', () => { node.classed('dim', false); link.classed('dim', false); tip.style('opacity', 0); });
    return root;
  }

  // 工具条：切换全部人物 / 只看谱系
  const total = d3.hierarchy(data.tree).descendants().filter(d => d.data.role).length;
  const bar = chart.insert('div', ':first-child').attr('class', 'lineage-tools');
  const modes = [[true, `全书人物（${total} 人）`], [false, '只看君臣谱系']];
  const btn = bar.selectAll('button').data(modes).join('button').text(d => d[1])
    .on('click', (e, d) => { btn.classed('on', b => b === d); render(d[0]); });
  bar.append('span').attr('class', 'hint').text('滚轮缩放、拖拽平移查看外圈人名；悬停看详情');
  btn.classed('on', d => d[0]);
  const root = render(true);

  // 图例：关系线型 + 节点含义
  const lg = d3.select('#lineage-legend');
  lg.selectAll('span.rel').data(Object.entries(relations)).join('span').attr('class', 'rel')
    .html(([k, v]) => `<svg width="34" height="10"><line x1="0" y1="5" x2="34" y2="5" stroke="#6b6157" stroke-width="1.6" ${v.dash ? `stroke-dasharray="${v.dash}"` : ''}/></svg>${v.label}`);
  lg.append('span').attr('class', 'rel').html('<svg width="14" height="14"><circle cx="7" cy="7" r="5" fill="#6b6157"/></svg>君主（实心）');
  lg.append('span').attr('class', 'rel').html('<svg width="14" height="14"><circle cx="7" cy="7" r="5" fill="none" stroke="#6b6157" stroke-width="1.5"/></svg>宗室、臣子 · 圆越大提及越多');
  lg.append('span').attr('class', 'rel').html('<svg width="34" height="10"><line x1="0" y1="5" x2="34" y2="5" stroke="#6b6157" stroke-width="0.8" opacity=".5"/></svg>最外圈：谱系之外的人物，按身份归组');

  // ---- 结论：由数据计算 ----
  const all = root.descendants().filter(d => d.data.role);
  const people = all.filter(d => !d.data.extra);
  const byFaction = f => people.filter(d => d.data.faction === f);
  const deepest = f => d3.max(byFaction(f), d => d.depth - 1);
  const rulers = f => byFaction(f).filter(d => d.data.role === '君主');
  const heirsShare = f => {
    const founders = byFaction(f).filter(d => d.depth === 2);
    // 只算创业者的直系后代：从该人物往上到创业者，每一步都是父子或收养
    const isHeir = d => d.depth > 2 && d.ancestors().filter(a => a.depth > 2).every(a => a.data.rel === '血缘' || a.data.rel === '收养');
    const heirs = byFaction(f).filter(isHeir);
    return [d3.sum(founders, d => d.data.mentions), d3.sum(heirs, d => d.data.mentions)];
  };
  const [weiF, weiH] = heirsShare('魏'), [shuF, shuH] = heirsShare('蜀');
  const sima = people.filter(d => d.data.name.startsWith('司马'));
  const share = d3.sum(people, d => d.data.mentions) / d3.sum(all, d => d.data.mentions);
  const qun = all.filter(d => d.data.faction === '群').length;
  const findings = [
    `<b>少数人撑起全书：</b>树上共 ${all.length} 人，谱系主线只有 ${people.length} 人，却占全部提及次数的 ${Math.round(share * 100)}%；群雄 ${qun} 人，是人数最多的一组，但大多只在几回中出场。`,
    `<b>魏国权力外移：</b>曹魏一支最深延伸 ${deepest('魏')} 层，共 ${rulers('魏').length} 位曹氏君主；但司马懿一支挂在曹丕之下，传到司马炎受禅。司马氏 ${sima.length} 人被提及 ${d3.sum(sima, d => d.data.mentions)} 次，超过曹丕之后的曹氏君主总和（${d3.sum(rulers('魏').filter(d => d.depth > 3), d => d.data.mentions)} 次）。`,
    `<b>创业者远比继承者有名：</b>曹操被提及 ${weiF} 次，他的血亲后代合计 ${weiH} 次；刘备 ${shuF} 次，后代合计 ${shuH} 次，主要来自刘禅。`,
    `<b>蜀汉靠义与托孤延续：</b>蜀汉的结义和传承关系都在这一支，诸葛亮之下由姜维、蒋琬、费祎继承遗志；东吴以孙氏父子兄弟相承，${rulers('吴').length} 位君主中孙皓最后降晋。`,
  ];
  d3.select('#lineage-findings').selectAll('div').data(findings).join('div').attr('class', 'finding').html(d => d);
})();
