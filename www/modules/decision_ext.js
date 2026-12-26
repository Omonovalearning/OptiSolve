/* OptiSolve Module: Decision Analysis Extensions (Decision Trees, Single-Period, Factor Rating) */
(() => {
  'use strict';
  const U = window.OptiModules.ui;
  const M = window.OptiModules.math;
  const { tr, el, esc, fmt, fmtFixed, num, requireNum, requireNonNeg, requirePos, requireInt, requireProb,
          kpiHtml, showResult, toolbarHtml, bindToolbar, clearInputsIn,
          tableHtml, registerExtension, svgBarChart, svgCurveShade } = U;

  const st = {
    treeN: 7,
    spMode: 'normal',
    spN: 5,
    frF: 4,
    frA: 3
  };

  // --- 2a. Decision Trees ---
  function renderTree(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد العقد', 'Nodes')}</label><input id="dtN" type="number" min="2" max="20" value="${st.treeN}"></div>
        <button type="button" id="dtResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('رقم العقدة', 'ID')}</th>
        <th>${tr('الأب (0 للجذر)', 'Parent (0=Root)')}</th>
        <th>${tr('النوع', 'Type')}</th>
        <th>${tr('الوصف', 'Branch Label')}</th>
        <th>${tr('الاحتمال P', 'Prob P')}</th>
        <th>${tr('العائد / التكلفة', 'Payoff / Cost')}</th>
      </tr></thead><tbody>
        ${Array.from({ length: st.treeN }, (_, i) => `<tr>
          <td><strong>${i + 1}</strong></td>
          <td><input id="dt_par_${i}" type="number" min="0" max="${st.treeN}" step="1" placeholder="${i === 0 ? '0' : '1'}"></td>
          <td><select id="dt_type_${i}">
            <option value="D">${tr('قرار (D)', 'Decision (D)')}</option>
            <option value="C">${tr('فرصة (C)', 'Chance (C)')}</option>
            <option value="T">${tr('نهائية (T)', 'Terminal (T)')}</option>
          </select></td>
          <td><input id="dt_lbl_${i}" type="text" placeholder="N${i + 1}"></td>
          <td><input id="dt_p_${i}" type="number" step="any" min="0" max="1" placeholder=""></td>
          <td><input id="dt_val_${i}" type="number" step="any" placeholder="0"></td>
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('dtResize').addEventListener('click', () => {
      st.treeN = Math.min(20, Math.max(2, parseInt(el('dtN').value, 10) || 7));
      renderTree(root);
    });
    bindToolbar(solveTree, () => {
      st.treeN = 7;
      renderTree(root);
      const ex = [
        [0, 'D', 'Root Decision', '', 0],
        [1, 'C', 'Large Plant', '', 0],
        [1, 'C', 'Small Plant', '', 0],
        [2, 'T', 'Favorable', 0.5, 200000],
        [2, 'T', 'Unfavorable', 0.5, -180000],
        [3, 'T', 'Favorable', 0.5, 100000],
        [3, 'T', 'Unfavorable', 0.5, -20000]
      ];
      ex.forEach((r, i) => {
        el(`dt_par_${i}`).value = r[0];
        el(`dt_type_${i}`).value = r[1];
        el(`dt_lbl_${i}`).value = r[2];
        el(`dt_p_${i}`).value = r[3];
        el(`dt_val_${i}`).value = r[4];
      });
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function solveTree() {
    const nodes = {};
    let roots = [];
    for (let i = 0; i < st.treeN; i++) {
      const id = i + 1;
      const par = requireInt(`dt_par_${i}`, `${tr('أب العقدة', 'Parent of')} ${id}`, 0, st.treeN);
      const type = el(`dt_type_${i}`).value;
      const label = (el(`dt_lbl_${i}`).value || '').trim() || `N${id}`;
      const pRaw = num(el(`dt_p_${i}`));
      const valRaw = num(el(`dt_val_${i}`));
      if (!Number.isNaN(pRaw) && (pRaw < 0 || pRaw > 1)) throw new Error(tr(`احتمال العقدة ${id} يجب أن يكون بين 0 و 1.`, `Probability at node ${id} must be in [0,1].`));
      const nd = { id, par, type, label, p: Number.isNaN(pRaw) ? null : pRaw, val: Number.isNaN(valRaw) ? 0 : valRaw, children: [], emv: 0, bestChild: null };
      nodes[id] = nd;
      if (par === 0) roots.push(nd);
    }
    if (roots.length !== 1) throw new Error(tr('يجب أن توجد عقدة جذر واحدة فقط (الأب = 0).', 'Exactly one root node (Parent = 0) is required.'));
    Object.values(nodes).forEach((nd) => {
      if (nd.par === 0) return;
      if (nd.par === nd.id || !nodes[nd.par]) throw new Error(tr(`مرجع أب غير صالح للعقدة ${nd.id}.`, `Invalid parent reference at node ${nd.id}.`));
      nodes[nd.par].children.push(nd);
    });

    // Cycle check + backward induction
    const visiting = new Set(), done = new Set();
    function fold(nd) {
      if (visiting.has(nd.id)) throw new Error(tr('يوجد اعتماد دائري في شجرة القرار.', 'Cycle detected in decision tree.'));
      if (done.has(nd.id)) return nd.emv;
      visiting.add(nd.id);
      if (nd.type === 'T' || nd.children.length === 0) {
        nd.emv = nd.val;
      } else if (nd.type === 'C') {
        const ps = nd.children.map((c) => c.p);
        if (ps.some((p) => p === null)) throw new Error(tr(`جميع فروع عقدة الفرصة ${nd.id} (${nd.label}) تتطلب احتمالاً.`, `All branches of chance node ${nd.id} require probabilities.`));
        const sumP = ps.reduce((a, b) => a + b, 0);
        if (Math.abs(sumP - 1) > 0.02) throw new Error(tr(`مجموع احتمالات فروع العقدة ${nd.id} يساوي ${fmt(sumP, 4)} ويجب أن يساوي 1.`, `Branch probabilities of node ${nd.id} sum to ${fmt(sumP, 4)} instead of 1.`));
        nd.emv = nd.val + nd.children.reduce((s, c) => s + c.p * fold(c), 0);
      } else { // Decision D
        let best = -Infinity, bestC = null;
        nd.children.forEach((c) => {
          const ev = fold(c);
          if (ev > best) { best = ev; bestC = c.id; }
        });
        nd.bestChild = bestC;
        nd.emv = nd.val + best;
      }
      visiting.delete(nd.id);
      done.add(nd.id);
      return nd.emv;
    }
    const rootNd = roots[0];
    fold(rootNd);
    if (done.size !== st.treeN) throw new Error(tr('توجد عقد غير متصلة بالجذر.', 'Disconnected nodes detected in tree.'));

    // Mark optimal path
    const optSet = new Set();
    function mark(nd) {
      optSet.add(nd.id);
      if (nd.type === 'D' && nd.bestChild) mark(nodes[nd.bestChild]);
      else if (nd.type === 'C') nd.children.forEach(mark);
    }
    mark(rootNd);

    // Compute SVG layout (assign leaf y slots, internal node y = avg children)
    let leafCursor = 0;
    const pos = {};
    function assignPos(nd, depth) {
      if (!nd.children.length) {
        pos[nd.id] = { x: depth, y: leafCursor++ };
        return;
      }
      nd.children.forEach((c) => assignPos(c, depth + 1));
      const avgY = nd.children.reduce((s, c) => s + pos[c.id].y, 0) / nd.children.length;
      pos[nd.id] = { x: depth, y: avgY };
    }
    assignPos(rootNd, 0);
    const maxDepth = Math.max(1, ...Object.values(pos).map((p) => p.x));
    const numLeaves = Math.max(1, leafCursor);
    const W = Math.max(580, 150 + maxDepth * 170), H = Math.max(240, numLeaves * 58 + 40);
    const sx = (d) => 60 + (d / maxDepth) * (W - 180);
    const sy = (y) => 30 + (numLeaves <= 1 ? (H - 60) / 2 : (y / (numLeaves - 1)) * (H - 60));

    let svg = `<svg viewBox="0 0 ${W} ${H}" direction="ltr" class="svg-chart" role="img">`;
    Object.values(nodes).forEach((nd) => {
      nd.children.forEach((c) => {
        const isOpt = optSet.has(nd.id) && optSet.has(c.id);
        const x1 = sx(pos[nd.id].x), y1 = sy(pos[nd.id].y), x2 = sx(pos[c.id].x), y2 = sy(pos[c.id].y);
        svg += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${isOpt ? '#10b981' : '#64748b'}" stroke-width="${isOpt ? 3 : 1.5}"/>`;
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - 5;
        const lbl = c.label + (c.p !== null ? ` (p=${fmt(c.p, 2)})` : '');
        svg += `<text x="${mx}" y="${my}" text-anchor="middle" font-size="9" fill="currentColor">${esc(lbl)}</text>`;
      });
    });
    Object.values(nodes).forEach((nd) => {
      const x = sx(pos[nd.id].x), y = sy(pos[nd.id].y);
      const isOpt = optSet.has(nd.id);
      if (nd.type === 'D') {
        svg += `<rect x="${x - 10}" y="${y - 10}" width="20" height="20" fill="${isOpt ? '#059669' : '#1e293b'}" stroke="#10b981" stroke-width="2"/>`;
      } else if (nd.type === 'C') {
        svg += `<circle cx="${x}" cy="${y}" r="10" fill="${isOpt ? '#0284c7' : '#1e293b'}" stroke="#38bdf8" stroke-width="2"/>`;
      } else {
        svg += `<polygon points="${x},${y - 8} ${x + 8},${y} ${x},${y + 8} ${x - 8},${y}" fill="#f59e0b"/>`;
      }
      svg += `<text x="${x}" y="${y + 22}" text-anchor="middle" font-size="9.5" font-weight="700" fill="currentColor">${fmt(nd.emv, 2)}</text>`;
      if (nd.type === 'T') svg += `<text x="${x + 14}" y="${y + 3}" font-size="9.5" fill="currentColor">${esc(nd.label)}</text>`;
    });
    svg += '</svg>';

    const optChoice = rootNd.bestChild ? nodes[rootNd.bestChild].label : rootNd.label;
    const tbl = tableHtml(
      [tr('العقدة', 'Node'), tr('النوع', 'Type'), tr('الوصف', 'Label'), tr('الاحتمال', 'Prob'), tr('القيمة الفورية', 'Payoff'), tr('القيمة المتوقعة (EMV)', 'Folded EMV'), tr('القرار الأفضل', 'Best Branch')],
      Object.values(nodes).map((nd) => ({
        cls: optSet.has(nd.id) ? 'cell-highlight' : '',
        cells: [
          `<strong>${nd.id}</strong>`, nd.type, esc(nd.label),
          { v: nd.p !== null ? fmt(nd.p, 3) : '—', cls: 'mono-ltr' },
          { v: fmt(nd.val, 2), cls: 'mono-ltr' },
          { v: fmt(nd.emv, 2), cls: 'mono-ltr' },
          nd.bestChild ? esc(nodes[nd.bestChild].label) : '—'
        ]
      }))
    );

    showResult(kpiHtml([
      { label: tr('القيمة المتوقعة المثلى (EMV*)', 'Optimal EMV*'), value: fmt(rootNd.emv, 2) },
      { label: tr('أفضل قرار مبدئي', 'Best First Decision'), value: optChoice }
    ]) + svg + tbl);
  }

  // --- 2b. Single-Period (Newsvendor) — shared renderer for Decision & Inventory ---
  function renderSinglePeriod(root, prefix = 'sp') {
    const mode = st.spMode;
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field wide"><label>${tr('توزيع الطلب', 'Demand Distribution')}</label>
          <select id="${prefix}Mode">
            <option value="normal" ${mode === 'normal' ? 'selected' : ''}>${tr('طبيعي (Normal)', 'Normal')}</option>
            <option value="discrete" ${mode === 'discrete' ? 'selected' : ''}>${tr('متقطع (Discrete)', 'Discrete')}</option>
          </select>
        </div>
        ${mode === 'discrete' ? `<div class="field"><label>${tr('عدد الحالات', 'Rows')}</label><input id="${prefix}N" type="number" min="2" max="12" value="${st.spN}"></div><button type="button" id="${prefix}Resize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>` : ''}
      </div>
      <div class="form-grid">
        <div class="field"><label>${tr('سعر البيع للوحدة (P)', 'Selling Price (P)')}</label><input id="${prefix}Price" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('تكلفة الشراء للوحدة (C)', 'Unit Cost (C)')}</label><input id="${prefix}Cost" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('قيمة التصفية/الخردة (S)', 'Salvage Value (S)')}</label><input id="${prefix}Salv" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('غرامة النقص الإضافية (اختياري)', 'Goodwill / Shortage Penalty')}</label><input id="${prefix}Short" type="number" step="any" min="0" placeholder="0"></div>
        ${mode === 'normal' ? `
          <div class="field"><label>${tr('متوسط الطلب (μ)', 'Mean Demand (μ)')}</label><input id="${prefix}Mean" type="number" step="any" min="0" placeholder="0"></div>
          <div class="field"><label>${tr('الانحراف المعياري (σ)', 'Std Dev (σ)')}</label><input id="${prefix}SD" type="number" step="any" min="0" placeholder="0"></div>
        ` : ''}
      </div>
      ${mode === 'discrete' ? `<div class="table-wrap"><table><thead><tr><th>${tr('الطلب (D)', 'Demand (D)')}</th><th>${tr('الاحتمال P(D)', 'Probability P(D)')}</th></tr></thead><tbody>
        ${Array.from({ length: st.spN }, (_, i) => `<tr><td><input id="${prefix}_d_${i}" type="number" step="any" min="0" placeholder="0"></td><td><input id="${prefix}_p_${i}" type="number" step="any" min="0" max="1" placeholder="0"></td></tr>`).join('')}
      </tbody></table></div>` : ''}
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el(`${prefix}Mode`).addEventListener('change', () => {
      st.spMode = el(`${prefix}Mode`).value;
      renderSinglePeriod(root, prefix);
    });
    if (el(`${prefix}Resize`)) {
      el(`${prefix}Resize`).addEventListener('click', () => {
        st.spN = Math.min(12, Math.max(2, parseInt(el(`${prefix}N`).value, 10) || 5));
        renderSinglePeriod(root, prefix);
      });
    }
    bindToolbar(() => {
      const price = requireNonNeg(`${prefix}Price`, tr('سعر البيع', 'Price'));
      const cost = requireNonNeg(`${prefix}Cost`, tr('التكلفة', 'Cost'));
      const salv = num(el(`${prefix}Salv`)); const salvage = Number.isNaN(salv) ? 0 : salv;
      const sh = num(el(`${prefix}Short`)); const shortage = Number.isNaN(sh) ? 0 : sh;
      if (salvage < 0 || shortage < 0) throw new Error(tr('قيم التصفية والغرامة لا يمكن أن تكون سالبة.', 'Salvage and penalty cannot be negative.'));
      if (st.spMode === 'normal') {
        const mean = requirePos(`${prefix}Mean`, 'μ');
        const sd = requirePos(`${prefix}SD`, 'σ');
        const r = M.solveNewsvendorNormal({ mean, sd, price, cost, salvage, shortage });
        const chart = svgCurveShade({
          fn: (x) => M.normPDF(x, mean, sd),
          xMin: Math.max(0, mean - 3.5 * sd), xMax: mean + 3.5 * sd,
          shadeFrom: 0, shadeTo: r.q, xLabel: tr('الطلب (D)', 'Demand (D)'),
          title: tr('التوزيع الطبيعي للطلب والكمية المثلى Q*', 'Normal Demand & Optimal Q*'),
          markers: [{ x: mean, label: `μ=${fmt(mean, 1)}`, color: '#38bdf8', yOff: 12 }, { x: r.q, label: `Q*=${fmt(r.q, 1)}`, color: '#10b981', yOff: 26 }]
        });
        showResult(kpiHtml([
          { label: 'Cu', value: fmt(r.cu, 2) },
          { label: 'Co', value: fmt(r.co, 2) },
          { label: tr('النسبة الحرجة (CR)', 'Service Ratio CR'), value: fmtFixed(r.cr, 4) },
          { label: 'Z*', value: fmtFixed(r.z, 4) },
          { label: tr('الكمية المثلى (Q*)', 'Optimal Q*'), value: fmt(r.q, 2) },
          { label: tr('النقص المتوقع', 'Expected Shortage'), value: fmt(r.expShort, 2) },
          { label: tr('الفائض المتوقع', 'Expected Leftover'), value: fmt(r.expLeftover, 2) },
          { label: tr('الربح المتوقع', 'Expected Profit'), value: fmt(r.expProfit, 2) }
        ]) + chart);
      } else {
        const items = [];
        for (let i = 0; i < st.spN; i++) {
          const d = requireNonNeg(`${prefix}_d_${i}`, `D${i + 1}`);
          const p = requireProb(`${prefix}_p_${i}`, `P${i + 1}`);
          items.push({ d, p });
        }
        const r = M.solveNewsvendorDiscrete({ items, price, cost, salvage, shortage });
        const tbl = tableHtml(
          [tr('الطلب (D)', 'Demand'), 'P(D)', tr('الاحتمال التراكمي', 'Cumulative P'), tr('الربح المتوقع عند Q=D', 'Expected Profit')],
          r.rows.map((row) => ({
            cls: row.hit ? 'cell-highlight' : '',
            cells: [
              { v: fmt(row.d, 2), cls: 'mono-ltr' },
              { v: fmtFixed(row.p, 4), cls: 'mono-ltr' },
              { v: fmtFixed(row.cum, 4), cls: 'mono-ltr' },
              { v: fmt(row.expProfit, 2), cls: 'mono-ltr' }
            ]
          }))
        );
        const chart = svgBarChart({
          labels: r.rows.map((x) => fmt(x.d, 0)),
          values: r.rows.map((x) => x.expProfit),
          colors: r.rows.map((x) => (x.hit ? '#10b981' : '#38bdf8')),
          title: tr('الربح المتوقع لكل كمية طلب', 'Expected Profit by Order Quantity'),
          yLabel: tr('الربح', 'Profit')
        });
        showResult(kpiHtml([
          { label: 'Cu', value: fmt(r.cu, 2) },
          { label: 'Co', value: fmt(r.co, 2) },
          { label: tr('النسبة الحرجة (CR)', 'Critical Ratio'), value: fmtFixed(r.cr, 4) },
          { label: tr('الكمية المثلى (Q*)', 'Optimal Q*'), value: fmt(r.optQ, 2) },
          { label: tr('الربح المتوقع', 'Expected Profit'), value: fmt(r.expProfit, 2) }
        ]) + tbl + chart);
      }
    }, () => {
      el(`${prefix}Price`).value = 50; el(`${prefix}Cost`).value = 30; el(`${prefix}Salv`).value = 10; el(`${prefix}Short`).value = 0;
      if (st.spMode === 'normal') {
        el(`${prefix}Mean`).value = 100; el(`${prefix}SD`).value = 20;
      } else {
        st.spN = 5; renderSinglePeriod(root, prefix);
        el(`${prefix}Price`).value = 50; el(`${prefix}Cost`).value = 30; el(`${prefix}Salv`).value = 10; el(`${prefix}Short`).value = 0;
        [[10, 0.1], [20, 0.2], [30, 0.4], [40, 0.2], [50, 0.1]].forEach((r, i) => {
          el(`${prefix}_d_${i}`).value = r[0]; el(`${prefix}_p_${i}`).value = r[1];
        });
      }
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // Expose helper for inventory_ext.js (zero duplication!)
  window.OptiModules.shared = window.OptiModules.shared || {};
  window.OptiModules.shared.renderSinglePeriod = renderSinglePeriod;

  // --- 2c. Factor Rating ---
  function renderFactorRating(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد العوامل', 'Factors')}</label><input id="frF" type="number" min="2" max="10" value="${st.frF}"></div>
        <div class="field"><label>${tr('عدد البدائل', 'Alternatives')}</label><input id="frA" type="number" min="2" max="8" value="${st.frA}"></div>
        <div class="field wide"><label>${tr('تطبيع الأوزان؟', 'Normalize Weights?')}</label>
          <select id="frNorm"><option value="auto">${tr('تلقائي (قسمة على مجموع الأوزان)', 'Yes (divide by sum)')}</option><option value="raw">${tr('خام (ضرب مباشر)', 'No (raw sum)')}</option></select>
        </div>
        <button type="button" id="frResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('العامل', 'Factor')}</th><th>${tr('الوزن', 'Weight')}</th>
        ${Array.from({ length: st.frA }, (_, j) => `<th><input id="fr_an_${j}" type="text" placeholder="Alt ${j + 1}"></th>`).join('')}
      </tr></thead><tbody>
        ${Array.from({ length: st.frF }, (_, i) => `<tr>
          <td><input id="fr_fn_${i}" type="text" placeholder="F${i + 1}"></td>
          <td><input id="fr_w_${i}" type="number" step="any" min="0" placeholder="0"></td>
          ${Array.from({ length: st.frA }, (_, j) => `<td><input id="fr_s_${i}_${j}" type="number" step="any" min="0" placeholder="0"></td>`).join('')}
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('frResize').addEventListener('click', () => {
      st.frF = Math.min(10, Math.max(2, parseInt(el('frF').value, 10) || 4));
      st.frA = Math.min(8, Math.max(2, parseInt(el('frA').value, 10) || 3));
      renderFactorRating(root);
    });
    bindToolbar(() => {
      const mode = el('frNorm').value;
      const altNames = Array.from({ length: st.frA }, (_, j) => (el(`fr_an_${j}`).value || '').trim() || `Alt ${j + 1}`);
      const weights = [], fNames = [], S = [];
      for (let i = 0; i < st.frF; i++) {
        fNames.push((el(`fr_fn_${i}`).value || '').trim() || `F${i + 1}`);
        weights.push(requireNonNeg(`fr_w_${i}`, fNames[i]));
        const row = [];
        for (let j = 0; j < st.frA; j++) row.push(requireNonNeg(`fr_s_${i}_${j}`, `${fNames[i]} - ${altNames[j]}`));
        S.push(row);
      }
      const sumW = weights.reduce((a, b) => a + b, 0);
      if (sumW <= 0) throw new Error(tr('مجموع الأوزان يجب أن يكون أكبر من الصفر.', 'Sum of weights must be positive.'));
      const effW = mode === 'auto' ? weights.map((w) => w / sumW) : weights;
      const totals = altNames.map((_, j) => S.reduce((acc, row, i) => acc + effW[i] * row[j], 0));
      const maxT = Math.max(...totals), bestIdx = totals.indexOf(maxT);

      const tbl = tableHtml(
        [tr('العامل', 'Factor'), tr('الوزن', 'Weight'), ...altNames.map((n) => esc(n))],
        fNames.map((fn, i) => [
          `<strong>${esc(fn)}</strong>`, { v: fmt(effW[i], 3), cls: 'mono-ltr' },
          ...altNames.map((_, j) => ({ v: `${fmt(S[i][j], 2)} (${fmt(effW[i] * S[i][j], 2)})`, cls: 'mono-ltr' }))
        ]).concat([{
          cls: 'cell-highlight',
          cells: [`<strong>${tr('الإجمالي المرجح', 'Weighted Total')}</strong>`, { v: fmt(effW.reduce((a, b) => a + b, 0), 3), cls: 'mono-ltr' }, ...totals.map((v) => ({ v: `<strong>${fmt(v, 3)}</strong>`, cls: 'mono-ltr' }))]
        }])
      );
      const chart = svgBarChart({
        labels: altNames, values: totals,
        colors: totals.map((_, j) => (j === bestIdx ? '#10b981' : '#38bdf8')),
        title: tr('مقارنة تقييم البدائل', 'Factor Rating Comparison'),
        yLabel: tr('النتيجة المرجحة', 'Weighted Score')
      });
      showResult(kpiHtml([
        { label: tr('البديل الأفضل', 'Best Alternative'), value: altNames[bestIdx] },
        { label: tr('أعلى نتيجة', 'Highest Score'), value: fmt(maxT, 3) },
        { label: tr('مجموع الأوزان الخام', 'Raw Weight Sum'), value: fmt(sumW, 2) }
      ]) + tbl + chart);
    }, () => {
      st.frF = 4; st.frA = 3; renderFactorRating(root);
      ['Site A', 'Site B', 'Site C'].forEach((n, j) => { el(`fr_an_${j}`).value = n; });
      [['Labor', 0.30, 80, 70, 90], ['Cost', 0.35, 70, 90, 60], ['Transit', 0.20, 85, 75, 70], ['Quality', 0.15, 90, 60, 85]].forEach((r, i) => {
        el(`fr_fn_${i}`).value = r[0]; el(`fr_w_${i}`).value = r[1];
        [r[2], r[3], r[4]].forEach((v, j) => { el(`fr_s_${i}_${j}`).value = v; });
      });
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  registerExtension('decision', [
    { id: 'tree', ar: 'أشجار القرار', en: 'Decision Trees', render: renderTree },
    { id: 'single_period', ar: 'الفترة الواحدة', en: 'Single-Period', render: (r) => renderSinglePeriod(r, 'dsp') },
    { id: 'factor_rating', ar: 'تقييم العوامل', en: 'Factor Rating', render: renderFactorRating }
  ]);
})();
