(function () {
  'use strict';

  const metrics = [
    { key: 'views', label: 'Просмотры', color: 'var(--s1, #2871d9)' },
    { key: 'clicks', label: 'Переходы', color: 'var(--s3, #139a83)' },
    { key: 'units', label: 'Единицы контента', color: 'var(--s2, #8656c9)' }
  ];
  const wholeFactory = '';
  const periods = new Set(['all', 'month', '30', '90']);
  const steps = new Set(['day', 'week', 'month']);
  const scales = new Set(['values', 'index']);
  const number = new Intl.NumberFormat('ru-RU');
  const shortNumber = new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 });
  const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const fullDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const monthDate = new Intl.DateTimeFormat('ru-RU', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const asDate = day => new Date(day + 'T00:00:00Z');
  const isDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const isCount = value => Number.isSafeInteger(value) && value >= 0;

  function valid(data) {
    if (!data || data.version !== 1 || !isDate(data.from) || !isDate(data.through) ||
        data.from > data.through || !Array.isArray(data.creators) || !data.creators.length ||
        !data.days || typeof data.days !== 'object') return false;
    const names = new Set(data.creators.map(creator => creator?.name));
    if (names.size !== data.creators.length || [...names].some(name => typeof name !== 'string' || !name)) return false;
    const dates = Object.keys(data.days).sort();
    const expectedDays = (asDate(data.through) - asDate(data.from)) / 86400000 + 1;
    return dates[0] === data.from && dates.at(-1) === data.through && dates.length === expectedDays &&
      dates.every(day => isDate(day) && isCount(data.days[day]?.unassigned) &&
        [...names].every(name => {
          const values = data.days[day].creators?.[name];
          return Array.isArray(values) && values.length === metrics.length &&
            values.every(value => value === null || isCount(value));
        }));
  }

  function totals(days, names) {
    const values = metrics.map(() => null);
    let unassigned = 0;
    for (const day of days) {
      unassigned += day.unassigned;
      for (const name of names) {
        day.creators[name].forEach((value, i) => {
          if (value !== null) values[i] = (values[i] ?? 0) + value;
        });
      }
    }
    return { values, unassigned };
  }

  function buildSeries(data, blogger, range, step, bucketDates) {
    const names = blogger ? [blogger] : data.creators.filter(creator => !creator.brand).map(creator => creator.name);
    const days = Object.keys(data.days).sort().filter(day => day >= range.from && day <= range.to);
    const buckets = bucketDates(range.from, range.to, step);
    let next = 0;
    return buckets.map(bucket => {
      const rows = [];
      while (next < days.length && days[next] <= bucket.to) {
        rows.push(data.days[days[next]]);
        next += 1;
      }
      return { ...bucket, ...totals(rows, names) };
    });
  }

  function toIndex(values) {
    const base = values.find(value => value > 0);
    return values.map(value => value === null || base === undefined ? null : value / base * 100);
  }

  function plotRange(data, period) {
    const to = data.through;
    let from = data.from;
    if (period === 'month') from = to.slice(0, 7) + '-01';
    if (period === '30' || period === '90') {
      const date = asDate(to);
      date.setUTCDate(date.getUTCDate() - Number(period) + 1);
      from = date.toISOString().slice(0, 10);
    }
    return { from: from < data.from ? data.from : from, to };
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { valid, buildSeries, plotRange, toIndex };
    return;
  }

  const root = document.getElementById('contentFactory');
  if (!root) return;

  const el = id => document.getElementById(id);
  const controls = el('cfControls');
  const chart = el('cfChart');
  const plot = el('cfPlot');
  const tooltip = el('cfTooltip');
  const status = el('cfStatus');
  const blogger = el('cfBlogger');
  const period = el('cfPeriod');
  const step = el('cfStep');
  const scale = el('cfScale');
  const checks = Array.from(root.querySelectorAll('[data-cf-metric]'));
  const storageKey = 'wowlife-content-factory';
  let data = null;
  let loading = false;
  let started = false;
  let points = [];
  let selection = [];
  let positions = [];

  function selectOptions(next) {
    const saved = blogger.value;
    blogger.replaceChildren(new Option('Все блогеры', wholeFactory));
    for (const creator of next.creators) blogger.add(new Option(creator.name, creator.name));
    blogger.value = next.creators.some(creator => creator.name === saved) ? saved : wholeFactory;
  }

  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '{}') || {};
      if (data.creators.some(creator => creator.name === saved.blogger)) blogger.value = saved.blogger;
      if (periods.has(saved.period)) period.value = saved.period;
      if (steps.has(saved.step)) step.value = saved.step;
      if (scales.has(saved.scale)) scale.value = saved.scale;
      if (Array.isArray(saved.metrics)) {
        for (const check of checks) check.checked = saved.metrics.includes(check.dataset.cfMetric);
      }
    } catch (ignored) {}
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        blogger: blogger.value, period: period.value, step: step.value, scale: scale.value,
        metrics: checks.filter(check => check.checked).map(check => check.dataset.cfMetric)
      }));
    } catch (ignored) {}
  }

  function formatRange(from, to) {
    const last = fullDate.format(asDate(to)).replace(/\s+г\.$/, '');
    return from === to ? last : shortDate.format(asDate(from)) + ' – ' + last;
  }

  function svgNode(name, attrs = {}) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  }

  function addLabel(svg, label, x, y, align) {
    const text = svgNode('text', { x, y, 'text-anchor': align });
    text.textContent = label;
    svg.append(text);
  }

  function hideTooltip() {
    tooltip.hidden = true;
    plot.querySelector('.pm-guide')?.setAttribute('visibility', 'hidden');
  }

  function showTooltip(index) {
    const point = points[index];
    if (!point) return;
    const heading = document.createElement('div');
    heading.className = 'pm-tip-heading';
    heading.textContent = formatRange(point.from, point.to);
    tooltip.replaceChildren(heading);
    for (const metric of selection) {
      const row = document.createElement('div');
      row.className = 'pm-tip-row';
      const line = document.createElement('i');
      line.style.borderColor = metric.color;
      const label = document.createElement('span');
      label.textContent = metric.label;
      const value = document.createElement('strong');
      const raw = point.values[metric.index];
      value.textContent = raw === null ? '—' : number.format(raw);
      row.append(line, label, value);
      tooltip.append(row);
    }
    tooltip.hidden = false;
    const width = tooltip.offsetWidth;
    const x = positions[index];
    tooltip.style.left = Math.max(8, Math.min(x - width / 2, chart.clientWidth - width - 8)) + 'px';
    const guide = plot.querySelector('.pm-guide');
    guide.setAttribute('x1', x);
    guide.setAttribute('x2', x);
    guide.setAttribute('visibility', 'visible');
  }

  function chartEmpty(message) {
    const empty = document.createElement('p');
    empty.className = 'pm-chart-empty';
    empty.textContent = message;
    plot.replaceChildren(empty);
  }

  function drawPlot() {
    hideTooltip();
    if (!selection.length) {
      chartEmpty('Выберите показатель для графика.');
      return;
    }
    const indexed = scale.value === 'index';
    const lines = selection.map(metric => {
      const raw = points.map(point => point.values[metric.index]);
      return { ...metric, values: indexed ? toIndex(raw) : raw };
    });
    const values = lines.flatMap(line => line.values).filter(value => value !== null);
    if (!values.length) {
      chartEmpty(indexed ? 'Для индекса нужно ненулевое значение.' : 'За этот период данных пока нет.');
      return;
    }

    const width = Math.floor(chart.getBoundingClientRect().width);
    if (width < 200) return;
    const height = width < 500 ? 260 : 320;
    const left = width < 500 ? 45 : 60;
    const right = width - 18;
    const top = 18;
    const bottom = height - 37;
    const max = Math.max(1, ...values);
    const magnitude = 10 ** Math.floor(Math.log10(max / 4));
    const tickSize = Math.max(1, Math.ceil(max / (4 * magnitude)) * magnitude);
    const axisMax = 4 * tickSize;
    const y = value => bottom - (bottom - top) * value / axisMax;
    positions = points.map((_, i) => points.length === 1 ? (left + right) / 2 :
      left + (right - left) * i / (points.length - 1));

    const svg = svgNode('svg', { viewBox: '0 0 ' + width + ' ' + height,
      role: 'group', 'aria-label': 'Динамика показателей контент-завода' });
    for (let i = 0; i <= 4; i += 1) {
      const tick = i * tickSize;
      svg.append(svgNode('line', { x1: left, x2: right, y1: y(tick), y2: y(tick), class: 'pm-grid' }));
      addLabel(svg, indexed ? number.format(tick) : shortNumber.format(tick), left - 8, y(tick) + 4, 'end');
    }
    const labelStep = Math.max(1, Math.ceil((points.length - 1) / Math.max(1, Math.floor((right - left) / 83))));
    points.forEach((point, i) => {
      if (i !== 0 && i !== points.length - 1 && (i % labelStep || points.length - 1 - i < labelStep)) return;
      const formatter = step.value === 'month' ? monthDate : shortDate;
      const align = points.length === 1 ? 'middle' : i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle';
      addLabel(svg, formatter.format(asDate(point.from)), positions[i], height - 12, align);
    });
    svg.append(svgNode('line', { y1: top, y2: bottom, visibility: 'hidden', class: 'pm-guide' }));
    for (const line of lines) {
      const coords = line.values.map((value, i) => value === null ? null : [positions[i], y(value)]);
      svg.append(svgNode('path', { d: window.RevenueDynamics.linePath(coords), class: 'pm-line', stroke: line.color }));
      coords.forEach(point => {
        if (point) svg.append(svgNode('circle', { cx: point[0], cy: point[1], r: points.length > 60 ? 2 : 3.6,
          fill: 'var(--surface-1)', stroke: line.color, 'stroke-width': 2 }));
      });
    }
    for (const [i, point] of points.entries()) {
      const x0 = i === 0 ? left : (positions[i - 1] + positions[i]) / 2;
      const x1 = i === points.length - 1 ? right : (positions[i] + positions[i + 1]) / 2;
      const summary = selection.map(metric => {
        const value = point.values[metric.index];
        return metric.label + ' ' + (value === null ? 'нет данных' : number.format(value));
      }).join(', ');
      const target = svgNode('rect', { x: x0, y: top, width: Math.max(1, x1 - x0), height: bottom - top,
        fill: 'transparent', class: 'pm-hit', tabindex: '0', role: 'img',
        'aria-label': formatRange(point.from, point.to) + '. ' + summary });
      target.addEventListener('pointerenter', () => showTooltip(i));
      target.addEventListener('pointerleave', () => { if (document.activeElement !== target) hideTooltip(); });
      target.addEventListener('click', () => showTooltip(i));
      target.addEventListener('focus', () => showTooltip(i));
      target.addEventListener('blur', hideTooltip);
      target.addEventListener('keydown', event => {
        if (event.key === 'Escape') hideTooltip();
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          (event.key === 'ArrowLeft' ? target.previousElementSibling : target.nextElementSibling)?.closest('.pm-hit')?.focus();
        }
      });
      svg.append(target);
    }
    plot.replaceChildren(svg);
  }

  function render() {
    if (!data || root.closest('[data-panel]').hidden) return;
    const range = plotRange(data, period.value);
    selection = metrics.map((metric, index) => ({ ...metric, index })).filter((_, i) => checks[i].checked);
    points = buildSeries(data, blogger.value, range, step.value, window.RevenueDynamics.buckets);
    const sum = metrics.map((_, index) => points.reduce((acc, point) => point.values[index] === null ?
      acc : (acc ?? 0) + point.values[index], null));
    sum.forEach((value, i) => { el('cfTotal' + i).textContent = value === null ? '—' : number.format(value); });
    const unmatched = points.reduce((acc, point) => acc + point.unassigned, 0);
    el('cfUnassigned').textContent = !blogger.value && unmatched ?
      'Нераспределённые переходы за период: ' + number.format(unmatched) : '';
    const description = scale.value === 'index' ? 'Первое ненулевое значение каждой линии = 100. ' : '';
    el('cfPeriodNote').textContent = description + 'Данные за ' + formatRange(range.from, range.to) + '.';
    drawPlot();
  }

  function accept(next) {
    if (!valid(next) || (data && next.through < data.through)) return false;
    const first = !data;
    data = next;
    selectOptions(next);
    if (first) restore();
    controls.hidden = false;
    status.hidden = true;
    render();
    return true;
  }

  async function load() {
    if (loading) return;
    loading = true;
    started = true;
    status.hidden = Boolean(data);
    el('cfStatusText').textContent = 'Загружаю данные контент-завода…';
    el('cfRetry').hidden = true;
    try {
      const response = await fetch('data/content.json', { cache: 'no-cache', signal: AbortSignal.timeout(15000) });
      if (!response.ok || !accept(await response.json())) throw new Error('Данные недоступны');
    } catch (error) {
      if (!data) {
        status.hidden = false;
        el('cfStatusText').textContent = 'Не удалось загрузить данные контент-завода.';
        el('cfRetry').hidden = false;
      }
    } finally {
      loading = false;
    }
  }

  window.__marketingSetContent = accept;
  controls.addEventListener('change', () => { save(); render(); });
  el('cfRetry').addEventListener('click', load);
  document.addEventListener('dashboard:tabchange', event => {
    if (event.detail.tab !== 'marketing') return;
    if (!started && !data) load();
    render();
  });
  if (window.ResizeObserver) new ResizeObserver(() => { if (data && !root.closest('[data-panel]').hidden) drawPlot(); }).observe(chart);
  if (!root.closest('[data-panel]').hidden) load();
})();
