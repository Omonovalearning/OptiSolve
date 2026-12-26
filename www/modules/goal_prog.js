/* OptiSolve Module: Goal Programming (Preemptive Lexicographic & Weighted GP via Two-Phase Simplex) */
(() => {
  'use strict';
  const U = window.OptiModules.ui;
  const M = window.OptiModules.math;
  const { tr, el, esc, fmt, fmtFixed, requireNum, requireNonNeg,
          kpiHtml, showResult, toolbarHtml, bindToolbar, clearInputsIn,
          tableHtml, registerModel, svgBarChart } = U;

  const st = { nVars: 2, nRows: 4 };

  function render(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد المتغيرات', 'Variables')}</label><input id="gpNV" type="number" min="1" max="6" value="${st.nVars}"></div>
        <div class="field"><label>${tr('عدد الأهداف/القيود', 'Goals / Constraints')}</label><input id="gpNR" type="number" min="1" max="10" value="${st.nRows}"></div>
        <div class="field wide"><label>${tr('طريقة الحل', 'GP Method')}</label>
          <select id="gpMode">
            <option value="preemptive">${tr('الأولويات المتسلسلة (Preemptive)', 'Preemptive Priorities')}</option>
            <option value="weighted">${tr('الأوزان (Weighted)', 'Weighted')}</option>
          </select>
        </div>
        <button type="button" id="gpResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('الوصف', 'Name')}</th>
        <th>${tr('النوع', 'Type')}</th>
        ${Array.from({ length: st.nVars }, (_, j) => `<th>X${j + 1}</th>`).join('')}
        <th>RHS</th>
        <th>${tr('الأولوية P', 'Prio')}</th>
        <th>w⁻ (d⁻)</th>
        <th>w⁺ (d⁺)</th>
      </tr></thead><tbody>
        ${Array.from({ length: st.nRows }, (_, i) => `<tr>
          <td><input id="gp_nm_${i}" type="text" placeholder="G${i + 1}" style="min-width:70px"></td>
          <td><select id="gp_tp_${i}">
            <option value="goal">${tr('هدف', 'Goal')}</option>
            <option value="<=">≤ (${tr('قيد', 'Hard')})</option>
            <option value=">=">≥ (${tr('قيد', 'Hard')})</option>
            <option value="=">= (${tr('قيد', 'Hard')})</option>
          </select></td>
          ${Array.from({ length: st.nVars }, (_, j) => `<td><input id="gp_a_${i}_${j}" type="number" step="any" placeholder="0" style="min-width:56px"></td>`).join('')}
          <td><input id="gp_b_${i}" type="number" step="any" placeholder="0" style="min-width:66px"></td>
          <td><input id="gp_p_${i}" type="number" step="1" min="1" max="10" placeholder="1" style="min-width:46px"></td>
          <td><input id="gp_wm_${i}" type="number" step="any" min="0" placeholder="0" style="min-width:50px"></td>
          <td><input id="gp_wp_${i}" type="number" step="any" min="0" placeholder="0" style="min-width:50px"></td>
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('gpResize').addEventListener('click', () => {
      st.nVars = Math.min(6, Math.max(1, parseInt(el('gpNV').value, 10) || 2));
      st.nRows = Math.min(10, Math.max(1, parseInt(el('gpNR').value, 10) || 4));
      render(root);
    });

    bindToolbar(solve, () => {
      st.nVars = 2; st.nRows = 4; render(root);
      el('gpMode').value = 'preemptive';
      // Classic Profit + Hours + Max sales example
      const ex = [
        ['Profit', 'goal', [7, 5], 100, 1, 1, 0],
        ['Labor ≤ 40', 'goal', [4, 3], 40, 2, 0, 1],
        ['X1 ≥ 10', 'goal', [1, 0], 10, 3, 1, 0],
        ['Raw Mat', '<=', [2, 3], 60, 1, 0, 0]
      ];
      ex.forEach((r, i) => {
        el(`gp_nm_${i}`).value = r[0];
        el(`gp_tp_${i}`).value = r[1];
        r[2].forEach((a, j) => { el(`gp_a_${i}_${j}`).value = a; });
        el(`gp_b_${i}`).value = r[3];
        el(`gp_p_${i}`).value = r[4];
        el(`gp_wm_${i}`).value = r[5];
        el(`gp_wp_${i}`).value = r[6];
      });
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function solve() {
    const mode = el('gpMode').value;
    const n = st.nVars;
    const rows = [];
    for (let i = 0; i < st.nRows; i++) {
      const name = (el(`gp_nm_${i}`).value || '').trim() || `G${i + 1}`;
      const type = el(`gp_tp_${i}`).value;
      const a = Array.from({ length: n }, (_, j) => requireNum(`gp_a_${i}_${j}`, `${name} X${j + 1}`));
      const b = requireNum(`gp_b_${i}`, `${name} RHS`);
      const pRaw = parseInt(el(`gp_p_${i}`).value, 10);
      const prio = Number.isInteger(pRaw) && pRaw >= 1 ? pRaw : 1;
      const wm = el(`gp_wm_${i}`).value.trim() === '' ? 0 : requireNonNeg(`gp_wm_${i}`, `${name} w⁻`);
      const wp = el(`gp_wp_${i}`).value.trim() === '' ? 0 : requireNonNeg(`gp_wp_${i}`, `${name} w⁺`);
      rows.push({ name, type, a, b, prio, wm, wp });
    }

    const goals = rows.filter((r) => r.type === 'goal');
    if (!goals.length) throw new Error(tr('أضف هدفاً واحداً على الأقل (النوع: هدف).', 'Include at least one Goal row.'));

    // Variable indices: x[0..n-1], then for each goal g: dm=n+2*g, dp=n+2*g+1
    const totalVars = n + 2 * goals.length;
    const baseConstraints = [];
    let gIdx = 0;
    rows.forEach((r) => {
      const coef = new Array(totalVars).fill(0);
      for (let j = 0; j < n; j++) coef[j] = r.a[j];
      if (r.type === 'goal') {
        r.dmIdx = n + 2 * gIdx;
        r.dpIdx = n + 2 * gIdx + 1;
        coef[r.dmIdx] = 1;
        coef[r.dpIdx] = -1;
        baseConstraints.push({ a: coef, op: '=', b: r.b });
        gIdx++;
      } else {
        baseConstraints.push({ a: coef, op: r.type, b: r.b });
      }
    });

    let finalSol = null;
    const prioSummary = [];

    if (mode === 'weighted') {
      const obj = new Array(totalVars).fill(0);
      goals.forEach((g) => { obj[g.dmIdx] = g.wm; obj[g.dpIdx] = g.wp; });
      const res = M.solveLP({ sense: 'min', c: obj, constraints: baseConstraints });
      if (res.status !== 'optimal') throw new Error(tr('النموذج غير مجدٍ أو غير محدود.', `Model status: ${res.status}`));
      finalSol = res;
      prioSummary.push({ label: tr('إجمالي الانحرافات المرجح', 'Weighted Deviation'), val: res.z });
    } else {
      const prios = [...new Set(goals.map((g) => g.prio))].sort((a, b) => a - b);
      const locked = baseConstraints.slice();
      for (const p of prios) {
        const obj = new Array(totalVars).fill(0);
        goals.filter((g) => g.prio === p).forEach((g) => {
          obj[g.dmIdx] = g.wm;
          obj[g.dpIdx] = g.wp;
        });
        if (obj.every((v) => v === 0)) continue;
        const res = M.solveLP({ sense: 'min', c: obj, constraints: locked });
        if (res.status !== 'optimal') throw new Error(tr(`تعذر حل مستوى الأولوية P${p} (${res.status}).`, `Priority P${p} failed (${res.status}).`));
        finalSol = res;
        prioSummary.push({ label: `P${p}`, val: res.z });
        // Lock optimal deviation for priority p
        locked.push({ a: obj.slice(), op: '<=', b: res.z + 1e-6 });
      }
      if (!finalSol) throw new Error(tr('لم تُحدد أوزان انحراف (w⁻ أو w⁺) لأي هدف.', 'Assign at least one nonzero deviation weight (w⁻ or w⁺).'));
    }

    const x = finalSol.x.slice(0, n);
    const kpis = x.map((v, j) => ({ label: `X${j + 1}*`, value: fmt(v, 4) }));
    prioSummary.forEach((ps) => kpis.push({ label: `${ps.label} ${tr('انحراف', 'Dev')}`, value: fmtFixed(ps.val, 4) }));

    const tblRows = [];
    const devLabels = [], devVals = [], devCols = [];
    rows.forEach((r) => {
      const actual = r.a.reduce((s, aj, j) => s + aj * x[j], 0);
      if (r.type === 'goal') {
        const dm = Math.max(0, finalSol.x[r.dmIdx]);
        const dp = Math.max(0, finalSol.x[r.dpIdx]);
        const pen = dm * r.wm + dp * r.wp;
        const met = pen < 1e-5;
        devLabels.push(r.name); devVals.push(actual - r.b); devCols.push(met ? '#10b981' : '#f43f5e');
        tblRows.push({
          cls: met ? 'cell-highlight' : '',
          cells: [
            `<strong>${esc(r.name)}</strong>`,
            `P${r.prio}`,
            { v: fmt(r.b, 3), cls: 'mono-ltr' },
            { v: fmt(actual, 3), cls: 'mono-ltr' },
            { v: fmt(dm, 3), cls: 'mono-ltr' },
            { v: fmt(dp, 3), cls: 'mono-ltr' },
            met ? tr('✓ متحقق', '✓ Achieved') : (dm > 1e-5 ? tr('نقص عن الهدف', 'Under-achieved') : tr('تجاوز الهدف', 'Over-achieved'))
          ]
        });
      } else {
        tblRows.push({
          cells: [
            esc(r.name), `${tr('قيد', 'Hard')} ${r.type}`,
            { v: fmt(r.b, 3), cls: 'mono-ltr' },
            { v: fmt(actual, 3), cls: 'mono-ltr' },
            '—', '—', tr('قيد إلزامي', 'Hard OK')
          ]
        });
      }
    });

    const tbl = tableHtml(
      [tr('الهدف / القيد', 'Row'), tr('الأولوية', 'Prio'), tr('الهدف RHS', 'Target'), tr('الفعلي', 'Actual'), 'd⁻', 'd⁺', tr('الحالة', 'Status')],
      tblRows
    );
    const chart = svgBarChart({
      labels: devLabels, values: devVals, colors: devCols,
      title: tr('الانحراف الصافي (الفعلي − الهدف)', 'Net Goal Deviation (Actual − Target)'),
      yLabel: tr('الانحراف', 'Deviation')
    });
    showResult(kpiHtml(kpis) + tbl + chart);
  }

  registerModel('goal_prog', {
    arName: 'برمجة الأهداف', arShort: 'أولويات متسلسلة وأوزان (Simplex)',
    enName: 'Goal Programming', enShort: 'Preemptive & Weighted GP'
  }, render);
})();
