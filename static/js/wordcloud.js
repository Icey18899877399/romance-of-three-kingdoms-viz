// 布局六：词云（d3-cloud），120 回回目里的高频词
(async function () {
  const data = await d3.json('data/title_words.json');
  const W = 960, H = 520, TOP = 150;
  const words = data.words.slice(0, TOP);
  const size = d3.scaleSqrt().domain(d3.extent(words, d => d.count)).range([14, 76]);
  const otherColor = d3.scaleOrdinal(['#8a3b2e', '#5b4a3a', '#7a6a53', '#a0522d', '#4f5d4a']);
  const colorOf = d => d.type === 'person' ? data.factions[d.faction] : otherColor(d.text);

  const svg = d3.select('#wordcloud-chart').append('svg').attr('viewBox', `0 0 ${W} ${H}`);
  const g = svg.append('g').attr('transform', `translate(${W / 2},${H / 2})`);
  const list = d3.select('#wordcloud-titles');

  // 固定随机种子，每次刷新排版一致
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  d3.layout.cloud().size([W, H]).words(words.map(d => ({ ...d, size: size(d.count) })))
    .padding(3).random(random)
    .rotate(d => (d.count >= 3 ? 0 : (random() < 0.25 ? 90 : 0)))
    .font('"Noto Serif SC", "Songti SC", "SimSun", serif').fontWeight(d => d.count >= 4 ? 700 : 400)
    .fontSize(d => d.size)
    .on('end', draw).start();

  function draw(placed) {
    const text = g.selectAll('text').data(placed).join('text')
      .attr('class', 'cloud-word').attr('text-anchor', 'middle')
      .attr('transform', d => `translate(${d.x},${d.y}) rotate(${d.rotate})`)
      .style('font-family', d => d.font).style('font-weight', d => d.weight)
      .style('font-size', d => `${d.size}px`).attr('fill', colorOf)
      .text(d => d.text);

    const tip = d3.select('#tooltip');
    text.on('mousemove', (e, d) => {
      tip.style('opacity', 1).style('left', `${e.clientX + 16}px`).style('top', `${e.clientY - 10}px`)
        .html(`<div class="tt-title">${d.text}</div><div>在 ${d.chapters.length} 回的回目中出现 ${d.count} 次</div>
          <div>${d.type === 'person' ? '人物 · ' + d.faction : '事件 / 动作词'} · 点击查看回目</div>`);
    }).on('mouseleave', () => tip.style('opacity', 0))
      .on('click', (e, d) => select(d));

    function select(d) {
      text.classed('dim', w => w !== d);
      const re = new RegExp(`(${[d.text, ...(d.aliases || [])].join('|')})`, 'g');
      list.html(`<div class="cloud-head">含“${d.text}”的回目（${d.chapters.length} 回）<button id="cloud-reset">显示全部</button></div>`)
        .append('ol').selectAll('li').data(data.titles.filter(t => d.chapters.includes(t.chapter))).join('li')
        .html(t => `<span class="cloud-no">第 ${t.chapter} 回</span>${t.title.replace(re, '<mark>$1</mark>')}`);
      d3.select('#cloud-reset').on('click', reset);
    }
    function reset() {
      text.classed('dim', false);
      list.html('<div class="cloud-head">点击词语，查看它出现在哪些回目里</div>');
    }
    reset();
    if (placed.length < words.length) console.warn('词云未放下的词：', words.length - placed.length);
  }

  // ---- 结论：由数据计算 ----
  const all = data.words;
  const persons = all.filter(d => d.type === 'person');
  const top = all[0];
  const zhuge = all.find(d => d.text === '诸葛亮');
  // 诸葛亮第 104 回病逝，统计从首次进入回目到病逝这一段的密度
  const firstZhuge = zhuge.chapters[0];
  const alive = zhuge.chapters.filter(c => c <= 104).length;
  const actions = all.filter(d => d.type === 'word' && d.text.length === 1).slice(0, 5);
  const FNAME = { 魏: '曹魏', 蜀: '蜀汉', 吴: '东吴', 群: '群雄' };
  const WAR = ['战', '破', '斩', '杀', '擒', '取', '败', '伐', '征', '兵', '围', '袭', '鏖'];
  const warTitles = data.titles.filter(t => WAR.some(c => t.title.includes(c))).length;
  const byFaction = d3.rollups(persons, v => d3.sum(v, d => d.count), d => d.faction).sort((a, b) => b[1] - a[1]);
  const findings = [
    `<b>回目里的头号主角是诸葛亮：</b>120 回回目共切出 ${data.total_tokens} 个词，“${top.text}”出现 ${top.count} 次，比第二名${all[1].text}（${all[1].count} 次）还多。他从第 ${firstZhuge} 回首次进入回目，到第 104 回病逝，这 ${105 - firstZhuge} 回中有 ${alive} 回的回目提到他。`,
    `<b>回目按阵营看，蜀汉最多：</b>回目里出现的人物名，按阵营合计：${byFaction.map(([f, n]) => `${FNAME[f] || f} ${n} 次`).join('、')}。蜀汉占比最高，和全书“尊刘抑曹”的立场一致。`,
    `<b>回目以战事为主：</b>最常见的单字词是 ${actions.map(d => `“${d.text}”${d.count} 次`).join('、')}。回目里含“${WAR.join('、')}”等战事用字的有 ${warTitles} 回，占 120 回的 ${Math.round(warTitles / 1.2)}%。`,
  ];
  d3.select('#wordcloud-findings').selectAll('div').data(findings).join('div').attr('class', 'finding').html(d => d);
})();
