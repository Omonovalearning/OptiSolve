/* OptiSolve Module: Break-Even Extensions (Crossover, Cost vs Revenue, Multiproduct) */
(() => {
  'use strict';
  const U = window.OptiModules.ui;
  const { tr, el, esc, fmt, num, requireNum, requireNonNeg, requirePos, requireInt,
          kpiHtml, showResult, showError, toolbarHtml, bindToolbar, clearInputsIn,
          tableHtml, registerExtension, svgLineChart, svgBarChart } = U;

  const st = { crossN: 3, mpN: 3 };

  // --- 1a. Crossover / Cost-Volume Analysis ---
  function renderCrossover(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد البدائل / العمليات', 'Options / Processes')}</label><input id="cxN" type="number" min="2" max="6" value="${st.crossN}"></div>
        <div class="field"><label>${tr('حجم مقارَن Q (اختياري)', 'Eval Volume Q (opt)')}</label><input id="cxEvalQ" type="number" step="any" min="0" placeholder=""></div>
        <button type="button" id="cxResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('البديل', 'Option')}</th>
        <th>${tr('التكلفة الثابتة (FC)', 'Fixed Cost (FC)')}</th>
        <th>${tr('التكلفة المتغيرة للوحدة (VC)', 'Variable Cost / Unit (VC)')}</th>
      </tr></thead><tbody>
        ${Array.from({ length: st.crossN }, (_, i) => `<tr>
          <td><input id="cx_name_${i}" type="text" placeholder="${tr('بديل', 'Option')} ${i + 1}"></td>
          <td><input id="cx_fc_${i}" type="number" step="any" min="0" placeholder="0"></td>
          <td><input id="cx_vc_${i}" type="number" step="any" min="0" placeholder="0"></td>
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('cxResize').addEventListener('click', () => {
      st.crossN = Math.min(6, Math.max(2, parseInt(el('cxN').value, 10) || 3));
      renderCrossover(root);
    });
    bindToolbar(solveCrossover, () => {
      st.crossN = 3;
      renderCrossover(root);
      el('cxEvalQ').value = 500;
      [['Option A', 200000, 60], ['Option B', 300000, 25], ['Option C', 400000, 10]].forEach((r, i) => {
        el(`cx_name_${i}`).value = r[0]; el(`cx_fc_${i}`).value = r[1]; el(`cx_vc_${i}`).value = r[2];
      });
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function solveCrossover() {
    const opts = [];
    for (let i = 0; i < st.crossN; i++) {
      const name = (el(`cx_name_${i}`).value || '').trim() || `${tr('بديل', 'Option')} ${i + 1}`;
      const fc = requireNonNeg(`cx_fc_${i}`, `${name} FC`);
      const vc = requireNonNeg(`cx_vc_${i}`, `${name} VC`);
      opts.push({ name, fc, vc });
    }
    const evalQ = num(el('cxEvalQ'));
    if (!Number.isNaN(evalQ) && evalQ < 0) throw new Error(tr('الحجم Q لا يمكن أن يكون سالباً.', 'Volume Q cannot be negative.'));

    // Pairwise crossover points
    const pairs = [];
    const crossQs = [];
    for (let i = 0; i < opts.length; i++) {
      for (let j = i + 1; j < opts.length; j++) {
        const a = opts[i], b = opts[j];
        const dvc = a.vc - b.vc;
        if (Math.abs(dvc) < 1e-12) {
          pairs.push([esc(a.name) + ' ↔ ' + esc(b.name), tr('متوازيان (لا تقاطع)', 'Parallel (no crossover)'), '—']);
        } else {
          const q = (b.fc - a.fc) / dvc;
          if (q >= 0) {
            const tc = a.fc + a.vc * q;
            crossQs.push(q);
            pairs.push([esc(a.name) + ' ↔ ' + esc(b.name), { v: fmt(q, 2), cls: 'mono-ltr' }, { v: fmt(tc, 2), cls: 'mono-ltr' }]);
          } else {
            pairs.push([esc(a.name) + ' ↔ ' + esc(b.name), tr('خارج النطاق (Q < 0)', 'Outside Q ≥ 0'), '—']);
          }
        }
      }
    }

    // Optimal intervals (lower envelope)
    const maxCross = crossQs.length ? Math.max(...crossQs) : 1000;
    const maxPlotQ = Math.max(maxCross * 1.4, !Number.isNaN(evalQ) ? evalQ * 1.3 : 0, 100);
    const cuts = [0, ...crossQs.sort((a, b) => a - b).filter((v, idx, arr) => idx === 0 || v - arr[idx - 1] > 1e-7), Infinity];
    const ranges = [];
    for (let k = 0; k < cuts.length - 1; k++) {
      const lo = cuts[k], hi = cuts[k + 1];
      const probe = Number.isFinite(hi) ? (lo + hi) / 2 : lo + Math.max(10, maxCross * 0.2);
      let bestIdx = 0, bestTC = Infinity;
      opts.forEach((o, idx) => { const tc = o.fc + o.vc * probe; if (tc < bestTC) { bestTC = tc; bestIdx = idx; } });
      if (ranges.length && ranges[ranges.length - 1].optIdx === bestIdx) {
        ranges[ranges.length - 1].hi = hi;
      } else {
        ranges.push({ lo, hi, optIdx: bestIdx });
      }
    }

    const kpis = [];
    if (!Number.isNaN(evalQ)) {
      let best = opts[0], bestTC = Infinity;
      opts.forEach((o) => { const tc = o.fc + o.vc * evalQ; if (tc < bestTC) { bestTC = tc; best = o; } });
      kpis.push({ label: tr(`الأقل تكلفة عند Q=${fmt(evalQ)}`, `Best at Q=${fmt(evalQ)}`), value: best.name });
      kpis.push({ label: tr('أقل تكلفة كلية', 'Minimum Total Cost'), value: fmt(bestTC, 2) });
    }
    if (crossQs.length) kpis.push({ label: tr('عدد نقاط التقاطع الموجبة', 'Positive Crossovers'), value: String(crossQs.length) });

    let evalTbl = '';
    if (!Number.isNaN(evalQ)) {
      const costs = opts.map((o) => o.fc + o.vc * evalQ);
      const minC = Math.min(...costs);
      evalTbl = `<h3>${tr(`مقارنة التكاليف عند Q = ${fmt(evalQ)}`, `Cost Comparison at Q = ${fmt(evalQ)}`)}</h3>` +
        tableHtml([tr('البديل', 'Option'), 'FC', 'VC × Q', tr('التكلفة الكلية', 'Total Cost')],
          opts.map((o, idx) => ({
            cls: Math.abs(costs[idx] - minC) < 1e-9 ? 'cell-highlight' : '',
            cells: [esc(o.name), { v: fmt(o.fc, 2), cls: 'mono-ltr' }, { v: fmt(o.vc * evalQ, 2), cls: 'mono-ltr' }, { v: fmt(costs[idx], 2), cls: 'mono-ltr' }]
          })));
    }

    const rangeTbl = `<h3>${tr('نطاقات الأفضلية (أقل تكلفة)', 'Optimal Volume Ranges')}</h3>` +
      tableHtml([tr('من Q', 'From Q'), tr('إلى Q', 'To Q'), tr('البديل الأفضل', 'Best Option')],
        ranges.map((r) => [{ v: fmt(r.lo, 2), cls: 'mono-ltr' }, { v: Number.isFinite(r.hi) ? fmt(r.hi, 2) : '∞', cls: 'mono-ltr' }, `<strong>${esc(opts[r.optIdx].name)}</strong>`]));

    const pairTbl = `<h3>${tr('نقاط التقاطع (التكافؤ)', 'Crossover Points')}</h3>` +
      tableHtml([tr('الزوج', 'Pair'), 'Q*', 'TC*'], pairs);

    const series = opts.map((o, i) => ({
      name: o.name,
      color: U.PALETTE[i % U.PALETTE.length],
      data: [[0, o.fc], [maxPlotQ, o.fc + o.vc * maxPlotQ]]
    }));
    const vMarks = crossQs.slice(0, 6).map((q) => ({ x: q, label: fmt(q, 1), color: '#f59e0b' }));
    if (!Number.isNaN(evalQ)) vMarks.push({ x: evalQ, label: `Q=${fmt(evalQ, 0)}`, color: '#a78bfa' });
    const chart = svgLineChart({ series, xLabel: tr('الكمية (Q)', 'Volume (Q)'), yLabel: tr('التكلفة الكلية', 'Total Cost'), title: tr('تحليل التقاطع (Cost-Volume)', 'Crossover Chart'), vMarks });

    showResult((kpis.length ? kpiHtml(kpis) : '') + rangeTbl + pairTbl + evalTbl + chart);
  }

  // --- 1b. Cost vs Revenue ---
  function renderCostRev(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field"><label>${tr('التكاليف الثابتة (FC)', 'Fixed Cost (FC)')}</label><input id="crFC" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('التكلفة المتغيرة للوحدة (VC)', 'Variable Cost / Unit (VC)')}</label><input id="crVC" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('سعر البيع للوحدة (P)', 'Selling Price / Unit (P)')}</label><input id="crP" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('أدنى كمية (Q min)', 'Min Volume (Q min)')}</label><input id="crQMin" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('أقصى كمية (Q max)', 'Max Volume (Q max)')}</label><input id="crQMax" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('عدد الخطوات بالجدول', 'Table Steps')}</label><input id="crSteps" type="number" min="2" max="20" placeholder="6"></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(solveCostRev, () => {
      el('crFC').value = 50000; el('crVC').value = 30; el('crP').value = 55;
      el('crQMin').value = 0; el('crQMax').value = 4000; el('crSteps').value = 8;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function solveCostRev() {
    const fc = requireNonNeg('crFC', tr('التكاليف الثابتة', 'Fixed Cost'));
    const vc = requireNonNeg('crVC', tr('التكلفة المتغيرة', 'Variable Cost'));
    const p = requirePos('crP', tr('سعر البيع', 'Selling Price'));
    const qMin = requireNonNeg('crQMin', 'Q min');
    const qMax = requirePos('crQMax', 'Q max');
    const steps = requireInt('crSteps', tr('عدد الخطوات', 'Steps'), 2, 20);
    if (qMax <= qMin) throw new Error(tr('أقصى كمية يجب أن تكون أكبر من أدنى كمية.', 'Q max must exceed Q min.'));

    const cm = p - vc;
    const beQ = cm > 0 ? fc / cm : NaN;
    const beRev = Number.isFinite(beQ) ? beQ * p : NaN;

    const kpis = [
      { label: tr('هامش المساهمة (CM)', 'Unit CM'), value: fmt(cm, 2) },
      { label: tr('نسبة هامش المساهمة', 'CM Ratio'), value: `${fmt((cm / p) * 100, 2)}%` },
      { label: tr('كمية التعادل (BEP)', 'Break-Even Units'), value: Number.isFinite(beQ) ? fmt(beQ, 2) : tr('لا يوجد تعادل', 'No Break-Even') },
      { label: tr('قيمة التعادل (BEP$)', 'Break-Even Revenue'), value: Number.isFinite(beRev) ? fmt(beRev, 2) : '—' }
    ];

    const rows = [], revPts = [], tcPts = [], fcPts = [], profPts = [];
    for (let i = 0; i <= steps; i++) {
      const q = qMin + (i / steps) * (qMax - qMin);
      const tvc = vc * q, tc = fc + tvc, trv = p * q, prof = trv - tc;
      revPts.push([q, trv]); tcPts.push([q, tc]); fcPts.push([q, fc]); profPts.push([q, prof]);
      rows.push({
        cls: prof >= -1e-9 && (i > 0 && (p * (qMin + ((i - 1) / steps) * (qMax - qMin)) - (fc + vc * (qMin + ((i - 1) / steps) * (qMax - qMin)))) < 0) ? 'cell-highlight' : '',
        cells: [
          { v: fmt(q, 2), cls: 'mono-ltr' },
          { v: fmt(fc, 2), cls: 'mono-ltr' },
          { v: fmt(tvc, 2), cls: 'mono-ltr' },
          { v: fmt(tc, 2), cls: 'mono-ltr' },
          { v: fmt(trv, 2), cls: 'mono-ltr' },
          { v: fmt(prof, 2), cls: 'mono-ltr' }
        ]
      });
    }
    const tbl = tableHtml(['Q', tr('الثابتة', 'FC'), tr('المتغيرة الكلية', 'TVC'), tr('الكلية', 'TC'), tr('الإيرادات', 'TR'), tr('الربح / الخسارة', 'Profit')], rows);
    const vMarks = Number.isFinite(beQ) ? [{ x: beQ, label: `BEP=${fmt(beQ, 1)}`, color: '#f59e0b' }] : [];
    const chart = svgLineChart({
      series: [
        { name: tr('الإيرادات (TR)', 'Revenue'), color: '#10b981', data: revPts },
        { name: tr('التكلفة الكلية (TC)', 'Total Cost'), color: '#f43f5e', data: tcPts },
        { name: tr('الثابتة (FC)', 'Fixed Cost'), color: '#38bdf8', data: fcPts, dash: '4 3' },
        { name: tr('الربح (Profit)', 'Profit'), color: '#f59e0b', data: profPts, dash: '2 2' }
      ],
      xLabel: tr('الكمية (Q)', 'Volume (Q)'), yLabel: tr('القيمة', 'Amount'), title: tr('التكلفة مقابل الإيرادات', 'Cost vs Revenue'), vMarks,
      hMarks: [{ y: 0, color: '#94a3b8', label: '0' }]
    });
    const note = cm <= 0 ? `<div class="alert alert-error">${tr('سعر البيع أقل من أو يساوي التكلفة المتغيرة؛ لا يمكن تحقيق نقطة تعادل.', 'Selling price ≤ variable cost; break-even cannot be reached.')}</div>` : '';
    showResult(kpiHtml(kpis) + note + tbl + chart);
  }

  // --- 1c. Multiproduct Break-Even ---
  function renderMultiproduct(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد المنتجات', 'Products')}</label><input id="mpN" type="number" min="2" max="10" value="${st.mpN}"></div>
        <div class="field wide"><label>${tr('التكاليف الثابتة الإجمالية (FC)', 'Total Fixed Cost (FC)')}</label><input id="mpFC" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field wide"><label>${tr('الربح المستهدف (اختياري)', 'Target Profit (opt)')}</label><input id="mpTP" type="number" step="any" placeholder="0"></div>
        <button type="button" id="mpResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('المنتج', 'Product')}</th>
        <th>${tr('سعر البيع (P)', 'Price (P)')}</th>
        <th>${tr('المتغيرة للوحدة (VC)', 'Var Cost (VC)')}</th>
        <th>${tr('الوحدات المتوقعة / المزيج', 'Forecasted Units')}</th>
      </tr></thead><tbody>
        ${Array.from({ length: st.mpN }, (_, i) => `<tr>
          <td><input id="mp_name_${i}" type="text" placeholder="P${i + 1}"></td>
          <td><input id="mp_p_${i}" type="number" step="any" min="0" placeholder="0"></td>
          <td><input id="mp_vc_${i}" type="number" step="any" min="0" placeholder="0"></td>
          <td><input id="mp_u_${i}" type="number" step="any" min="0" placeholder="0"></td>
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('mpResize').addEventListener('click', () => {
      st.mpN = Math.min(10, Math.max(2, parseInt(el('mpN').value, 10) || 3));
      renderMultiproduct(root);
    });
    bindToolbar(solveMultiproduct, () => {
      st.mpN = 3;
      renderMultiproduct(root);
      el('mpFC').value = 35000; el('mpTP').value = '';
      [['Sandwich', 2.95, 1.25, 7000], ['Soft Drink', 0.80, 0.30, 7000], ['Baked Potato', 1.55, 0.47, 5000]].forEach((r, i) => {
        el(`mp_name_${i}`).value = r[0]; el(`mp_p_${i}`).value = r[1]; el(`mp_vc_${i}`).value = r[2]; el(`mp_u_${i}`).value = r[3];
      });
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function solveMultiproduct() {
    const fc = requireNonNeg('mpFC', tr('التكاليف الثابتة', 'Fixed Cost'));
    const tp = num(el('mpTP'));
    const prods = [];
    for (let i = 0; i < st.mpN; i++) {
      const name = (el(`mp_name_${i}`).value || '').trim() || `P${i + 1}`;
      const p = requirePos(`mp_p_${i}`, `${name} P`);
      const vc = requireNonNeg(`mp_vc_${i}`, `${name} VC`);
      const u = requireNonNeg(`mp_u_${i}`, `${name} Units`);
      prods.push({ name, p, vc, u, rev: p * u, cm: p - vc });
    }
    const totRev = prods.reduce((s, r) => s + r.rev, 0);
    const totUnits = prods.reduce((s, r) => s + r.u, 0);
    if (totRev <= 0 || totUnits <= 0) throw new Error(tr('إجمالي المبيعات يجب أن يكون أكبر من الصفر.', 'Total forecasted sales must be positive.'));

    const wcmRatio = prods.reduce((s, r) => s + (1 - r.vc / r.p) * (r.rev / totRev), 0);
    if (wcmRatio <= 0) throw new Error(tr('نسبة هامش المساهمة المرجحة غير موجبة؛ لا يمكن تحقيق تعادل.', 'Weighted contribution margin ratio must be positive.'));

    const effFC = fc + (Number.isNaN(tp) ? 0 : tp);
    const beRev = effFC / wcmRatio;
    const rows = prods.map((r) => {
      const mix = r.rev / totRev;
      const revShare = beRev * mix;
      const unitShare = revShare / r.p;
      return {
        name: r.name, p: r.p, vc: r.vc, cmRatio: 1 - r.vc / r.p,
        mix, revShare, unitShare
      };
    });
    const beUnitsTotal = rows.reduce((s, r) => s + r.unitShare, 0);

    const kpis = [
      { label: tr('نسبة هامش المساهمة المرجحة', 'Weighted CM Ratio'), value: `${fmt(wcmRatio * 100, 2)}%` },
      { label: tr('إجمالي قيمة التعادل', 'Total BE Revenue'), value: fmt(beRev, 2) },
      { label: tr('إجمالي وحدات التعادل', 'Total BE Units'), value: fmt(beUnitsTotal, 2) },
      { label: tr('المبيعات المتوقعة', 'Forecasted Sales'), value: fmt(totRev, 2) }
    ];
    if (!Number.isNaN(tp)) kpis.push({ label: tr('شاملة الربح المستهدف', 'Incl. Target Profit'), value: fmt(tp, 2) });

    const tbl = tableHtml(
      [tr('المنتج', 'Product'), 'P', 'VC', tr('نسبة الهامش', 'CM%'), tr('حصة المبيعات', 'Sales Mix'), tr('قيمة التعادل', 'BE Revenue'), tr('وحدات التعادل', 'BE Units')],
      rows.map((r) => [
        `<strong>${esc(r.name)}</strong>`,
        { v: fmt(r.p, 2), cls: 'mono-ltr' },
        { v: fmt(r.vc, 2), cls: 'mono-ltr' },
        { v: `${fmt(r.cmRatio * 100, 2)}%`, cls: 'mono-ltr' },
        { v: `${fmt(r.mix * 100, 2)}%`, cls: 'mono-ltr' },
        { v: fmt(r.revShare, 2), cls: 'mono-ltr cell-highlight' },
        { v: fmt(r.unitShare, 2), cls: 'mono-ltr cell-highlight' }
      ])
    );
    const chart = svgBarChart({
      labels: rows.map((r) => r.name),
      values: rows.map((r) => r.revShare),
      title: tr('قيمة التعادل لكل منتج', 'Break-Even Revenue by Product'),
      yLabel: tr('القيمة', 'Revenue')
    });
    showResult(kpiHtml(kpis) + tbl + chart);
  }

  registerExtension('breakeven', [
    { id: 'crossover', ar: 'التقاطع (Cost-Volume)', en: 'Crossover', render: renderCrossover },
    { id: 'cost_rev', ar: 'التكلفة مقابل الإيراد', en: 'Cost vs Revenue', render: renderCostRev },
    { id: 'multiproduct', ar: 'متعدد المنتجات', en: 'Multiproduct', render: renderMultiproduct }
  ]);
})();
