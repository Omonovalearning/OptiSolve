/* OptiSolve Module: Scoring, Learning Curves & Work Sampling */
(() => {
  'use strict';
  const U = window.OptiModules.ui;
  const M = window.OptiModules.math;
  const { tr, el, esc, fmt, fmtFixed, num, requirePos, requireNonNeg, requireInt,
          kpiHtml, showResult, toolbarHtml, bindToolbar, clearInputsIn,
          tableHtml, makeSubTabs, registerModel, svgBarChart, svgLineChart } = U;

  let activeTab = 'scoring';
  const st = { scC: 4, scA: 3 };

  // --- 1. Weighted Scoring Model ---
  function renderScoring(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد المعايير', 'Criteria')}</label><input id="scNC" type="number" min="2" max="12" value="${st.scC}"></div>
        <div class="field"><label>${tr('عدد البدائل', 'Alternatives')}</label><input id="scNA" type="number" min="2" max="8" value="${st.scA}"></div>
        <div class="field wide"><label>${tr('تطبيع الأوزان', 'Normalize Weights')}</label>
          <select id="scNorm"><option value="yes">${tr('نعم (قسمة على المجموع)', 'Yes (sum = 1)')}</option><option value="no">${tr('لا (أوزان خام)', 'No (raw)')}</option></select></div>
        <button type="button" id="scResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('المعيار', 'Criterion')}</th><th>${tr('الوزن', 'Weight')}</th><th>${tr('الاتجاه', 'Dir')}</th>
        ${Array.from({ length: st.scA }, (_, j) => `<th><input id="sc_an_${j}" type="text" placeholder="Alt ${j + 1}" style="min-width:66px"></th>`).join('')}
      </tr></thead><tbody>
        ${Array.from({ length: st.scC }, (_, i) => `<tr>
          <td><input id="sc_cn_${i}" type="text" placeholder="C${i + 1}" style="min-width:74px"></td>
          <td><input id="sc_w_${i}" type="number" step="any" min="0" placeholder="0" style="min-width:56px"></td>
          <td><select id="sc_d_${i}"><option value="max">↑ ${tr('منفعة', 'Benefit')}</option><option value="min">↓ ${tr('تكلفة', 'Cost')}</option></select></td>
          ${Array.from({ length: st.scA }, (_, j) => `<td><input id="sc_v_${i}_${j}" type="number" step="any" min="0" placeholder="0" style="min-width:58px"></td>`).join('')}
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('scResize').addEventListener('click', () => {
      st.scC = Math.min(12, Math.max(2, parseInt(el('scNC').value, 10) || 4));
      st.scA = Math.min(8, Math.max(2, parseInt(el('scNA').value, 10) || 3));
      renderScoring(root);
    });
    bindToolbar(() => {
      const alts = Array.from({ length: st.scA }, (_, j) => (el(`sc_an_${j}`).value || '').trim() || `Alt ${j + 1}`);
      const crits = [], wRaw = [], dirs = [], raw = [];
      for (let i = 0; i < st.scC; i++) {
        crits.push((el(`sc_cn_${i}`).value || '').trim() || `C${i + 1}`);
        wRaw.push(requireNonNeg(`sc_w_${i}`, crits[i]));
        dirs.push(el(`sc_d_${i}`).value);
        const row = [];
        for (let j = 0; j < st.scA; j++) row.push(requireNonNeg(`sc_v_${i}_${j}`, `${crits[i]} / ${alts[j]}`));
        raw.push(row);
      }
      const wSum = wRaw.reduce((a, b) => a + b, 0);
      if (wSum <= 0) throw new Error(tr('مجموع الأوزان يجب أن يكون موجباً.', 'Sum of weights must be positive.'));
      const w = el('scNorm').value === 'yes' ? wRaw.map((x) => x / wSum) : wRaw;
      // Normalized scores matrix (benefit: v/max, cost: min/v)
      const normM = raw.map((row, i) => {
        const mx = Math.max(...row, 1e-12), mn = Math.min(...row.filter((v) => v > 0));
        return row.map((v) => dirs[i] === 'max' ? (v / mx) * 100 : (v > 0 && Number.isFinite(mn) ? (mn / v) * 100 : 0));
      });
      const rawTotals = alts.map((_, j) => raw.reduce((s, r, i) => s + w[i] * r[j], 0));
      const normTotals = alts.map((_, j) => normM.reduce((s, r, i) => s + w[i] * r[j], 0));
      const useNorm = dirs.includes('min');
      const finalTotals = useNorm ? normTotals : rawTotals;
      const ranked = alts.map((n, j) => ({ name: n, score: finalTotals[j], raw: rawTotals[j], norm: normTotals[j] })).sort((a, b) => b.score - a.score);

      const tbl = tableHtml(
        [tr('الرتبة', 'Rank'), tr('البديل', 'Alternative'), tr('الدرجة المرجحة', 'Weighted Score'), tr('المطبعة (0–100)', 'Normalized (0–100)')],
        ranked.map((r, i) => ({
          cls: i === 0 ? 'cell-highlight' : '',
          cells: [`#${i + 1}`, `<strong>${esc(r.name)}</strong>`, { v: fmt(r.raw, 3), cls: 'mono-ltr' }, { v: fmt(r.norm, 2), cls: 'mono-ltr' }]
        }))
      );
      const chart = svgBarChart({
        labels: ranked.map((r) => r.name), values: ranked.map((r) => r.score),
        colors: ranked.map((_, i) => (i === 0 ? '#10b981' : '#38bdf8')),
        title: tr('ترتيب البدائل وفق نموذج التقييم المرجح', 'Weighted Scoring Ranking'),
        yLabel: tr('الدرجة', 'Score')
      });
      showResult(kpiHtml([
        { label: tr('البديل الأفضل', 'Top Choice'), value: ranked[0].name },
        { label: tr('أعلى نتيجة', 'Best Score'), value: fmt(ranked[0].score, 3) },
        { label: tr('الطريقة', 'Basis'), value: useNorm ? tr('تطبيع منفعة/تكلفة', 'Min/Max Normalized') : tr('ضرب مباشر بالأوزان', 'Direct Weighted') }
      ]) + tbl + chart);
    }, () => {
      st.scC = 4; st.scA = 3; renderScoring(root);
      ['Vendor A', 'Vendor B', 'Vendor C'].forEach((n, j) => { el(`sc_an_${j}`).value = n; });
      [['Quality', 0.35, 'max', 9, 7, 8], ['Delivery', 0.25, 'max', 8, 9, 6], ['Price', 0.25, 'min', 120, 100, 110], ['Support', 0.15, 'max', 7, 8, 9]].forEach((r, i) => {
        el(`sc_cn_${i}`).value = r[0]; el(`sc_w_${i}`).value = r[1]; el(`sc_d_${i}`).value = r[2];
        [r[3], r[4], r[5]].forEach((v, j) => { el(`sc_v_${i}_${j}`).value = v; });
      });
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // --- 2. Learning Curve (Wright's Model) ---
  function renderLearning(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field"><label>${tr('زمن الوحدة الأولى (T1)', 'First Unit Time (T1)')}</label><input id="lcT1" type="number" step="any" min="0" placeholder="100"></div>
        <div class="field"><label>${tr('نسبة التعلم % (مثل 80)', 'Learning Rate % (e.g. 80)')}</label><input id="lcR" type="number" step="any" min="1" max="100" placeholder="80"></div>
        <div class="field"><label>${tr('رقم الوحدة المستهدفة (n)', 'Target Unit (n)')}</label><input id="lcN" type="number" step="1" min="1" max="1000" placeholder="8"></div>
        <div class="field"><label>${tr('تكلفة الساعة / الوحدة الزمنية (اختياري)', 'Cost / Time Unit (opt)')}</label><input id="lcCost" type="number" step="any" min="0" placeholder=""></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const t1 = requirePos('lcT1', 'T1');
      const rPct = requirePos('lcR', tr('نسبة التعلم %', 'Learning Rate %'));
      if (rPct > 100) throw new Error(tr('نسبة التعلم يجب أن تكون بين 1% و 100%.', 'Learning rate must be between 1% and 100%.'));
      const n = requireInt('lcN', 'n', 1, 1000);
      const rate = rPct / 100;
      const b = Math.log(rate) / Math.log(2);
      const costRate = num(el('lcCost'));

      let cum = 0;
      const rows = [], pts = [];
      for (let i = 1; i <= n; i++) {
        const ti = t1 * Math.pow(i, b);
        cum += ti;
        if (n <= 40 || i <= 10 || i === n || i % Math.ceil(n / 20) === 0) {
          rows.push({
            cls: i === n ? 'cell-highlight' : '',
            cells: [i, { v: fmt(ti, 3), cls: 'mono-ltr' }, { v: fmt(cum, 3), cls: 'mono-ltr' }, { v: fmt(cum / i, 3), cls: 'mono-ltr' }]
          });
        }
        if (n <= 60 || i % Math.ceil(n / 60) === 0 || i === 1 || i === n) pts.push([i, ti]);
      }
      const tn = t1 * Math.pow(n, b);
      const kpis = [
        { label: tr(`معامل التعلم b`, 'Exponent b'), value: fmtFixed(b, 5) },
        { label: tr(`زمن الوحدة #${n}`, `Unit #${n} Time`), value: fmt(tn, 3) },
        { label: tr(`الزمن التراكمي لـ ${n} وحدات`, `Total Time (1..${n})`), value: fmt(cum, 3) },
        { label: tr('متوسط الزمن للوحدة', 'Avg Time / Unit'), value: fmt(cum / n, 3) }
      ];
      if (!Number.isNaN(costRate) && costRate >= 0) kpis.push({ label: tr('التكلفة الإجمالية', 'Total Labor Cost'), value: fmt(cum * costRate, 2) });
      const chart = svgLineChart({
        series: [{ name: tr('زمن الوحدة T(n)', 'Unit Time T(n)'), color: '#10b981', dots: n <= 20, data: pts }],
        xLabel: tr('رقم الوحدة (n)', 'Unit (n)'), yLabel: tr('الزمن', 'Time'), title: tr(`منحنى التعلم (${fmt(rPct, 1)}%)`, `Learning Curve (${fmt(rPct, 1)}%)`)
      });
      showResult(kpiHtml(kpis) + chart + tableHtml([tr('الوحدة', 'Unit'), tr('زمن الوحدة T_i', 'Unit Time'), tr('الزمن التراكمي', 'Cum Time'), tr('المتوسط التراكمي', 'Cum Avg')], rows));
    }, () => {
      el('lcT1').value = 100; el('lcR').value = 80; el('lcN').value = 8; el('lcCost').value = 50;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // --- 3. Work Sampling (Sample Size) ---
  function renderWorkSampling(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field"><label>${tr('مستوى الثقة % (مثل 95)', 'Confidence % (e.g. 95)')}</label><input id="wsConf" type="number" step="any" min="50" max="99.99" placeholder="95"></div>
        <div class="field"><label>${tr('النسبة المتوقعة p (0..1 أو 0.5)', 'Est. Proportion p (0..1)')}</label><input id="wsP" type="number" step="any" min="0" max="1" placeholder="0.5"></div>
        <div class="field"><label>${tr('هامش الخطأ المسموح E (مثل 0.03)', 'Allowable Error E (e.g. 0.03)')}</label><input id="wsE" type="number" step="any" min="0" max="0.5" placeholder="0.03"></div>
        <div class="field"><label>${tr('حجم المجتمع N (اختياري للتصحيح)', 'Population N (opt, FPC)')}</label><input id="wsPop" type="number" step="1" min="1" placeholder=""></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const conf = requirePos('wsConf', tr('مستوى الثقة %', 'Confidence %'));
      if (conf >= 100) throw new Error(tr('مستوى الثقة يجب أن يكون أقل من 100%.', 'Confidence must be < 100%.'));
      const p = requirePos('wsP', 'p');
      if (p >= 1) throw new Error(tr('p يجب أن يكون بين 0 و 1.', 'p must be strictly between 0 and 1.'));
      const e = requirePos('wsE', 'E');
      if (e >= 1) throw new Error(tr('هامش الخطأ E يجب أن يكون أقل من 1 (مثال: 0.03 يعني ±3%).', 'Error E must be < 1 (e.g. 0.03 for ±3%).'));

      const z = M.normInv(1 - (1 - conf / 100) / 2);
      const nRaw = (z * z * p * (1 - p)) / (e * e);
      const nReq = Math.ceil(nRaw - 1e-12);
      const pop = num(el('wsPop'));
      const kpis = [
        { label: `Z (${fmt(conf, 2)}%)`, value: fmtFixed(z, 4) },
        { label: tr('حجم العينة (الحسابي)', 'Exact n'), value: fmt(nRaw, 2) },
        { label: tr('حجم العينة المطلوب ⌈n⌉', 'Required Sample n'), value: String(nReq) }
      ];
      if (!Number.isNaN(pop) && pop >= 1) {
        const nFPC = nRaw / (1 + (nRaw - 1) / pop);
        kpis.push({ label: tr('بعد تصحيح المجتمع (FPC)', 'FPC Adjusted n'), value: String(Math.ceil(nFPC - 1e-12)) });
      }
      const sens = [0.01, 0.02, 0.03, 0.04, 0.05, 0.10].map((ev) => [
        `±${fmt(ev * 100, 1)}%`,
        { v: String(Math.ceil((z * z * p * (1 - p)) / (ev * ev) - 1e-12)), cls: 'mono-ltr' }
      ]);
      showResult(kpiHtml(kpis) +
        `<div class="alert alert-info mono-ltr">n = Z² · p(1−p) / E² = (${fmtFixed(z, 4)})² × ${fmt(p, 3)} × ${fmt(1 - p, 3)} / (${fmt(e, 4)})² = ${fmt(nRaw, 2)} → ${nReq}</div>` +
        `<h3>${tr('حساسية حجم العينة لهامش الخطأ', 'Sample Size Sensitivity')}</h3>` +
        tableHtml([tr('هامش الخطأ E', 'Margin E'), tr('حجم العينة المطلوب', 'Required n')], sens));
    }, () => {
      el('wsConf').value = 95; el('wsP').value = 0.25; el('wsE').value = 0.03; el('wsPop').value = '';
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function render(root) {
    const tabs = makeSubTabs([
      { id: 'scoring', ar: 'التقييم المرجح', en: 'Weighted Scoring' },
      { id: 'learning', ar: 'منحنى التعلم', en: 'Learning Curve' },
      { id: 'ws', ar: 'معاينة العمل', en: 'Work Sampling' }
    ], activeTab, (id) => { activeTab = id; render(root); }, 'scSubTabs');
    root.innerHTML = tabs.html + '<div id="scBody"></div>';
    tabs.bind(root);
    const body = root.querySelector('#scBody');
    if (activeTab === 'scoring') renderScoring(body);
    else if (activeTab === 'learning') renderLearning(body);
    else renderWorkSampling(body);
  }

  registerModel('scoring', {
    arName: 'التقييم والتعلم ومعاينة العمل', arShort: 'نموذج مرجح، منحنى التعلم، حجم العينة',
    enName: 'Scoring & Curves', enShort: 'Weighted Score, Learning, Work Sampling'
  }, render);
})();
