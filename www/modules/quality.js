/* OptiSolve Module: Quality Control & SPC (p-chart, c-chart, x-bar & R, Cp/Cpk, Acceptance Sampling) */
(() => {
  'use strict';
  const U = window.OptiModules.ui;
  const M = window.OptiModules.math;
  const { tr, el, esc, fmt, fmtFixed, num, parseList, requireNum, requireNonNeg, requirePos, requireInt, requireProb,
          kpiHtml, showResult, toolbarHtml, bindToolbar, clearInputsIn,
          tableHtml, makeSubTabs, registerModel, svgControlChart, svgCurveShade, svgLineChart } = U;

  let activeTab = 'pchart';
  const A2 = { 2: 1.880, 3: 1.023, 4: 0.729, 5: 0.577, 6: 0.483, 7: 0.419, 8: 0.373, 9: 0.337, 10: 0.308 };
  const D3 = { 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0.076, 8: 0.136, 9: 0.184, 10: 0.223 };
  const D4 = { 2: 3.267, 3: 2.574, 4: 2.282, 5: 2.114, 6: 2.004, 7: 1.924, 8: 1.864, 9: 1.816, 10: 1.777 };
  const d2 = { 2: 1.128, 3: 1.693, 4: 2.059, 5: 2.326, 6: 2.534, 7: 2.704, 8: 2.847, 9: 2.970, 10: 3.078 };

  const st = { pRows: 10, xrRows: 8, xrN: 4, xrMode: 'raw' };

  function renderPChart(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد العينات', 'Samples')}</label><input id="qpRows" type="number" min="2" max="30" value="${st.pRows}"></div>
        <div class="field"><label>${tr('حجم العينة الموحد n (اختياري)', 'Common n (opt)')}</label><input id="qpNConst" type="number" step="1" min="1" placeholder="100"></div>
        <div class="field"><label>${tr('معامل Z (افتراضي 3)', 'Z Sigma (default 3)')}</label><input id="qpZ" type="number" step="any" min="0.5" value="3"></div>
        <button type="button" id="qpResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('العينة', 'Sample')}</th><th>${tr('عدد المعيبة (d)', 'Defectives (d)')}</th><th>${tr('حجم العينة (n_i إن تغير)', 'Sample n_i (if varies)')}</th>
      </tr></thead><tbody>
        ${Array.from({ length: st.pRows }, (_, i) => `<tr>
          <td>S${i + 1}</td>
          <td><input id="qp_d_${i}" type="number" step="1" min="0" placeholder="0" style="min-width:74px"></td>
          <td><input id="qp_n_${i}" type="number" step="1" min="1" placeholder="${tr('موحد', 'const')}" style="min-width:74px"></td>
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('qpResize').addEventListener('click', () => {
      st.pRows = Math.min(30, Math.max(2, parseInt(el('qpRows').value, 10) || 10));
      renderPChart(root);
    });
    bindToolbar(() => {
      const z = requirePos('qpZ', 'Z');
      const nConstRaw = num(el('qpNConst'));
      const ds = [], ns = [];
      for (let i = 0; i < st.pRows; i++) {
        const d = requireInt(`qp_d_${i}`, `S${i + 1} d`, 0, 1000000);
        const niRaw = num(el(`qp_n_${i}`));
        const ni = Number.isNaN(niRaw) ? nConstRaw : niRaw;
        if (!Number.isFinite(ni) || ni < 1 || !Number.isInteger(ni)) {
          throw new Error(tr(`حدد حجم العينة n للعينة S${i + 1} أو أدخل حجماً موحداً.`, `Specify integer sample size n for S${i + 1} or common n.`));
        }
        if (d > ni) throw new Error(tr(`في العينة S${i + 1} عدد المعيبة (${d}) أكبر من حجم العينة (${ni}).`, `Defectives (${d}) > sample size (${ni}) at S${i + 1}.`));
        ds.push(d); ns.push(ni);
      }
      const totD = ds.reduce((a, b) => a + b, 0);
      const totN = ns.reduce((a, b) => a + b, 0);
      const pBar = totD / totN;
      const ps = ds.map((d, i) => d / ns[i]);
      const sameN = ns.every((v) => v === ns[0]);
      const ucls = ns.map((ni) => Math.min(1, pBar + z * Math.sqrt((pBar * (1 - pBar)) / ni)));
      const lcls = ns.map((ni) => Math.max(0, pBar - z * Math.sqrt((pBar * (1 - pBar)) / ni)));
      const oocIdx = [];
      ps.forEach((pv, i) => { if (pv > ucls[i] + 1e-12 || pv < lcls[i] - 1e-12) oocIdx.push(`S${i + 1}`); });
      const labels = ds.map((_, i) => `S${i + 1}`);
      const chart = svgControlChart({
        labels, values: ps, cl: pBar,
        ucl: sameN ? ucls[0] : undefined, lcl: sameN ? lcls[0] : undefined,
        uclArr: sameN ? null : ucls, lclArr: sameN ? null : lcls,
        title: tr(`مخطط p (${sameN ? 'حدود ثابتة' : 'حدود متغيرة'})`, `p-Chart (${sameN ? 'Constant' : 'Variable'} Limits)`), yLabel: 'p'
      });
      const tbl = tableHtml(
        [tr('العينة', 'Sample'), 'd', 'n', 'p_i', 'LCL', 'UCL', tr('الحالة', 'Status')],
        ps.map((pv, i) => {
          const ooc = pv > ucls[i] + 1e-12 || pv < lcls[i] - 1e-12;
          return {
            cls: ooc ? 'cell-highlight' : '',
            cells: [`S${i + 1}`, ds[i], ns[i], { v: fmtFixed(pv, 4), cls: 'mono-ltr' }, { v: fmtFixed(lcls[i], 4), cls: 'mono-ltr' }, { v: fmtFixed(ucls[i], 4), cls: 'mono-ltr' }, ooc ? tr('✗ خارج السيطرة', '✗ Out of Ctrl') : tr('✓ طبيعي', '✓ In Ctrl')]
          };
        })
      );
      showResult(kpiHtml([
        { label: 'p̄ (CL)', value: fmtFixed(pBar, 4) },
        { label: sameN ? 'UCL' : tr('UCL (متوسط)', 'UCL (first)'), value: fmtFixed(ucls[0], 4) },
        { label: sameN ? 'LCL' : tr('LCL (متوسط)', 'LCL (first)'), value: fmtFixed(lcls[0], 4) },
        { label: tr('نقاط خارج السيطرة', 'Out of Control'), value: oocIdx.length ? `${oocIdx.length} (${oocIdx.join(', ')})` : tr('لا يوجد (تحت السيطرة)', '0 (In Control)') }
      ]) + chart + tbl);
    }, () => {
      st.pRows = 10; renderPChart(root);
      el('qpNConst').value = 100; el('qpZ').value = 3;
      [4, 2, 5, 3, 12, 4, 2, 6, 3, 1].forEach((d, i) => { el(`qp_d_${i}`).value = d; });
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function renderCChart(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field wide"><label>${tr('أعداد العيوب لكل وحدة/عينة (مفصولة بفاصلة)', 'Defect counts per unit (comma-separated)')}</label>
          <textarea id="qcData" rows="3" placeholder="3, 5, 2, 4, 6, 1, 14, 3, 4, 2"></textarea></div>
        <div class="field"><label>${tr('معامل Z (افتراضي 3)', 'Z Sigma (default 3)')}</label><input id="qcZ" type="number" step="any" min="0.5" value="3"></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const vals = parseList(el('qcData').value);
      if (!vals || vals.length < 2) throw new Error(tr('أدخل قيمتين على الأقل.', 'Enter at least 2 counts.'));
      if (vals.some((v) => v < 0)) throw new Error(tr('عدد العيوب لا يمكن أن يكون سالباً.', 'Counts cannot be negative.'));
      const z = requirePos('qcZ', 'Z');
      const cBar = vals.reduce((a, b) => a + b, 0) / vals.length;
      const ucl = cBar + z * Math.sqrt(cBar);
      const lcl = Math.max(0, cBar - z * Math.sqrt(cBar));
      const ooc = [];
      vals.forEach((v, i) => { if (v > ucl + 1e-12 || v < lcl - 1e-12) ooc.push(`S${i + 1}`); });
      const chart = svgControlChart({
        labels: vals.map((_, i) => `S${i + 1}`), values: vals, cl: cBar, ucl, lcl,
        title: tr('مخطط c (عدد العيوب)', 'c-Chart (Defects per Unit)'), yLabel: 'c'
      });
      showResult(kpiHtml([
        { label: 'c̄ (CL)', value: fmt(cBar, 3) },
        { label: 'UCL', value: fmt(ucl, 3) },
        { label: 'LCL', value: fmt(lcl, 3) },
        { label: tr('نقاط خارج السيطرة', 'Out of Control'), value: ooc.length ? `${ooc.length} (${ooc.join(', ')})` : tr('لا يوجد', '0') }
      ]) + chart);
    }, () => {
      el('qcData').value = '3, 5, 2, 4, 6, 1, 14, 3, 4, 2';
      el('qcZ').value = 3;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function renderXRChart(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد العينات (k)', 'Subgroups (k)')}</label><input id="qxrRows" type="number" min="2" max="25" value="${st.xrRows}"></div>
        <div class="field"><label>${tr('حجم العينة (n: 2..10)', 'Sample Size (n)')}</label><input id="qxrN" type="number" min="2" max="10" value="${st.xrN}"></div>
        <div class="field wide"><label>${tr('صيغة الإدخال', 'Input Mode')}</label>
          <select id="qxrMode"><option value="raw" ${st.xrMode === 'raw' ? 'selected' : ''}>${tr('قياسات خام لكل عينة', 'Raw measurements')}</option><option value="sum" ${st.xrMode === 'sum' ? 'selected' : ''}>${tr('ملخص (x̄, R) جاهز', 'Summary (x̄, R)')}</option></select></div>
        <button type="button" id="qxrResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('العينة', 'Sample')}</th>
        ${st.xrMode === 'raw'
          ? Array.from({ length: st.xrN }, (_, j) => `<th>x${j + 1}</th>`).join('')
          : '<th>x̄</th><th>R</th>'}
      </tr></thead><tbody>
        ${Array.from({ length: st.xrRows }, (_, i) => `<tr>
          <td>S${i + 1}</td>
          ${st.xrMode === 'raw'
            ? Array.from({ length: st.xrN }, (_, j) => `<td><input id="qxr_${i}_${j}" type="number" step="any" placeholder="0" style="min-width:60px"></td>`).join('')
            : `<td><input id="qxr_m_${i}" type="number" step="any" placeholder="0" style="min-width:74px"></td><td><input id="qxr_r_${i}" type="number" step="any" min="0" placeholder="0" style="min-width:74px"></td>`}
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('qxrMode').addEventListener('change', () => { st.xrMode = el('qxrMode').value; renderXRChart(root); });
    el('qxrResize').addEventListener('click', () => {
      st.xrRows = Math.min(25, Math.max(2, parseInt(el('qxrRows').value, 10) || 8));
      st.xrN = Math.min(10, Math.max(2, parseInt(el('qxrN').value, 10) || 4));
      renderXRChart(root);
    });
    bindToolbar(() => {
      const n = st.xrN, k = st.xrRows;
      const xBars = [], Rs = [];
      for (let i = 0; i < k; i++) {
        if (st.xrMode === 'raw') {
          const vals = [];
          for (let j = 0; j < n; j++) vals.push(requireNum(`qxr_${i}_${j}`, `S${i + 1} x${j + 1}`));
          xBars.push(vals.reduce((a, b) => a + b, 0) / n);
          Rs.push(Math.max(...vals) - Math.min(...vals));
        } else {
          xBars.push(requireNum(`qxr_m_${i}`, `S${i + 1} x̄`));
          Rs.push(requireNonNeg(`qxr_r_${i}`, `S${i + 1} R`));
        }
      }
      const xDoubleBar = xBars.reduce((a, b) => a + b, 0) / k;
      const rBar = Rs.reduce((a, b) => a + b, 0) / k;
      const xUCL = xDoubleBar + A2[n] * rBar, xLCL = xDoubleBar - A2[n] * rBar;
      const rUCL = D4[n] * rBar, rLCL = D3[n] * rBar;
      const sigmaHat = rBar / d2[n];
      const labels = xBars.map((_, i) => `S${i + 1}`);
      const oocX = labels.filter((_, i) => xBars[i] > xUCL + 1e-12 || xBars[i] < xLCL - 1e-12);
      const oocR = labels.filter((_, i) => Rs[i] > rUCL + 1e-12 || Rs[i] < rLCL - 1e-12);

      const chX = svgControlChart({ labels, values: xBars, cl: xDoubleBar, ucl: xUCL, lcl: xLCL, title: tr('مخطط x̄ (المتوسط)', 'x̄-Chart'), yLabel: 'x̄' });
      const chR = svgControlChart({ labels, values: Rs, cl: rBar, ucl: rUCL, lcl: rLCL, title: tr('مخطط R (المدى)', 'R-Chart'), yLabel: 'R' });
      showResult(kpiHtml([
        { label: 'x̿ (CL)', value: fmt(xDoubleBar, 3) },
        { label: 'UCL / LCL (x̄)', value: `${fmt(xUCL, 3)} / ${fmt(xLCL, 3)}` },
        { label: 'R̄ (CL)', value: fmt(rBar, 3) },
        { label: 'UCL / LCL (R)', value: `${fmt(rUCL, 3)} / ${fmt(rLCL, 3)}` },
        { label: `σ̂ = R̄/d2 (${d2[n]})`, value: fmtFixed(sigmaHat, 4) },
        { label: `A2 / D3 / D4 (n=${n})`, value: `${A2[n]} / ${D3[n]} / ${D4[n]}` },
        { label: tr('خارج السيطرة (x̄ / R)', 'OOC (x̄ / R)'), value: `${oocX.length} / ${oocR.length}` }
      ]) + chX + chR);
    }, () => {
      st.xrMode = 'raw'; st.xrRows = 8; st.xrN = 4; renderXRChart(root);
      const ex = [
        [10.1, 10.2, 9.9, 10.0], [9.8, 10.0, 10.1, 9.9], [10.3, 10.2, 10.4, 10.1], [10.0, 9.8, 9.9, 10.1],
        [10.8, 10.9, 10.6, 10.7], [9.9, 10.0, 10.1, 10.0], [10.1, 9.9, 10.0, 10.2], [10.0, 10.1, 9.8, 9.9]
      ];
      ex.forEach((r, i) => r.forEach((v, j) => { el(`qxr_${i}_${j}`).value = v; }));
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function renderCapability(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field"><label>${tr('الحد الأعلى للمواصفات (USL)', 'USL')}</label><input id="qcpU" type="number" step="any" placeholder="10.5"></div>
        <div class="field"><label>${tr('الحد الأدنى للمواصفات (LSL)', 'LSL')}</label><input id="qcpL" type="number" step="any" placeholder="9.5"></div>
        <div class="field"><label>${tr('متوسط العملية (μ)', 'Process Mean (μ)')}</label><input id="qcpMu" type="number" step="any" placeholder="10.1"></div>
        <div class="field"><label>${tr('الانحراف المعياري (σ)', 'Process Std Dev (σ)')}</label><input id="qcpSD" type="number" step="any" min="0" placeholder="0.15"></div>
        <div class="field"><label>${tr('القيمة المستهدفة T (اختياري لـ Cpm)', 'Target T (opt, Cpm)')}</label><input id="qcpT" type="number" step="any" placeholder=""></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const usl = requireNum('qcpU', 'USL');
      const lsl = requireNum('qcpL', 'LSL');
      const mu = requireNum('qcpMu', 'μ');
      const sd = requirePos('qcpSD', 'σ');
      if (usl <= lsl) throw new Error(tr('USL يجب أن يكون أكبر من LSL.', 'USL must exceed LSL.'));
      const cp = (usl - lsl) / (6 * sd);
      const cpu = (usl - mu) / (3 * sd);
      const cpl = (mu - lsl) / (3 * sd);
      const cpk = Math.min(cpu, cpl);
      const pBelow = M.normCDF(lsl, mu, sd);
      const pAbove = 1 - M.normCDF(usl, mu, sd);
      const pOut = pBelow + pAbove;
      const tRaw = num(el('qcpT'));
      const kpis = [
        { label: 'Cp', value: fmtFixed(cp, 4) },
        { label: 'Cpu', value: fmtFixed(cpu, 4) },
        { label: 'Cpl', value: fmtFixed(cpl, 4) },
        { label: 'Cpk', value: fmtFixed(cpk, 4) },
        { label: tr('نسبة المطابقة', 'In-Spec %'), value: `${fmt((1 - pOut) * 100, 4)}%` },
        { label: tr('خارج المواصفات (PPM)', 'Defects (PPM)'), value: fmt(pOut * 1e6, 1) }
      ];
      if (!Number.isNaN(tRaw)) {
        const cpm = (usl - lsl) / (6 * Math.sqrt(sd * sd + Math.pow(mu - tRaw, 2)));
        kpis.push({ label: 'Cpm (Taguchi)', value: fmtFixed(cpm, 4) });
      }
      const verdict = cpk >= 1.33 ? tr('قدرة عالية ومقبولة (Cpk ≥ 1.33)', 'Capable (Cpk ≥ 1.33)')
        : cpk >= 1.0 ? tr('قدرة حدية / تحتاج مراقبة (1.0 ≤ Cpk < 1.33)', 'Marginally Capable')
        : tr('غير قادرة على تلبية المواصفات (Cpk < 1.0)', 'Not Capable (Cpk < 1.0)');
      const chart = svgCurveShade({
        fn: (x) => M.normPDF(x, mu, sd),
        xMin: Math.min(lsl, mu - 3.5 * sd) - 0.5 * sd,
        xMax: Math.max(usl, mu + 3.5 * sd) + 0.5 * sd,
        shadeFrom: lsl, shadeTo: usl, xLabel: 'X',
        title: tr('قدرة العملية مقابل حدود المواصفات', 'Process Capability Distribution'),
        markers: [
          { x: lsl, label: `LSL=${fmt(lsl, 2)}`, color: '#f43f5e', yOff: 12 },
          { x: mu, label: `μ=${fmt(mu, 2)}`, color: '#38bdf8', yOff: 26 },
          { x: usl, label: `USL=${fmt(usl, 2)}`, color: '#f43f5e', yOff: 12 }
        ]
      });
      showResult(`<div class="alert alert-info"><strong>${verdict}</strong></div>` + kpiHtml(kpis) + chart);
    }, () => {
      el('qcpU').value = 10.5; el('qcpL').value = 9.5; el('qcpMu').value = 10.1; el('qcpSD').value = 0.15; el('qcpT').value = 10.0;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function renderSampling(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field"><label>${tr('حجم الدفعة (N)', 'Lot Size (N)')}</label><input id="qasN" type="number" step="1" min="1" placeholder="1000"></div>
        <div class="field"><label>${tr('حجم العينة (n)', 'Sample Size (n)')}</label><input id="qasNS" type="number" step="1" min="1" placeholder="50"></div>
        <div class="field"><label>${tr('رقم القبول (c)', 'Acceptance # (c)')}</label><input id="qasC" type="number" step="1" min="0" placeholder="2"></div>
        <div class="field"><label>${tr('نسبة العيب p (0..1)', 'Defect Rate p')}</label><input id="qasP" type="number" step="any" min="0" max="1" placeholder="0.03"></div>
        <div class="field"><label>${tr('التوزيع', 'Distribution')}</label>
          <select id="qasDist">
            <option value="binom">${tr('ذات الحدين (Binomial)', 'Binomial')}</option>
            <option value="hyper">${tr('فوق هندسي (Hypergeometric)', 'Hypergeometric')}</option>
            <option value="poiss">${tr('بواسون (Poisson)', 'Poisson')}</option>
          </select></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const N = requireInt('qasN', 'N', 1, 10000000);
      const n = requireInt('qasNS', 'n', 1, N);
      const c = requireInt('qasC', 'c', 0, n);
      const p = requireProb('qasP', 'p');
      const dist = el('qasDist').value;
      const calcPa = (pv) => {
        if (dist === 'hyper') {
          const K = Math.round(N * pv);
          return M.hypergeomCDF(N, K, n, c);
        }
        if (dist === 'poiss') return M.poissonCDF(n * pv, c);
        return M.binomCDF(n, pv, c);
      };
      const pa = calcPa(p);
      const aoq = pa * p * ((N - n) / N);
      const ati = n + (1 - pa) * (N - n);
      const pts = [];
      const pMax = Math.min(1, Math.max(0.15, p * 3.5, (c + 5) / Math.max(1, n)));
      for (let i = 0; i <= 30; i++) {
        const pv = (i / 30) * pMax;
        pts.push([pv * 100, calcPa(pv) * 100]);
      }
      const chart = svgLineChart({
        series: [{ name: 'OC Curve Pa(%)', color: '#10b981', dots: false, data: pts }],
        xLabel: tr('نسبة المعيبة p%', 'Lot % Defective'), yLabel: 'Pa %', title: tr('منحنى خصائص التشغيل (OC Curve)', 'OC Curve'),
        vMarks: [{ x: p * 100, label: `p=${fmt(p * 100, 1)}%`, color: '#f59e0b' }]
      });
      showResult(kpiHtml([
        { label: tr('احتمال القبول Pa', 'Prob. of Acceptance (Pa)'), value: `${fmt(pa * 100, 3)}%` },
        { label: tr('احتمال الرفض', 'Prob. of Rejection'), value: `${fmt((1 - pa) * 100, 3)}%` },
        { label: 'AOQ', value: `${fmt(aoq * 100, 3)}%` },
        { label: 'ATI', value: fmt(ati, 1) }
      ]) + chart);
    }, () => {
      el('qasN').value = 1000; el('qasNS').value = 50; el('qasC').value = 2; el('qasP').value = 0.03; el('qasDist').value = 'binom';
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function render(root) {
    const tabs = makeSubTabs([
      { id: 'pchart', ar: 'مخطط p', en: 'p-Chart' },
      { id: 'cchart', ar: 'مخطط c', en: 'c-Chart' },
      { id: 'xr', ar: 'مخططا x̄ و R', en: 'x̄ & R' },
      { id: 'cap', ar: 'قدرة العملية Cp/Cpk', en: 'Cp / Cpk' },
      { id: 'samp', ar: 'قبول العينات (OC)', en: 'Acceptance' }
    ], activeTab, (id) => { activeTab = id; render(root); }, 'qualSubTabs');
    root.innerHTML = tabs.html + '<div id="qualBody"></div>';
    tabs.bind(root);
    const body = root.querySelector('#qualBody');
    if (activeTab === 'pchart') renderPChart(body);
    else if (activeTab === 'cchart') renderCChart(body);
    else if (activeTab === 'xr') renderXRChart(body);
    else if (activeTab === 'cap') renderCapability(body);
    else renderSampling(body);
  }

  registerModel('quality', {
    arName: 'مراقبة الجودة (SPC)', arShort: 'p, c, x̄-R, Cp/Cpk, منحنى OC',
    enName: 'Quality Control', enShort: 'p, c, x̄-R, Cp/Cpk, OC Curve'
  }, render);
})();
