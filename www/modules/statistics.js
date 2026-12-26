/* OptiSolve Module: Statistics (Data Analysis, Normal, Binomial, Poisson, Exponential) */
(() => {
  'use strict';
  const U = window.OptiModules.ui;
  const M = window.OptiModules.math;
  const { tr, el, esc, fmt, fmtFixed, num, parseList, requireNum, requirePos, requireNonNeg, requireInt, requireProb,
          kpiHtml, showResult, toolbarHtml, bindToolbar, clearInputsIn,
          tableHtml, makeSubTabs, registerModel, svgBarChart, svgCurveShade } = U;

  let activeTab = 'data';

  function render(root) {
    const tabs = makeSubTabs([
      { id: 'data', ar: 'تحليل البيانات', en: 'Data Analysis' },
      { id: 'normal', ar: 'التوزيع الطبيعي', en: 'Normal' },
      { id: 'binomial', ar: 'ذات الحدين', en: 'Binomial' },
      { id: 'poisson', ar: 'بواسون', en: 'Poisson' },
      { id: 'exponential', ar: 'الأسي', en: 'Exponential' }
    ], activeTab, (id) => { activeTab = id; render(root); }, 'statSubTabs');

    root.innerHTML = tabs.html + '<div id="statBody"></div>';
    tabs.bind(root);
    const body = root.querySelector('#statBody');
    if (activeTab === 'data') renderData(body);
    else if (activeTab === 'normal') renderNormal(body);
    else if (activeTab === 'binomial') renderBinomial(body);
    else if (activeTab === 'poisson') renderPoisson(body);
    else renderExponential(body);
  }

  function renderData(root) {
    root.innerHTML = `<div class="panel">
      <div class="field">
        <label>${tr('أدخل القيم مفصولة بفاصلة أو مسافة أو سطر جديد', 'Enter values separated by commas, spaces, or newlines')}</label>
        <textarea id="stDataInput" rows="4" placeholder="2, 4, 4, 4, 5, 5, 7, 9"></textarea>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const vals = parseList(el('stDataInput').value);
      if (vals === null) throw new Error(tr('تحتوي البيانات على قيم غير رقمية.', 'Input contains non-numeric values.'));
      if (!vals.length) throw new Error(tr('أدخل رقماً واحداً على الأقل.', 'Please enter at least one number.'));
      const n = vals.length;
      const sorted = vals.slice().sort((a, b) => a - b);
      const sum = vals.reduce((a, b) => a + b, 0);
      const mean = sum / n;
      const median = n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
      const freq = {};
      sorted.forEach((v) => { freq[v] = (freq[v] || 0) + 1; });
      const maxF = Math.max(...Object.values(freq));
      const modes = maxF > 1 ? Object.keys(freq).filter((k) => freq[k] === maxF).join(', ') : tr('لا يوجد', 'None');
      const min = sorted[0], max = sorted[n - 1], range = max - min;
      const ss = vals.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0);
      const popVar = ss / n, popSD = Math.sqrt(popVar);
      const sampVar = n > 1 ? ss / (n - 1) : NaN, sampSD = n > 1 ? Math.sqrt(sampVar) : NaN;
      const quantile = (q) => {
        const pos = (n - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
        return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
      };
      const q1 = quantile(0.25), q3 = quantile(0.75), iqr = q3 - q1;
      const skew = n > 2 && sampSD > 0
        ? (n / ((n - 1) * (n - 2))) * vals.reduce((acc, v) => acc + Math.pow((v - mean) / sampSD, 3), 0)
        : 0;

      // Histogram bins
      const binsCount = Math.max(3, Math.min(10, Math.ceil(Math.sqrt(n))));
      const bw = range > 0 ? range / binsCount : 1;
      const bLabels = [], bVals = new Array(binsCount).fill(0);
      for (let i = 0; i < binsCount; i++) {
        const lo = min + i * bw, hi = lo + bw;
        bLabels.push(`${fmt(lo, 1)}–${fmt(hi, 1)}`);
      }
      if (range > 0) {
        vals.forEach((v) => {
          const idx = Math.min(binsCount - 1, Math.floor((v - min) / bw));
          bVals[idx]++;
        });
      } else {
        bVals[0] = n;
      }

      const kpis = [
        { label: tr('العدد (n)', 'Count (n)'), value: String(n) },
        { label: tr('المجموع', 'Sum'), value: fmt(sum, 4) },
        { label: tr('المتوسط الحسابي', 'Mean'), value: fmt(mean, 4) },
        { label: tr('الوسيط', 'Median'), value: fmt(median, 4) },
        { label: tr('المنوال', 'Mode'), value: String(modes) },
        { label: tr('تباين المجتمع (σ²)', 'Pop Variance (σ²)'), value: fmtFixed(popVar, 4) },
        { label: tr('انحراف المجتمع (σ)', 'Pop Std Dev (σ)'), value: fmtFixed(popSD, 4) },
        { label: tr('تباين العينة (s²)', 'Sample Variance (s²)'), value: n > 1 ? fmtFixed(sampVar, 4) : '—' },
        { label: tr('انحراف العينة (s)', 'Sample Std Dev (s)'), value: n > 1 ? fmtFixed(sampSD, 4) : '—' },
        { label: tr('الحد الأدنى', 'Min'), value: fmt(min, 4) },
        { label: tr('الحد الأقصى', 'Max'), value: fmt(max, 4) },
        { label: tr('المدى', 'Range'), value: fmt(range, 4) },
        { label: 'Q1 / Q3 / IQR', value: `${fmt(q1, 2)} / ${fmt(q3, 2)} / ${fmt(iqr, 2)}` },
        { label: tr('الالتواء', 'Skewness'), value: fmtFixed(skew, 4) }
      ];
      const chart = svgBarChart({ labels: bLabels, values: bVals, title: tr('المدرج التكراري', 'Histogram'), yLabel: tr('التكرار', 'Freq') });
      showResult(kpiHtml(kpis) + chart);
    }, () => {
      el('stDataInput').value = '2, 4, 4, 4, 5, 5, 7, 9';
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function renderNormal(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field"><label>${tr('المتوسط (μ)', 'Mean (μ)')}</label><input id="snMu" type="number" step="any" placeholder="0"></div>
        <div class="field"><label>${tr('الانحراف المعياري (σ)', 'Std Dev (σ)')}</label><input id="snSD" type="number" step="any" min="0" placeholder="1"></div>
        <div class="field"><label>${tr('القيمة X (أو الحد السفلي x1)', 'Value X (or x1)')}</label><input id="snX" type="number" step="any" placeholder=""></div>
        <div class="field"><label>${tr('الحد العلوي x2 (اختياري)', 'Upper x2 (opt)')}</label><input id="snX2" type="number" step="any" placeholder=""></div>
        <div class="field"><label>${tr('احتمال عكسي P (0..1 اختياري)', 'Inverse Prob P (opt)')}</label><input id="snP" type="number" step="any" min="0" max="1" placeholder=""></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const mu = requireNum('snMu', 'μ');
      const sd = requirePos('snSD', 'σ');
      const x = num(el('snX')), x2 = num(el('snX2')), pInv = num(el('snP'));
      const kpis = [];
      let shadeFrom = NaN, shadeTo = NaN;
      const markers = [{ x: mu, label: `μ=${fmt(mu, 1)}`, color: '#38bdf8', yOff: 12 }];

      if (!Number.isNaN(x)) {
        const z = (x - mu) / sd;
        const cdf = M.normCDF(x, mu, sd);
        const pdf = M.normPDF(x, mu, sd);
        kpis.push({ label: 'Z', value: fmtFixed(z, 4) });
        kpis.push({ label: `P(X ≤ ${fmt(x, 2)})`, value: fmtFixed(cdf, 6) });
        kpis.push({ label: `P(X ≥ ${fmt(x, 2)})`, value: fmtFixed(1 - cdf, 6) });
        kpis.push({ label: 'PDF f(x)', value: fmtFixed(pdf, 6) });
        markers.push({ x, label: `X=${fmt(x, 1)}`, color: '#10b981', yOff: 26 });
        if (!Number.isNaN(x2)) {
          if (x2 < x) throw new Error(tr('يجب أن يكون x2 ≥ x1.', 'x2 must be ≥ x1.'));
          const pBet = M.normCDF(x2, mu, sd) - cdf;
          kpis.push({ label: `P(${fmt(x, 2)} ≤ X ≤ ${fmt(x2, 2)})`, value: fmtFixed(pBet, 6) });
          shadeFrom = x; shadeTo = x2;
          markers.push({ x: x2, label: `x2=${fmt(x2, 1)}`, color: '#f59e0b', yOff: 40 });
        } else {
          shadeFrom = mu - 4 * sd; shadeTo = x;
        }
      }
      if (!Number.isNaN(pInv)) {
        if (pInv <= 0 || pInv >= 1) throw new Error(tr('الاحتمال العكسي يجب أن يكون بين 0 و 1 حصراً.', 'Inverse probability must be strictly between 0 and 1.'));
        const zInv = M.normInv(pInv);
        const xInv = mu + zInv * sd;
        kpis.push({ label: `Z (${fmt(pInv * 100, 2)}%)`, value: fmtFixed(zInv, 4) });
        kpis.push({ label: `X (${fmt(pInv * 100, 2)}%)`, value: fmtFixed(xInv, 4) });
        if (Number.isNaN(x)) { shadeFrom = mu - 4 * sd; shadeTo = xInv; markers.push({ x: xInv, label: `X=${fmt(xInv, 2)}`, color: '#10b981', yOff: 26 }); }
      }
      if (!kpis.length) throw new Error(tr('أدخل X أو احتمالاً عكسياً P.', 'Enter X or inverse probability P.'));
      const chart = svgCurveShade({
        fn: (v) => M.normPDF(v, mu, sd),
        xMin: mu - 4 * sd, xMax: mu + 4 * sd,
        shadeFrom, shadeTo, xLabel: 'X',
        title: `N(${fmt(mu, 2)}, ${fmt(sd, 2)}²)`, markers
      });
      showResult(kpiHtml(kpis) + chart);
    }, () => {
      el('snMu').value = 100; el('snSD').value = 15; el('snX').value = 130; el('snX2').value = ''; el('snP').value = 0.95;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function renderBinomial(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field"><label>${tr('عدد المحاولات (n)', 'Trials (n)')}</label><input id="sbN" type="number" step="1" min="1" max="1000" placeholder="10"></div>
        <div class="field"><label>${tr('احتمال النجاح (p)', 'Success Prob (p)')}</label><input id="sbP" type="number" step="any" min="0" max="1" placeholder="0.5"></div>
        <div class="field"><label>${tr('عدد النجاحات (x)', 'Successes (x)')}</label><input id="sbX" type="number" step="1" min="0" placeholder="5"></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const n = requireInt('sbN', 'n', 1, 1000);
      const p = requireProb('sbP', 'p');
      const x = requireInt('sbX', 'x', 0, n);
      const eq = M.binomPMF(n, p, x);
      const le = M.binomCDF(n, p, x);
      const lt = x > 0 ? M.binomCDF(n, p, x - 1) : 0;
      const ge = Math.max(0, 1 - lt);
      const gt = Math.max(0, 1 - le);
      const mean = n * p, vari = n * p * (1 - p), sd = Math.sqrt(vari);

      const lo = n <= 40 ? 0 : Math.max(0, Math.floor(mean - 4 * sd));
      const hi = n <= 40 ? n : Math.min(n, Math.ceil(mean + 4 * sd));
      const labels = [], vals = [], cols = [], rows = [];
      for (let k = lo; k <= hi; k++) {
        const pk = M.binomPMF(n, p, k);
        labels.push(String(k)); vals.push(pk); cols.push(k === x ? '#10b981' : '#38bdf8');
        rows.push({ cls: k === x ? 'cell-highlight' : '', cells: [k, { v: fmtFixed(pk, 6), cls: 'mono-ltr' }, { v: fmtFixed(M.binomCDF(n, p, k), 6), cls: 'mono-ltr' }] });
      }
      const chart = svgBarChart({ labels, values: vals, colors: cols, title: `Binomial(n=${n}, p=${fmt(p, 3)})`, yLabel: 'P(X=k)' });
      showResult(kpiHtml([
        { label: `P(X = ${x})`, value: fmtFixed(eq, 6) },
        { label: `P(X ≤ ${x})`, value: fmtFixed(le, 6) },
        { label: `P(X < ${x})`, value: fmtFixed(lt, 6) },
        { label: `P(X ≥ ${x})`, value: fmtFixed(ge, 6) },
        { label: `P(X > ${x})`, value: fmtFixed(gt, 6) },
        { label: tr('المتوسط μ', 'Mean μ'), value: fmt(mean, 4) },
        { label: tr('التباين σ²', 'Variance σ²'), value: fmt(vari, 4) },
        { label: tr('الانحراف σ', 'Std Dev σ'), value: fmt(sd, 4) }
      ]) + chart + tableHtml(['k', 'P(X = k)', 'P(X ≤ k)'], rows));
    }, () => {
      el('sbN').value = 10; el('sbP').value = 0.5; el('sbX').value = 5;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function renderPoisson(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field"><label>${tr('المتوسط / المعدل (λ)', 'Mean / Rate (λ)')}</label><input id="spLam" type="number" step="any" min="0" placeholder="3"></div>
        <div class="field"><label>${tr('عدد الأحداث (x)', 'Occurrences (x)')}</label><input id="spX" type="number" step="1" min="0" max="500" placeholder="2"></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const lam = requirePos('spLam', 'λ');
      const x = requireInt('spX', 'x', 0, 500);
      const eq = M.poissonPMF(lam, x);
      const le = M.poissonCDF(lam, x);
      const lt = x > 0 ? M.poissonCDF(lam, x - 1) : 0;
      const ge = Math.max(0, 1 - lt);
      const gt = Math.max(0, 1 - le);
      const sd = Math.sqrt(lam);
      const hi = Math.min(60, Math.max(x + 4, Math.ceil(lam + 4 * sd)));
      const labels = [], vals = [], cols = [], rows = [];
      for (let k = 0; k <= hi; k++) {
        const pk = M.poissonPMF(lam, k);
        labels.push(String(k)); vals.push(pk); cols.push(k === x ? '#10b981' : '#38bdf8');
        rows.push({ cls: k === x ? 'cell-highlight' : '', cells: [k, { v: fmtFixed(pk, 6), cls: 'mono-ltr' }, { v: fmtFixed(M.poissonCDF(lam, k), 6), cls: 'mono-ltr' }] });
      }
      const chart = svgBarChart({ labels, values: vals, colors: cols, title: `Poisson(λ=${fmt(lam, 2)})`, yLabel: 'P(X=k)' });
      showResult(kpiHtml([
        { label: `P(X = ${x})`, value: fmtFixed(eq, 6) },
        { label: `P(X ≤ ${x})`, value: fmtFixed(le, 6) },
        { label: `P(X < ${x})`, value: fmtFixed(lt, 6) },
        { label: `P(X ≥ ${x})`, value: fmtFixed(ge, 6) },
        { label: `P(X > ${x})`, value: fmtFixed(gt, 6) },
        { label: tr('المتوسط / التباين', 'Mean / Variance'), value: fmt(lam, 4) },
        { label: tr('الانحراف σ', 'Std Dev σ'), value: fmtFixed(sd, 4) }
      ]) + chart + tableHtml(['k', 'P(X = k)', 'P(X ≤ k)'], rows));
    }, () => {
      el('spLam').value = 3; el('spX').value = 2;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function renderExponential(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field"><label>${tr('طريقة الإدخال', 'Parameter Type')}</label>
          <select id="seMode"><option value="rate">${tr('المعدل (λ)', 'Rate (λ)')}</option><option value="mean">${tr('المتوسط (1/λ)', 'Mean (μ = 1/λ)')}</option></select>
        </div>
        <div class="field"><label>${tr('قيمة λ أو μ', 'Value of λ or μ')}</label><input id="seParam" type="number" step="any" min="0" placeholder="2"></div>
        <div class="field"><label>${tr('القيمة x (أو x1)', 'Value x (or x1)')}</label><input id="seX" type="number" step="any" min="0" placeholder="1"></div>
        <div class="field"><label>${tr('الحد العلوي x2 (اختياري)', 'Upper x2 (opt)')}</label><input id="seX2" type="number" step="any" min="0" placeholder=""></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const mode = el('seMode').value;
      const pv = requirePos('seParam', mode === 'rate' ? 'λ' : 'μ');
      const rate = mode === 'rate' ? pv : 1 / pv;
      const mean = 1 / rate, vari = 1 / (rate * rate), sd = mean;
      const x = requireNonNeg('seX', 'x');
      const x2 = num(el('seX2'));
      const le = M.expCDF(rate, x);
      const ge = Math.max(0, 1 - le);
      const pdf = M.expPDF(rate, x);
      const kpis = [
        { label: `P(X ≤ ${fmt(x, 2)})`, value: fmtFixed(le, 6) },
        { label: `P(X ≥ ${fmt(x, 2)})`, value: fmtFixed(ge, 6) },
        { label: 'PDF f(x)', value: fmtFixed(pdf, 6) },
        { label: tr('المعدل λ', 'Rate λ'), value: fmtFixed(rate, 4) },
        { label: tr('المتوسط μ', 'Mean μ'), value: fmtFixed(mean, 4) },
        { label: tr('التباين σ²', 'Variance σ²'), value: fmtFixed(vari, 4) }
      ];
      let sFrom = 0, sTo = x;
      const markers = [{ x, label: `x=${fmt(x, 2)}`, color: '#10b981', yOff: 14 }];
      if (!Number.isNaN(x2)) {
        if (x2 < x) throw new Error(tr('يجب أن يكون x2 ≥ x1.', 'x2 must be ≥ x1.'));
        kpis.push({ label: `P(${fmt(x, 2)} ≤ X ≤ ${fmt(x2, 2)})`, value: fmtFixed(M.expCDF(rate, x2) - le, 6) });
        sFrom = x; sTo = x2;
        markers.push({ x: x2, label: `x2=${fmt(x2, 2)}`, color: '#f59e0b', yOff: 28 });
      }
      const xMax = Math.max(mean * 5, (Number.isNaN(x2) ? x : x2) * 1.3, 1);
      const chart = svgCurveShade({
        fn: (v) => M.expPDF(rate, v),
        xMin: 0, xMax, shadeFrom: sFrom, shadeTo: sTo, xLabel: 'X',
        title: `Exponential(λ=${fmt(rate, 3)})`, markers
      });
      showResult(kpiHtml(kpis) + chart);
    }, () => {
      el('seMode').value = 'rate'; el('seParam').value = 2; el('seX').value = 1; el('seX2').value = '';
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  registerModel('statistics', {
    arName: 'الإحصاء والتوزيعات', arShort: 'تحليل بيانات، طبيعي، ذات حدين، بواسون، أسي',
    enName: 'Statistics', enShort: 'Data Analysis, Normal, Binomial, Poisson, Exp'
  }, render);
})();
