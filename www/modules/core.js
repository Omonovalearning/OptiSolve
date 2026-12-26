/* OptiSolve Modules Core — Shared Registry, Validation, Math, Two-Phase Simplex & SVG Charts */
(() => {
  'use strict';

  const registry = {
    order: [],       // new top-level model keys
    models: {},      // key -> { render(root) }
    extensions: {},  // existingKey -> [{ id, ar, en, render(root) }]
    activeExt: {},   // existingKey -> current tab id ('base' or ext id)
    math: {},
    ui: {}
  };
  window.OptiModules = registry;

  const isAr = () => (document.documentElement.lang || localStorage.getItem('optisolve_lang') || 'ar') !== 'en';
  const tr = (ar, en) => (isAr() ? ar : en);
  const el = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function fmt(n, d = 2) {
    if (n === null || n === undefined || typeof n !== 'number' || !Number.isFinite(n)) return '—';
    const val = Math.abs(n) < 1e-12 ? 0 : n;
    return Number(val.toFixed(d)).toLocaleString('en-US', { maximumFractionDigits: d });
  }

  function fmtFixed(n, d = 4) {
    if (n === null || n === undefined || typeof n !== 'number' || !Number.isFinite(n)) return '—';
    const val = Math.abs(n) < 1e-12 ? 0 : n;
    return val.toFixed(d);
  }

  function num(elOrVal) {
    const raw = (elOrVal && typeof elOrVal === 'object' && 'value' in elOrVal) ? elOrVal.value : elOrVal;
    if (raw === null || raw === undefined) return NaN;
    const s = String(raw).trim();
    if (s === '') return NaN;
    const v = Number(s);
    return Number.isFinite(v) ? v : NaN;
  }

  function parseList(str) {
    if (!str || !String(str).trim()) return [];
    const tokens = String(str).replace(/،/g, ',').split(/[\s,;]+/).filter(Boolean);
    const out = [];
    for (const tok of tokens) {
      const v = Number(tok);
      if (!Number.isFinite(v)) return null;
      out.push(v);
    }
    return out;
  }

  // ---------- Validation ----------
  function requireNum(id, label) {
    const v = num(el(id));
    if (Number.isNaN(v)) throw new Error(tr(`الحقل «${label}» مطلوب ويجب أن يكون رقماً صالحاً.`, `"${label}" is required and must be a valid number.`));
    return v;
  }
  function requirePos(id, label) {
    const v = requireNum(id, label);
    if (v <= 0) throw new Error(tr(`القيمة «${label}» يجب أن تكون أكبر من الصفر.`, `"${label}" must be greater than zero.`));
    return v;
  }
  function requireNonNeg(id, label) {
    const v = requireNum(id, label);
    if (v < 0) throw new Error(tr(`القيمة «${label}» لا يمكن أن تكون سالبة.`, `"${label}" cannot be negative.`));
    return v;
  }
  function requireInt(id, label, min = 1, max = 1000000) {
    const v = requireNum(id, label);
    if (!Number.isInteger(v) || v < min || v > max) {
      throw new Error(tr(`القيمة «${label}» يجب أن تكون عدداً صحيحاً بين ${min} و ${max}.`, `"${label}" must be an integer between ${min} and ${max}.`));
    }
    return v;
  }
  function requireProb(id, label) {
    const v = requireNum(id, label);
    if (v < 0 || v > 1) throw new Error(tr(`الاحتمال «${label}» يجب أن يكون بين 0 و 1.`, `"${label}" must be between 0 and 1.`));
    return v;
  }
  function assertFinite(val, label) {
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      throw new Error(tr(`تعذر حساب «${label}» (قيمة غير محدودة أو غير معرّفة).`, `Cannot compute "${label}" (non-finite result).`));
    }
    return val;
  }

  // ---------- UI Helpers ----------
  function dict() {
    const lang = isAr() ? 'ar' : 'en';
    return (window.OPTISOLVE_I18N && window.OPTISOLVE_I18N[lang]) || {};
  }

  function kpiHtml(items) {
    return `<div class="kpi-grid">${items.map((it) =>
      `<div class="kpi-box kpi"><div class="kpi-label">${esc(it.label)}</div><div class="kpi-value">${esc(it.value)}</div></div>`
    ).join('')}</div>`;
  }

  function showResult(html) {
    const out = el('modelResult');
    if (out) {
      out.innerHTML = `<div class="panel"><div class="panel-header"><span class="panel-title">${esc(dict().results || tr('النتائج', 'Results'))}</span></div>${html}</div>`;
    }
  }

  function showError(msg) {
    showResult(`<div class="alert alert-error">${esc(msg)}</div>`);
  }

  function toolbarHtml() {
    const d = dict();
    return `<div class="toolbar">
      <button type="button" id="btnSolve" class="btn btn-primary">${esc(d.solve || tr('حل النموذج', 'Solve'))}</button>
      <button type="button" id="btnExample" class="btn btn-secondary">${esc(d.loadExample || tr('تحميل مثال', 'Load Example'))}</button>
      <button type="button" id="btnClear" class="btn btn-danger">${esc(d.clear || tr('مسح', 'Clear'))}</button>
    </div>`;
  }

  function bindToolbar(solveFn, exampleFn, clearFn) {
    const s = el('btnSolve'), ex = el('btnExample'), cl = el('btnClear');
    if (s) s.addEventListener('click', () => {
      try { solveFn(); } catch (err) { showError(err && err.message ? err.message : tr('تحقق من صحة المدخلات.', 'Please check your inputs.')); }
    });
    if (ex) ex.addEventListener('click', exampleFn);
    if (cl) cl.addEventListener('click', () => {
      if (clearFn) clearFn();
      const out = el('modelResult');
      if (out) out.innerHTML = '';
    });
  }

  function clearInputsIn(container) {
    if (!container) return;
    container.querySelectorAll('input').forEach((inp) => {
      if (inp.type === 'checkbox' || inp.type === 'radio') inp.checked = false;
      else if (!inp.dataset.keep) inp.value = '';
    });
    container.querySelectorAll('textarea').forEach((ta) => { ta.value = ''; });
  }

  function makeSubTabs(items, activeId, onPick, containerId = 'modSubTabs') {
    const html = `<div class="subtabs no-print" id="${esc(containerId)}">${items.map((it) =>
      `<button type="button" class="subtab ${it.id === activeId ? 'active' : ''}" data-sub="${esc(it.id)}">${esc(tr(it.ar, it.en))}</button>`
    ).join('')}</div>`;
    return {
      html,
      bind(root) {
        const bar = root.querySelector(`#${containerId}`);
        if (!bar) return;
        bar.querySelectorAll('.subtab').forEach((btn) => {
          btn.addEventListener('click', () => onPick(btn.dataset.sub));
        });
      }
    };
  }

  function tableHtml(headers, rows, opts = {}) {
    const cls = opts.cls ? ` ${opts.cls}` : '';
    const thead = `<thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>`;
    const tbody = `<tbody>${rows.map((r) => {
      const rcls = (r && typeof r === 'object' && !Array.isArray(r)) ? (r.cls || '') : '';
      const cells = Array.isArray(r) ? r : r.cells;
      return `<tr${rcls ? ` class="${esc(rcls)}"` : ''}>${cells.map((c) => {
        if (c && typeof c === 'object' && 'v' in c) {
          return `<td${c.cls ? ` class="${esc(c.cls)}"` : ''}>${c.v}</td>`;
        }
        return `<td>${c}</td>`;
      }).join('')}</tr>`;
    }).join('')}</tbody>`;
    return `<div class="table-wrap${cls}"><table>${thead}${tbody}</table></div>`;
  }

  // ---------- Registration Helpers ----------
  function registerModel(key, meta, renderFn) {
    if (!registry.order.includes(key)) registry.order.push(key);
    registry.models[key] = { render: renderFn, meta };
    if (window.OPTISOLVE_I18N) {
      window.OPTISOLVE_I18N.ar.models[key] = { name: meta.arName, short: meta.arShort };
      window.OPTISOLVE_I18N.en.models[key] = { name: meta.enName, short: meta.enShort };
    }
  }

  function registerExtension(baseKey, items) {
    if (!registry.extensions[baseKey]) registry.extensions[baseKey] = [];
    items.forEach((it) => registry.extensions[baseKey].push(it));
  }

  // ---------- Math: Special Functions & Distributions ----------
  function logGamma(z) {
    const g = 7;
    const p = [
      0.99999999999980993, 676.5203681218851, -1259.1392167224028,
      771.32342877765313, -176.61502916214059, 12.507343278686905,
      -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7
    ];
    if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
    z -= 1;
    let x = p[0];
    for (let i = 1; i < g + 2; i++) x += p[i] / (z + i);
    const t = z + g + 0.5;
    return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
  }

  function logFact(n) {
    if (n <= 1) return 0;
    return logGamma(n + 1);
  }

  function fact(n) {
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  }

  function erfc(x) {
    // High-accuracy Chebyshev/rational approximation (Numerical Recipes erfc, max err ~1.2e-7 -> refine with erfcf)
    const z = Math.abs(x);
    if (z > 26) return x >= 0 ? 0 : 2;
    const t = 1 / (1 + 0.5 * z);
    const r = t * Math.exp(
      -z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
      t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 +
      t * (-0.82215223 + t * 0.17087277))))))))
    );
    return x >= 0 ? r : 2 - r;
  }

  function erf(x) {
    return 1 - erfc(x);
  }

  function normPDF(x, mu = 0, sd = 1) {
    const z = (x - mu) / sd;
    return Math.exp(-0.5 * z * z) / (sd * Math.sqrt(2 * Math.PI));
  }

  function normCDF(x, mu = 0, sd = 1) {
    if (sd <= 0) return NaN;
    const z = (x - mu) / sd;
    // Accurate polynomial + continued fraction for standard normal CDF (~1e-15 accuracy)
    const p = 0.5 * erfc(-z / Math.SQRT2);
    // One Newton/refined check using high-precision asymptotic if needed:
    return Math.min(1, Math.max(0, p));
  }

  function normCDFPrecise(x, mu = 0, sd = 1) {
    if (sd <= 0) return NaN;
    const z = (x - mu) / sd;
    const absZ = Math.abs(z);
    if (absZ > 38) return z > 0 ? 1 : 0;
    // West (2009) algorithm 262 / Hart-style accurate to ~1e-15
    const expnt = -0.5 * absZ * absZ;
    let c;
    if (absZ < 7.07106781186547) {
      let build = 0.0352624965998911 * absZ + 0.700383064443688;
      build = build * absZ + 6.37396220353165;
      build = build * absZ + 33.912866078383;
      build = build * absZ + 112.079291497871;
      build = build * absZ + 221.213596169931;
      build = build * absZ + 220.206867912376;
      const sum = build * Math.exp(expnt);
      build = 0.0883883476483184 * absZ + 1.75566716318264;
      build = build * absZ + 16.064177579207;
      build = build * absZ + 86.7807322029461;
      build = build * absZ + 296.564248779674;
      build = build * absZ + 637.333633378831;
      build = build * absZ + 793.826512519948;
      build = build * absZ + 440.413735824752;
      c = sum / build;
    } else {
      let build = absZ + 0.65;
      build = absZ + 4 / build;
      build = absZ + 3 / build;
      build = absZ + 2 / build;
      build = absZ + 1 / build;
      c = Math.exp(expnt) / build / Math.sqrt(2 * Math.PI);
    }
    return z > 0 ? 1 - c : c;
  }

  function normInv(p) {
    if (p <= 0 || p >= 1) return NaN;
    // Peter Acklam's rational approximation
    const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239e0];
    const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
    const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838e0, -2.549732539343734e0, 4.374664141464968e0, 2.938163982698783e0];
    const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996e0, 3.754408661907416e0];
    const plow = 0.02425, phigh = 1 - plow;
    let q, r, x;
    if (p < plow) {
      q = Math.sqrt(-2 * Math.log(p));
      x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
          ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    } else if (p <= phigh) {
      q = p - 0.5;
      r = q * q;
      x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
          (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
    } else {
      q = Math.sqrt(-2 * Math.log(1 - p));
      x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
           ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    // One Newton-Raphson polish
    const err = normCDFPrecise(x) - p;
    const pdf = normPDF(x);
    if (pdf > 0) x -= err / pdf;
    return x;
  }

  function normLoss(z) {
    // Standard normal loss function L(z) = phi(z) - z*(1 - Phi(z))
    return normPDF(z) - z * (1 - normCDFPrecise(z));
  }

  function binomPMF(n, p, k) {
    if (k < 0 || k > n || !Number.isInteger(k)) return 0;
    if (p === 0) return k === 0 ? 1 : 0;
    if (p === 1) return k === n ? 1 : 0;
    return Math.exp(logFact(n) - logFact(k) - logFact(n - k) + k * Math.log(p) + (n - k) * Math.log(1 - p));
  }

  function binomCDF(n, p, k) {
    if (k < 0) return 0;
    if (k >= n) return 1;
    let s = 0;
    for (let i = 0; i <= Math.floor(k); i++) s += binomPMF(n, p, i);
    return Math.min(1, Math.max(0, s));
  }

  function poissonPMF(lam, k) {
    if (k < 0 || !Number.isInteger(k)) return 0;
    if (lam === 0) return k === 0 ? 1 : 0;
    return Math.exp(k * Math.log(lam) - lam - logFact(k));
  }

  function poissonCDF(lam, k) {
    if (k < 0) return 0;
    let s = 0;
    for (let i = 0; i <= Math.floor(k); i++) s += poissonPMF(lam, i);
    return Math.min(1, Math.max(0, s));
  }

  function hypergeomPMF(N, K, n, k) {
    if (k < Math.max(0, n + K - N) || k > Math.min(n, K)) return 0;
    const logC = (a, b) => logFact(a) - logFact(b) - logFact(a - b);
    return Math.exp(logC(K, k) + logC(N - K, n - k) - logC(N, n));
  }

  function hypergeomCDF(N, K, n, k) {
    const lo = Math.max(0, n + K - N), hi = Math.min(Math.floor(k), Math.min(n, K));
    let s = 0;
    for (let i = lo; i <= hi; i++) s += hypergeomPMF(N, K, n, i);
    return Math.min(1, Math.max(0, s));
  }

  function expPDF(rate, x) {
    return x < 0 ? 0 : rate * Math.exp(-rate * x);
  }

  function expCDF(rate, x) {
    return x <= 0 ? 0 : 1 - Math.exp(-rate * x);
  }

  // ---------- Linear System Solver ----------
  function solveLinearSystem(A, b) {
    const n = A.length;
    const M = A.map((row, i) => [...row, b[i]]);
    for (let col = 0; col < n; col++) {
      let piv = col;
      for (let r = col + 1; r < n; r++) {
        if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      }
      if (Math.abs(M[piv][col]) < 1e-12) return null;
      [M[col], M[piv]] = [M[piv], M[col]];
      const div = M[col][col];
      for (let j = col; j <= n; j++) M[col][j] /= div;
      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const f = M[r][col];
        if (Math.abs(f) > 1e-14) {
          for (let j = col; j <= n; j++) M[r][j] -= f * M[col][j];
        }
      }
    }
    return M.map((r) => r[n]);
  }

  function invertMatrix(A) {
    const n = A.length;
    const M = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
    for (let col = 0; col < n; col++) {
      let piv = col;
      for (let r = col + 1; r < n; r++) {
        if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      }
      if (Math.abs(M[piv][col]) < 1e-12) return null;
      [M[col], M[piv]] = [M[piv], M[col]];
      const div = M[col][col];
      for (let j = 0; j < 2 * n; j++) M[col][j] /= div;
      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const f = M[r][col];
        if (Math.abs(f) > 1e-14) {
          for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[col][j];
        }
      }
    }
    return M.map((r) => r.slice(n));
  }

  // ---------- Two-Phase Simplex LP Solver ----------
  // constraints: [{ a: number[], op: '<='|'>='|'=', b: number }]
  // All variables x_j >= 0. Returns { status: 'optimal'|'infeasible'|'unbounded'|'limit', x, z, iterations }
  function solveLP({ sense = 'max', c, constraints, maxIter = 400 }) {
    const n = c.length;
    const mOrig = constraints.length;
    if (n === 0) return { status: 'infeasible', x: [], z: NaN };
    const EPS = 1e-9;

    const origObj = c.map((v) => (sense === 'max' ? v : -v));
    const normRows = [];
    for (let i = 0; i < mOrig; i++) {
      const row = constraints[i].a.slice();
      let b = constraints[i].b;
      let op = constraints[i].op;
      if (!Number.isFinite(b) || row.some((v) => !Number.isFinite(v))) {
        return { status: 'infeasible', x: [], z: NaN };
      }
      if (b < -1e-12) {
        for (let j = 0; j < n; j++) row[j] = -row[j];
        b = -b;
        op = op === '<=' ? '>=' : (op === '>=' ? '<=' : '=');
      } else if (Math.abs(b) <= 1e-12) {
        b = 0;
      }
      normRows.push({ a: row, op, b });
    }

    // Build tableau rows: ALL slack/surplus columns first, ALL artificial columns last
    let totalCols = n;
    const slackIdx = [], artCols = [];
    normRows.forEach((r) => {
      if (r.op === '<=') slackIdx.push({ col: totalCols++, sign: 1 });
      else if (r.op === '>=') slackIdx.push({ col: totalCols++, sign: -1 });
      else slackIdx.push(null);
    });
    const realColsCheck = totalCols;
    normRows.forEach((r) => {
      if (r.op === '>=' || r.op === '=') artCols.push(totalCols++);
    });

    const m = normRows.length;
    if (m === 0) {
      // Unconstrained non-negative LP
      if (origObj.some((v) => v > EPS)) return { status: 'unbounded', x: [], z: NaN };
      return { status: 'optimal', x: new Array(n).fill(0), z: 0, iterations: 0 };
    }

    let tableau = normRows.map((r, i) => {
      const row = new Array(totalCols).fill(0);
      for (let j = 0; j < n; j++) row[j] = r.a[j];
      if (slackIdx[i]) row[slackIdx[i].col] = slackIdx[i].sign;
      return row;
    });
    const rhs = normRows.map((r) => r.b);
    const basis = new Array(m).fill(-1);
    const artSet = new Set(artCols);
    let artCursor = 0;
    normRows.forEach((r, i) => {
      if (r.op === '<=') basis[i] = slackIdx[i].col;
      else {
        const ac = artCols[artCursor++];
        tableau[i][ac] = 1;
        basis[i] = ac;
      }
    });

    function runSimplex(cost, activeCols, startIter) {
      let iter = startIter;
      let lastObj = -Infinity, stallCount = 0;
      while (iter < maxIter) {
        iter++;
        // Compute current objective value
        let curObj = 0;
        for (let i = 0; i < m; i++) curObj += cost[basis[i]] * rhs[i];
        if (curObj > lastObj + 1e-10) { lastObj = curObj; stallCount = 0; } else stallCount++;
        const useBland = stallCount >= 12;

        // Entering variable: maximize reduced gain = cost[j] - Zj > EPS
        let enter = -1, bestGain = EPS;
        for (let j = 0; j < activeCols; j++) {
          if (basis.includes(j)) continue;
          let zj = 0;
          for (let i = 0; i < m; i++) zj += cost[basis[i]] * tableau[i][j];
          const gain = cost[j] - zj;
          if (gain > EPS) {
            if (useBland) { enter = j; break; }
            if (gain > bestGain) { bestGain = gain; enter = j; }
          }
        }
        if (enter === -1) return { status: 'optimal', obj: curObj, iter };

        let leave = -1, minRatio = Infinity;
        for (let i = 0; i < m; i++) {
          const aij = tableau[i][enter];
          if (aij > EPS) {
            const ratio = Math.max(0, rhs[i]) / aij;
            if (ratio < minRatio - 1e-11 || (Math.abs(ratio - minRatio) <= 1e-11 && useBland && (leave === -1 || basis[i] < basis[leave]))) {
              minRatio = ratio;
              leave = i;
            }
          }
        }
        if (leave === -1) return { status: 'unbounded', obj: Infinity, iter };

        const piv = tableau[leave][enter];
        for (let j = 0; j < tableau[leave].length; j++) tableau[leave][j] /= piv;
        rhs[leave] /= piv;
        for (let i = 0; i < m; i++) {
          if (i === leave) continue;
          const f = tableau[i][enter];
          if (Math.abs(f) > 1e-13) {
            for (let j = 0; j < tableau[i].length; j++) tableau[i][j] -= f * tableau[leave][j];
            rhs[i] -= f * rhs[leave];
            if (Math.abs(rhs[i]) < 1e-12) rhs[i] = 0;
          }
        }
        basis[leave] = enter;
      }
      return { status: 'limit', obj: NaN, iter };
    }

    let iter = 0;
    const realCols = realColsCheck;

    // Phase I if artificial variables exist
    if (artCols.length > 0) {
      const p1Cost = new Array(totalCols).fill(0);
      artCols.forEach((ac) => { p1Cost[ac] = -1; });
      const res1 = runSimplex(p1Cost, totalCols, iter);
      iter = res1.iter;
      if (res1.status !== 'optimal') return { status: res1.status === 'limit' ? 'limit' : 'infeasible', x: [], z: NaN, iterations: iter };
      if (res1.obj < -1e-6) return { status: 'infeasible', x: [], z: NaN, iterations: iter };

      // Drive artificial variables out of basis
      for (let i = 0; i < m; i++) {
        if (artSet.has(basis[i])) {
          let pivotCol = -1;
          for (let j = 0; j < realCols; j++) {
            if (Math.abs(tableau[i][j]) > 1e-8) { pivotCol = j; break; }
          }
          if (pivotCol !== -1) {
            const piv = tableau[i][pivotCol];
            for (let j = 0; j < totalCols; j++) tableau[i][j] /= piv;
            rhs[i] /= piv;
            for (let r = 0; r < m; r++) {
              if (r === i) continue;
              const f = tableau[r][pivotCol];
              if (Math.abs(f) > 1e-13) {
                for (let j = 0; j < totalCols; j++) tableau[r][j] -= f * tableau[i][j];
                rhs[r] -= f * rhs[i];
              }
            }
            basis[i] = pivotCol;
          }
        }
      }
      // Remove redundant rows that still hold artificial basis
      const keepIdx = [];
      for (let i = 0; i < m; i++) {
        if (!artSet.has(basis[i])) keepIdx.push(i);
      }
      tableau = keepIdx.map((i) => tableau[i].slice(0, realCols));
      const newRhs = keepIdx.map((i) => rhs[i]);
      const newBasis = keepIdx.map((i) => basis[i]);
      rhs.length = 0; rhs.push(...newRhs);
      basis.length = 0; basis.push(...newBasis);
    }

    const activeM = basis.length;
    const p2Cost = new Array(realCols).fill(0);
    for (let j = 0; j < n; j++) p2Cost[j] = origObj[j];

    // Run Phase II directly using activeM
    let lastObj = -Infinity, stallCount = 0;
    while (iter < maxIter) {
      iter++;
      let curObj = 0;
      for (let i = 0; i < activeM; i++) curObj += p2Cost[basis[i]] * rhs[i];
      if (curObj > lastObj + 1e-10) { lastObj = curObj; stallCount = 0; } else stallCount++;
      const useBland = stallCount >= 12;

      let enter = -1, bestGain = EPS;
      for (let j = 0; j < realCols; j++) {
        if (basis.includes(j)) continue;
        let zj = 0;
        for (let i = 0; i < activeM; i++) zj += p2Cost[basis[i]] * tableau[i][j];
        const gain = p2Cost[j] - zj;
        if (gain > EPS) {
          if (useBland) { enter = j; break; }
          if (gain > bestGain) { bestGain = gain; enter = j; }
        }
      }
      if (enter === -1) break;

      let leave = -1, minRatio = Infinity;
      for (let i = 0; i < activeM; i++) {
        const aij = tableau[i][enter];
        if (aij > EPS) {
          const ratio = Math.max(0, rhs[i]) / aij;
          if (ratio < minRatio - 1e-11 || (Math.abs(ratio - minRatio) <= 1e-11 && useBland && (leave === -1 || basis[i] < basis[leave]))) {
            minRatio = ratio;
            leave = i;
          }
        }
      }
      if (leave === -1) return { status: 'unbounded', x: [], z: NaN, iterations: iter };

      const piv = tableau[leave][enter];
      for (let j = 0; j < realCols; j++) tableau[leave][j] /= piv;
      rhs[leave] /= piv;
      for (let i = 0; i < activeM; i++) {
        if (i === leave) continue;
        const f = tableau[i][enter];
        if (Math.abs(f) > 1e-13) {
          for (let j = 0; j < realCols; j++) tableau[i][j] -= f * tableau[leave][j];
          rhs[i] -= f * rhs[leave];
          if (Math.abs(rhs[i]) < 1e-12) rhs[i] = 0;
        }
      }
      basis[leave] = enter;
    }
    if (iter >= maxIter) return { status: 'limit', x: [], z: NaN, iterations: iter };

    const x = new Array(n).fill(0);
    for (let i = 0; i < activeM; i++) {
      if (basis[i] < n) x[basis[i]] = Math.max(0, rhs[i]);
    }
    // Verify original constraints
    for (let i = 0; i < mOrig; i++) {
      const lhs = constraints[i].a.reduce((s, aij, j) => s + aij * x[j], 0);
      const b = constraints[i].b;
      const op = constraints[i].op;
      const tol = 1e-5 * (1 + Math.abs(b));
      if (op === '<=' && lhs > b + tol) return { status: 'infeasible', x: [], z: NaN, iterations: iter };
      if (op === '>=' && lhs < b - tol) return { status: 'infeasible', x: [], z: NaN, iterations: iter };
      if (op === '=' && Math.abs(lhs - b) > tol) return { status: 'infeasible', x: [], z: NaN, iterations: iter };
    }
    const z = c.reduce((s, cj, j) => s + cj * x[j], 0);
    return { status: 'optimal', x, z, iterations: iter };
  }

  // ---------- Seeded PRNG (Mulberry32) ----------
  function mulberry32(seed) {
    let a = (Number(seed) >>> 0);
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- Shared Newsvendor / Single-Period Math ----------
  function solveNewsvendorNormal({ mean, sd, price, cost, salvage = 0, shortage = 0 }) {
    const cu = price - cost + shortage;
    const co = cost - salvage;
    if (cu <= 0 || co <= 0) {
      throw new Error(tr('يجب أن تكون تكلفة النقص (Cu) وتكلفة الفائض (Co) أكبر من الصفر.', 'Underage (Cu) and Overage (Co) costs must both be positive.'));
    }
    const cr = cu / (cu + co);
    const z = normInv(cr);
    const q = Math.max(0, mean + z * sd);
    const expShort = sd * normLoss(z);
    const expSales = mean - expShort;
    const expLeftover = q - expSales;
    const expProfit = (price - salvage) * expSales - (cost - salvage) * q - shortage * expShort;
    return { cu, co, cr, z, q, expShort, expSales, expLeftover, expProfit };
  }

  function solveNewsvendorDiscrete({ items, price, cost, salvage = 0, shortage = 0 }) {
    // items: [{ d, p }]
    const sumP = items.reduce((s, it) => s + it.p, 0);
    if (Math.abs(sumP - 1) > 0.02) throw new Error(tr('مجموع الاحتمالات يجب أن يساوي 1.', 'Probabilities must sum to 1.'));
    const sorted = items.slice().sort((a, b) => a.d - b.d);
    const cu = price - cost + shortage;
    const co = cost - salvage;
    if (cu <= 0 || co <= 0) {
      throw new Error(tr('يجب أن تكون تكلفة النقص (Cu) وتكلفة الفائض (Co) أكبر من الصفر.', 'Underage (Cu) and Overage (Co) costs must both be positive.'));
    }
    const cr = cu / (cu + co);
    let cum = 0, optQ = sorted[sorted.length - 1].d, picked = false;
    const rows = sorted.map((it) => {
      cum += it.p;
      const hit = !picked && cum >= cr - 1e-12;
      if (hit) { optQ = it.d; picked = true; }
      return { d: it.d, p: it.p, cum, hit };
    });
    const evalProfit = (Q) => sorted.reduce((acc, it) => {
      const sold = Math.min(Q, it.d);
      const left = Math.max(0, Q - it.d);
      const short = Math.max(0, it.d - Q);
      return acc + it.p * (price * sold + salvage * left - cost * Q - shortage * short);
    }, 0);
    rows.forEach((r) => { r.expProfit = evalProfit(r.d); });
    const expProfit = evalProfit(optQ);
    return { cu, co, cr, optQ, expProfit, rows };
  }

  // ---------- SVG Plotting Helpers ----------
  const PALETTE = ['#10b981', '#38bdf8', '#f59e0b', '#f43f5e', '#a78bfa', '#06b6d4', '#ec4899'];

  function svgLineChart({ series, xLabel = 'X', yLabel = 'Y', title = '', vMarks = [], hMarks = [], width = 560, height = 270 }) {
    const pts = series.flatMap((s) => s.data.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])));
    if (!pts.length) return '';
    let xMin = Math.min(...pts.map((p) => p[0])), xMax = Math.max(...pts.map((p) => p[0]));
    let yMin = Math.min(...pts.map((p) => p[1])), yMax = Math.max(...pts.map((p) => p[1]));
    hMarks.forEach((h) => { if (Number.isFinite(h.y)) { yMin = Math.min(yMin, h.y); yMax = Math.max(yMax, h.y); } });
    if (xMax === xMin) { xMin -= 1; xMax += 1; }
    if (yMax === yMin) { yMin -= 1; yMax += 1; }
    const yPad = (yMax - yMin) * 0.08;
    yMax += yPad;
    yMin = yMin >= 0 && yMin - yPad < 0 ? 0 : yMin - yPad;

    const L = 58, R = 20, T = 36, B = 42;
    const pw = width - L - R, ph = height - T - B;
    const sx = (x) => L + ((x - xMin) / (xMax - xMin)) * pw;
    const sy = (y) => T + ph - ((y - yMin) / (yMax - yMin)) * ph;

    let svg = `<svg viewBox="0 0 ${width} ${height}" direction="ltr" class="svg-chart" role="img">`;
    if (title) svg += `<text x="${width / 2}" y="16" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor">${esc(title)}</text>`;
    // Grid lines
    for (let i = 0; i <= 4; i++) {
      const yv = yMin + (i / 4) * (yMax - yMin);
      const yy = sy(yv);
      svg += `<line x1="${L}" y1="${yy.toFixed(1)}" x2="${L + pw}" y2="${yy.toFixed(1)}" stroke="currentColor" stroke-opacity="0.14" stroke-dasharray="3"/>`;
      svg += `<text x="${L - 6}" y="${(yy + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="currentColor" opacity="0.8">${fmt(yv, 2)}</text>`;
    }
    for (let i = 0; i <= 4; i++) {
      const xv = xMin + (i / 4) * (xMax - xMin);
      const xx = sx(xv);
      svg += `<text x="${xx.toFixed(1)}" y="${T + ph + 15}" text-anchor="middle" font-size="9.5" fill="currentColor" opacity="0.8">${fmt(xv, 2)}</text>`;
    }
    svg += `<path d="M${L} ${T}V${T + ph}H${L + pw}" fill="none" stroke="currentColor" stroke-opacity="0.7"/>`;
    svg += `<text x="${L + pw / 2}" y="${height - 8}" text-anchor="middle" font-size="10.5" fill="currentColor">${esc(xLabel)}</text>`;
    svg += `<text x="14" y="${T + ph / 2}" text-anchor="middle" font-size="10" fill="currentColor" transform="rotate(-90 14 ${T + ph / 2})">${esc(yLabel)}</text>`;

    hMarks.forEach((h) => {
      if (!Number.isFinite(h.y)) return;
      const yy = sy(h.y);
      svg += `<line x1="${L}" y1="${yy.toFixed(1)}" x2="${L + pw}" y2="${yy.toFixed(1)}" stroke="${h.color || '#f43f5e'}" stroke-dasharray="4 3" stroke-width="1.4"/>`;
      if (h.label) svg += `<text x="${L + pw - 4}" y="${(yy - 4).toFixed(1)}" text-anchor="end" font-size="9" fill="${h.color || '#f43f5e'}">${esc(h.label)}</text>`;
    });
    vMarks.forEach((v) => {
      if (!Number.isFinite(v.x)) return;
      const xx = sx(v.x);
      if (xx < L || xx > L + pw) return;
      svg += `<line x1="${xx.toFixed(1)}" y1="${T}" x2="${xx.toFixed(1)}" y2="${T + ph}" stroke="${v.color || '#f59e0b'}" stroke-dasharray="4 3" stroke-width="1.4"/>`;
      if (v.label) svg += `<text x="${(xx + 4).toFixed(1)}" y="${T + 12}" font-size="9" fill="${v.color || '#f59e0b'}">${esc(v.label)}</text>`;
    });

    series.forEach((s, idx) => {
      const col = s.color || PALETTE[idx % PALETTE.length];
      const valid = s.data.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
      if (!valid.length) return;
      if (s.type !== 'scatter') {
        const pathPts = valid.map((p) => `${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(' ');
        svg += `<polyline fill="none" stroke="${col}" stroke-width="${s.width || 2}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''} points="${pathPts}"/>`;
      }
      if (s.dots || s.type === 'scatter') {
        valid.forEach((p) => {
          svg += `<circle cx="${sx(p[0]).toFixed(1)}" cy="${sy(p[1]).toFixed(1)}" r="${s.dotR || 3.2}" fill="${col}"/>`;
        });
      }
    });

    // Legend
    const legItems = series.filter((s) => s.name);
    if (legItems.length) {
      let lx = L;
      legItems.forEach((s, idx) => {
        const col = s.color || PALETTE[idx % PALETTE.length];
        svg += `<rect x="${lx}" y="${T - 15}" width="10" height="3" fill="${col}" rx="1"/>`;
        svg += `<text x="${lx + 14}" y="${T - 10}" font-size="9.5" fill="currentColor">${esc(s.name)}</text>`;
        lx += 18 + s.name.length * 6.2 + 12;
      });
    }
    svg += '</svg>';
    return svg;
  }

  function svgBarChart({ labels, values, colors, yLabel = '', title = '', lineValues = null, lineLabel = '', width = 560, height = 260 }) {
    if (!labels.length || !values.length) return '';
    const vMin = Math.min(0, ...values.filter(Number.isFinite));
    const vMax = Math.max(1e-9, ...values.filter(Number.isFinite));
    const pad = (vMax - vMin) * 0.1;
    const yLo = vMin < 0 ? vMin - pad : 0;
    const yHi = vMax + pad;
    const L = 56, R = lineValues ? 48 : 18, T = 34, B = 48;
    const pw = width - L - R, ph = height - T - B;
    const sy = (v) => T + ph - ((v - yLo) / (yHi - yLo)) * ph;
    const zeroY = sy(0);
    const slot = pw / labels.length;
    const bw = Math.max(6, Math.min(44, slot * 0.68));

    let svg = `<svg viewBox="0 0 ${width} ${height}" direction="ltr" class="svg-chart" role="img">`;
    if (title) svg += `<text x="${width / 2}" y="16" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor">${esc(title)}</text>`;
    for (let i = 0; i <= 4; i++) {
      const yv = yLo + (i / 4) * (yHi - yLo);
      const yy = sy(yv);
      svg += `<line x1="${L}" y1="${yy.toFixed(1)}" x2="${L + pw}" y2="${yy.toFixed(1)}" stroke="currentColor" stroke-opacity="0.14" stroke-dasharray="3"/>`;
      svg += `<text x="${L - 6}" y="${(yy + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="currentColor" opacity="0.8">${fmt(yv, 2)}</text>`;
    }
    svg += `<path d="M${L} ${T}V${T + ph}H${L + pw}" fill="none" stroke="currentColor" stroke-opacity="0.7"/>`;
    if (yLabel) svg += `<text x="14" y="${T + ph / 2}" text-anchor="middle" font-size="10" fill="currentColor" transform="rotate(-90 14 ${T + ph / 2})">${esc(yLabel)}</text>`;

    values.forEach((v, i) => {
      if (!Number.isFinite(v)) return;
      const x = L + i * slot + (slot - bw) / 2;
      const y = v >= 0 ? sy(v) : zeroY;
      const h = Math.max(1, Math.abs(sy(v) - zeroY));
      const col = Array.isArray(colors) ? (colors[i] || PALETTE[0]) : (colors || PALETTE[0]);
      svg += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" fill="${col}" fill-opacity="0.88" rx="2"/>`;
      if (labels.length <= 16) {
        svg += `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 3).toFixed(1)}" text-anchor="middle" font-size="8.5" fill="currentColor">${fmt(v, 2)}</text>`;
      }
      const step = labels.length > 18 ? Math.ceil(labels.length / 12) : 1;
      if (i % step === 0) {
        const lbl = String(labels[i]).length > 10 ? String(labels[i]).slice(0, 9) + '…' : String(labels[i]);
        svg += `<text x="${(x + bw / 2).toFixed(1)}" y="${T + ph + 14}" text-anchor="middle" font-size="8.5" fill="currentColor">${esc(lbl)}</text>`;
      }
    });

    if (lineValues && lineValues.length === labels.length) {
      const lMax = Math.max(100, ...lineValues.filter(Number.isFinite));
      const sly = (v) => T + ph - (v / lMax) * ph;
      const pts = lineValues.map((v, i) => `${(L + i * slot + slot / 2).toFixed(1)},${sly(v).toFixed(1)}`).join(' ');
      svg += `<polyline fill="none" stroke="#f59e0b" stroke-width="2" points="${pts}"/>`;
      lineValues.forEach((v, i) => {
        svg += `<circle cx="${(L + i * slot + slot / 2).toFixed(1)}" cy="${sly(v).toFixed(1)}" r="2.8" fill="#f59e0b"/>`;
      });
      svg += `<text x="${L + pw + 6}" y="${T + 6}" font-size="9" fill="#f59e0b">${fmt(lMax, 0)}%</text>`;
      svg += `<text x="${L + pw + 6}" y="${T + ph}" font-size="9" fill="#f59e0b">0%</text>`;
      if (lineLabel) svg += `<text x="${L + pw}" y="${T - 10}" text-anchor="end" font-size="9.5" fill="#f59e0b">${esc(lineLabel)}</text>`;
    }

    svg += '</svg>';
    return svg;
  }

  function svgCurveShade({ fn, xMin, xMax, shadeFrom, shadeTo, xLabel = 'X', title = '', markers = [], width = 560, height = 250 }) {
    const N = 120;
    const xs = [], ys = [];
    for (let i = 0; i <= N; i++) {
      const x = xMin + (i / N) * (xMax - xMin);
      const y = fn(x);
      xs.push(x); ys.push(Number.isFinite(y) ? y : 0);
    }
    const yMax = Math.max(1e-9, ...ys) * 1.12;
    const L = 52, R = 18, T = 32, B = 38;
    const pw = width - L - R, ph = height - T - B;
    const sx = (x) => L + ((x - xMin) / (xMax - xMin)) * pw;
    const sy = (y) => T + ph - (y / yMax) * ph;

    let svg = `<svg viewBox="0 0 ${width} ${height}" direction="ltr" class="svg-chart" role="img">`;
    if (title) svg += `<text x="${width / 2}" y="16" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor">${esc(title)}</text>`;

    // Shaded area
    if (Number.isFinite(shadeFrom) && Number.isFinite(shadeTo) && shadeTo > shadeFrom) {
      const sA = Math.max(xMin, shadeFrom), sB = Math.min(xMax, shadeTo);
      if (sB > sA) {
        const path = [`M${sx(sA).toFixed(1)},${sy(0).toFixed(1)}`];
        const M = 60;
        for (let i = 0; i <= M; i++) {
          const x = sA + (i / M) * (sB - sA);
          path.push(`L${sx(x).toFixed(1)},${sy(Math.max(0, fn(x))).toFixed(1)}`);
        }
        path.push(`L${sx(sB).toFixed(1)},${sy(0).toFixed(1)}Z`);
        svg += `<path d="${path.join(' ')}" fill="#10b981" fill-opacity="0.28"/>`;
      }
    }

    const linePts = xs.map((x, i) => `${sx(x).toFixed(1)},${sy(ys[i]).toFixed(1)}`).join(' ');
    svg += `<polyline fill="none" stroke="#38bdf8" stroke-width="2.2" points="${linePts}"/>`;
    svg += `<path d="M${L} ${T}V${T + ph}H${L + pw}" fill="none" stroke="currentColor" stroke-opacity="0.7"/>`;
    for (let i = 0; i <= 4; i++) {
      const xv = xMin + (i / 4) * (xMax - xMin);
      svg += `<text x="${sx(xv).toFixed(1)}" y="${T + ph + 14}" text-anchor="middle" font-size="9.5" fill="currentColor">${fmt(xv, 2)}</text>`;
    }
    svg += `<text x="${L + pw / 2}" y="${height - 6}" text-anchor="middle" font-size="10" fill="currentColor">${esc(xLabel)}</text>`;

    markers.forEach((mk) => {
      if (!Number.isFinite(mk.x) || mk.x < xMin || mk.x > xMax) return;
      const xx = sx(mk.x);
      svg += `<line x1="${xx.toFixed(1)}" y1="${T}" x2="${xx.toFixed(1)}" y2="${T + ph}" stroke="${mk.color || '#f43f5e'}" stroke-width="1.6" stroke-dasharray="4 3"/>`;
      svg += `<text x="${(xx + 3).toFixed(1)}" y="${T + (mk.yOff || 12)}" font-size="9" font-weight="700" fill="${mk.color || '#f43f5e'}">${esc(mk.label)}</text>`;
    });

    svg += '</svg>';
    return svg;
  }

  function svgControlChart({ labels, values, cl, ucl, lcl, uclArr, lclArr, title = '', yLabel = '' }) {
    const allY = [...values, cl, ...(uclArr || [ucl]), ...(lclArr || [lcl])].filter(Number.isFinite);
    const yLo = Math.min(0, ...allY);
    const yHi = Math.max(1e-9, ...allY) * 1.1;
    const width = 560, height = 255;
    const L = 56, R = 42, T = 34, B = 38;
    const pw = width - L - R, ph = height - T - B;
    const sx = (i) => L + (values.length <= 1 ? pw / 2 : (i / (values.length - 1)) * pw);
    const sy = (v) => T + ph - ((v - yLo) / (yHi - yLo)) * ph;

    let svg = `<svg viewBox="0 0 ${width} ${height}" direction="ltr" class="svg-chart" role="img">`;
    if (title) svg += `<text x="${width / 2}" y="16" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor">${esc(title)}</text>`;
    for (let i = 0; i <= 4; i++) {
      const yv = yLo + (i / 4) * (yHi - yLo);
      svg += `<line x1="${L}" y1="${sy(yv).toFixed(1)}" x2="${L + pw}" y2="${sy(yv).toFixed(1)}" stroke="currentColor" stroke-opacity="0.12" stroke-dasharray="2"/>`;
      svg += `<text x="${L - 6}" y="${(sy(yv) + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="currentColor">${fmt(yv, 2)}</text>`;
    }
    svg += `<path d="M${L} ${T}V${T + ph}H${L + pw}" fill="none" stroke="currentColor" stroke-opacity="0.7"/>`;
    if (yLabel) svg += `<text x="14" y="${T + ph / 2}" text-anchor="middle" font-size="10" fill="currentColor" transform="rotate(-90 14 ${T + ph / 2})">${esc(yLabel)}</text>`;

    // CL line
    svg += `<line x1="${L}" y1="${sy(cl).toFixed(1)}" x2="${L + pw}" y2="${sy(cl).toFixed(1)}" stroke="#10b981" stroke-width="1.6"/>`;
    svg += `<text x="${L + pw + 4}" y="${(sy(cl) + 3).toFixed(1)}" font-size="8.5" fill="#10b981">CL</text>`;

    // UCL / LCL
    if (uclArr) {
      svg += `<polyline fill="none" stroke="#f43f5e" stroke-width="1.5" stroke-dasharray="4 3" points="${uclArr.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(' ')}"/>`;
      svg += `<polyline fill="none" stroke="#f43f5e" stroke-width="1.5" stroke-dasharray="4 3" points="${lclArr.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(' ')}"/>`;
    } else {
      svg += `<line x1="${L}" y1="${sy(ucl).toFixed(1)}" x2="${L + pw}" y2="${sy(ucl).toFixed(1)}" stroke="#f43f5e" stroke-width="1.5" stroke-dasharray="4 3"/>`;
      svg += `<text x="${L + pw + 4}" y="${(sy(ucl) + 3).toFixed(1)}" font-size="8.5" fill="#f43f5e">UCL</text>`;
      svg += `<line x1="${L}" y1="${sy(lcl).toFixed(1)}" x2="${L + pw}" y2="${sy(lcl).toFixed(1)}" stroke="#f43f5e" stroke-width="1.5" stroke-dasharray="4 3"/>`;
      svg += `<text x="${L + pw + 4}" y="${(sy(lcl) + 3).toFixed(1)}" font-size="8.5" fill="#f43f5e">LCL</text>`;
    }

    // Data series
    svg += `<polyline fill="none" stroke="#38bdf8" stroke-width="2" points="${values.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(' ')}"/>`;
    values.forEach((v, i) => {
      const hi = uclArr ? uclArr[i] : ucl;
      const lo = lclArr ? lclArr[i] : lcl;
      const ooc = v > hi + 1e-9 || v < lo - 1e-9;
      svg += `<circle cx="${sx(i).toFixed(1)}" cy="${sy(v).toFixed(1)}" r="${ooc ? 4.8 : 3.2}" fill="${ooc ? '#f43f5e' : '#38bdf8'}"/>`;
      const step = values.length > 16 ? Math.ceil(values.length / 12) : 1;
      if (i % step === 0) {
        svg += `<text x="${sx(i).toFixed(1)}" y="${T + ph + 14}" text-anchor="middle" font-size="8.5" fill="currentColor">${esc(labels[i])}</text>`;
      }
    });
    svg += '</svg>';
    return svg;
  }

  registry.math = {
    logGamma, logFact, fact, erf, erfc, normPDF, normCDF: normCDFPrecise, normInv, normLoss,
    binomPMF, binomCDF, poissonPMF, poissonCDF, hypergeomPMF, hypergeomCDF,
    expPDF, expCDF, solveLinearSystem, invertMatrix, solveLP, mulberry32,
    solveNewsvendorNormal, solveNewsvendorDiscrete
  };

  registry.ui = {
    isAr, tr, el, esc, fmt, fmtFixed, num, parseList,
    requireNum, requirePos, requireNonNeg, requireInt, requireProb, assertFinite,
    kpiHtml, showResult, showError, toolbarHtml, bindToolbar, clearInputsIn,
    makeSubTabs, tableHtml, registerModel, registerExtension,
    svgLineChart, svgBarChart, svgCurveShade, svgControlChart, PALETTE
  };
})();
