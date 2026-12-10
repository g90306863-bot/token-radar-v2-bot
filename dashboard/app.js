(() => {
  'use strict';

  const root = document.querySelector('.shell');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const money = value => {
    const n = number(value), abs = Math.abs(n);
    if (abs >= 1e9) return `$${(n / 1e9).toFixed(abs >= 10e9 ? 1 : 2)}B`;
    if (abs >= 1e6) return `$${(n / 1e6).toFixed(abs >= 100e6 ? 0 : 1)}M`;
    if (abs >= 1e3) return `$${(n / 1e3).toFixed(abs >= 100e3 ? 0 : 1)}K`;
    return `$${Math.round(n).toLocaleString('en-US')}`;
  };
  const pct = value => value == null || !Number.isFinite(Number(value)) ? '—' : `${Number(value) > 0 ? '+' : ''}${Number(value).toFixed(1)}%`;
  const age = days => {
    if (days == null || !Number.isFinite(Number(days))) return '—';
    const n = Math.max(0, Number(days));
    return n >= 365 ? `${(n / 365.25).toFixed(1)}y` : `${Math.round(n)}d`;
  };
  const date = value => {
    if (!value) return '—';
    const parsed = new Date(`${value}T00:00:00Z`);
    return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toLocaleDateString('en-US', {year:'numeric', month:'short', day:'numeric', timeZone:'UTC'});
  };
  const gradeClass = grade => `grade-${String(grade || 'd').toLowerCase()}`;
  const gradeBadge = grade => `<span class="grade ${gradeClass(grade)}">${esc(grade || '—')}</span>`;
  const rowsRoot = document.getElementById('rows');
  const detailRoot = document.getElementById('detail-panel');
  const error = message => {
    root.innerHTML = `<section class="error-panel"><h1>Radar data unavailable</h1><p>${esc(message)} Check that the generated <code>data.js</code> file sits beside the dashboard folder.</p></section>`;
  };
  const radar = window.RADAR;
  if (!radar || !radar.meta || !radar.model || !Array.isArray(radar.rows)) {
    error('The snapshot data is missing or has an unexpected shape.');
    return;
  }

  const allRows = radar.rows;
  const state = { query:'', category:'', chain:'', grade:'', watch:false, minTvl:0, sort:'rank', direction:1, selected:null, compare:[] };
  const params = new URLSearchParams(location.hash.replace(/^#/, ''));
  if (params.get('filter') === 'watchlist') state.watch = true;
  state.category = params.get('cat') || '';
  state.chain = params.get('chain') || '';
  state.query = params.get('q') || '';
  state.selected = params.get('detail') || null;

  function renderStats() {
    const m = radar.meta;
    const stats = [
      ['Protocols scanned', number(m.total_protocols), 'Snapshot universe', '#68b9ff'],
      ['Watchlist covered', number(m.watchlist_count), 'Tracked protocols', '#ffb454'],
      ['Pre-token ranked', number(m.rows_count), 'Board candidates', '#3ef2b0'],
      ['Live-token set aside', number(m.live?.count), 'Already has token marker', '#ff8d73'],
      ['Total implied value', money(m.total_implied_usd), 'Across ranked board', '#3ef2b0'],
      ['Board TVL', money(m.board_tvl_usd), 'Across ranked board', '#68b9ff']
    ];
    document.getElementById('stat-band').innerHTML = stats.map(([label, value, hint, color]) =>
      `<div class="stat" style="--stat-accent:${color}"><div class="stat-label"><i></i>${esc(label)}</div><div class="stat-value">${esc(value)}<span class="stat-hint">${esc(hint)}</span></div></div>`
    ).join('');
    document.getElementById('as-of').textContent = radar.meta.as_of || '—';
    document.getElementById('source-chip').textContent = `SOURCE · ${radar.meta.source || 'SNAPSHOT'}`;
    document.getElementById('formula').textContent = radar.model.formula || '—';
    document.getElementById('formula-bottom').textContent = radar.model.formula || '—';
    document.getElementById('board-meta').textContent = `${number(m.rows_count).toLocaleString()} records · floor ${money(m.floor_usd)}`;
  }

  function fillFilters() {
    const category = document.getElementById('category');
    const chain = document.getElementById('chain');
    for (const value of (radar.categories || [])) category.insertAdjacentHTML('beforeend', `<option value="${esc(value)}">${esc(value)}</option>`);
    for (const value of (radar.chains || [])) chain.insertAdjacentHTML('beforeend', `<option value="${esc(value)}">${esc(value)}</option>`);
    category.value = state.category;
    chain.value = state.chain;
    document.getElementById('search').value = state.query;
    document.getElementById('watch-only').checked = state.watch;
    const max = Math.max(0, ...allRows.map(row => number(row.tvl_usd)));
    const slider = document.getElementById('min-tvl');
    slider.max = String(max);
    slider.step = String(Math.max(1, Math.round(max / 100)));
    slider.value = '0';
    state.minTvl = 0;
    document.getElementById('tvl-label').textContent = money(0);
  }

  function filteredRows() {
    const q = state.query.trim().toLowerCase();
    return allRows.filter(row => (!q || `${row.name} ${row.slug}`.toLowerCase().includes(q)) &&
      (!state.category || row.category === state.category) &&
      (!state.chain || (row.chains || []).includes(state.chain)) &&
      (!state.grade || row.grade === state.grade) &&
      (!state.watch || row.watchlist) && number(row.tvl_usd) >= state.minTvl)
      .sort((a, b) => {
        const av = a[state.sort], bv = b[state.sort];
        let result;
        if (state.sort === 'name') result = String(av || '').localeCompare(String(bv || ''));
        else if (av == null && bv == null) result = 0;
        else if (av == null) result = 1;
        else if (bv == null) result = -1;
        else result = number(av) - number(bv);
        return result * state.direction;
      });
  }

  function chainCell(row) {
    const chains = row.chains || [];
    return `<span class="chain-main">${esc(row.primary_chain || chains[0] || 'Unknown')}</span>${chains.length > 1 ? `<span class="chain-extra">+${chains.length - 1}</span>` : ''}`;
  }

  function rowMarkup(row, maxValue, maxChange) {
    const change = row.change_7d;
    const changeTone = change == null || Number(change) === 0 ? 'neutral' : Number(change) > 0 ? 'positive' : 'negative';
    const changeWidth = change == null ? 0 : Math.max(5, Math.min(100, Math.abs(Number(change)) / maxChange * 100));
    const valueWidth = maxValue ? Math.max(5, Math.min(100, Math.log1p(number(row.implied_value_usd)) / Math.log1p(maxValue) * 100)) : 0;
    const tags = `${row.watchlist ? '<span class="tag tag-watch">WATCHLIST</span>' : '<span class="tag tag-early">early</span>'}`;
    return `<tr tabindex="0" role="button" aria-label="Select ${esc(row.name)}" data-slug="${esc(row.slug)}" class="${row.slug === state.selected ? 'selected' : ''}">
      <td class="rank-cell">${esc(row.rank)}</td>
      <td class="protocol-cell"><div class="protocol-name">${esc(row.name)}${tags}</div><div class="protocol-slug">${esc(row.slug)}</div></td>
      <td class="category-cell" title="${esc(row.category)}">${esc(row.category)}</td><td>${chainCell(row)}</td>
      <td class="money">${money(row.tvl_usd)}</td>
      <td><span class="change ${changeTone}">${pct(change)}</span><div class="change-track ${changeTone}"><span style="width:${changeWidth}%"></span></div></td>
      <td class="age-cell">${age(row.age_days)}</td>
      <td><span class="money implied">${money(row.implied_value_usd)}</span><div class="value-ratio">${(number(row.implied_value_usd) / Math.max(1, number(row.tvl_usd))).toFixed(2)}× TVL</div><div class="value-track"><span style="width:${valueWidth}%"></span></div></td>
      <td><span class="score-num">${number(row.score).toFixed(1)}</span>${gradeBadge(row.grade)} <button class="compare-add ${state.compare.includes(row.slug) ? 'is-added' : ''}" type="button" data-compare="${esc(row.slug)}" aria-label="${state.compare.includes(row.slug) ? 'Remove from' : 'Add to'} compare">${state.compare.includes(row.slug) ? '✓' : '+'}</button></td>
    </tr>`;
  }

  function renderRows() {
    const visible = filteredRows();
    const maxValue = Math.max(0, ...visible.map(row => number(row.implied_value_usd)));
    const maxChange = Math.max(1, ...visible.map(row => Math.abs(number(row.change_7d))));
    rowsRoot.innerHTML = visible.map(row => rowMarkup(row, maxValue, maxChange)).join('');
    document.getElementById('empty').hidden = visible.length > 0;
    document.getElementById('showing').textContent = `Showing ${visible.length} of ${allRows.length}`;
    document.querySelectorAll('th [data-sort]').forEach(() => {});
    document.querySelectorAll('thead [data-sort]').forEach(button => {
      button.querySelector('.sort-mark').textContent = state.sort === button.dataset.sort ? (state.direction === 1 ? '↑' : '↓') : '';
    });
    rowsRoot.querySelectorAll('tr').forEach(tr => {
      tr.addEventListener('click', () => select(tr.dataset.slug));
      tr.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(tr.dataset.slug); }
      });
    });
    rowsRoot.querySelectorAll('[data-compare]').forEach(button => button.addEventListener('click', event => {
      event.stopPropagation(); toggleCompare(button.dataset.compare);
    }));
    if (!state.selected || !allRows.some(row => row.slug === state.selected)) state.selected = visible[0]?.slug || allRows[0]?.slug || null;
    rowsRoot.querySelectorAll('tr').forEach(tr => tr.classList.toggle('selected', tr.dataset.slug === state.selected));
    renderDetail(findRow(state.selected));
    renderCompare();
  }

  function findRow(slug) { return allRows.find(row => row.slug === slug) || null; }
  const factor = (label, value, input, scale = 1.5, display = number(value).toFixed(2)) => {
    const width = Math.max(3, Math.min(100, number(value) / scale * 100));
    return `<div class="build-row"><div class="build-label">${esc(label)}<span class="build-input">${esc(input)}</span><div class="factor-track"><span style="width:${width}%"></span></div></div><div class="build-value">× ${esc(display)}</div></div>`;
  };

  function renderDetail(row) {
    if (!row) {
      detailRoot.innerHTML = '<div class="detail-empty">No protocol is available for this selection.</div>';
      return;
    }
    const changeTone = row.change_7d == null || Number(row.change_7d) === 0 ? 'neutral' : Number(row.change_7d) > 0 ? 'positive' : 'negative';
    const chains = (row.chains || []).join(', ') || 'Unknown';
    const details = [
      ['Category', row.category], ['Chains', chains], ['TVL', money(row.tvl_usd)],
      ['7d change', `<span class="${changeTone}">${pct(row.change_7d)}</span>`],
      ['Listed', date(row.listed_at)], ['Age', age(row.age_days)],
      ['Watchlist', row.watchlist ? 'Yes' : 'No']
    ];
    const factMarkup = details.map(([label, value]) => `<div class="fact"><div class="fact-label">${esc(label)}</div><div class="fact-value">${label === '7d change' ? value : esc(value)}</div></div>`).join('');
    const steps = (row.farm_steps || []).map((step, i) => `<li><b>${i + 1}</b>${esc(step)}</li>`).join('');
    const multiInput = `Comparable ${row.multiple_source || 'snapshot median'}`;
    detailRoot.innerHTML = `<div class="detail-top">
      <div class="detail-rank">RANK #${esc(row.rank)} <span class="operator">/</span> PRE-TOKEN</div>
      <div class="detail-title-row"><div class="detail-title"><h2>${esc(row.name)}</h2><div class="detail-slug">${esc(row.slug)}</div></div><div class="detail-grade">${gradeBadge(row.grade)}<span>${number(row.score).toFixed(1)}</span></div></div>
      <button class="compare-action ${state.compare.includes(row.slug) ? 'is-added' : ''}" type="button" data-detail-compare="${esc(row.slug)}">${state.compare.includes(row.slug) ? '✓ In compare tray' : '+ Add to compare'}</button>
      <div class="detail-valuation"><div><label>Implied value</label><div class="detail-value">${money(row.implied_value_usd)}</div></div><div class="detail-watch">${row.watchlist ? '<span class="tag tag-watch">WATCHLIST</span>' : '<span class="tag tag-early">early</span>'}</div></div>
    </div>
    <div class="detail-facts">${factMarkup}</div>
    <div class="detail-section"><h3>How this number is built</h3><div class="build-head"><span>Input / factor</span><span>Multiplier</span></div>
      <div class="build-row"><div class="build-label">TVL<span class="build-input">Snapshot total value locked</span></div><div class="build-value">${money(row.tvl_usd)}</div></div>
      ${factor('Comparable multiple', row.multiple, multiInput, 2, `${number(row.multiple).toFixed(2)}×`)}
      ${factor('Growth factor', row.growth_factor, `7d change · ${pct(row.change_7d)}`, 1.5)}
      ${factor('Age factor', row.age_factor, `Listed age · ${row.age_days == null ? 'unknown' : `${row.age_days} days`}`, 1.2)}
      ${factor('Chain factor', row.chain_factor, `${(row.chains || []).length} chain${(row.chains || []).length === 1 ? '' : 's'}`, 1.2)}
      ${factor('Risk factor', row.risk_factor, row.category || 'Category risk', 1.2)}
      <div class="build-row"><div class="build-label">Implied value<span class="build-input">Rounded model estimate</span></div><div class="build-value result">= ${money(row.implied_value_usd)}</div></div>
    </div>
    <div class="farm" id="farm-plan"><div class="farm-head"><h3>Suggested farm plan</h3><div class="farm-chips"><span class="farm-chip">${esc(row.farm_cost || '—')}</span><span class="farm-chip">${esc(row.farm_time || '—')}</span></div></div><ol>${steps}</ol></div>`;
    detailRoot.querySelector('[data-detail-compare]').addEventListener('click', () => toggleCompare(row.slug));
  }

  function toggleCompare(slug) {
    if (!findRow(slug)) return;
    state.compare = state.compare.includes(slug) ? state.compare.filter(item => item !== slug) :
      state.compare.length < 3 ? [...state.compare, slug] : state.compare;
    renderRows();
  }

  function removeCompare(slug) {
    state.compare = state.compare.filter(item => item !== slug);
    renderRows();
  }

  function renderCompare() {
    const tray = document.getElementById('compare-tray');
    const selected = state.compare.map(findRow).filter(Boolean);
    const empty = document.getElementById('compare-empty');
    const content = document.getElementById('compare-content');
    document.getElementById('compare-count').textContent = `${selected.length} / 3 selected`;
    empty.hidden = selected.length > 0;
    content.hidden = selected.length === 0;
    document.getElementById('compare-chips').innerHTML = selected.map(row =>
      `<span class="compare-chip">${esc(row.name)}<button type="button" data-remove="${esc(row.slug)}" aria-label="Remove ${esc(row.name)}">×</button></span>`).join('');
    const fields = [
      ['Rank', row => `#${esc(row.rank)}`, row => -number(row.rank)],
      ['Grade', row => gradeBadge(row.grade), row => -String(row.grade || 'D').charCodeAt(0)],
      ['TVL', row => money(row.tvl_usd), row => number(row.tvl_usd)],
      ['7d change', row => pct(row.change_7d), row => number(row.change_7d)],
      ['Age', row => age(row.age_days), row => number(row.age_days)],
      ['Implied value', row => money(row.implied_value_usd), row => number(row.implied_value_usd)],
      ['Category multiple', row => `${number(row.multiple).toFixed(2)}×`, row => number(row.multiple)],
      ['Growth factor', row => `× ${number(row.growth_factor).toFixed(2)}`, row => number(row.growth_factor)],
      ['Age factor', row => `× ${number(row.age_factor).toFixed(2)}`, row => number(row.age_factor)],
      ['Chain factor', row => `× ${number(row.chain_factor).toFixed(2)}`, row => number(row.chain_factor)],
      ['Risk factor', row => `× ${number(row.risk_factor).toFixed(2)}`, row => number(row.risk_factor)],
      ['Top farm step', row => esc((row.farm_steps || [])[0] || '—'), () => null]
    ];
    document.getElementById('compare-table').innerHTML = `<thead><tr><th>Metric</th>${selected.map(row => `<th>${esc(row.name)}<small>${esc(row.category || '')}</small></th>`).join('')}</tr></thead><tbody>${fields.map(([label, render, score]) => {
      const scored = selected.map((row, index) => ({index, value:score(row)})).filter(item => item.value !== null);
      const best = scored.length ? scored.reduce((winner, item) => item.value > winner.value ? item : winner).index : -1;
      return `<tr><th>${esc(label)}</th>${selected.map((row, index) => `<td class="${index === best ? 'compare-best' : ''}">${render(row)}</td>`).join('')}</tr>`;
    }).join('')}</tbody>`;
    document.querySelectorAll('[data-remove]').forEach(button => button.addEventListener('click', () => removeCompare(button.dataset.remove)));
    tray.querySelector('[data-clear-compare]').disabled = selected.length === 0;
  }

  function select(slug, updateHash = true) {
    if (!findRow(slug)) return;
    state.selected = slug;
    rowsRoot.querySelectorAll('tr').forEach(tr => tr.classList.toggle('selected', tr.dataset.slug === slug));
    renderDetail(findRow(slug));
    if (updateHash) setHash();
  }

  function renderLower() {
    document.getElementById('notes').innerHTML = (radar.model.notes || []).map(note => `<li>${esc(note)}</li>`).join('');
    const comps = radar.model.comparables || [];
    document.getElementById('comparables').innerHTML = comps.slice(0, 15).map(item => `<tr><td>${esc(item.category)}</td><td class="multiple">${number(item.multiple).toFixed(2)}×</td><td>${number(item.n).toLocaleString()}</td></tr>`).join('');
    const live = radar.meta.live || {};
    document.getElementById('live-summary').innerHTML = [
      ['Protocols', number(live.count).toLocaleString()], ['Total TVL', money(live.total_tvl_usd)], ['Total mcap', money(live.total_mcap_usd)]
    ].map(([label, value]) => `<div class="live-metric"><label>${esc(label)}</label><strong>${esc(value)}</strong></div>`).join('');
    document.getElementById('live-examples').innerHTML = (live.examples || []).map(item => `<tr><td>${esc(item.name)}<span class="symbol">${esc(item.symbol || item.slug || '')}</span></td><td>${esc(item.category)}</td><td>${money(item.tvl_usd)}</td><td>${money(item.mcap_usd)}</td></tr>`).join('');
  }

  function setHash() {
    const values = new URLSearchParams();
    if (state.selected) values.set('detail', state.selected);
    if (state.watch) values.set('filter', 'watchlist');
    if (state.category) values.set('cat', state.category);
    if (state.chain) values.set('chain', state.chain);
    if (state.query) values.set('q', state.query);
    const next = values.toString();
    if (location.hash.slice(1) !== next) history.replaceState(null, '', next ? `#${next}` : location.pathname);
  }

  function applyFilters() {
    renderRows();
    setHash();
  }

  renderStats();
  fillFilters();
  renderLower();
  if (state.selected) {
    const target = findRow(state.selected);
    if (!target) state.selected = allRows[0]?.slug || null;
  }
  renderRows();
  if (params.has('detail')) requestAnimationFrame(() => {
    if (params.get('scroll') === 'farm') {
      const target = Math.max(0, detailRoot.getBoundingClientRect().top + window.scrollY - 14);
      detailRoot.scrollTop = detailRoot.scrollHeight;
      window.scrollTo({top: target, behavior:'instant'});
    } else {
      detailRoot.scrollIntoView({behavior:'auto', block:'center'});
    }
  });

  document.getElementById('search').addEventListener('input', event => { state.query = event.target.value; applyFilters(); });
  document.getElementById('category').addEventListener('change', event => { state.category = event.target.value; applyFilters(); });
  document.getElementById('chain').addEventListener('change', event => { state.chain = event.target.value; applyFilters(); });
  document.getElementById('grade').addEventListener('change', event => { state.grade = event.target.value; applyFilters(); });
  document.getElementById('watch-only').addEventListener('change', event => { state.watch = event.target.checked; applyFilters(); });
  document.getElementById('min-tvl').addEventListener('input', event => {
    state.minTvl = number(event.target.value);
    document.getElementById('tvl-label').textContent = money(state.minTvl);
    applyFilters();
  });
  document.getElementById('reset').addEventListener('click', () => {
    state.query = ''; state.category = ''; state.chain = ''; state.grade = ''; state.watch = false; state.minTvl = 0;
    document.getElementById('search').value = '';
    document.getElementById('category').value = '';
    document.getElementById('chain').value = '';
    document.getElementById('grade').value = '';
    document.getElementById('watch-only').checked = false;
    document.getElementById('min-tvl').value = '0';
    document.getElementById('tvl-label').textContent = money(0);
    applyFilters();
  });
  document.querySelector('[data-clear-compare]').addEventListener('click', () => {
    state.compare = [];
    renderRows();
  });
  document.querySelectorAll('thead [data-sort]').forEach(button => button.addEventListener('click', () => {
    const key = button.dataset.sort;
    if (state.sort === key) state.direction *= -1;
    else { state.sort = key; state.direction = key === 'name' ? 1 : -1; }
    renderRows();
  }));
  document.addEventListener('keydown', event => {
    if (event.key.toLowerCase() === 'c' && !['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName) && state.selected) {
      event.preventDefault(); toggleCompare(state.selected);
    }
    if (event.key === '/' && !['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName)) {
      event.preventDefault(); document.getElementById('search').focus();
    }
  });
})();
