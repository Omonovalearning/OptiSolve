/* OptiSolve v2.0.0 — 12 Operations Research & Quantitative Methods Models (Offline-First) */
(() => {
  'use strict';

  const MODEL_KEYS = [
    'lp', 'transport', 'assign', 'breakeven',
    'inventory', 'decision', 'pert', 'queue',
    'forecast', 'game', 'markov', 'schedule'
  ];

  const state = {
    lang: localStorage.getItem('optisolve_lang') || 'ar',
    view: 'home', // 'home' or one of MODEL_KEYS
    // Dynamic table dimensions
    lp: { vars: 2, cons: 2 },
    transport: { sources: 3, dests: 3 },
    assign: { rows: 3, cols: 3 },
    decision: { alts: 3, states: 3 },
    pert: { tasks: 4 },
    forecast: { periods: 6 },
    game: { rows: 2, cols: 2 },
    markov: { n: 2 },
    schedule: { jobs: 4, mode: 'single' }
  };

  const t = () => window.OPTISOLVE_I18N[state.lang];
  const isAr = () => state.lang === 'ar';
  const fmt = (n, d = 2) => {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    const val = Math.abs(n) < 1e-10 ? 0 : n;
    return Number(val.toFixed(d)).toLocaleString('en-US', { maximumFractionDigits: d });
  };
  const num = (elOrVal) => {
    const raw = typeof elOrVal === 'string' ? elOrVal : (elOrVal ? elOrVal.value : '');
    if (raw === null || raw === undefined || String(raw).trim() === '') return NaN;
    return parseFloat(String(raw).trim());
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const el = (id) => document.getElementById(id);

  function tr(arText, enText) { return isAr() ? arText : enText; }

  // ---------- UI Chrome ----------
  function applyLang() {
    const dict = t();
    document.documentElement.lang = state.lang;
    document.documentElement.dir = dict.dir;
    el('versionBadge').textContent = dict.version;
    el('aboutDevLabel').textContent = dict.aboutDev;
    el('langToggle').textContent = dict.langBtn;
    el('orientationTipText').textContent = dict.orientationTip;
    el('devNameEl').textContent = dict.devName;
    el('devRoleEl').textContent = dict.devRole;
    el('lblGithub').textContent = dict.githubLabel;
    el('lblTelegram').textContent = dict.telegramLabel;
    el('lblInstagram').textContent = dict.instagramLabel;
    renderSidebar();
    renderView();
  }

  function renderSidebar() {
    const dict = t();
    const nav = el('sidebarNav');
    let html = `<button type="button" class="nav-item ${state.view === 'home' ? 'active' : ''}" data-view="home">
      <span class="nav-num">⌂</span><span>${esc(dict.home)}</span>
    </button>
    <div class="nav-section-label">${esc(dict.menuModels)}</div>`;
    const _allKeys = MODEL_KEYS.concat((window.OptiModules && window.OptiModules.order) || []);
    _allKeys.forEach((key, idx) => {
      html += `<button type="button" class="nav-item ${state.view === key ? 'active' : ''}" data-view="${key}">
        <span class="nav-num">${idx + 1}</span><span>${esc(dict.models[key].name)}</span>
      </button>`;
    });
    nav.innerHTML = html;
    nav.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.view = btn.dataset.view;
        closeSidebar();
        renderSidebar();
        renderView();
      });
    });
  }

  function openSidebar() {
    el('sidebar').classList.add('open');
    el('sidebarBackdrop').classList.add('open');
  }
  function closeSidebar() {
    el('sidebar').classList.remove('open');
    el('sidebarBackdrop').classList.remove('open');
  }

  function kpiHtml(items) {
    return `<div class="kpi-grid">${items.map(it =>
      `<div class="kpi-box"><div class="kpi-label">${esc(it.label)}</div><div class="kpi-value">${esc(it.value)}</div></div>`
    ).join('')}</div>`;
  }

  function showResult(html) {
    const out = el('modelResult');
    if (out) out.innerHTML = `<div class="panel"><div class="panel-header"><span class="panel-title">${esc(t().results)}</span></div>${html}</div>`;
  }

  function showError(msg) {
    showResult(`<div class="alert alert-error">${esc(msg)}</div>`);
  }

  function toolbarHtml() {
    const dict = t();
    return `<div class="toolbar">
      <button type="button" id="btnSolve" class="btn btn-primary">${esc(dict.solve)}</button>
      <button type="button" id="btnExample" class="btn btn-secondary">${esc(dict.loadExample)}</button>
      <button type="button" id="btnClear" class="btn btn-danger">${esc(dict.clear)}</button>
    </div>`;
  }

  function bindToolbar(solveFn, exampleFn, clearFn) {
    el('btnSolve').addEventListener('click', solveFn);
    el('btnExample').addEventListener('click', exampleFn);
    el('btnClear').addEventListener('click', () => { clearFn(); if (el('modelResult')) el('modelResult').innerHTML = ''; });
  }

  function clearInputsIn(container) {
    container.querySelectorAll('input').forEach(inp => { inp.value = ''; });
  }

  // ---------- HOME ----------
  function renderHome(root) {
    const dict = t();
    el('pageTitle').textContent = dict.appName;
    const _allKeys = MODEL_KEYS.concat((window.OptiModules && window.OptiModules.order) || []);
    root.innerHTML = `<div class="home-grid">${_allKeys.map((key, i) => `
      <button type="button" class="model-card" data-open="${key}">
        <div class="model-card-head">
          <span class="model-chip">#${i + 1}</span>
        </div>
        <h3>${esc(dict.models[key].name)}</h3>
        <p>${esc(dict.models[key].short)}</p>
      </button>
    `).join('')}</div>`;
    root.querySelectorAll('.model-card').forEach(card => {
      card.addEventListener('click', () => {
        state.view = card.dataset.open;
        renderSidebar();
        renderView();
      });
    });
  }

  // ---------- MAIN VIEW ROUTER ----------
  function renderView() {
    const root = el('viewRoot');
    if (state.view === 'home') return renderHome(root);
    el('pageTitle').textContent = t().models[state.view].name;
    const renderers = {
      lp: renderLP,
      transport: renderTransport,
      assign: renderAssign,
      breakeven: renderBreakEven,
      inventory: renderInventory,
      decision: renderDecision,
      pert: renderPert,
      queue: renderQueue,
      forecast: renderForecast,
      game: renderGame,
      markov: renderMarkov,
      schedule: renderSchedule
    };
    const mod = window.OptiModules;
    if (mod && mod.models && mod.models[state.view]) {
      return mod.models[state.view].render(root);
    }
    const exts = (mod && mod.extensions && mod.extensions[state.view]) || [];
    if (!exts.length) return renderers[state.view](root);
    const activeId = mod.activeExt[state.view] || 'base';
    const items = [{ id: 'base', ar: 'النموذج الأساسي', en: 'Standard' }].concat(exts);
    root.innerHTML = `<div class="subtabs no-print" id="extSubTabs">${items.map((it) =>
      `<button type="button" class="subtab ${it.id === activeId ? 'active' : ''}" data-ext="${esc(it.id)}">${esc(tr(it.ar, it.en))}</button>`
    ).join('')}</div><div id="extMount"></div>`;
    root.querySelectorAll('#extSubTabs .subtab').forEach((btn) => {
      btn.addEventListener('click', () => {
        mod.activeExt[state.view] = btn.dataset.ext;
        renderView();
      });
    });
    const mount = root.querySelector('#extMount');
    const picked = exts.find((e) => e.id === activeId);
    if (picked) picked.render(mount);
    else renderers[state.view](mount);
  }

  // =========================================================
  // 1. LINEAR PROGRAMMING (Big-M Simplex Solver)
  // =========================================================
  function renderLP(root) {
    const { vars, cons } = state.lp;
    let html = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد المتغيرات', 'Variables')}</label><input id="lpVars" type="number" min="2" max="6" value="${vars}"></div>
        <div class="field"><label>${tr('عدد القيود', 'Constraints')}</label><input id="lpCons" type="number" min="1" max="6" value="${cons}"></div>
        <div class="field wide"><label>${tr('نوع الهدف', 'Objective')}</label>
          <select id="lpSense">
            <option value="max">${tr('تعظيم (Max)', 'Maximize (Max)')}</option>
            <option value="min">${tr('تقليص (Min)', 'Minimize (Min)')}</option>
          </select>
        </div>
        <button type="button" id="lpResize" class="btn btn-secondary btn-sm">${esc(t().resize)}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('الدالة / القيد', 'Row')}</th>
        ${Array.from({length: vars}, (_, j) => `<th>X<sub>${j+1}</sub></th>`).join('')}
        <th>${tr('العلامة', 'Sign')}</th>
        <th>RHS</th>
      </tr></thead><tbody>
        <tr><td><strong>Z</strong></td>
          ${Array.from({length: vars}, (_, j) => `<td><input id="lp_c_${j}" type="number" step="any" placeholder="0"></td>`).join('')}
          <td>—</td><td>—</td>
        </tr>
        ${Array.from({length: cons}, (_, i) => `<tr>
          <td><strong>C${i+1}</strong></td>
          ${Array.from({length: vars}, (_, j) => `<td><input id="lp_a_${i}_${j}" type="number" step="any" placeholder="0"></td>`).join('')}
          <td><select id="lp_op_${i}"><option value="<=">&le;</option><option value=">=">&ge;</option><option value="=">=</option></select></td>
          <td><input id="lp_b_${i}" type="number" step="any" placeholder="0"></td>
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;
    root.innerHTML = html;

    el('lpResize').addEventListener('click', () => {
      const nv = Math.min(6, Math.max(2, parseInt(el('lpVars').value, 10) || 2));
      const nc = Math.min(6, Math.max(1, parseInt(el('lpCons').value, 10) || 2));
      state.lp = { vars: nv, cons: nc };
      renderLP(root);
    });

    bindToolbar(solveLP, () => {
      state.lp = { vars: 2, cons: 3 };
      renderLP(root);
      el('lpSense').value = 'max';
      el('lp_c_0').value = 40; el('lp_c_1').value = 30;
      const ex = [[1,1,'<=',12],[2,1,'<=',16],[1,0,'<=',7]];
      ex.forEach((r,i) => {
        el(`lp_a_${i}_0`).value = r[0]; el(`lp_a_${i}_1`).value = r[1];
        el(`lp_op_${i}`).value = r[2]; el(`lp_b_${i}`).value = r[3];
      });
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function solveLP() {
    const { vars, cons } = state.lp;
    const sense = el('lpSense').value;
    const c = [], A = [], ops = [], b = [];
    for (let j = 0; j < vars; j++) {
      const v = num(el(`lp_c_${j}`));
      if (isNaN(v)) return showError(t().noDataError);
      c.push(v);
    }
    for (let i = 0; i < cons; i++) {
      const row = [];
      for (let j = 0; j < vars; j++) {
        const v = num(el(`lp_a_${i}_${j}`));
        if (isNaN(v)) return showError(t().noDataError);
        row.push(v);
      }
      const bv = num(el(`lp_b_${i}`));
      if (isNaN(bv)) return showError(t().noDataError);
      let op = el(`lp_op_${i}`).value;
      if (bv < 0) {
        row.forEach((_, j) => { row[j] = -row[j]; });
        op = op === '<=' ? '>=' : (op === '>=' ? '<=' : '=');
        b.push(-bv);
      } else b.push(bv);
      A.push(row); ops.push(op);
    }

    // Standardize to Max using Big-M
    const obj = sense === 'max' ? c.slice() : c.map(x => -x);
    let maxCoef = Math.max(1, ...obj.map(Math.abs), ...b.map(Math.abs));
    const M = maxCoef * 1e5;

    const colNames = Array.from({length: vars}, (_, j) => `X${j+1}`);
    const tableau = [];
    const cost = obj.slice();
    const basis = [];
    const artCols = [];

    // Add slack/surplus
    for (let i = 0; i < cons; i++) {
      const row = A[i].slice();
      tableau.push(row);
    }
    let totalCols = vars;
    for (let i = 0; i < cons; i++) {
      if (ops[i] === '<=') {
        for (let r = 0; r < cons; r++) tableau[r].push(r === i ? 1 : 0);
        cost.push(0); colNames.push(`S${i+1}`); basis.push(totalCols); totalCols++;
      } else if (ops[i] === '>=') {
        for (let r = 0; r < cons; r++) tableau[r].push(r === i ? -1 : 0);
        cost.push(0); colNames.push(`S${i+1}`); totalCols++;
        for (let r = 0; r < cons; r++) tableau[r].push(r === i ? 1 : 0);
        cost.push(-M); colNames.push(`A${i+1}`); basis.push(totalCols); artCols.push(totalCols); totalCols++;
      } else {
        for (let r = 0; r < cons; r++) tableau[r].push(r === i ? 1 : 0);
        cost.push(-M); colNames.push(`A${i+1}`); basis.push(totalCols); artCols.push(totalCols); totalCols++;
      }
    }
    const rhs = b.slice();

    const init = basis.slice();
    // Simplex iterations
    const maxIter = 120;
    let iter = 0, unbounded = false;
    let steps = '';
    const snap = (title) => {
      steps += `<h4>${title}</h4><div class="table-wrap"><table><thead><tr><th>${tr('الأساسي','Basic')}</th>${colNames.map(n=>`<th>${n}</th>`).join('')}<th>RHS</th></tr></thead><tbody>` +
        tableau.map((r,i)=>`<tr><td><strong>${colNames[basis[i]]}</strong></td>${r.map(v=>`<td class="mono-ltr">${fmt(v,3)}</td>`).join('')}<td class="mono-ltr">${fmt(rhs[i],3)}</td></tr>`).join('') + '</tbody></table></div>';
    };
    while (iter < maxIter) {
      iter++;
      // Compute Zj - Cj
      let enter = -1, bestVal = -1e-9;
      for (let j = 0; j < totalCols; j++) {
        let zj = 0;
        for (let i = 0; i < cons; i++) zj += cost[basis[i]] * tableau[i][j];
        const reduced = zj - cost[j];
        if (reduced < bestVal) { bestVal = reduced; enter = j; }
      }
      if (enter === -1) break;

      let leave = -1, minRatio = Infinity;
      for (let i = 0; i < cons; i++) {
        const aij = tableau[i][enter];
        if (aij > 1e-9) {
          const ratio = rhs[i] / aij;
          if (ratio < minRatio - 1e-11) { minRatio = ratio; leave = i; }
        }
      }
      if (leave === -1) { unbounded = true; break; }

      snap(`${tr('جدول','Tableau')} ${iter} — ${tr('الداخل','Entering')}: ${colNames[enter]} ، ${tr('الخارج','Leaving')}: ${colNames[basis[leave]]}`);
      const pivot = tableau[leave][enter];
      for (let j = 0; j < totalCols; j++) tableau[leave][j] /= pivot;
      rhs[leave] /= pivot;
      for (let i = 0; i < cons; i++) {
        if (i === leave) continue;
        const factor = tableau[i][enter];
        if (Math.abs(factor) > 1e-12) {
          for (let j = 0; j < totalCols; j++) tableau[i][j] -= factor * tableau[leave][j];
          rhs[i] -= factor * rhs[leave];
        }
      }
      basis[leave] = enter;
    }

    if (unbounded) return showError(tr('النموذج غير محدود (Unbounded).', 'Problem is unbounded.'));
    for (let i = 0; i < cons; i++) {
      if (artCols.includes(basis[i]) && rhs[i] > 1e-6) {
        return showError(tr('لا يوجد حل ممكن (Infeasible).', 'Problem is infeasible.'));
      }
    }

    const x = new Array(vars).fill(0);
    for (let i = 0; i < cons; i++) {
      if (basis[i] < vars) x[basis[i]] = rhs[i];
    }
    const zVal = c.reduce((acc, cj, j) => acc + cj * x[j], 0);
    const kpis = [{ label: tr('قيمة الهدف Z*', 'Optimal Z*'), value: fmt(zVal, 3) }];
    x.forEach((xv, j) => kpis.push({ label: `X${j+1}*`, value: fmt(xv, 3) }));

    let tbl = `<div class="table-wrap"><table><thead><tr><th>${tr('المتغير الأساسي', 'Basic')}</th><th>${tr('القيمة', 'Value')}</th></tr></thead><tbody>`;
    for (let i = 0; i < cons; i++) {
      tbl += `<tr><td><strong>${esc(colNames[basis[i]])}</strong></td><td class="mono-ltr">${fmt(rhs[i], 3)}</td></tr>`;
    }
    tbl += `</tbody></table></div>`;
    snap(tr('الجدول النهائي','Final tableau'));
    let alt = false;
    for (let j = 0; j < totalCols; j++) {
      if (basis.includes(j) || artCols.includes(j)) continue;
      let zj = 0;
      for (let i = 0; i < cons; i++) zj += cost[basis[i]] * tableau[i][j];
      if (Math.abs(zj - cost[j]) < 1e-7 && tableau.some(r => r[j] > 1e-9)) alt = true;
    }
    const note = alt ? `<div class="alert">${tr('توجد حلول مثلى متعددة.', 'Multiple optimal solutions exist.')}</div>` : '';
    const sens = `<h3>${tr('تحليل الحساسية', 'Sensitivity analysis')}</h3><div class="table-wrap"><table><thead><tr><th>${tr('القيد','Constraint')}</th><th>${tr('سعر الظل','Shadow price')}</th><th>${tr('مدى RHS','RHS range')}</th></tr></thead><tbody>` + init.map((k, i) => {
      const flip = num(el(`lp_b_${i}`)) < 0 ? -1 : 1;
      let y = 0, lo = -Infinity, hi = Infinity;
      for (let r = 0; r < cons; r++) {
        const t = tableau[r][k];
        y += cost[basis[r]] * t;
        if (t > 1e-9) lo = Math.max(lo, -rhs[r] / t);
        if (t < -1e-9) hi = Math.min(hi, -rhs[r] / t);
      }
      y *= (sense === 'max' ? 1 : -1) * flip;
      const ends = [b[i] + lo, b[i] + hi].map(v => v * flip).sort((p, q) => p - q);
      return `<tr><td>C${i+1}</td><td class="mono-ltr">${fmt(y,3)}</td><td class="mono-ltr">${ends.map(v => isFinite(v) ? fmt(v,3) : (v > 0 ? '∞' : '−∞')).join(' … ')}</td></tr>`;
    }).join('') + '</tbody></table></div>';
    const vals = x.map((val, j) => [`X${j+1}`, val]).concat(A.map((r, i) => [`S${i+1}`, ops[i] === '=' ? 0 : Math.abs(b[i] - r.reduce((s, a, j) => s + a * x[j], 0))]));
    const all = `<h3>${tr('قيم كل المتغيرات', 'All variable values')}</h3><div class="table-wrap"><table><tbody>${vals.map(([n, val]) => `<tr><td><strong>${n}</strong></td><td class="mono-ltr">${fmt(val,3)}</td></tr>`).join('')}</tbody></table></div>`;
    const graph = vars === 2 ? lpGraph(c, A, ops, b, x) : '';
    showResult(kpiHtml(kpis) + note + all + tbl + graph + sens + `<h3>${tr('خطوات السمبلكس', 'Simplex steps')}</h3>` + steps);
  }

  function lpGraph(c, A, ops, b, opt) {
    const lines = A.map((r, i) => [r[0], r[1], b[i], `C${i+1}`]);
    const all = lines.concat([[1, 0, 0, 'X1=0'], [0, 1, 0, 'X2=0']]);
    const ok = (p) => p[0] >= -1e-7 && p[1] >= -1e-7 && A.every((r, i) => {
      const d = r[0]*p[0] + r[1]*p[1] - b[i];
      return ops[i] === '<=' ? d <= 1e-6 : ops[i] === '>=' ? d >= -1e-6 : Math.abs(d) <= 1e-6;
    });
    const pts = [];
    for (let i = 0; i < all.length; i++) for (let k = i + 1; k < all.length; k++) {
      const [p, q, r] = all[i], [s, u, v] = all[k], det = p*u - q*s;
      if (Math.abs(det) < 1e-10) continue;
      const P = [(r*u - q*v)/det, (p*v - r*s)/det];
      if (ok(P) && !pts.some(o => Math.hypot(o[0]-P[0], o[1]-P[1]) < 1e-6)) pts.push(P);
    }
    const xs = pts.map(p => p[0]).concat(lines.filter(l => l[0]).map(l => l[2]/l[0])).filter(v => v > 0);
    const ys = pts.map(p => p[1]).concat(lines.filter(l => l[1]).map(l => l[2]/l[1])).filter(v => v > 0);
    const X = 1.1 * Math.max(1, ...xs), Y = 1.1 * Math.max(1, ...ys);
    const sx = v => 40 + v / X * 300, sy = v => 320 - v / Y * 300;
    let poly = [[0,0],[X,0],[X,Y],[0,Y]];
    A.forEach((r, i) => {
      if (ops[i] === '=') return;
      const k = ops[i] === '<=' ? 1 : -1, f = p => k * (r[0]*p[0] + r[1]*p[1] - b[i]), out = [];
      poly.forEach((p, n) => {
        const q = poly[(n+1) % poly.length], fp = f(p), fq = f(q);
        if (fp <= 1e-9) out.push(p);
        if (fp * fq < -1e-12) { const t = fp / (fp - fq); out.push([p[0] + t*(q[0]-p[0]), p[1] + t*(q[1]-p[1])]); }
      });
      poly = out;
    });
    const colors = ['#2563eb','#dc2626','#d97706','#7c3aed','#0891b2','#db2777'];
    const seg = (l) => {
      const e = [];
      if (l[1]) [0, X].forEach(v => e.push([v, (l[2] - l[0]*v) / l[1]]));
      if (l[0]) [0, Y].forEach(v => e.push([(l[2] - l[1]*v) / l[0], v]));
      const s = e.filter(p => p[0] >= -1e-7 && p[0] <= X+1e-7 && p[1] >= -1e-7 && p[1] <= Y+1e-7).sort((m, n) => m[0]-n[0] || m[1]-n[1]);
      return s.length > 1 ? [s[0], s[s.length-1]] : null;
    };
    let svg = `<svg viewBox="0 0 360 350" direction="ltr" style="width:100%;max-width:520px;display:block;margin:12px auto;font-size:10px;fill:currentColor">`;
    if (!ops.includes('=') && poly.length > 2) svg += `<polygon points="${poly.map(p => `${sx(p[0])},${sy(p[1])}`).join(' ')}" fill="#059669" fill-opacity="0.2"/>`;
    svg += `<path d="M40 20V320H340" fill="none" stroke="currentColor"/><text x="343" y="324">X1</text><text x="30" y="14">X2</text><text x="28" y="334">0</text><text x="325" y="334">${fmt(X,1)}</text><text x="4" y="24">${fmt(Y,1)}</text>`;
    lines.forEach((l, i) => {
      const s = seg(l);
      if (s) svg += `<line x1="${sx(s[0][0])}" y1="${sy(s[0][1])}" x2="${sx(s[1][0])}" y2="${sy(s[1][1])}" stroke="${colors[i%6]}" stroke-width="2"/><text x="${sx((s[0][0]+s[1][0])/2)+4}" y="${sy((s[0][1]+s[1][1])/2)-4}">${l[3]}</text>`;
    });
    pts.forEach((p, i) => { svg += `<circle cx="${sx(p[0])}" cy="${sy(p[1])}" r="3"/><text x="${sx(p[0])+5}" y="${sy(p[1])-5}">P${i+1}</text>`; });
    svg += `<circle cx="${sx(opt[0])}" cy="${sy(opt[1])}" r="6" fill="#059669"/></svg>`;
    const rows = pts.map((p, i) => `<tr><td>P${i+1}</td><td class="mono-ltr">${fmt(p[0],3)}</td><td class="mono-ltr">${fmt(p[1],3)}</td><td class="mono-ltr">${fmt(c[0]*p[0] + c[1]*p[1],3)}</td></tr>`).join('');
    return `<h3>${tr('الحل البياني', 'Graphical solution')}</h3>${svg}<div class="table-wrap"><table><thead><tr><th>${tr('النقطة','Point')}</th><th>X1</th><th>X2</th><th>Z</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  // =========================================================
  // 2. TRANSPORTATION PROBLEM (NW / Least Cost / VAM)
  // =========================================================
  function renderTransport(root) {
    const { sources, dests } = state.transport;
    let html = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('المصادر', 'Sources')}</label><input id="trSrc" type="number" min="2" max="6" value="${sources}"></div>
        <div class="field"><label>${tr('الوجهات', 'Destinations')}</label><input id="trDst" type="number" min="2" max="6" value="${dests}"></div>
        <div class="field wide"><label>${tr('الطريقة', 'Method')}</label>
          <select id="trMethod">
            <option value="vam">${tr('فوجل التقريبية (VAM)', "Vogel's Approx. (VAM)")}</option>
            <option value="lc">${tr('أقل تكلفة (Least Cost)', 'Least Cost')}</option>
            <option value="nw">${tr('الركن الشمالي الغربي (NW)', 'Northwest Corner')}</option>
          </select>
        </div>
        <button type="button" id="trResize" class="btn btn-secondary btn-sm">${esc(t().resize)}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('المصدر \\ الوجهة', 'S \\ D')}</th>
        ${Array.from({length: dests}, (_, j) => `<th>D${j+1}</th>`).join('')}
        <th>${tr('العرض', 'Supply')}</th>
      </tr></thead><tbody>
        ${Array.from({length: sources}, (_, i) => `<tr>
          <td><strong>S${i+1}</strong></td>
          ${Array.from({length: dests}, (_, j) => `<td><input id="tr_c_${i}_${j}" type="number" step="any" placeholder="0"></td>`).join('')}
          <td><input id="tr_s_${i}" type="number" step="any" placeholder="0"></td>
        </tr>`).join('')}
        <tr><td><strong>${tr('الطلب', 'Demand')}</strong></td>
          ${Array.from({length: dests}, (_, j) => `<td><input id="tr_d_${j}" type="number" step="any" placeholder="0"></td>`).join('')}
          <td>—</td>
        </tr>
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;
    root.innerHTML = html;

    el('trResize').addEventListener('click', () => {
      state.transport = {
        sources: Math.min(6, Math.max(2, parseInt(el('trSrc').value, 10) || 3)),
        dests: Math.min(6, Math.max(2, parseInt(el('trDst').value, 10) || 3))
      };
      renderTransport(root);
    });

    bindToolbar(solveTransport, () => {
      state.transport = { sources: 3, dests: 4 };
      renderTransport(root);
      const C = [[19,30,50,10],[70,30,40,60],[40,8,70,20]];
      const S = [7,9,18], D = [5,8,7,14];
      C.forEach((r,i) => { r.forEach((v,j) => el(`tr_c_${i}_${j}`).value = v); el(`tr_s_${i}`).value = S[i]; });
      D.forEach((v,j) => el(`tr_d_${j}`).value = v);
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function solveTransport() {
    const { sources, dests } = state.transport;
    const method = el('trMethod').value;
    const cost = [], sup = [], dem = [];
    for (let i = 0; i < sources; i++) {
      const row = [];
      for (let j = 0; j < dests; j++) {
        const v = num(el(`tr_c_${i}_${j}`));
        if (isNaN(v)) return showError(t().noDataError);
        row.push(v);
      }
      const sv = num(el(`tr_s_${i}`));
      if (isNaN(sv) || sv < 0) return showError(t().invalidError);
      cost.push(row); sup.push(sv);
    }
    for (let j = 0; j < dests; j++) {
      const dv = num(el(`tr_d_${j}`));
      if (isNaN(dv) || dv < 0) return showError(t().invalidError);
      dem.push(dv);
    }

    const totalS = sup.reduce((a,b)=>a+b,0), totalD = dem.reduce((a,b)=>a+b,0);
    let m = sources, n = dests, note = '';
    const rLabels = Array.from({length: m}, (_,i) => `S${i+1}`);
    const cLabels = Array.from({length: n}, (_,j) => `D${j+1}`);
    if (totalS > totalD + 1e-9) {
      cost.forEach(r => r.push(0)); dem.push(totalS - totalD); n++; cLabels.push(tr('وهمي', 'Dummy'));
      note = tr('تمت إضافة عمود طلب وهمي لموازنة النموذج.', 'Added a dummy destination to balance supply/demand.');
    } else if (totalD > totalS + 1e-9) {
      cost.push(new Array(n).fill(0)); sup.push(totalD - totalS); m++; rLabels.push(tr('وهمي', 'Dummy'));
      note = tr('تمت إضافة صف عرض وهمي لموازنة النموذج.', 'Added a dummy source to balance supply/demand.');
    }

    const alloc = Array.from({length: m}, () => new Array(n).fill(0));
    const remS = sup.slice(), remD = dem.slice();

    if (method === 'nw') {
      let i = 0, j = 0;
      while (i < m && j < n) {
        const q = Math.min(remS[i], remD[j]);
        alloc[i][j] = q; remS[i] -= q; remD[j] -= q;
        if (remS[i] <= 1e-9 && i < m) i++; else j++;
      }
    } else if (method === 'lc') {
      const rowDone = new Array(m).fill(false), colDone = new Array(n).fill(false);
      while (true) {
        let bi = -1, bj = -1, best = Infinity;
        for (let i = 0; i < m; i++) if (!rowDone[i]) {
          for (let j = 0; j < n; j++) if (!colDone[j] && cost[i][j] < best) { best = cost[i][j]; bi = i; bj = j; }
        }
        if (bi === -1) break;
        const q = Math.min(remS[bi], remD[bj]);
        alloc[bi][bj] = q; remS[bi] -= q; remD[bj] -= q;
        if (remS[bi] <= 1e-9) rowDone[bi] = true;
        if (remD[bj] <= 1e-9) colDone[bj] = true;
      }
    } else { // VAM
      const rowDone = new Array(m).fill(false), colDone = new Array(n).fill(false);
      while (true) {
        const actR = [], actC = [];
        for (let i = 0; i < m; i++) if (!rowDone[i]) actR.push(i);
        for (let j = 0; j < n; j++) if (!colDone[j]) actC.push(j);
        if (!actR.length || !actC.length) break;

        let pickIsRow = true, pickIdx = actR[0], bestPen = -1;
        for (const i of actR) {
          const vals = actC.map(j => cost[i][j]).sort((a,b)=>a-b);
          const pen = vals.length >= 2 ? vals[1] - vals[0] : vals[0];
          if (pen > bestPen) { bestPen = pen; pickIsRow = true; pickIdx = i; }
        }
        for (const j of actC) {
          const vals = actR.map(i => cost[i][j]).sort((a,b)=>a-b);
          const pen = vals.length >= 2 ? vals[1] - vals[0] : vals[0];
          if (pen > bestPen) { bestPen = pen; pickIsRow = false; pickIdx = j; }
        }
        let bi = -1, bj = -1, minC = Infinity;
        if (pickIsRow) {
          bi = pickIdx;
          for (const j of actC) if (cost[bi][j] < minC) { minC = cost[bi][j]; bj = j; }
        } else {
          bj = pickIdx;
          for (const i of actR) if (cost[i][bj] < minC) { minC = cost[i][bj]; bi = i; }
        }
        const q = Math.min(remS[bi], remD[bj]);
        alloc[bi][bj] = q; remS[bi] -= q; remD[bj] -= q;
        if (remS[bi] <= 1e-9) rowDone[bi] = true;
        if (remD[bj] <= 1e-9) colDone[bj] = true;
      }
    }

    // MODI optimality test and improvement (u-v method)
    const basic = new Set(), par = Array.from({length: m + n}, (_, k) => k);
    const root_ = k => par[k] === k ? k : (par[k] = root_(par[k]));
    const join = (i, j) => { const a = root_(i), z = root_(m + j); if (a === z) return false; par[a] = z; basic.add(i * n + j); return true; };
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) if (alloc[i][j] > 1e-9) join(i, j);
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) if (basic.size < m + n - 1) join(i, j);
    const sum = () => alloc.reduce((s, r, i) => s + r.reduce((t, q, j) => t + q * cost[i][j], 0), 0);
    let modi = `<h3>${tr('التحسين بطريقة MODI', 'MODI improvement')}</h3><p>${tr('تكلفة الحل الابتدائي', 'Initial cost')}: ${fmt(sum())}</p>`;
    for (let it = 1; it <= 50; it++) {
      const u = [0], w = [];
      for (let k = 0; k < m + n; k++) basic.forEach(c => { const i = Math.floor(c / n), j = c % n; if (u[i] !== undefined) w[j] = cost[i][j] - u[i]; else if (w[j] !== undefined) u[i] = cost[i][j] - w[j]; });
      let best = -1e-7, ei = -1, ej = -1;
      for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const d = cost[i][j] - u[i] - w[j]; if (!basic.has(i * n + j) && d < best) { best = d; ei = i; ej = j; } }
      if (ei < 0) break;
      const walk = (node, seen) => {
        if (node === m + ej) return [];
        for (const c of basic) {
          const i = Math.floor(c / n), j = c % n, next = node === i ? m + j : node === m + j ? i : -1;
          if (next < 0 || seen.has(next)) continue;
          seen.add(next); const p = walk(next, seen); if (p) return [c, ...p];
        }
        return null;
      };
      const path = walk(ei, new Set([ei]));
      const minus = path.filter((_, k) => k % 2 === 0), at = c => alloc[Math.floor(c / n)][c % n];
      const theta = Math.min(...minus.map(at)), out = minus.find(c => at(c) === theta);
      path.forEach((c, k) => { alloc[Math.floor(c / n)][c % n] += k % 2 ? theta : -theta; });
      alloc[ei][ej] += theta; basic.delete(out); basic.add(ei * n + ej);
      modi += `<p>${tr('تحسين', 'Step')} ${it}: ${tr('الخلية الداخلة', 'entering cell')} (${ei + 1},${ej + 1}), Δ=${fmt(best)}, θ=${fmt(theta)}, ${tr('التكلفة', 'cost')}=${fmt(sum())}</p>`;
    }

    let totalCost = 0;
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) totalCost += alloc[i][j] * cost[i][j];

    let tbl = `<div class="table-wrap"><table><thead><tr><th>${tr('المصدر \\ الوجهة', 'S \\ D')}</th>${cLabels.map(l=>`<th>${esc(l)}</th>`).join('')}</tr></thead><tbody>`;
    for (let i = 0; i < m; i++) {
      tbl += `<tr><td><strong>${esc(rLabels[i])}</strong></td>`;
      for (let j = 0; j < n; j++) {
        const cls = alloc[i][j] > 1e-9 ? 'cell-highlight' : '';
        tbl += `<td class="${cls} mono-ltr">${alloc[i][j] > 1e-9 ? `${fmt(alloc[i][j])} (${fmt(cost[i][j])})` : `<span style="color:var(--text-dim)">0 (${fmt(cost[i][j])})</span>`}</td>`;
      }
      tbl += `</tr>`;
    }
    tbl += `</tbody></table></div>`;
    showResult(kpiHtml([
      { label: tr('إجمالي تكلفة النقل', 'Total Cost'), value: fmt(totalCost) },
      { label: tr('إجمالي الوحدات', 'Total Shipped'), value: fmt(Math.max(totalS, totalD)) }
    ]) + (note ? `<div class="alert alert-info">${esc(note)}</div>` : '') + tbl + modi);
  }

  // =========================================================
  // 3. ASSIGNMENT PROBLEM (Hungarian Algorithm)
  // =========================================================
  function renderAssign(root) {
    const { rows, cols } = state.assign;
    let html = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('الصفوف', 'Rows')}</label><input id="asRows" type="number" min="2" max="6" value="${rows}"></div>
        <div class="field"><label>${tr('الأعمدة', 'Columns')}</label><input id="asCols" type="number" min="2" max="6" value="${cols}"></div>
        <div class="field wide"><label>${tr('الهدف', 'Objective')}</label>
          <select id="asSense">
            <option value="min">${tr('تقليص التكلفة (Min)', 'Minimize Cost')}</option>
            <option value="max">${tr('تعظيم الربح (Max)', 'Maximize Profit')}</option>
          </select>
        </div>
        <button type="button" id="asResize" class="btn btn-secondary btn-sm">${esc(t().resize)}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('الموظف \\ المهمة', 'Worker \\ Task')}</th>
        ${Array.from({length: cols}, (_, j) => `<th>T${j+1}</th>`).join('')}
      </tr></thead><tbody>
        ${Array.from({length: rows}, (_, i) => `<tr><td><strong>W${i+1}</strong></td>
          ${Array.from({length: cols}, (_, j) => `<td><input id="as_${i}_${j}" type="number" step="any" placeholder="0"></td>`).join('')}
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;
    root.innerHTML = html;

    el('asResize').addEventListener('click', () => {
      state.assign = {
        rows: Math.min(6, Math.max(2, parseInt(el('asRows').value, 10) || 3)),
        cols: Math.min(6, Math.max(2, parseInt(el('asCols').value, 10) || 3))
      };
      renderAssign(root);
    });
    bindToolbar(solveAssign, () => {
      state.assign = { rows: 3, cols: 3 };
      renderAssign(root);
      el('asSense').value = 'min';
      const ex = [[9,2,7],[6,4,3],[5,8,1]];
      ex.forEach((r,i)=>r.forEach((v,j)=>el(`as_${i}_${j}`).value=v));
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function hungarianMin(matrix) {
    // 1-indexed standard O(n^3) Hungarian algorithm
    const n = matrix.length;
    const u = new Array(n + 1).fill(0), v = new Array(n + 1).fill(0);
    const p = new Array(n + 1).fill(0), way = new Array(n + 1).fill(0);
    for (let i = 1; i <= n; i++) {
      p[0] = i;
      let j0 = 0;
      const minv = new Array(n + 1).fill(Infinity);
      const used = new Array(n + 1).fill(false);
      do {
        used[j0] = true;
        const i0 = p[j0];
        let delta = Infinity, j1 = 0;
        for (let j = 1; j <= n; j++) {
          if (!used[j]) {
            const cur = matrix[i0 - 1][j - 1] - u[i0] - v[j];
            if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
            if (minv[j] < delta) { delta = minv[j]; j1 = j; }
          }
        }
        for (let j = 0; j <= n; j++) {
          if (used[j]) { u[p[j]] += delta; v[j] -= delta; }
          else minv[j] -= delta;
        }
        j0 = j1;
      } while (p[j0] !== 0);
      do {
        const j1 = way[j0];
        p[j0] = p[j1];
        j0 = j1;
      } while (j0 !== 0);
    }
    const assign = new Array(n).fill(-1);
    for (let j = 1; j <= n; j++) if (p[j] >= 1) assign[p[j] - 1] = j - 1;
    return assign;
  }

  function solveAssign() {
    const { rows, cols } = state.assign;
    const sense = el('asSense').value;
    const orig = [];
    let maxVal = -Infinity;
    for (let i = 0; i < rows; i++) {
      const r = [];
      for (let j = 0; j < cols; j++) {
        const v = num(el(`as_${i}_${j}`));
        if (isNaN(v)) return showError(t().noDataError);
        r.push(v); if (v > maxVal) maxVal = v;
      }
      orig.push(r);
    }
    const n = Math.max(rows, cols);
    const mat = Array.from({length: n}, (_, i) => Array.from({length: n}, (_, j) => {
      if (i >= rows || j >= cols) return sense === 'max' ? maxVal : 0;
      return sense === 'max' ? maxVal - orig[i][j] : orig[i][j];
    }));
    const perm = hungarianMin(mat);
    let total = 0;
    const pairs = [];
    for (let i = 0; i < rows; i++) {
      const j = perm[i];
      if (j >= 0 && j < cols) {
        total += orig[i][j];
        pairs.push([i, j, orig[i][j]]);
      }
    }
    let tbl = `<div class="table-wrap"><table><thead><tr><th></th>${Array.from({length: cols}, (_,j)=>`<th>T${j+1}</th>`).join('')}</tr></thead><tbody>`;
    for (let i = 0; i < rows; i++) {
      tbl += `<tr><td><strong>W${i+1}</strong></td>`;
      for (let j = 0; j < cols; j++) {
        const picked = perm[i] === j;
        tbl += `<td class="${picked ? 'cell-highlight' : ''} mono-ltr">${fmt(orig[i][j])}${picked ? ' ✓' : ''}</td>`;
      }
      tbl += `</tr>`;
    }
    tbl += `</tbody></table></div>`;
    showResult(kpiHtml([
      { label: sense === 'max' ? tr('أقصى قيمة إجمالية', 'Max Total') : tr('أقل تكلفة إجمالية', 'Min Total'), value: fmt(total) },
      { label: tr('عدد التعيينات', 'Assignments'), value: String(pairs.length) }
    ]) + tbl);
  }

  // =========================================================
  // 4. BREAK-EVEN ANALYSIS
  // =========================================================
  function renderBreakEven(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field"><label>${tr('التكاليف الثابتة (FC)', 'Fixed Cost (FC)')}</label><input id="beFC" type="number" step="any" placeholder="0"></div>
        <div class="field"><label>${tr('التكلفة المتغيرة للوحدة (VC)', 'Variable Cost / Unit (VC)')}</label><input id="beVC" type="number" step="any" placeholder="0"></div>
        <div class="field"><label>${tr('سعر بيع الوحدة (P)', 'Selling Price / Unit (P)')}</label><input id="beP" type="number" step="any" placeholder="0"></div>
        <div class="field"><label>${tr('الربح المستهدف (اختياري)', 'Target Profit (Optional)')}</label><input id="beTP" type="number" step="any" placeholder="0"></div>
        <div class="field"><label>${tr('الكمية المتوقعة (اختياري)', 'Expected Units (Optional)')}</label><input id="beQ" type="number" step="any" placeholder="0"></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const fc = num(el('beFC')), vc = num(el('beVC')), p = num(el('beP'));
      const tp = num(el('beTP')), q = num(el('beQ'));
      if (isNaN(fc) || isNaN(vc) || isNaN(p)) return showError(t().noDataError);
      const cm = p - vc;
      if (cm <= 0) return showError(tr('سعر البيع يجب أن يكون أكبر من التكلفة المتغيرة.', 'Price must exceed variable cost.'));
      const beUnits = fc / cm;
      const cmRatio = cm / p;
      const beRev = beUnits * p;
      const kpis = [
        { label: tr('هامش المساهمة للوحدة', 'Contribution Margin'), value: fmt(cm) },
        { label: tr('نسبة هامش المساهمة', 'CM Ratio'), value: `${fmt(cmRatio * 100)}%` },
        { label: tr('نقطة التعادل (وحدة)', 'Break-Even (Units)'), value: fmt(beUnits) },
        { label: tr('نقطة التعادل (قيمة)', 'Break-Even (Revenue)'), value: fmt(beRev) }
      ];
      if (!isNaN(tp)) {
        const reqU = (fc + tp) / cm;
        kpis.push({ label: tr('كمية الربح المستهدف', 'Units for Target Profit'), value: fmt(reqU) });
        kpis.push({ label: tr('مبيعات الربح المستهدف', 'Sales for Target Profit'), value: fmt(reqU * p) });
      }
      if (!isNaN(q)) {
        const profit = q * cm - fc;
        kpis.push({ label: tr('الربح عند الكمية المتوقعة', 'Profit at Expected Qty'), value: fmt(profit) });
        kpis.push({ label: tr('هامش الأمان (وحدة)', 'Margin of Safety'), value: fmt(q - beUnits) });
      }
      showResult(kpiHtml(kpis));
    }, () => {
      el('beFC').value = 50000; el('beVC').value = 30; el('beP').value = 55; el('beTP').value = 25000; el('beQ').value = 3500;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // =========================================================
  // 5. INVENTORY MANAGEMENT (EOQ / EPQ / ROP)
  // =========================================================
  function renderInventory(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field"><label>${tr('الطلب السنوي (D)', 'Annual Demand (D)')}</label><input id="invD" type="number" step="any" placeholder="0"></div>
        <div class="field"><label>${tr('تكلفة الطلبية (S)', 'Order / Setup Cost (S)')}</label><input id="invS" type="number" step="any" placeholder="0"></div>
        <div class="field"><label>${tr('تكلفة التخزين للوحدة (H)', 'Holding Cost / Unit (H)')}</label><input id="invH" type="number" step="any" placeholder="0"></div>
        <div class="field"><label>${tr('سعر الوحدة (اختياري)', 'Unit Cost (Optional)')}</label><input id="invC" type="number" step="any" placeholder="0"></div>
        <div class="field"><label>${tr('أيام العمل بالسنة (اختياري)', 'Working Days/Yr')}</label><input id="invDays" type="number" step="any" placeholder="250"></div>
        <div class="field"><label>${tr('مدة التوريد بالأيام (اختياري)', 'Lead Time (Days)')}</label><input id="invLT" type="number" step="any" placeholder="0"></div>
        <div class="field"><label>${tr('معدل الإنتاج السنوي p (اختياري)', 'Annual Production p (EPQ)')}</label><input id="invP" type="number" step="any" placeholder=""></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const D = num(el('invD')), S = num(el('invS')), H = num(el('invH'));
      const C = num(el('invC')), days = num(el('invDays')), lt = num(el('invLT')), p = num(el('invP'));
      if (isNaN(D) || isNaN(S) || isNaN(H)) return showError(t().noDataError);
      if (D <= 0 || S <= 0 || H <= 0) return showError(t().invalidError);
      let Q, maxInv, holdCost, orderCost, modeLabel;
      if (!isNaN(p) && p > D) {
        Q = Math.sqrt((2 * D * S) / (H * (1 - D / p)));
        maxInv = Q * (1 - D / p);
        holdCost = (maxInv / 2) * H;
        orderCost = (D / Q) * S;
        modeLabel = 'EPQ';
      } else {
        Q = Math.sqrt((2 * D * S) / H);
        maxInv = Q;
        holdCost = (Q / 2) * H;
        orderCost = (D / Q) * S;
        modeLabel = 'EOQ';
      }
      const ordersPerYr = D / Q;
      const totalInvCost = holdCost + orderCost;
      const kpis = [
        { label: `${tr('الكمية المثلى', 'Optimal Qty')} (${modeLabel})`, value: fmt(Q) },
        { label: tr('عدد الطلبات سنوياً', 'Orders / Year'), value: fmt(ordersPerYr) },
        { label: tr('أقصى مخزون', 'Max Inventory'), value: fmt(maxInv) },
        { label: tr('تكلفة الطلب السنوية', 'Annual Ordering Cost'), value: fmt(orderCost) },
        { label: tr('تكلفة التخزين السنوية', 'Annual Holding Cost'), value: fmt(holdCost) },
        { label: tr('إجمالي تكلفة المخزون', 'Total Inv. Cost'), value: fmt(totalInvCost) }
      ];
      if (!isNaN(C) && C > 0) kpis.push({ label: tr('التكلفة الكلية شاملة الشراء', 'Total Cost incl. Purchase'), value: fmt(totalInvCost + D * C) });
      if (!isNaN(days) && days > 0) {
        kpis.push({ label: tr('مدة الدورة (يوم)', 'Cycle Time (Days)'), value: fmt(days / ordersPerYr) });
        if (!isNaN(lt) && lt >= 0) kpis.push({ label: tr('نقطة إعادة الطلب (ROP)', 'Reorder Point (ROP)'), value: fmt((D / days) * lt) });
      }
      showResult(kpiHtml(kpis));
    }, () => {
      el('invD').value = 12000; el('invS').value = 150; el('invH').value = 4; el('invC').value = 25; el('invDays').value = 300; el('invLT').value = 5; el('invP').value = '';
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // =========================================================
  // 6. DECISION ANALYSIS
  // =========================================================
  function renderDecision(root) {
    const { alts, states } = state.decision;
    let html = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('البدائل', 'Alternatives')}</label><input id="decA" type="number" min="2" max="6" value="${alts}"></div>
        <div class="field"><label>${tr('حالات الطبيعة', 'States')}</label><input id="decS" type="number" min="2" max="6" value="${states}"></div>
        <div class="field"><label>${tr('معامل α (Hurwicz)', 'Hurwicz α')}</label><input id="decAlpha" type="number" min="0" max="1" step="0.05" placeholder="0.6"></div>
        <button type="button" id="decResize" class="btn btn-secondary btn-sm">${esc(t().resize)}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('البديل \\ الحالة', 'Alt \\ State')}</th>
        ${Array.from({length: states}, (_, j) => `<th>S${j+1}</th>`).join('')}
      </tr></thead><tbody>
        ${Array.from({length: alts}, (_, i) => `<tr><td><strong>A${i+1}</strong></td>
          ${Array.from({length: states}, (_, j) => `<td><input id="dec_${i}_${j}" type="number" step="any" placeholder="0"></td>`).join('')}
        </tr>`).join('')}
        <tr><td><strong>P(S<sub>j</sub>)</strong></td>
          ${Array.from({length: states}, (_, j) => `<td><input id="dec_p_${j}" type="number" step="any" min="0" max="1" placeholder="${tr('اختياري', 'opt')}"></td>`).join('')}
        </tr>
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;
    root.innerHTML = html;

    el('decResize').addEventListener('click', () => {
      state.decision = {
        alts: Math.min(6, Math.max(2, parseInt(el('decA').value, 10) || 3)),
        states: Math.min(6, Math.max(2, parseInt(el('decS').value, 10) || 3))
      };
      renderDecision(root);
    });
    bindToolbar(solveDecision, () => {
      state.decision = { alts: 3, states: 3 };
      renderDecision(root);
      el('decAlpha').value = 0.6;
      const ex = [[200, 100, -20], [140, 120, 40], [60, 60, 60]];
      const probs = [0.3, 0.5, 0.2];
      ex.forEach((r,i)=>r.forEach((v,j)=>el(`dec_${i}_${j}`).value=v));
      probs.forEach((v,j)=>el(`dec_p_${j}`).value=v);
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function solveDecision() {
    const { alts, states } = state.decision;
    const alphaRaw = num(el('decAlpha'));
    const alpha = isNaN(alphaRaw) ? 0.5 : Math.min(1, Math.max(0, alphaRaw));
    const M = [];
    for (let i = 0; i < alts; i++) {
      const r = [];
      for (let j = 0; j < states; j++) {
        const v = num(el(`dec_${i}_${j}`));
        if (isNaN(v)) return showError(t().noDataError);
        r.push(v);
      }
      M.push(r);
    }
    const probs = [];
    let hasProbs = true;
    for (let j = 0; j < states; j++) {
      const p = num(el(`dec_p_${j}`));
      if (isNaN(p)) { hasProbs = false; break; }
      probs.push(p);
    }
    if (hasProbs && Math.abs(probs.reduce((a,b)=>a+b,0) - 1) > 0.02) {
      return showError(tr('مجموع الاحتمالات يجب أن يساوي 1.', 'Probabilities must sum to 1.'));
    }

    const colMax = Array.from({length: states}, (_, j) => Math.max(...M.map(r => r[j])));
    const rowsData = M.map((r, i) => {
      const mx = Math.max(...r), mn = Math.min(...r);
      const lap = r.reduce((a,b)=>a+b,0) / states;
      const hur = alpha * mx + (1 - alpha) * mn;
      const maxReg = Math.max(...r.map((v, j) => colMax[j] - v));
      const emv = hasProbs ? r.reduce((acc, v, j) => acc + v * probs[j], 0) : null;
      return { name: `A${i+1}`, mx, mn, lap, hur, maxReg, emv };
    });

    const pickMax = (key) => rowsData.reduce((a,b) => b[key] > a[key] ? b : a);
    const pickMin = (key) => rowsData.reduce((a,b) => b[key] < a[key] ? b : a);

    const kpis = [
      { label: 'Maximax', value: `${pickMax('mx').name} (${fmt(pickMax('mx').mx)})` },
      { label: 'Maximin', value: `${pickMax('mn').name} (${fmt(pickMax('mn').mn)})` },
      { label: 'Laplace', value: `${pickMax('lap').name} (${fmt(pickMax('lap').lap)})` },
      { label: `Hurwicz (α=${fmt(alpha)})`, value: `${pickMax('hur').name} (${fmt(pickMax('hur').hur)})` },
      { label: 'Minimax Regret', value: `${pickMin('maxReg').name} (${fmt(pickMin('maxReg').maxReg)})` }
    ];
    if (hasProbs) {
      const bestEmv = pickMax('emv');
      const evwPI = probs.reduce((acc, p, j) => acc + p * colMax[j], 0);
      kpis.push({ label: 'EMV', value: `${bestEmv.name} (${fmt(bestEmv.emv)})` });
      kpis.push({ label: 'EVPI', value: fmt(evwPI - bestEmv.emv) });
    }

    let tbl = `<div class="table-wrap"><table><thead><tr><th>${tr('البديل', 'Alt')}</th><th>Max</th><th>Min</th><th>Laplace</th><th>Hurwicz</th><th>Max Regret</th>${hasProbs?'<th>EMV</th>':''}</tr></thead><tbody>`;
    rowsData.forEach(d => {
      tbl += `<tr><td><strong>${d.name}</strong></td><td class="mono-ltr">${fmt(d.mx)}</td><td class="mono-ltr">${fmt(d.mn)}</td><td class="mono-ltr">${fmt(d.lap)}</td><td class="mono-ltr">${fmt(d.hur)}</td><td class="mono-ltr">${fmt(d.maxReg)}</td>${hasProbs?`<td class="mono-ltr">${fmt(d.emv)}</td>`:''}</tr>`;
    });
    tbl += `</tbody></table></div>`;
    showResult(kpiHtml(kpis) + tbl);
  }

  // =========================================================
  // 7. PROJECT MANAGEMENT (PERT / CPM)
  // =========================================================
  function renderPert(root) {
    const { tasks } = state.pert;
    let html = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد الأنشطة', 'Activities')}</label><input id="ptCount" type="number" min="2" max="12" value="${tasks}"></div>
        <button type="button" id="ptResize" class="btn btn-secondary btn-sm">${esc(t().resize)}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('النشاط', 'ID')}</th>
        <th>${tr('السابق (بفاصلة)', 'Predecessors')}</th>
        <th>a / ${tr('الزمن', 'Time')}</th>
        <th>m (${tr('اختياري', 'opt')})</th>
        <th>b (${tr('اختياري', 'opt')})</th>
      </tr></thead><tbody>
        ${Array.from({length: tasks}, (_, i) => `<tr>
          <td><input id="pt_id_${i}" type="text" placeholder="${String.fromCharCode(65+i)}"></td>
          <td><input id="pt_pre_${i}" type="text" placeholder="-"></td>
          <td><input id="pt_a_${i}" type="number" step="any" placeholder="0"></td>
          <td><input id="pt_m_${i}" type="number" step="any" placeholder=""></td>
          <td><input id="pt_b_${i}" type="number" step="any" placeholder=""></td>
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;
    root.innerHTML = html;

    el('ptResize').addEventListener('click', () => {
      state.pert = { tasks: Math.min(12, Math.max(2, parseInt(el('ptCount').value, 10) || 4)) };
      renderPert(root);
    });
    bindToolbar(solvePert, () => {
      state.pert = { tasks: 5 };
      renderPert(root);
      const ex = [['A','',2,4,6],['B','A',3,5,7],['C','A',1,2,3],['D','B,C',2,3,10],['E','D',1,2,3]];
      ex.forEach((r,i)=>{
        el(`pt_id_${i}`).value = r[0]; el(`pt_pre_${i}`).value = r[1];
        el(`pt_a_${i}`).value = r[2]; el(`pt_m_${i}`).value = r[3]; el(`pt_b_${i}`).value = r[4];
      });
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function solvePert() {
    const { tasks } = state.pert;
    const nodes = [], byId = {};
    for (let i = 0; i < tasks; i++) {
      const id = (el(`pt_id_${i}`).value.trim() || String.fromCharCode(65 + i)).toUpperCase();
      const preStr = el(`pt_pre_${i}`).value.trim();
      const a = num(el(`pt_a_${i}`)), m = num(el(`pt_m_${i}`)), b = num(el(`pt_b_${i}`));
      if (isNaN(a)) return showError(t().noDataError);
      const isPert = !isNaN(m) && !isNaN(b);
      const te = isPert ? (a + 4 * m + b) / 6 : a;
      const vari = isPert ? Math.pow((b - a) / 6, 2) : 0;
      const preds = preStr && preStr !== '-' ? preStr.split(/[,،\s]+/).map(s=>s.trim().toUpperCase()).filter(Boolean) : [];
      const nd = { id, preds, succs: [], te, vari, es: 0, ef: 0, ls: 0, lf: 0, slack: 0, isPert };
      nodes.push(nd); byId[id] = nd;
    }
    for (const nd of nodes) {
      for (const p of nd.preds) {
        if (!byId[p]) return showError(`${tr('النشاط السابق غير موجود:', 'Unknown predecessor:')} ${p}`);
        byId[p].succs.push(nd.id);
      }
    }
    // Kahn topological sort
    const indeg = {};
    nodes.forEach(n => indeg[n.id] = n.preds.length);
    const q = nodes.filter(n => indeg[n.id] === 0).map(n => n.id);
    const order = [];
    while (q.length) {
      const id = q.shift(); order.push(id);
      byId[id].succs.forEach(s => { indeg[s]--; if (indeg[s] === 0) q.push(s); });
    }
    if (order.length !== nodes.length) return showError(tr('يوجد اعتماد دائري في الأنشطة.', 'Cycle detected in project network.'));

    // Forward pass
    for (const id of order) {
      const nd = byId[id];
      nd.es = nd.preds.length ? Math.max(...nd.preds.map(p => byId[p].ef)) : 0;
      nd.ef = nd.es + nd.te;
    }
    const projDur = Math.max(...nodes.map(n => n.ef));
    // Backward pass
    for (let k = order.length - 1; k >= 0; k--) {
      const nd = byId[order[k]];
      nd.lf = nd.succs.length ? Math.min(...nd.succs.map(s => byId[s].ls)) : projDur;
      nd.ls = nd.lf - nd.te;
      nd.slack = nd.ls - nd.es;
    }
    const crit = nodes.filter(n => Math.abs(n.slack) < 1e-6);
    const critVar = crit.reduce((acc, n) => acc + n.vari, 0);

    let tbl = `<div class="table-wrap"><table><thead><tr>
      <th>ID</th><th>${tr('الزمن', 'Time')}</th><th>ES</th><th>EF</th><th>LS</th><th>LF</th><th>Slack</th><th>${tr('حرج', 'Critical')}</th>
    </tr></thead><tbody>`;
    nodes.forEach(n => {
      const isC = Math.abs(n.slack) < 1e-6;
      tbl += `<tr class="${isC ? 'cell-critical' : ''}">
        <td><strong>${esc(n.id)}</strong></td><td class="mono-ltr">${fmt(n.te)}</td>
        <td class="mono-ltr">${fmt(n.es)}</td><td class="mono-ltr">${fmt(n.ef)}</td>
        <td class="mono-ltr">${fmt(n.ls)}</td><td class="mono-ltr">${fmt(n.lf)}</td>
        <td class="mono-ltr">${fmt(n.slack)}</td><td>${isC ? '✓' : '—'}</td>
      </tr>`;
    });
    tbl += `</tbody></table></div>`;
    const kpis = [
      { label: tr('مدة المشروع المتوقعة', 'Project Duration'), value: fmt(projDur) },
      { label: tr('الأنشطة الحرجة', 'Critical Path'), value: crit.map(n=>n.id).join(' → ') }
    ];
    if (crit.some(n => n.isPert)) {
      kpis.push({ label: tr('تباين المسار الحرج', 'Critical Variance'), value: fmt(critVar, 3) });
      kpis.push({ label: tr('الانحراف المعياري σ', 'Std Dev σ'), value: fmt(Math.sqrt(critVar), 3) });
    }
    const end = Math.max(...nodes.map(n => n.ef)) || 1;
    showResult(kpiHtml(kpis) + tbl + '<h3>Gantt</h3><div dir="ltr">' + nodes.map(n => `<div style="display:flex;gap:6px;margin:4px 0"><b style="width:28px">${esc(n.id)}</b><div style="flex:1"><div style="margin-left:${n.es / end * 100}%;width:${n.te / end * 100}%;height:14px;background:${Math.abs(n.slack) < 1e-6 ? '#dc2626' : '#059669'}"></div></div></div>`).join('') + '</div>');
  }

  // =========================================================
  // 8. QUEUEING THEORY (M/M/1 & M/M/c)
  // =========================================================
  function renderQueue(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field"><label>${tr('معدل الوصول (λ)', 'Arrival Rate (λ)')}</label><input id="qLam" type="number" step="any" placeholder="0"></div>
        <div class="field"><label>${tr('معدل الخدمة للخادم (μ)', 'Service Rate / Server (μ)')}</label><input id="qMu" type="number" step="any" placeholder="0"></div>
        <div class="field"><label>${tr('عدد الخوادم (c)', 'Servers (c)')}</label><input id="qC" type="number" min="1" max="20" step="1" placeholder="1"></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    const fact = (k) => { let r = 1; for (let i = 2; i <= k; i++) r *= i; return r; };
    bindToolbar(() => {
      const lam = num(el('qLam')), mu = num(el('qMu')), c = parseInt(el('qC').value || '1', 10);
      if (isNaN(lam) || isNaN(mu) || isNaN(c)) return showError(t().noDataError);
      if (lam <= 0 || mu <= 0 || c < 1) return showError(t().invalidError);
      if (lam >= c * mu) return showError(tr('النظام غير مستقر لأن λ ≥ c·μ.', 'Unstable queue: λ must be less than c·μ.'));
      const a = lam / mu;
      const rho = lam / (c * mu);
      let P0, Lq;
      if (c === 1) {
        P0 = 1 - rho;
        Lq = (rho * rho) / (1 - rho);
      } else {
        let sum = 0;
        for (let n = 0; n < c; n++) sum += Math.pow(a, n) / fact(n);
        sum += (Math.pow(a, c) / (fact(c) * (1 - rho)));
        P0 = 1 / sum;
        Lq = (P0 * Math.pow(a, c) * rho) / (fact(c) * Math.pow(1 - rho, 2));
      }
      const Ls = Lq + a;
      const Wq = Lq / lam;
      const Ws = Wq + 1 / mu;
      showResult(kpiHtml([
        { label: tr('معدل الإشغال ρ', 'Utilization ρ'), value: `${fmt(rho * 100)}%` },
        { label: tr('احتمال فراغ النظام P0', 'Idle Prob. P0'), value: `${fmt(P0 * 100)}%` },
        { label: tr('طول الصف Lq', 'Avg Queue Lq'), value: fmt(Lq, 3) },
        { label: tr('العدد بالنظام Ls', 'Avg System Ls'), value: fmt(Ls, 3) },
        { label: tr('زمن الانتظار Wq', 'Wait in Queue Wq'), value: fmt(Wq, 4) },
        { label: tr('الزمن بالنظام Ws', 'Time in System Ws'), value: fmt(Ws, 4) }
      ]));
    }, () => {
      el('qLam').value = 10; el('qMu').value = 6; el('qC').value = 2;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // =========================================================
  // 9. FORECASTING (MA / Exp Smoothing / Linear Regression)
  // =========================================================
  function renderForecast(root) {
    const { periods } = state.forecast;
    let html = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد الفترات', 'Periods')}</label><input id="fcN" type="number" min="3" max="15" value="${periods}"></div>
        <div class="field wide"><label>${tr('الطريقة', 'Method')}</label>
          <select id="fcMethod">
            <option value="ma">${tr('المتوسط المتحرك البسيط (MA)', 'Simple Moving Average')}</option>
            <option value="es">${tr('التمهيد الأسي (ES)', 'Exponential Smoothing')}</option>
            <option value="lr">${tr('الانحدار الخطي (Trend)', 'Linear Regression')}</option>
          </select>
        </div>
        <div class="field"><label>k / α</label><input id="fcParam" type="number" step="any" placeholder="3 / 0.3"></div>
        <button type="button" id="fcResize" class="btn btn-secondary btn-sm">${esc(t().resize)}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('الفترة (t)', 'Period (t)')}</th><th>${tr('القيمة الفعلية (Y)', 'Actual (Y)')}</th>
      </tr></thead><tbody>
        ${Array.from({length: periods}, (_, i) => `<tr><td>${i+1}</td><td><input id="fc_y_${i}" type="number" step="any" placeholder="0"></td></tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;
    root.innerHTML = html;

    el('fcResize').addEventListener('click', () => {
      state.forecast = { periods: Math.min(15, Math.max(3, parseInt(el('fcN').value, 10) || 6)) };
      renderForecast(root);
    });
    bindToolbar(solveForecast, () => {
      state.forecast = { periods: 6 };
      renderForecast(root);
      el('fcMethod').value = 'es';
      el('fcParam').value = 0.3;
      [120, 135, 128, 142, 150, 162].forEach((v, i) => el(`fc_y_${i}`).value = v);
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function solveForecast() {
    const { periods } = state.forecast;
    const method = el('fcMethod').value;
    const param = num(el('fcParam'));
    const Y = [];
    for (let i = 0; i < periods; i++) {
      const v = num(el(`fc_y_${i}`));
      if (isNaN(v)) return showError(t().noDataError);
      Y.push(v);
    }
    const F = new Array(periods).fill(null);
    let nextF = 0;

    if (method === 'ma') {
      const k = Math.max(2, Math.min(periods, Math.round(isNaN(param) ? 3 : param)));
      for (let i = k; i < periods; i++) {
        F[i] = Y.slice(i - k, i).reduce((a,b)=>a+b,0) / k;
      }
      nextF = Y.slice(periods - k).reduce((a,b)=>a+b,0) / k;
    } else if (method === 'es') {
      const alpha = isNaN(param) ? 0.3 : Math.min(1, Math.max(0.01, param));
      F[0] = Y[0];
      for (let i = 1; i < periods; i++) F[i] = alpha * Y[i - 1] + (1 - alpha) * F[i - 1];
      nextF = alpha * Y[periods - 1] + (1 - alpha) * F[periods - 1];
    } else {
      const sx = periods * (periods + 1) / 2;
      const sx2 = periods * (periods + 1) * (2 * periods + 1) / 6;
      const sy = Y.reduce((a,b)=>a+b,0);
      const sxy = Y.reduce((acc, y, i) => acc + (i + 1) * y, 0);
      const b = (periods * sxy - sx * sy) / (periods * sx2 - sx * sx);
      const a = (sy - b * sx) / periods;
      for (let i = 0; i < periods; i++) F[i] = a + b * (i + 1);
      nextF = a + b * (periods + 1);
    }

    let nErr = 0, sumAbs = 0, sumSq = 0, sumP = 0;
    for (let i = 0; i < periods; i++) {
      if (F[i] !== null) {
        const e = Y[i] - F[i];
        if (i === 0 && method === 'es') continue;
        sumAbs += Math.abs(e); sumSq += e * e;
        if (Y[i] !== 0) sumP += Math.abs(e / Y[i]);
        nErr++;
      }
    }
    let tbl = `<div class="table-wrap"><table><thead><tr><th>t</th><th>Actual</th><th>Forecast</th><th>Error</th></tr></thead><tbody>`;
    for (let i = 0; i < periods; i++) {
      tbl += `<tr><td>${i+1}</td><td class="mono-ltr">${fmt(Y[i])}</td><td class="mono-ltr">${F[i] !== null ? fmt(F[i]) : '—'}</td><td class="mono-ltr">${F[i] !== null ? fmt(Y[i] - F[i]) : '—'}</td></tr>`;
    }
    tbl += `<tr class="cell-highlight"><td><strong>${periods+1}</strong></td><td>—</td><td class="mono-ltr"><strong>${fmt(nextF)}</strong></td><td>—</td></tr></tbody></table></div>`;
    showResult(kpiHtml([
      { label: tr(`تنبؤ الفترة ${periods+1}`, `Forecast (t=${periods+1})`), value: fmt(nextF) },
      { label: 'MAD', value: nErr ? fmt(sumAbs / nErr) : '—' },
      { label: 'MSE', value: nErr ? fmt(sumSq / nErr) : '—' },
      { label: 'MAPE', value: nErr ? `${fmt((sumP / nErr) * 100)}%` : '—' }
    ]) + tbl);
  }

  // =========================================================
  // 10. GAME THEORY (Saddle Point + 2x2 Mixed)
  // =========================================================
  function renderGame(root) {
    const { rows, cols } = state.game;
    let html = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('استراتيجيات اللاعب A', 'Player A Rows')}</label><input id="gmR" type="number" min="2" max="5" value="${rows}"></div>
        <div class="field"><label>${tr('استراتيجيات اللاعب B', 'Player B Cols')}</label><input id="gmC" type="number" min="2" max="5" value="${cols}"></div>
        <button type="button" id="gmResize" class="btn btn-secondary btn-sm">${esc(t().resize)}</button>
      </div>
      <div class="table-wrap"><table><thead><tr><th>A \\ B</th>${Array.from({length: cols}, (_, j)=>`<th>B${j+1}</th>`).join('')}</tr></thead><tbody>
        ${Array.from({length: rows}, (_, i)=>`<tr><td><strong>A${i+1}</strong></td>${Array.from({length: cols}, (_, j)=>`<td><input id="gm_${i}_${j}" type="number" step="any" placeholder="0"></td>`).join('')}</tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;
    root.innerHTML = html;

    el('gmResize').addEventListener('click', () => {
      state.game = {
        rows: Math.min(5, Math.max(2, parseInt(el('gmR').value, 10) || 2)),
        cols: Math.min(5, Math.max(2, parseInt(el('gmC').value, 10) || 2))
      };
      renderGame(root);
    });
    bindToolbar(() => {
      const M = [];
      for (let i = 0; i < rows; i++) {
        const r = [];
        for (let j = 0; j < cols; j++) {
          const v = num(el(`gm_${i}_${j}`));
          if (isNaN(v)) return showError(t().noDataError);
          r.push(v);
        }
        M.push(r);
      }
      const rowMins = M.map(r => Math.min(...r));
      const colMaxs = Array.from({length: cols}, (_, j) => Math.max(...M.map(r => r[j])));
      const maximin = Math.max(...rowMins);
      const minimax = Math.min(...colMaxs);
      if (Math.abs(maximin - minimax) < 1e-9) {
        const si = rowMins.indexOf(maximin), sj = colMaxs.indexOf(minimax);
        return showResult(kpiHtml([
          { label: tr('قيمة المباراة (V)', 'Game Value (V)'), value: fmt(maximin) },
          { label: tr('نقطة السرج', 'Saddle Point'), value: `(A${si+1}, B${sj+1})` }
        ]) + `<div class="alert alert-success">${tr('توجد استراتيجية صافية (نقطة سرج مستقرة).', 'Pure strategy saddle point exists.')}</div>`);
      }
      if (rows === 2 && cols === 2) {
        const [[a, b], [c, d]] = M;
        const denom = (a + d) - (b + c);
        if (Math.abs(denom) < 1e-12) return showError(tr('المصفوفة غير قابلة للحل كمختلطة.', 'Degenerate 2x2 matrix.'));
        const p1 = (d - c) / denom, p2 = 1 - p1;
        const q1 = (d - b) / denom, q2 = 1 - q1;
        const V = (a * d - b * c) / denom;
        return showResult(kpiHtml([
          { label: tr('قيمة المباراة (V)', 'Game Value (V)'), value: fmt(V, 3) },
          { label: 'P(A1), P(A2)', value: `${fmt(p1*100,1)}% / ${fmt(p2*100,1)}%` },
          { label: 'Q(B1), Q(B2)', value: `${fmt(q1*100,1)}% / ${fmt(q2*100,1)}%` }
        ]));
      }
      showResult(kpiHtml([
        { label: 'Maximin', value: fmt(maximin) },
        { label: 'Minimax', value: fmt(minimax) }
      ]) + `<div class="alert alert-info">${tr('لا توجد نقطة سرج صافية. لحساب الاستراتيجية المختلطة التحليلية استخدم مصفوفة 2×2.', 'No pure saddle point found. Analytical mixed solver supports 2×2 matrices.')}</div>`);
    }, () => {
      state.game = { rows: 2, cols: 2 };
      renderGame(root);
      [[3, -1], [-2, 4]].forEach((r,i)=>r.forEach((v,j)=>el(`gm_${i}_${j}`).value=v));
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // =========================================================
  // 11. MARKOV CHAINS
  // =========================================================
  function renderMarkov(root) {
    const { n } = state.markov;
    let html = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد الحالات', 'States')}</label><input id="mkN" type="number" min="2" max="5" value="${n}"></div>
        <div class="field"><label>${tr('عدد الخطوات (n)', 'Steps (n)')}</label><input id="mkSteps" type="number" min="1" max="50" placeholder="3"></div>
        <button type="button" id="mkResize" class="btn btn-secondary btn-sm">${esc(t().resize)}</button>
      </div>
      <div class="table-wrap"><table><thead><tr><th>${tr('من \\ إلى', 'From \\ To')}</th>${Array.from({length: n}, (_, j)=>`<th>S${j+1}</th>`).join('')}</tr></thead><tbody>
        ${Array.from({length: n}, (_, i)=>`<tr><td><strong>S${i+1}</strong></td>${Array.from({length: n}, (_, j)=>`<td><input id="mk_${i}_${j}" type="number" step="any" min="0" max="1" placeholder="0"></td>`).join('')}</tr>`).join('')}
        <tr><td><strong>π<sub>0</sub> (${tr('اختياري', 'opt')})</strong></td>${Array.from({length: n}, (_, j)=>`<td><input id="mk_i_${j}" type="number" step="any" min="0" max="1" placeholder=""></td>`).join('')}</tr>
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;
    root.innerHTML = html;

    el('mkResize').addEventListener('click', () => {
      state.markov = { n: Math.min(5, Math.max(2, parseInt(el('mkN').value, 10) || 2)) };
      renderMarkov(root);
    });
    bindToolbar(solveMarkov, () => {
      state.markov = { n: 2 };
      renderMarkov(root);
      el('mkSteps').value = 3;
      [[0.8, 0.2], [0.4, 0.6]].forEach((r,i)=>r.forEach((v,j)=>el(`mk_${i}_${j}`).value=v));
      el('mk_i_0').value = 1; el('mk_i_1').value = 0;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function matMul(A, B) {
    const n = A.length;
    const R = Array.from({length: n}, () => new Array(n).fill(0));
    for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) R[i][j] += A[i][k] * B[k][j];
    return R;
  }

  function solveMarkov() {
    const { n } = state.markov;
    const steps = parseInt(el('mkSteps').value || '1', 10);
    const P = [];
    for (let i = 0; i < n; i++) {
      const r = [];
      for (let j = 0; j < n; j++) {
        const v = num(el(`mk_${i}_${j}`));
        if (isNaN(v) || v < 0) return showError(t().noDataError);
        r.push(v);
      }
      if (Math.abs(r.reduce((a,b)=>a+b,0) - 1) > 0.02) {
        return showError(tr(`مجموع الصف S${i+1} يجب أن يساوي 1.`, `Row S${i+1} must sum to 1.`));
      }
      P.push(r);
    }
    let Pn = P.map(r => r.slice());
    for (let s = 1; s < steps; s++) Pn = matMul(Pn, P);

    // Steady-state via Gaussian elimination: (P^T - I)pi = 0, last row sum(pi)=1
    const sys = Array.from({length: n}, (_, i) => {
      if (i === n - 1) return [...new Array(n).fill(1), 1];
      const row = Array.from({length: n}, (_, j) => P[j][i] - (i === j ? 1 : 0));
      row.push(0);
      return row;
    });
    for (let col = 0; col < n; col++) {
      let piv = col;
      for (let r = col + 1; r < n; r++) if (Math.abs(sys[r][col]) > Math.abs(sys[piv][col])) piv = r;
      [sys[col], sys[piv]] = [sys[piv], sys[col]];
      const div = sys[col][col];
      if (Math.abs(div) < 1e-12) continue;
      for (let j = col; j <= n; j++) sys[col][j] /= div;
      for (let r = 0; r < n; r++) if (r !== col) {
        const f = sys[r][col];
        for (let j = col; j <= n; j++) sys[r][j] -= f * sys[col][j];
      }
    }
    const steady = sys.map(r => Math.max(0, r[n]));
    const kpis = steady.map((v, i) => ({ label: `π* (S${i+1})`, value: `${fmt(v*100, 2)}%` }));

    let initOk = true; const pi0 = [];
    for (let j = 0; j < n; j++) {
      const v = num(el(`mk_i_${j}`));
      if (isNaN(v)) { initOk = false; break; }
      pi0.push(v);
    }
    let extra = '';
    if (initOk && Math.abs(pi0.reduce((a,b)=>a+b,0) - 1) <= 0.02) {
      const dist = Array.from({length: n}, (_, j) => pi0.reduce((acc, p, i) => acc + p * Pn[i][j], 0));
      extra = `<div class="alert alert-info"><strong>π(${steps}):</strong> ${dist.map((v,i)=>`S${i+1}: ${fmt(v*100,2)}%`).join(' | ')}</div>`;
    }
    let tbl = `<div class="mt-3"><strong>P<sup>${steps}</sup></strong></div><div class="table-wrap"><table><thead><tr><th></th>${Array.from({length: n},(_,j)=>`<th>S${j+1}</th>`).join('')}</tr></thead><tbody>`;
    Pn.forEach((r,i)=>{ tbl += `<tr><td><strong>S${i+1}</strong></td>${r.map(v=>`<td class="mono-ltr">${fmt(v,4)}</td>`).join('')}</tr>`; });
    tbl += `</tbody></table></div>`;
    showResult(kpiHtml(kpis) + extra + tbl);
  }

  // =========================================================
  // 12. JOB SCHEDULING (FCFS / SPT / EDD / LPT & Johnson's Rule)
  // =========================================================
  function renderSchedule(root) {
    const { jobs, mode } = state.schedule;
    let html = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد المهام', 'Jobs')}</label><input id="scJ" type="number" min="2" max="10" value="${jobs}"></div>
        <div class="field wide"><label>${tr('النمط', 'Mode')}</label>
          <select id="scMode">
            <option value="single" ${mode==='single'?'selected':''}>${tr('ماكينة واحدة (FCFS/SPT/EDD/LPT)', 'Single Machine')}</option>
            <option value="johnson" ${mode==='johnson'?'selected':''}>${tr('ماكينتان — قاعدة جونسون', "Two Machines — Johnson's Rule")}</option>
          </select>
        </div>
        <button type="button" id="scResize" class="btn btn-secondary btn-sm">${esc(t().resize)}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('المهمة', 'Job')}</th>
        ${mode === 'single'
          ? `<th>${tr('زمن التنفيذ (p)', 'Processing (p)')}</th><th>${tr('تاريخ الاستحقاق (d)', 'Due Date (d)')}</th>`
          : `<th>M1</th><th>M2</th>`}
      </tr></thead><tbody>
        ${Array.from({length: jobs}, (_, i)=>`<tr>
          <td><input id="sc_id_${i}" type="text" placeholder="J${i+1}"></td>
          <td><input id="sc_a_${i}" type="number" step="any" placeholder="0"></td>
          <td><input id="sc_b_${i}" type="number" step="any" placeholder="0"></td>
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;
    root.innerHTML = html;

    el('scResize').addEventListener('click', () => {
      state.schedule = {
        jobs: Math.min(10, Math.max(2, parseInt(el('scJ').value, 10) || 4)),
        mode: el('scMode').value
      };
      renderSchedule(root);
    });
    el('scMode').addEventListener('change', () => {
      state.schedule.mode = el('scMode').value;
      renderSchedule(root);
    });
    bindToolbar(solveSchedule, () => {
      if (state.schedule.mode === 'single') {
        state.schedule.jobs = 4; renderSchedule(root);
        [['J1',6,8],['J2',2,6],['J3',8,18],['J4',3,15]].forEach((r,i)=>{
          el(`sc_id_${i}`).value = r[0]; el(`sc_a_${i}`).value = r[1]; el(`sc_b_${i}`).value = r[2];
        });
      } else {
        state.schedule.jobs = 4; renderSchedule(root);
        [['J1',5,2],['J2',1,6],['J3',9,7],['J4',3,8]].forEach((r,i)=>{
          el(`sc_id_${i}`).value = r[0]; el(`sc_a_${i}`).value = r[1]; el(`sc_b_${i}`).value = r[2];
        });
      }
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function solveSchedule() {
    const { jobs, mode } = state.schedule;
    const list = [];
    for (let i = 0; i < jobs; i++) {
      const id = el(`sc_id_${i}`).value.trim() || `J${i+1}`;
      const a = num(el(`sc_a_${i}`)), b = num(el(`sc_b_${i}`));
      if (isNaN(a) || isNaN(b)) return showError(t().noDataError);
      list.push({ id, a, b, idx: i });
    }

    if (mode === 'single') {
      const evalRule = (name, sorted) => {
        let time = 0, sumF = 0, sumT = 0, maxL = -Infinity;
        sorted.forEach(j => {
          time += j.a;
          const late = time - j.b;
          sumF += time; sumT += Math.max(0, late);
          if (late > maxL) maxL = late;
        });
        return { name, seq: sorted.map(j=>j.id).join(' → '), avgF: sumF/jobs, avgT: sumT/jobs, totalT: sumT, maxL };
      };
      const results = [
        evalRule('FCFS', list.slice()),
        evalRule('SPT', list.slice().sort((x,y)=>x.a-y.a)),
        evalRule('EDD', list.slice().sort((x,y)=>x.b-y.b)),
        evalRule('LPT', list.slice().sort((x,y)=>y.a-x.a))
      ];
      let tbl = `<div class="table-wrap"><table><thead><tr><th>${tr('القاعدة', 'Rule')}</th><th>${tr('الترتيب', 'Sequence')}</th><th>${tr('متوسط التدفق', 'Avg Flow')}</th><th>${tr('متوسط التأخير', 'Avg Tardiness')}</th><th>${tr('أقصى تأخر', 'Max Lateness')}</th></tr></thead><tbody>`;
      results.forEach(r => {
        tbl += `<tr><td><strong>${r.name}</strong></td><td class="mono-ltr">${esc(r.seq)}</td><td class="mono-ltr">${fmt(r.avgF)}</td><td class="mono-ltr">${fmt(r.avgT)}</td><td class="mono-ltr">${fmt(r.maxL)}</td></tr>`;
      });
      tbl += `</tbody></table></div>`;
      return showResult(tbl);
    }

    // Johnson's Rule
    const rem = list.slice(), front = [], back = [];
    while (rem.length) {
      let bi = 0, isM1 = true, best = Infinity;
      rem.forEach((j, idx) => {
        if (j.a < best) { best = j.a; bi = idx; isM1 = true; }
        if (j.b < best) { best = j.b; bi = idx; isM1 = false; }
      });
      const [picked] = rem.splice(bi, 1);
      if (isM1) front.push(picked); else back.unshift(picked);
    }
    const seq = front.concat(back);
    let m1 = 0, m2 = 0;
    let tbl = `<div class="table-wrap"><table><thead><tr><th>${tr('المهمة', 'Job')}</th><th>M1</th><th>M2</th></tr></thead><tbody>`;
    seq.forEach(j => {
      m1 += j.a;
      m2 = Math.max(m1, m2) + j.b;
      tbl += `<tr><td><strong>${esc(j.id)}</strong></td><td class="mono-ltr">${fmt(m1)}</td><td class="mono-ltr">${fmt(m2)}</td></tr>`;
    });
    tbl += `</tbody></table></div>`;
    showResult(kpiHtml([
      { label: tr('الترتيب الأمثل', 'Optimal Sequence'), value: seq.map(j=>j.id).join(' → ') },
      { label: tr('الزمن الكلي (Makespan)', 'Makespan'), value: fmt(m2) }
    ]) + tbl);
  }

  // ---------- Event Wiring ----------
  function init() {
    el('menuBtn').addEventListener('click', openSidebar);
    el('sidebarClose').addEventListener('click', closeSidebar);
    el('sidebarBackdrop').addEventListener('click', closeSidebar);
    el('langToggle').addEventListener('click', () => {
      state.lang = state.lang === 'ar' ? 'en' : 'ar';
      localStorage.setItem('optisolve_lang', state.lang);
      applyLang();
    });
    el('dismissOrientation').addEventListener('click', () => {
      el('orientationBanner').classList.remove('visible');
    });
    el('btnAboutDev').addEventListener('click', () => {
      closeSidebar();
      el('devModal').classList.add('open');
    });
    el('devClose').addEventListener('click', () => el('devModal').classList.remove('open'));
    el('devModal').addEventListener('click', (e) => {
      if (e.target === el('devModal')) el('devModal').classList.remove('open');
    });

    applyLang();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
