/* OptiSolve Module: Monte Carlo Simulation (Seeded Mulberry32 — Newsvendor Inventory & Profit Risk) */
(() => {
  'use strict';
  const U = window.OptiModules.ui;
  const M = window.OptiModules.math;
  const { tr, el, esc, fmt, fmtFixed, num, requireNum, requireNonNeg, requirePos, requireInt, requireProb,
          kpiHtml, showResult, toolbarHtml, bindToolbar, clearInputsIn,
          tableHtml, makeSubTabs, registerModel, svgBarChart, svgLineChart } = U;

  let activeTab = 'inv';
  const st = { discN: 5, invMode: 'discrete' };

  function randNormal(rng) {
    let u = 0, v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  }

  function statsOf(arr) {
    const n = arr.length;
    const sorted = arr.slice().sort((a, b) => a - b);
    const mean = arr.reduce((a, b) => a + b, 0) / n;
    const vari = n > 1 ? arr.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / (n - 1) : 0;
    const sd = Math.sqrt(vari);
    const pct = (q) => sorted[Math.min(n - 1, Math.max(0, Math.floor(q * (n - 1))))];
    return { mean, sd, min: sorted[0], max: sorted[n - 1], p5: pct(0.05), med: pct(0.5), p95: pct(0.95), se: sd / Math.sqrt(n) };
  }

  function histSVG(vals, title) {
    const mn = Math.min(...vals), mx = Math.max(...vals), range = mx - mn;
    const bins = 12, bw = range > 0 ? range / bins : 1;
    const labels = [], counts = new Array(bins).fill(0);
    for (let i = 0; i < bins; i++) labels.push(fmt(mn + (i + 0.5) * bw, 0));
    if (range > 0) vals.forEach((v) => { counts[Math.min(bins - 1, Math.floor((v - mn) / bw))]++; });
    else counts[0] = vals.length;
    return svgBarChart({ labels, values: counts, title, yLabel: tr('التكرار', 'Freq') });
  }

  // --- 1. Inventory / Newsvendor Monte Carlo ---
  function renderInvSim(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field wide"><label>${tr('توزيع الطلب', 'Demand Distribution')}</label>
          <select id="simIMode">
            <option value="discrete" ${st.invMode === 'discrete' ? 'selected' : ''}>${tr('متقطع (Discrete)', 'Discrete')}</option>
            <option value="normal" ${st.invMode === 'normal' ? 'selected' : ''}>${tr('طبيعي (Normal)', 'Normal')}</option>
          </select></div>
        ${st.invMode === 'discrete' ? `<div class="field"><label>${tr('عدد الحالات', 'Rows')}</label><input id="simIDN" type="number" min="2" max="12" value="${st.discN}"></div><button type="button" id="simIResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>` : ''}
      </div>
      <div class="form-grid">
        <div class="field"><label>${tr('كمية الطلب (Q)', 'Order Quantity (Q)')}</label><input id="simQ" type="number" step="any" min="0" placeholder="30"></div>
        <div class="field"><label>${tr('سعر البيع (P)', 'Selling Price (P)')}</label><input id="simP" type="number" step="any" min="0" placeholder="50"></div>
        <div class="field"><label>${tr('تكلفة الوحدة (C)', 'Unit Cost (C)')}</label><input id="simC" type="number" step="any" min="0" placeholder="30"></div>
        <div class="field"><label>${tr('قيمة الخردة (S)', 'Salvage (S)')}</label><input id="simS" type="number" step="any" min="0" placeholder="10"></div>
        <div class="field"><label>${tr('غرامة النقص (B)', 'Shortage Penalty (B)')}</label><input id="simB" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('عدد المحاكاة (N)', 'Replications (N)')}</label><input id="simReps" type="number" step="1" min="10" max="5000" placeholder="500"></div>
        <div class="field"><label>${tr('بذرة العشوائية (Seed)', 'Random Seed')}</label><input id="simSeed" type="number" step="1" placeholder="42"></div>
        ${st.invMode === 'normal' ? `<div class="field"><label>μ</label><input id="simMu" type="number" step="any" min="0" placeholder="100"></div><div class="field"><label>σ</label><input id="simSD" type="number" step="any" min="0" placeholder="20"></div>` : ''}
      </div>
      ${st.invMode === 'discrete' ? `<div class="table-wrap"><table><thead><tr><th>${tr('الطلب D', 'Demand D')}</th><th>${tr('الاحتمال P(D)', 'Prob P(D)')}</th></tr></thead><tbody>
        ${Array.from({ length: st.discN }, (_, i) => `<tr><td><input id="sim_d_${i}" type="number" step="any" min="0" placeholder="0"></td><td><input id="sim_p_${i}" type="number" step="any" min="0" max="1" placeholder="0"></td></tr>`).join('')}
      </tbody></table></div>` : ''}
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('simIMode').addEventListener('change', () => { st.invMode = el('simIMode').value; renderInvSim(root); });
    if (el('simIResize')) el('simIResize').addEventListener('click', () => { st.discN = Math.min(12, Math.max(2, parseInt(el('simIDN').value, 10) || 5)); renderInvSim(root); });
    bindToolbar(() => {
      const Q = requireNonNeg('simQ', 'Q');
      const P = requireNonNeg('simP', 'P');
      const C = requireNonNeg('simC', 'C');
      const S = el('simS').value.trim() === '' ? 0 : requireNonNeg('simS', 'S');
      const B = el('simB').value.trim() === '' ? 0 : requireNonNeg('simB', 'B');
      const reps = requireInt('simReps', 'N', 10, 5000);
      const seed = el('simSeed').value.trim() === '' ? 42 : parseInt(el('simSeed').value, 10) || 42;
      const rng = M.mulberry32(seed);

      let drawDemand;
      if (st.invMode === 'normal') {
        const mu = requirePos('simMu', 'μ');
        const sd = requirePos('simSD', 'σ');
        drawDemand = () => Math.max(0, Math.round(mu + sd * randNormal(rng)));
      } else {
        const items = [];
        for (let i = 0; i < st.discN; i++) {
          items.push({ d: requireNonNeg(`sim_d_${i}`, `D${i + 1}`), p: requireProb(`sim_p_${i}`, `P${i + 1}`) });
        }
        const sumP = items.reduce((a, b) => a + b.p, 0);
        if (Math.abs(sumP - 1) > 0.02) throw new Error(tr('مجموع الاحتمالات يجب أن يساوي 1.', 'Probabilities must sum to 1.'));
        items.sort((a, b) => a.d - b.d);
        const cdf = []; let acc = 0;
        items.forEach((it) => { acc += it.p; cdf.push({ d: it.d, c: acc / sumP }); });
        drawDemand = () => {
          const u = rng();
          for (const row of cdf) if (u <= row.c) return row.d;
          return cdf[cdf.length - 1].d;
        };
      }

      const profits = [], convPts = [], sampleRows = [];
      let sum = 0, stockouts = 0, losses = 0;
      const step = Math.max(1, Math.floor(reps / 50));
      for (let i = 1; i <= reps; i++) {
        const d = drawDemand();
        const sold = Math.min(Q, d), left = Math.max(0, Q - d), short = Math.max(0, d - Q);
        const prof = P * sold + S * left - C * Q - B * short;
        profits.push(prof);
        sum += prof;
        if (short > 0) stockouts++;
        if (prof < 0) losses++;
        if (i % step === 0 || i === 1 || i === reps) convPts.push([i, sum / i]);
        if (i <= 25) sampleRows.push([i, fmt(d, 0), fmt(sold, 0), fmt(left, 0), fmt(short, 0), { v: fmt(prof, 2), cls: 'mono-ltr' }]);
      }
      const s = statsOf(profits);
      const ciLo = s.mean - 1.96 * s.se, ciHi = s.mean + 1.96 * s.se;
      const kpis = [
        { label: tr('متوسط الربح', 'Mean Profit'), value: fmt(s.mean, 2) },
        { label: tr('الانحراف المعياري', 'Std Dev'), value: fmt(s.sd, 2) },
        { label: '95% CI', value: `[${fmt(ciLo, 1)}, ${fmt(ciHi, 1)}]` },
        { label: tr('الأدنى / الأقصى', 'Min / Max'), value: `${fmt(s.min, 1)} / ${fmt(s.max, 1)}` },
        { label: tr('الوسيط / P5 / P95', 'P5 / Med / P95'), value: `${fmt(s.p5, 0)} / ${fmt(s.med, 0)} / ${fmt(s.p95, 0)}` },
        { label: tr('احتمال نفاد المخزون', 'P(Stockout)'), value: `${fmt((stockouts / reps) * 100, 1)}%` },
        { label: tr('احتمال الخسارة', 'P(Loss)'), value: `${fmt((losses / reps) * 100, 1)}%` },
        { label: 'Seed', value: String(seed) }
      ];
      const hChart = histSVG(profits, tr('التوزيع التكراري للأرباح', 'Simulated Profit Histogram'));
      const cChart = svgLineChart({
        series: [{ name: tr('المتوسط التراكمي للربح', 'Running Mean Profit'), color: '#10b981', data: convPts }],
        xLabel: tr('رقم المحاكاة', 'Replication'), yLabel: tr('متوسط الربح', 'Avg Profit'), title: tr('تقارب المتوسط (Convergence)', 'Monte Carlo Convergence')
      });
      const tbl = `<h3>${tr('أول 25 محاكاة', 'First 25 Replications')}</h3>` +
        tableHtml(['#', tr('الطلب', 'Demand'), tr('المباع', 'Sold'), tr('الفائض', 'Leftover'), tr('العجز', 'Shortage'), tr('الربح', 'Profit')], sampleRows);
      showResult(kpiHtml(kpis) + hChart + cChart + tbl);
    }, () => {
      el('simQ').value = 30; el('simP').value = 50; el('simC').value = 30; el('simS').value = 10; el('simB').value = 0;
      el('simReps').value = 500; el('simSeed').value = 42;
      if (st.invMode === 'normal') { el('simMu').value = 30; el('simSD').value = 8; }
      else {
        st.discN = 5; renderInvSim(root);
        el('simQ').value = 30; el('simP').value = 50; el('simC').value = 30; el('simS').value = 10; el('simB').value = 0;
        el('simReps').value = 500; el('simSeed').value = 42;
        [[10, 0.1], [20, 0.2], [30, 0.4], [40, 0.2], [50, 0.1]].forEach((r, i) => {
          el(`sim_d_${i}`).value = r[0]; el(`sim_p_${i}`).value = r[1];
        });
      }
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // --- 2. Profit / Risk Simulation (Normal / Uniform / Triangular Demand & Costs) ---
  function distBlock(prefix, title) {
    return `<div style="border:1px solid var(--border);border-radius:10px;padding:10px;margin-bottom:8px">
      <div class="dims-row" style="margin-bottom:6px">
        <strong style="min-width:110px">${title}</strong>
        <select id="${prefix}_dist">
          <option value="tri">${tr('مثلثي (a, m, b)', 'Triangular (a,m,b)')}</option>
          <option value="norm">${tr('طبيعي (μ, σ)', 'Normal (μ,σ)')}</option>
          <option value="unif">${tr('منتظم (min, max)', 'Uniform (min,max)')}</option>
          <option value="fix">${tr('ثابت (Fixed)', 'Fixed')}</option>
        </select>
      </div>
      <div class="form-grid">
        <div class="field"><label>a / μ / min / ${tr('قيمة', 'val')}</label><input id="${prefix}_p1" type="number" step="any" placeholder="0"></div>
        <div class="field"><label>m / σ / max</label><input id="${prefix}_p2" type="number" step="any" placeholder="0"></div>
        <div class="field"><label>b (${tr('للمثلثي', 'Tri')})</label><input id="${prefix}_p3" type="number" step="any" placeholder="0"></div>
      </div>
    </div>`;
  }

  function makeSampler(prefix, label, rng) {
    const kind = el(`${prefix}_dist`).value;
    const p1 = requireNum(`${prefix}_p1`, `${label} p1`);
    if (kind === 'fix') return () => p1;
    const p2 = requireNum(`${prefix}_p2`, `${label} p2`);
    if (kind === 'norm') {
      if (p2 < 0) throw new Error(tr(`${label}: الانحراف σ لا يمكن أن يكون سالباً.`, `${label}: σ cannot be negative.`));
      return () => p1 + p2 * randNormal(rng);
    }
    if (kind === 'unif') {
      if (p2 < p1) throw new Error(tr(`${label}: max يجب أن يكون ≥ min.`, `${label}: max must be ≥ min.`));
      return () => p1 + rng() * (p2 - p1);
    }
    const p3 = requireNum(`${prefix}_p3`, `${label} p3`);
    if (!(p1 <= p2 && p2 <= p3)) throw new Error(tr(`${label}: يتطلب a ≤ m ≤ b.`, `${label}: requires a ≤ m ≤ b.`));
    if (p3 === p1) return () => p1;
    const fc = (p2 - p1) / (p3 - p1);
    return () => {
      const u = rng();
      return u < fc ? p1 + Math.sqrt(u * (p3 - p1) * (p2 - p1)) : p3 - Math.sqrt((1 - u) * (p3 - p1) * (p3 - p2));
    };
  }

  function renderRiskSim(root) {
    root.innerHTML = `<div class="panel">
      <p style="font-size:12px;opacity:0.8;margin:0 0 8px">${tr('النموذج: الربح = (السعر − التكلفة المتغيرة) × الطلب − التكاليف الثابتة', 'Model: Profit = (Price − VarCost) × Demand − FixedCost')}</p>
      ${distBlock('rsP', tr('سعر البيع (P)', 'Price (P)'))}
      ${distBlock('rsVC', tr('المتغيرة للوحدة (VC)', 'Unit VC'))}
      ${distBlock('rsD', tr('الطلب (Demand)', 'Demand'))}
      <div class="form-grid">
        <div class="field"><label>${tr('التكاليف الثابتة (FC)', 'Fixed Cost (FC)')}</label><input id="rsFC" type="number" step="any" min="0" placeholder="50000"></div>
        <div class="field"><label>${tr('عدد المحاكاة (N)', 'Replications (N)')}</label><input id="rsReps" type="number" step="1" min="10" max="5000" placeholder="1000"></div>
        <div class="field"><label>${tr('بذرة العشوائية (Seed)', 'Random Seed')}</label><input id="rsSeed" type="number" step="1" placeholder="123"></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const fc = requireNonNeg('rsFC', 'FC');
      const reps = requireInt('rsReps', 'N', 10, 5000);
      const seed = el('rsSeed').value.trim() === '' ? 123 : parseInt(el('rsSeed').value, 10) || 123;
      const rng = M.mulberry32(seed);
      const sP = makeSampler('rsP', 'Price', rng);
      const sVC = makeSampler('rsVC', 'VC', rng);
      const sD = makeSampler('rsD', 'Demand', rng);
      const profits = [];
      let losses = 0;
      for (let i = 0; i < reps; i++) {
        const prof = (sP() - sVC()) * Math.max(0, sD()) - fc;
        profits.push(prof);
        if (prof < 0) losses++;
      }
      const s = statsOf(profits);
      const ciLo = s.mean - 1.96 * s.se, ciHi = s.mean + 1.96 * s.se;
      showResult(kpiHtml([
        { label: tr('متوسط الربح', 'Mean Profit'), value: fmt(s.mean, 2) },
        { label: tr('الانحراف المعياري', 'Std Dev'), value: fmt(s.sd, 2) },
        { label: '95% CI', value: `[${fmt(ciLo, 0)}, ${fmt(ciHi, 0)}]` },
        { label: tr('احتمال الخسارة P(<0)', 'P(Loss < 0)'), value: `${fmt((losses / reps) * 100, 2)}%` },
        { label: 'P5 / Med / P95', value: `${fmt(s.p5, 0)} / ${fmt(s.med, 0)} / ${fmt(s.p95, 0)}` },
        { label: tr('الأدنى / الأقصى', 'Min / Max'), value: `${fmt(s.min, 0)} / ${fmt(s.max, 0)}` }
      ]) + histSVG(profits, tr('توزيع الأرباح (تحليل المخاطر)', 'Profit Risk Histogram')));
    }, () => {
      el('rsP_dist').value = 'fix'; el('rsP_p1').value = 60;
      el('rsVC_dist').value = 'unif'; el('rsVC_p1').value = 25; el('rsVC_p2').value = 35;
      el('rsD_dist').value = 'tri'; el('rsD_p1').value = 1500; el('rsD_p2').value = 2200; el('rsD_p3').value = 3200;
      el('rsFC').value = 50000; el('rsReps').value = 1000; el('rsSeed').value = 123;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function render(root) {
    const tabs = makeSubTabs([
      { id: 'inv', ar: 'محاكاة المخزون (بائع الصحف)', en: 'Inventory MC' },
      { id: 'risk', ar: 'محاكاة الربح والمخاطر', en: 'Profit Risk MC' }
    ], activeTab, (id) => { activeTab = id; render(root); }, 'simSubTabs');
    root.innerHTML = tabs.html + '<div id="simBody"></div>';
    tabs.bind(root);
    const body = root.querySelector('#simBody');
    if (activeTab === 'inv') renderInvSim(body);
    else renderRiskSim(body);
  }

  registerModel('simulation', {
    arName: 'المحاكاة (Monte Carlo)', arShort: 'المخزون، بائع الصحف، مخاطر الربح',
    enName: 'Simulation', enShort: 'Monte Carlo (Seeded)'
  }, render);
})();
