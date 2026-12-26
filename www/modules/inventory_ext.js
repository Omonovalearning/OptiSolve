/* OptiSolve Module: Inventory Extensions (POQ, Backorder, Prod w/ Backorder, Qty Discount, ABC, ROP/SS, Kanban, Single Period) */
(() => {
  'use strict';
  const U = window.OptiModules.ui;
  const M = window.OptiModules.math;
  const { tr, el, esc, fmt, fmtFixed, num, requireNum, requireNonNeg, requirePos, requireInt, requireProb,
          kpiHtml, showResult, toolbarHtml, bindToolbar, clearInputsIn,
          tableHtml, registerExtension, svgLineChart, svgBarChart, svgCurveShade } = U;

  const st = { discTiers: 3, abcN: 6, ropMode: 'normal', ropDiscN: 5 };

  // --- 3a. POQ (Production Order Quantity) ---
  function renderPOQ(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field"><label>${tr('الطلب السنوي (D)', 'Annual Demand (D)')}</label><input id="poqD" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('تكلفة الإعداد (S)', 'Setup Cost (S)')}</label><input id="poqS" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('تكلفة الاحتفاظ للوحدة/سنة (H)', 'Holding Cost/Unit/Yr (H)')}</label><input id="poqH" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('معدل الإنتاج اليومي (p)', 'Daily Production Rate (p)')}</label><input id="poqRate" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('أيام العمل بالسنة', 'Working Days/Year')}</label><input id="poqDays" type="number" step="any" min="1" placeholder="250"></div>
        <div class="field"><label>${tr('تكلفة الوحدة (اختياري)', 'Unit Cost (opt)')}</label><input id="poqC" type="number" step="any" min="0" placeholder=""></div>
        <div class="field"><label>${tr('مدة التوريد بالأيام (اختياري)', 'Lead Time Days (opt)')}</label><input id="poqLT" type="number" step="any" min="0" placeholder=""></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const D = requirePos('poqD', 'D');
      const S = requirePos('poqS', 'S');
      const H = requirePos('poqH', 'H');
      const pDaily = requirePos('poqRate', 'p');
      const days = requirePos('poqDays', tr('أيام العمل', 'Working Days'));
      const dDaily = D / days;
      if (pDaily <= dDaily) throw new Error(tr(`معدل الإنتاج اليومي (${fmt(pDaily, 2)}) يجب أن يكون أكبر من الطلب اليومي (${fmt(dDaily, 2)}).`, `Daily production rate (${fmt(pDaily, 2)}) must exceed daily demand (${fmt(dDaily, 2)}).`));
      const k = 1 - dDaily / pDaily;
      const Q = Math.sqrt((2 * D * S) / (H * k));
      const maxInv = Q * k;
      const avgInv = maxInv / 2;
      const runs = D / Q;
      const runDays = Q / pDaily;
      const cycleDays = Q / dDaily;
      const setupCost = runs * S;
      const holdCost = avgInv * H;
      const totCost = setupCost + holdCost;
      const C = num(el('poqC')), LT = num(el('poqLT'));
      const kpis = [
        { label: 'Q* (POQ)', value: fmt(Q, 2) },
        { label: tr('أقصى مخزون', 'Max Inventory'), value: fmt(maxInv, 2) },
        { label: tr('متوسط المخزون', 'Avg Inventory'), value: fmt(avgInv, 2) },
        { label: tr('عدد دفعات الإنتاج/سنة', 'Runs / Year'), value: fmt(runs, 2) },
        { label: tr('زمن التشغيل (يوم)', 'Run Length (Days)'), value: fmt(runDays, 2) },
        { label: tr('مدة الدورة (يوم)', 'Cycle Time (Days)'), value: fmt(cycleDays, 2) },
        { label: tr('تكلفة الإعداد السنوية', 'Setup Cost / Yr'), value: fmt(setupCost, 2) },
        { label: tr('تكلفة التخزين السنوية', 'Holding Cost / Yr'), value: fmt(holdCost, 2) },
        { label: tr('إجمالي تكلفة المخزون', 'Total Inv. Cost'), value: fmt(totCost, 2) }
      ];
      if (!Number.isNaN(C) && C >= 0) kpis.push({ label: tr('شاملة تكلفة الإنتاج', 'Incl. Unit Cost'), value: fmt(totCost + D * C, 2) });
      if (!Number.isNaN(LT) && LT >= 0) kpis.push({ label: 'ROP', value: fmt(dDaily * LT, 2) });

      const saw = [[0, 0], [runDays, maxInv], [cycleDays, 0], [cycleDays + runDays, maxInv], [2 * cycleDays, 0]];
      const chart = svgLineChart({
        series: [{ name: tr('مستوى المخزون', 'Inventory Level'), color: '#10b981', data: saw }],
        xLabel: tr('الأيام', 'Days'), yLabel: tr('الوحدات', 'Units'), title: tr('دورة المخزون POQ', 'POQ Sawtooth Cycle')
      });
      showResult(kpiHtml(kpis) + chart);
    }, () => {
      el('poqD').value = 1000; el('poqS').value = 10; el('poqH').value = 0.5;
      el('poqRate').value = 8; el('poqDays').value = 250; el('poqC').value = ''; el('poqLT').value = 5;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // --- 3b. EOQ with Backorders ---
  function renderBackorder(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field"><label>${tr('الطلب السنوي (D)', 'Annual Demand (D)')}</label><input id="boD" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('تكلفة الطلبية (S)', 'Ordering Cost (S)')}</label><input id="boS" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('تكلفة التخزين (H)', 'Holding Cost/Unit/Yr (H)')}</label><input id="boH" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('تكلفة العجز/التأخير (B)', 'Backorder Cost/Unit/Yr (B)')}</label><input id="boB" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('أيام العمل بالسنة (اختياري)', 'Working Days (opt)')}</label><input id="boDays" type="number" step="any" min="1" placeholder="250"></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const D = requirePos('boD', 'D');
      const S = requirePos('boS', 'S');
      const H = requirePos('boH', 'H');
      const B = requirePos('boB', 'B');
      const Q = Math.sqrt((2 * D * S / H) * ((H + B) / B));
      const shortage = Q * (H / (H + B));
      const maxInv = Q - shortage;
      const ordCost = (D / Q) * S;
      const holdCost = (maxInv * maxInv) / (2 * Q) * H;
      const backCost = (shortage * shortage) / (2 * Q) * B;
      const totCost = ordCost + holdCost + backCost;
      const orders = D / Q;
      const days = num(el('boDays'));
      const kpis = [
        { label: tr('الكمية المثلى (Q*)', 'Optimal Q*'), value: fmt(Q, 2) },
        { label: tr('أقصى عجز (S*)', 'Max Shortage'), value: fmt(shortage, 2) },
        { label: tr('أقصى مخزون (Q*-S*)', 'Max Inventory'), value: fmt(maxInv, 2) },
        { label: tr('عدد الطلبات/سنة', 'Orders / Year'), value: fmt(orders, 2) },
        { label: tr('تكلفة الطلب', 'Ordering Cost'), value: fmt(ordCost, 2) },
        { label: tr('تكلفة التخزين', 'Holding Cost'), value: fmt(holdCost, 2) },
        { label: tr('تكلفة العجز', 'Backorder Cost'), value: fmt(backCost, 2) },
        { label: tr('التكلفة الكلية للمخزون', 'Total Cost'), value: fmt(totCost, 2) }
      ];
      if (!Number.isNaN(days) && days > 0) kpis.push({ label: tr('مدة الدورة (يوم)', 'Cycle Time (Days)'), value: fmt(days / orders, 2) });
      const T = 1 / orders, t1 = maxInv / D;
      const chart = svgLineChart({
        series: [{ name: tr('المخزون / العجز', 'Inventory / Backorder'), color: '#10b981', data: [[0, maxInv], [t1, 0], [T, -shortage], [T, maxInv], [T + t1, 0], [2 * T, -shortage]] }],
        xLabel: tr('السنوات', 'Years'), yLabel: tr('المخزون', 'Inventory'), title: tr('دورة EOQ مع العجز المخطط', 'Backorder Inventory Cycle'),
        hMarks: [{ y: 0, color: '#94a3b8', label: '0' }]
      });
      showResult(kpiHtml(kpis) + chart);
    }, () => {
      el('boD').value = 1000; el('boS').value = 100; el('boH').value = 10; el('boB').value = 20; el('boDays').value = 250;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // --- 3c. Production with Backorders (EPQ w/ Shortages) ---
  function renderProdBackorder(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field"><label>${tr('الطلب السنوي (D)', 'Annual Demand (D)')}</label><input id="pboD" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('معدل الإنتاج السنوي (P)', 'Annual Production Rate (P)')}</label><input id="pboP" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('تكلفة الإعداد (S)', 'Setup Cost (S)')}</label><input id="pboS" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('تكلفة التخزين (H)', 'Holding Cost/Unit/Yr (H)')}</label><input id="pboH" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('تكلفة العجز (B)', 'Backorder Cost/Unit/Yr (B)')}</label><input id="pboB" type="number" step="any" min="0" placeholder="0"></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const D = requirePos('pboD', 'D');
      const P = requirePos('pboP', 'P');
      const S = requirePos('pboS', 'S');
      const H = requirePos('pboH', 'H');
      const B = requirePos('pboB', 'B');
      if (P <= D) throw new Error(tr('معدل الإنتاج السنوي P يجب أن يكون أكبر من الطلب D.', 'Annual production rate P must exceed D.'));
      const k = 1 - D / P;
      const Q = Math.sqrt((2 * D * S) / (H * k) * ((H + B) / B));
      const maxShort = Q * k * (H / (H + B));
      const maxInv = Q * k - maxShort;
      const setupCost = (D / Q) * S;
      const holdCost = (maxInv * maxInv) / (2 * Q * k) * H;
      const backCost = (maxShort * maxShort) / (2 * Q * k) * B;
      const totCost = setupCost + holdCost + backCost;
      const kpis = [
        { label: tr('الكمية المثلى (Q*)', 'Optimal Q*'), value: fmt(Q, 2) },
        { label: tr('أقصى عجز (b*)', 'Max Shortage'), value: fmt(maxShort, 2) },
        { label: tr('أقصى مخزون (I max)', 'Max Inventory'), value: fmt(maxInv, 2) },
        { label: tr('عدد الدفعات/سنة', 'Runs / Year'), value: fmt(D / Q, 2) },
        { label: tr('تكلفة الإعداد', 'Setup Cost'), value: fmt(setupCost, 2) },
        { label: tr('تكلفة التخزين', 'Holding Cost'), value: fmt(holdCost, 2) },
        { label: tr('تكلفة العجز', 'Backorder Cost'), value: fmt(backCost, 2) },
        { label: tr('إجمالي التكلفة', 'Total Cost'), value: fmt(totCost, 2) }
      ];
      const T = Q / D;
      const t1 = maxShort / (P - D);
      const t2 = t1 + maxInv / (P - D);
      const t3 = t2 + maxInv / D;
      const chart = svgLineChart({
        series: [{ name: tr('المخزون / العجز', 'Inventory / Shortage'), color: '#38bdf8', data: [[0, 0], [t1, -maxShort], [t2, 0], [t3, maxInv], [T, 0]] }],
        xLabel: tr('السنوات', 'Years'), yLabel: tr('الوحدات', 'Units'), title: tr('الإنتاج مع العجز المخطط', 'EPQ with Backorders'),
        hMarks: [{ y: 0, color: '#94a3b8', label: '0' }]
      });
      showResult(kpiHtml(kpis) + chart);
    }, () => {
      el('pboD').value = 5000; el('pboP').value = 10000; el('pboS').value = 200; el('pboH').value = 4; el('pboB').value = 12;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // --- 3d. Quantity Discount (All-Units & Incremental) ---
  function renderQtyDiscount(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد الشرائح', 'Price Tiers')}</label><input id="qdN" type="number" min="2" max="8" value="${st.discTiers}"></div>
        <div class="field wide"><label>${tr('نوع الخصم', 'Discount Type')}</label>
          <select id="qdType"><option value="all">${tr('شامل لكل الوحدات (All-Units)', 'All-Units Discount')}</option><option value="inc">${tr('تراكمي (Incremental)', 'Incremental Discount')}</option></select>
        </div>
        <div class="field wide"><label>${tr('طريقة حساب التخزين', 'Holding Cost Basis')}</label>
          <select id="qdHMode"><option value="pct">${tr('نسبة % من السعر (I)', '% of Unit Price (I%)')}</option><option value="fixed">${tr('قيمة ثابتة للوحدة (H)', 'Fixed per Unit (H)')}</option></select>
        </div>
        <button type="button" id="qdResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      <div class="form-grid">
        <div class="field"><label>${tr('الطلب السنوي (D)', 'Annual Demand (D)')}</label><input id="qdD" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('تكلفة الطلبية (S)', 'Ordering Cost (S)')}</label><input id="qdS" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('نسبة % أو قيمة H', 'Holding % (e.g. 20) or H')}</label><input id="qdH" type="number" step="any" min="0" placeholder="0"></div>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('الشريحة', 'Tier')}</th><th>${tr('من كمية', 'Min Qty')}</th><th>${tr('إلى كمية (فارغ = ∞)', 'Max Qty (blank=∞)')}</th><th>${tr('سعر الوحدة', 'Unit Price')}</th>
      </tr></thead><tbody>
        ${Array.from({ length: st.discTiers }, (_, i) => `<tr>
          <td>${i + 1}</td>
          <td><input id="qd_lo_${i}" type="number" step="any" min="0" placeholder="${i === 0 ? '1' : '0'}"></td>
          <td><input id="qd_hi_${i}" type="number" step="any" min="0" placeholder="${i === st.discTiers - 1 ? '∞' : ''}"></td>
          <td><input id="qd_p_${i}" type="number" step="any" min="0" placeholder="0"></td>
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('qdResize').addEventListener('click', () => {
      st.discTiers = Math.min(8, Math.max(2, parseInt(el('qdN').value, 10) || 3));
      renderQtyDiscount(root);
    });
    bindToolbar(() => {
      const D = requirePos('qdD', 'D');
      const S = requirePos('qdS', 'S');
      const hVal = requirePos('qdH', 'H / I%');
      const dtype = el('qdType').value;
      const hMode = el('qdHMode').value;
      const tiers = [];
      for (let i = 0; i < st.discTiers; i++) {
        const lo = requireNonNeg(`qd_lo_${i}`, `Tier ${i + 1} Min`);
        const hiRaw = num(el(`qd_hi_${i}`));
        const hi = Number.isNaN(hiRaw) ? Infinity : hiRaw;
        const p = requirePos(`qd_p_${i}`, `Tier ${i + 1} Price`);
        if (hi < lo) throw new Error(tr(`نطاق الشريحة ${i + 1} غير صحيح.`, `Invalid range in tier ${i + 1}.`));
        tiers.push({ idx: i + 1, lo, hi, p });
      }
      tiers.sort((a, b) => a.lo - b.lo);

      const results = [];
      if (dtype === 'all') {
        tiers.forEach((tier) => {
          const H = hMode === 'pct' ? tier.p * (hVal / 100) : hVal;
          const eoq = Math.sqrt((2 * D * S) / H);
          const qAdj = eoq < tier.lo ? tier.lo : (eoq > tier.hi ? tier.hi : eoq);
          const feas = eoq >= tier.lo && eoq <= tier.hi;
          const ordC = (D / qAdj) * S;
          const holdC = (qAdj / 2) * H;
          const purC = D * tier.p;
          results.push({ tier, H, eoq, qAdj, feas, ordC, holdC, purC, total: ordC + holdC + purC });
        });
      } else {
        // Incremental: cumulative base cost R_i = sum_{k<i} (tier[k].p - tier[k+1].p) * breakQty
        let baseR = 0;
        for (let i = 0; i < tiers.length; i++) {
          const tier = tiers[i];
          if (i > 0) {
            const prev = tiers[i - 1];
            const bq = tier.lo > 0 ? tier.lo - 1 : 0;
            baseR += prev.p * (Number.isFinite(prev.hi) ? (prev.hi - Math.max(0, prev.lo - 1)) : bq);
          }
          const qOffset = i === 0 ? 0 : Math.max(0, tiers[i - 1].hi);
          const cTier = (i === 0 ? 0 : baseR) - tier.p * qOffset;
          const H = hMode === 'pct' ? tier.p * (hVal / 100) : hVal;
          const eoq = Math.sqrt((2 * D * (S + cTier)) / H);
          const valid = Number.isFinite(eoq) && eoq >= tier.lo && eoq <= tier.hi;
          const qAdj = valid ? eoq : tier.lo;
          const unitAvg = (Math.max(0, baseR) + tier.p * (qAdj - qOffset)) / qAdj;
          const hEff = hMode === 'pct' ? unitAvg * (hVal / 100) : hVal;
          const ordC = (D / qAdj) * S;
          const holdC = (qAdj / 2) * hEff;
          const purC = D * unitAvg;
          results.push({ tier, H: hEff, eoq, qAdj, feas: valid, ordC, holdC, purC, total: ordC + holdC + purC });
        }
      }

      const best = results.reduce((a, b) => (b.total < a.total ? b : a));
      const tbl = tableHtml(
        [tr('الشريحة', 'Tier'), tr('النطاق', 'Range'), tr('السعر', 'Price'), 'EOQ', tr('الكمية المقيمة Q', 'Eval Q'), tr('تكلفة الطلب', 'Order Cost'), tr('تكلفة التخزين', 'Hold Cost'), tr('تكلفة الشراء', 'Purchase'), tr('الإجمالي', 'Total')],
        results.map((r) => ({
          cls: r === best ? 'cell-highlight' : '',
          cells: [
            r.tier.idx,
            { v: `${fmt(r.tier.lo, 0)}–${Number.isFinite(r.tier.hi) ? fmt(r.tier.hi, 0) : '∞'}`, cls: 'mono-ltr' },
            { v: fmt(r.tier.p, 2), cls: 'mono-ltr' },
            { v: Number.isFinite(r.eoq) ? fmt(r.eoq, 2) : '—', cls: 'mono-ltr' },
            { v: fmt(r.qAdj, 2) + (r.feas ? ' ✓' : ''), cls: 'mono-ltr' },
            { v: fmt(r.ordC, 2), cls: 'mono-ltr' },
            { v: fmt(r.holdC, 2), cls: 'mono-ltr' },
            { v: fmt(r.purC, 2), cls: 'mono-ltr' },
            { v: `<strong>${fmt(r.total, 2)}</strong>`, cls: 'mono-ltr' }
          ]
        }))
      );
      // Plot curve
      const maxQ = Math.max(best.qAdj * 1.6, ...tiers.filter((t) => Number.isFinite(t.hi)).map((t) => t.hi * 1.2), 100);
      const series = tiers.map((tier, idx) => {
        const H = hMode === 'pct' ? tier.p * (hVal / 100) : hVal;
        const pts = [];
        for (let k = 1; k <= 30; k++) {
          const q = (k / 30) * maxQ;
          if (q < Math.max(1, tier.lo) || q > tier.hi) continue;
          pts.push([q, (D / q) * S + (q / 2) * H + D * tier.p]);
        }
        return { name: `T${tier.idx} ($${fmt(tier.p, 2)})`, color: U.PALETTE[idx % U.PALETTE.length], data: pts };
      }).filter((s) => s.data.length >= 2);
      const chart = dtype === 'all' && series.length ? svgLineChart({ series, xLabel: 'Q', yLabel: tr('التكلفة الكلية', 'Total Cost'), title: tr('منحنيات خصم الكمية', 'Quantity Discount Curves'), vMarks: [{ x: best.qAdj, label: `Q*=${fmt(best.qAdj, 0)}`, color: '#10b981' }] }) : '';
      showResult(kpiHtml([
        { label: tr('الكمية المثلى (Q*)', 'Optimal Q*'), value: fmt(best.qAdj, 2) },
        { label: tr('الشريحة المثلى', 'Best Tier'), value: `#${best.tier.idx} (${fmt(best.tier.p, 2)})` },
        { label: tr('أقل تكلفة كلية سنوية', 'Min Total Annual Cost'), value: fmt(best.total, 2) }
      ]) + tbl + chart);
    }, () => {
      st.discTiers = 3; renderQtyDiscount(root);
      el('qdD').value = 5000; el('qdS').value = 49; el('qdH').value = 20;
      el('qdHMode').value = 'pct'; el('qdType').value = 'all';
      [[0, 999, 5], [1000, 1999, 4.8], [2000, '', 4.75]].forEach((r, i) => {
        el(`qd_lo_${i}`).value = r[0]; el(`qd_hi_${i}`).value = r[1]; el(`qd_p_${i}`).value = r[2];
      });
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // --- 3e. ABC Analysis ---
  function renderABC(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد الأصناف', 'Items')}</label><input id="abcN" type="number" min="2" max="20" value="${st.abcN}"></div>
        <div class="field"><label>${tr('حد فئة A %', 'Class A %')}</label><input id="abcA" type="number" min="1" max="99" value="80"></div>
        <div class="field"><label>${tr('حد فئة B % (تراكمي)', 'Class B % (Cum)')}</label><input id="abcB" type="number" min="1" max="99" value="95"></div>
        <button type="button" id="abcResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('الصنف', 'Item')}</th><th>${tr('الكمية السنوية', 'Annual Volume')}</th><th>${tr('تكلفة الوحدة', 'Unit Cost')}</th>
      </tr></thead><tbody>
        ${Array.from({ length: st.abcN }, (_, i) => `<tr>
          <td><input id="abc_id_${i}" type="text" placeholder="I${i + 1}"></td>
          <td><input id="abc_v_${i}" type="number" step="any" min="0" placeholder="0"></td>
          <td><input id="abc_c_${i}" type="number" step="any" min="0" placeholder="0"></td>
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('abcResize').addEventListener('click', () => {
      st.abcN = Math.min(20, Math.max(2, parseInt(el('abcN').value, 10) || 6));
      renderABC(root);
    });
    bindToolbar(() => {
      const cutA = requirePos('abcA', 'A%'), cutB = requirePos('abcB', 'B%');
      if (cutA >= cutB || cutB >= 100) throw new Error(tr('يجب أن يكون 0 < A% < B% < 100.', 'Must satisfy 0 < A% < B% < 100.'));
      const items = [];
      for (let i = 0; i < st.abcN; i++) {
        const id = (el(`abc_id_${i}`).value || '').trim() || `I${i + 1}`;
        const v = requireNonNeg(`abc_v_${i}`, `${id} Volume`);
        const c = requireNonNeg(`abc_c_${i}`, `${id} Cost`);
        items.push({ id, v, c, val: v * c });
      }
      const total = items.reduce((s, x) => s + x.val, 0);
      if (total <= 0) throw new Error(tr('إجمالي القيمة السنوية يجب أن يكون أكبر من الصفر.', 'Total annual dollar volume must be positive.'));
      items.sort((a, b) => b.val - a.val);
      let cum = 0;
      items.forEach((x) => {
        x.pct = (x.val / total) * 100;
        cum += x.pct;
        x.cumPct = cum;
        x.cls = cum <= cutA + 1e-9 || (cum - x.pct < cutA * 0.99 && x.pct > 0 && items.indexOf(x) === 0) ? 'A' : (cum <= cutB + 1e-9 ? 'B' : 'C');
      });
      const count = (k) => items.filter((x) => x.cls === k).length;
      const tbl = tableHtml(
        [tr('الصنف', 'Item'), tr('الكمية', 'Volume'), tr('التكلفة', 'Unit Cost'), tr('القيمة السنوية', 'Annual Value'), tr('النسبة %', '% Total'), tr('التراكمي %', 'Cum %'), tr('الفئة', 'Class')],
        items.map((x) => ({
          cls: x.cls === 'A' ? 'cell-highlight' : (x.cls === 'C' ? '' : ''),
          cells: [
            `<strong>${esc(x.id)}</strong>`,
            { v: fmt(x.v, 0), cls: 'mono-ltr' },
            { v: fmt(x.c, 2), cls: 'mono-ltr' },
            { v: fmt(x.val, 2), cls: 'mono-ltr' },
            { v: `${fmt(x.pct, 2)}%`, cls: 'mono-ltr' },
            { v: `${fmt(x.cumPct, 2)}%`, cls: 'mono-ltr' },
            `<strong>${x.cls}</strong>`
          ]
        }))
      );
      const chart = svgBarChart({
        labels: items.map((x) => x.id),
        values: items.map((x) => x.pct),
        colors: items.map((x) => (x.cls === 'A' ? '#10b981' : x.cls === 'B' ? '#f59e0b' : '#64748b')),
        lineValues: items.map((x) => x.cumPct),
        lineLabel: tr('التراكمي %', 'Cum %'),
        title: tr('منحنى باريتو لتصنيف ABC', 'ABC Pareto Chart'),
        yLabel: '% Total'
      });
      showResult(kpiHtml([
        { label: tr('إجمالي القيمة السنوية', 'Total Annual Value'), value: fmt(total, 2) },
        { label: tr('أصناف A', 'Class A Items'), value: String(count('A')) },
        { label: tr('أصناف B', 'Class B Items'), value: String(count('B')) },
        { label: tr('أصناف C', 'Class C Items'), value: String(count('C')) }
      ]) + tbl + chart);
    }, () => {
      st.abcN = 6; renderABC(root);
      el('abcA').value = 80; el('abcB').value = 95;
      [['#101', 1000, 90], ['#102', 500, 154], ['#103', 1550, 17], ['#104', 350, 42.86], ['#105', 1000, 12.5], ['#106', 600, 4.17]].forEach((r, i) => {
        el(`abc_id_${i}`).value = r[0]; el(`abc_v_${i}`).value = r[1]; el(`abc_c_${i}`).value = r[2];
      });
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // --- 3f. ROP / Safety Stock (Normal & Discrete) ---
  function renderROP(root) {
    const mode = st.ropMode;
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field wide"><label>${tr('توزيع الطلب خلال التوريد', 'DDLT Distribution')}</label>
          <select id="ropMode">
            <option value="normal" ${mode === 'normal' ? 'selected' : ''}>${tr('طبيعي (Normal)', 'Normal')}</option>
            <option value="discrete" ${mode === 'discrete' ? 'selected' : ''}>${tr('متقطع (Discrete)', 'Discrete')}</option>
          </select>
        </div>
        ${mode === 'discrete' ? `<div class="field"><label>${tr('عدد الحالات', 'Rows')}</label><input id="ropDN" type="number" min="2" max="12" value="${st.ropDiscN}"></div><button type="button" id="ropResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>` : ''}
      </div>
      ${mode === 'normal' ? `<div class="form-grid">
        <div class="field"><label>${tr('متوسط الطلب اليومي (d̄)', 'Avg Daily Demand (d̄)')}</label><input id="ropD" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('الانحراف المعياري للطلب (σd)', 'Demand Std Dev (σd)')}</label><input id="ropSD" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('متوسط مدة التوريد (L)', 'Avg Lead Time (L)')}</label><input id="ropL" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('انحراف مدة التوريد (σL اختياري)', 'Lead Time SD (σL opt)')}</label><input id="ropSL" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('مستوى الخدمة % (مثل 95)', 'Service Level % (e.g. 95)')}</label><input id="ropSLv" type="number" step="any" min="0" max="99.999" placeholder="95"></div>
        <div class="field"><label>${tr('أو قيمة Z مباشرة (اختياري)', 'Or Direct Z (opt)')}</label><input id="ropZ" type="number" step="any" placeholder=""></div>
      </div>` : `<div class="form-grid">
        <div class="field"><label>${tr('تكلفة الاحتفاظ للوحدة/سنة (H)', 'Holding Cost/Unit/Yr (H)')}</label><input id="ropH" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('تكلفة العجز للوحدة (Cs)', 'Stockout Cost/Unit (Cs)')}</label><input id="ropCs" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('عدد الطلبات بالسنة (N)', 'Orders / Year (N)')}</label><input id="ropOrd" type="number" step="any" min="0" placeholder="1"></div>
      </div>
      <div class="table-wrap"><table><thead><tr><th>${tr('الطلب خلال التوريد', 'DDLT')}</th><th>${tr('الاحتمال P', 'Prob')}</th></tr></thead><tbody>
        ${Array.from({ length: st.ropDiscN }, (_, i) => `<tr><td><input id="rop_dd_${i}" type="number" step="any" min="0" placeholder="0"></td><td><input id="rop_dp_${i}" type="number" step="any" min="0" max="1" placeholder="0"></td></tr>`).join('')}
      </tbody></table></div>`}
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('ropMode').addEventListener('change', () => { st.ropMode = el('ropMode').value; renderROP(root); });
    if (el('ropResize')) el('ropResize').addEventListener('click', () => { st.ropDiscN = Math.min(12, Math.max(2, parseInt(el('ropDN').value, 10) || 5)); renderROP(root); });
    bindToolbar(() => {
      if (st.ropMode === 'normal') {
        const d = requirePos('ropD', 'd̄');
        const sd = requireNonNeg('ropSD', 'σd');
        const L = requirePos('ropL', 'L');
        const sLraw = num(el('ropSL')); const sL = Number.isNaN(sLraw) ? 0 : sLraw;
        if (sL < 0) throw new Error(tr('σL لا يمكن أن يكون سالباً.', 'σL cannot be negative.'));
        const zRaw = num(el('ropZ'));
        let z, sl;
        if (!Number.isNaN(zRaw)) {
          z = zRaw; sl = M.normCDF(z) * 100;
        } else {
          sl = requirePos('ropSLv', tr('مستوى الخدمة %', 'Service Level %'));
          if (sl >= 100) throw new Error(tr('مستوى الخدمة يجب أن يكون أقل من 100%.', 'Service level must be < 100%.'));
          z = M.normInv(sl / 100);
        }
        const muDDLT = d * L;
        const sdDDLT = Math.sqrt(L * sd * sd + d * d * sL * sL);
        const ss = z * sdDDLT;
        const rop = muDDLT + ss;
        const chart = sdDDLT > 0 ? svgCurveShade({
          fn: (x) => M.normPDF(x, muDDLT, sdDDLT),
          xMin: Math.max(0, muDDLT - 3.5 * sdDDLT), xMax: muDDLT + 3.5 * sdDDLT,
          shadeFrom: 0, shadeTo: rop, xLabel: tr('الطلب خلال التوريد', 'DDLT'),
          title: tr('نقطة إعادة الطلب ومخزون الأمان', 'ROP & Safety Stock'),
          markers: [{ x: muDDLT, label: `μ=${fmt(muDDLT, 1)}`, color: '#38bdf8', yOff: 12 }, { x: rop, label: `ROP=${fmt(rop, 1)}`, color: '#10b981', yOff: 26 }]
        }) : '';
        showResult(kpiHtml([
          { label: tr('متوسط الطلب بالتوريد', 'Mean DDLT'), value: fmt(muDDLT, 2) },
          { label: tr('الانحراف المعياري σ_DDLT', 'Std Dev DDLT'), value: fmt(sdDDLT, 3) },
          { label: 'Z', value: fmtFixed(z, 4) },
          { label: tr('مستوى الخدمة', 'Service Level'), value: `${fmt(sl, 2)}%` },
          { label: tr('مخزون الأمان (SS)', 'Safety Stock'), value: fmt(ss, 2) },
          { label: tr('نقطة إعادة الطلب (ROP)', 'Reorder Point'), value: fmt(rop, 2) }
        ]) + chart);
      } else {
        const H = requirePos('ropH', 'H');
        const Cs = requirePos('ropCs', 'Cs');
        const N = requirePos('ropOrd', 'N');
        const items = [];
        for (let i = 0; i < st.ropDiscN; i++) {
          items.push({ d: requireNonNeg(`rop_dd_${i}`, `DDLT ${i + 1}`), p: requireProb(`rop_dp_${i}`, `P ${i + 1}`) });
        }
        const sumP = items.reduce((s, x) => s + x.p, 0);
        if (Math.abs(sumP - 1) > 0.02) throw new Error(tr('مجموع الاحتمالات يجب أن يساوي 1.', 'Probabilities must sum to 1.'));
        items.sort((a, b) => a.d - b.d);
        const mu = items.reduce((s, x) => s + x.d * x.p, 0);
        const rows = items.map((x) => {
          const ss = x.d - mu;
          const holdC = Math.max(0, ss) * H;
          const expShort = items.reduce((s, y) => s + (y.d > x.d ? (y.d - x.d) * y.p : 0), 0);
          const stockC = expShort * Cs * N;
          return { rop: x.d, p: x.p, ss, expShort, holdC, stockC, total: holdC + stockC };
        });
        const best = rows.reduce((a, b) => (b.total < a.total ? b : a));
        const tbl = tableHtml(
          ['ROP', 'P(D)', tr('مخزون الأمان (SS)', 'Safety Stock'), tr('العجز المتوقع', 'Exp Shortage'), tr('تكلفة التخزين', 'Hold Cost'), tr('تكلفة العجز', 'Stockout Cost'), tr('الإجمالي', 'Total Cost')],
          rows.map((r) => ({
            cls: r === best ? 'cell-highlight' : '',
            cells: [
              { v: fmt(r.rop, 2), cls: 'mono-ltr' },
              { v: fmtFixed(r.p, 4), cls: 'mono-ltr' },
              { v: fmt(r.ss, 2), cls: 'mono-ltr' },
              { v: fmt(r.expShort, 3), cls: 'mono-ltr' },
              { v: fmt(r.holdC, 2), cls: 'mono-ltr' },
              { v: fmt(r.stockC, 2), cls: 'mono-ltr' },
              { v: `<strong>${fmt(r.total, 2)}</strong>`, cls: 'mono-ltr' }
            ]
          }))
        );
        const chart = svgBarChart({
          labels: rows.map((r) => fmt(r.rop, 0)), values: rows.map((r) => r.total),
          colors: rows.map((r) => (r === best ? '#10b981' : '#38bdf8')),
          title: tr('التكلفة الإجمالية لكل نقطة إعادة طلب', 'Total Cost by ROP'), yLabel: tr('التكلفة', 'Cost')
        });
        showResult(kpiHtml([
          { label: tr('متوسط الطلب بالتوريد', 'Expected DDLT'), value: fmt(mu, 2) },
          { label: tr('نقطة إعادة الطلب المثلى', 'Optimal ROP'), value: fmt(best.rop, 2) },
          { label: tr('مخزون الأمان الأمثل', 'Optimal Safety Stock'), value: fmt(best.ss, 2) },
          { label: tr('أقل تكلفة سنوية', 'Min Annual Cost'), value: fmt(best.total, 2) }
        ]) + tbl + chart);
      }
    }, () => {
      if (st.ropMode === 'normal') {
        el('ropD').value = 50; el('ropSD').value = 10; el('ropL').value = 4; el('ropSL').value = 0; el('ropSLv').value = 95; el('ropZ').value = '';
      } else {
        st.ropDiscN = 5; renderROP(root);
        el('ropH').value = 5; el('ropCs').value = 40; el('ropOrd').value = 6;
        [[30, 0.1], [40, 0.2], [50, 0.4], [60, 0.2], [70, 0.1]].forEach((r, i) => {
          el(`rop_dd_${i}`).value = r[0]; el(`rop_dp_${i}`).value = r[1];
        });
      }
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // --- 3g. Kanban ---
  function renderKanban(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field"><label>${tr('الطلب لكل فترة (D)', 'Demand per Period (D)')}</label><input id="kbD" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('مدة التوريد (L)', 'Lead Time (L)')}</label><input id="kbL" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('معامل الأمان % (مثل 10)', 'Safety Stock Factor % (e.g. 10)')}</label><input id="kbS" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('سعة الحاوية الواحدة (C)', 'Container Size (C)')}</label><input id="kbC" type="number" step="any" min="0" placeholder="0"></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const D = requirePos('kbD', 'D');
      const L = requirePos('kbL', 'L');
      const S_pct = requireNonNeg('kbS', tr('معامل الأمان %', 'Safety %'));
      const C = requirePos('kbC', 'C');
      const alpha = S_pct / 100;
      const demandLT = D * L;
      const safetyUnits = demandLT * alpha;
      const exactN = (demandLT + safetyUnits) / C;
      const kN = Math.ceil(exactN - 1e-12);
      const maxInv = kN * C;
      showResult(kpiHtml([
        { label: tr('الطلب خلال التوريد', 'Demand During LT'), value: fmt(demandLT, 2) },
        { label: tr('وحدات الأمان', 'Safety Stock Units'), value: fmt(safetyUnits, 2) },
        { label: tr('عدد البطاقات (الحسابي)', 'Exact Kanbans'), value: fmtFixed(exactN, 4) },
        { label: tr('عدد البطاقات المطلوب (⌈N⌉)', 'Required Kanbans'), value: String(kN) },
        { label: tr('أقصى مخزون (N × C)', 'Max Inventory'), value: fmt(maxInv, 2) }
      ]) + `<div class="alert alert-info mono-ltr">N = (D × L × (1 + α)) / C = (${fmt(D)} × ${fmt(L)} × ${fmt(1 + alpha, 3)}) / ${fmt(C)} = ${fmtFixed(exactN, 4)} → ${kN}</div>`);
    }, () => {
      el('kbD').value = 200; el('kbL').value = 2; el('kbS').value = 10; el('kbC').value = 40;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  registerExtension('inventory', [
    { id: 'poq', ar: 'POQ', en: 'POQ', render: renderPOQ },
    { id: 'backorder', ar: 'العجز المخطط', en: 'Backorder', render: renderBackorder },
    { id: 'prod_backorder', ar: 'إنتاج مع عجز', en: 'Prod w/ Backorder', render: renderProdBackorder },
    { id: 'qty_discount', ar: 'خصم الكمية', en: 'Qty Discount', render: renderQtyDiscount },
    { id: 'abc', ar: 'تحليل ABC', en: 'ABC', render: renderABC },
    { id: 'rop_safety', ar: 'ROP / مخزون الأمان', en: 'ROP / Safety Stock', render: renderROP },
    { id: 'kanban', ar: 'كانبان', en: 'Kanban', render: renderKanban },
    { id: 'single_period_inv', ar: 'الفترة الواحدة', en: 'Single Period', render: (r) => window.OptiModules.shared.renderSinglePeriod(r, 'isp') }
  ]);
})();
