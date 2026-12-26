/* OptiSolve Module: Integer & Binary Programming (Exact Branch & Bound over Two-Phase Simplex) */
(() => {
  'use strict';
  const U = window.OptiModules.ui;
  const M = window.OptiModules.math;
  const { tr, el, esc, fmt, fmtFixed, requireNum,
          kpiHtml, showResult, toolbarHtml, bindToolbar, clearInputsIn,
          tableHtml, registerModel } = U;

  const st = { nVars: 2, nCons: 2 };

  function render(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('نوع الهدف', 'Sense')}</label>
          <select id="ipSense"><option value="max">${tr('تعظيم (Max)', 'Maximize')}</option><option value="min">${tr('تقليل (Min)', 'Minimize')}</option></select></div>
        <div class="field"><label>${tr('عدد المتغيرات', 'Variables')}</label><input id="ipNV" type="number" min="1" max="8" value="${st.nVars}"></div>
        <div class="field"><label>${tr('عدد القيود', 'Constraints')}</label><input id="ipNC" type="number" min="1" max="10" value="${st.nCons}"></div>
        <button type="button" id="ipResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      <h3>${tr('دالة الهدف وأنواع المتغيرات', 'Objective & Variable Types')}</h3>
      <div class="table-wrap"><table><thead><tr>
        <th></th>${Array.from({ length: st.nVars }, (_, j) => `<th>X${j + 1}</th>`).join('')}
      </tr></thead><tbody>
        <tr><td><strong>Z</strong></td>${Array.from({ length: st.nVars }, (_, j) => `<td><input id="ip_c_${j}" type="number" step="any" placeholder="0" style="min-width:60px"></td>`).join('')}</tr>
        <tr><td><strong>${tr('النوع', 'Type')}</strong></td>${Array.from({ length: st.nVars }, (_, j) => `<td><select id="ip_t_${j}">
          <option value="I" selected>${tr('صحيح (Int)', 'Integer')}</option>
          <option value="B">${tr('ثنائي (0/1)', 'Binary')}</option>
          <option value="C">${tr('مستمر (Cont)', 'Continuous')}</option>
        </select></td>`).join('')}</tr>
      </tbody></table></div>
      <h3 style="margin-top:10px">${tr('القيود', 'Constraints')}</h3>
      <div class="table-wrap"><table><thead><tr>
        <th>#</th>${Array.from({ length: st.nVars }, (_, j) => `<th>X${j + 1}</th>`).join('')}<th>${tr('الإشارة', 'Op')}</th><th>RHS</th>
      </tr></thead><tbody>
        ${Array.from({ length: st.nCons }, (_, i) => `<tr>
          <td>C${i + 1}</td>
          ${Array.from({ length: st.nVars }, (_, j) => `<td><input id="ip_a_${i}_${j}" type="number" step="any" placeholder="0" style="min-width:58px"></td>`).join('')}
          <td><select id="ip_op_${i}"><option value="<=">≤</option><option value=">=">≥</option><option value="=">=</option></select></td>
          <td><input id="ip_b_${i}" type="number" step="any" placeholder="0" style="min-width:66px"></td>
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('ipResize').addEventListener('click', () => {
      st.nVars = Math.min(8, Math.max(1, parseInt(el('ipNV').value, 10) || 2));
      st.nCons = Math.min(10, Math.max(1, parseInt(el('ipNC').value, 10) || 2));
      render(root);
    });
    bindToolbar(solve, () => {
      st.nVars = 2; st.nCons = 2; render(root);
      el('ipSense').value = 'max';
      el('ip_c_0').value = 5; el('ip_c_1').value = 4;
      el('ip_t_0').value = 'I'; el('ip_t_1').value = 'I';
      el('ip_a_0_0').value = 1; el('ip_a_0_1').value = 1; el('ip_op_0').value = '<='; el('ip_b_0').value = 5;
      el('ip_a_1_0').value = 10; el('ip_a_1_1').value = 6; el('ip_op_1').value = '<='; el('ip_b_1').value = 45;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function solve() {
    const sense = el('ipSense').value;
    const isMax = sense === 'max';
    const n = st.nVars;
    const c = Array.from({ length: n }, (_, j) => requireNum(`ip_c_${j}`, `c${j + 1}`));
    const vTypes = Array.from({ length: n }, (_, j) => el(`ip_t_${j}`).value);
    const baseCons = [];
    for (let i = 0; i < st.nCons; i++) {
      const a = Array.from({ length: n }, (_, j) => requireNum(`ip_a_${i}_${j}`, `C${i + 1} X${j + 1}`));
      const op = el(`ip_op_${i}`).value;
      const b = requireNum(`ip_b_${i}`, `C${i + 1} RHS`);
      baseCons.push({ a, op, b });
    }
    // Binary bounds x_j <= 1
    vTypes.forEach((vt, j) => {
      if (vt === 'B') {
        const a = new Array(n).fill(0); a[j] = 1;
        baseCons.push({ a, op: '<=', b: 1 });
      }
    });

    const EPS = 1e-6;
    const MAX_NODES = 600;
    let bestZ = isMax ? -Infinity : Infinity;
    let bestX = null;
    let rootLP = null;
    const nodeLog = [];
    let nextId = 1, explored = 0, truncated = false;

    const queue = [{ id: nextId++, parent: 0, rule: tr('الجذر (LP Relaxation)', 'Root (LP)'), extra: [], bound: isMax ? Infinity : -Infinity }];

    const better = (a, b) => (isMax ? a > b + EPS : a < b - EPS);
    const worseOrEq = (a, b) => (isMax ? a <= b + EPS : a >= b - EPS);

    while (queue.length > 0) {
      if (explored >= MAX_NODES) { truncated = true; break; }
      // Best-first selection
      queue.sort((u, v) => (isMax ? v.bound - u.bound : u.bound - v.bound));
      const node = queue.shift();
      if (bestX !== null && worseOrEq(node.bound, bestZ)) {
        nodeLog.push([node.id, node.parent, esc(node.rule), fmt(node.bound, 4), tr('مقطوع (حد)', 'Fathomed (Bound)')]);
        continue;
      }

      explored++;
      const res = M.solveLP({ sense, c, constraints: baseCons.concat(node.extra) });
      if (node.id === 1) rootLP = res;

      if (res.status !== 'optimal') {
        nodeLog.push([node.id, node.parent, esc(node.rule), '—', res.status === 'infeasible' ? tr('غير مجدٍ', 'Infeasible') : res.status]);
        continue;
      }
      if (bestX !== null && worseOrEq(res.z, bestZ)) {
        nodeLog.push([node.id, node.parent, esc(node.rule), fmt(res.z, 4), tr('مقطوع (أسوأ من الأفضل)', 'Fathomed (Bound)')]);
        continue;
      }

      // Check integrality for I and B variables; choose most fractional
      let branchJ = -1, maxFrac = 0;
      for (let j = 0; j < n; j++) {
        if (vTypes[j] === 'C') continue;
        const val = res.x[j];
        const frac = Math.min(val - Math.floor(val), Math.ceil(val) - val);
        if (frac > EPS && frac > maxFrac) {
          maxFrac = frac;
          branchJ = j;
        }
      }

      if (branchJ === -1) {
        if (bestX === null || better(res.z, bestZ)) {
          bestZ = res.z;
          bestX = res.x.slice();
        }
        nodeLog.push([node.id, node.parent, esc(node.rule), fmt(res.z, 4), tr('★ حل صحيح أمثل مؤقت', '★ Integer Incumbent')]);
      } else {
        const val = res.x[branchJ];
        const fl = Math.floor(val), cl = Math.ceil(val);
        nodeLog.push([node.id, node.parent, esc(node.rule), fmt(res.z, 4), tr(`تفريع على X${branchJ + 1}=${fmt(val, 2)}`, `Branch X${branchJ + 1}=${fmt(val, 2)}`)]);
        const aLo = new Array(n).fill(0); aLo[branchJ] = 1;
        const aHi = new Array(n).fill(0); aHi[branchJ] = 1;
        queue.push({ id: nextId++, parent: node.id, rule: `X${branchJ + 1} ≤ ${fl}`, extra: [...node.extra, { a: aLo, op: '<=', b: fl }], bound: res.z });
        queue.push({ id: nextId++, parent: node.id, rule: `X${branchJ + 1} ≥ ${cl}`, extra: [...node.extra, { a: aHi, op: '>=', b: cl }], bound: res.z });
      }
    }

    if (!bestX) {
      throw new Error(tr('لا يوجد حل صحيح مجدٍ لهذا النموذج.', 'No feasible integer solution found.'));
    }

    // Round near-integers cleanly for display
    const dispX = bestX.map((v, j) => (vTypes[j] !== 'C' ? Math.round(v) : v));
    const dispZ = c.reduce((s, cj, j) => s + cj * dispX[j], 0);
    const lpZ = rootLP && rootLP.status === 'optimal' ? rootLP.z : NaN;
    const gap = Number.isFinite(lpZ) ? Math.abs(lpZ - dispZ) : NaN;

    const kpis = [
      { label: tr('قيمة الحل الصحيح (Z*)', 'Optimal IP Z*'), value: fmt(dispZ, 4) },
      { label: tr('قيمة استرخاء LP', 'LP Relaxation Z'), value: Number.isFinite(lpZ) ? fmt(lpZ, 4) : '—' },
      { label: tr('فجوة التكامل', 'Integrality Gap'), value: Number.isFinite(gap) ? fmt(gap, 4) : '—' },
      { label: tr('العقد المستكشفة', 'Nodes Explored'), value: String(explored) }
    ];
    dispX.forEach((v, j) => kpis.push({ label: `X${j + 1}* (${vTypes[j]})`, value: fmt(v, vTypes[j] === 'C' ? 4 : 0) }));

    const warn = truncated ? `<div class="alert alert-error">${tr(`تم الوصول لحد ${MAX_NODES} عقدة؛ قد يكون الحل تقريبياً.`, `Stopped at ${MAX_NODES} nodes; solution may be suboptimal.`)}</div>` : '';
    const tbl = `<h3>${tr('سجل شجرة التفريع والتحديد (أول 30 عقدة)', 'Branch & Bound Log (first 30 nodes)')}</h3>` +
      tableHtml([tr('العقدة', 'Node'), tr('الأب', 'Parent'), tr('القيد المضاف', 'Branch Rule'), tr('قيمة LP', 'LP Bound'), tr('الحالة', 'Status')],
        nodeLog.slice(0, 30).map((r) => ({
          cls: String(r[4]).includes('★') ? 'cell-highlight' : '',
          cells: r
        })));

    let svg = '';
    if (n === 2 && rootLP && rootLP.status === 'optimal') {
      const mxX = Math.max(5, Math.ceil(Math.max(rootLP.x[0], dispX[0]) * 1.25));
      const mxY = Math.max(5, Math.ceil(Math.max(rootLP.x[1], dispX[1]) * 1.25));
      const W = 420, H = 260, L = 44, R = 20, T = 28, B = 36;
      const sx = (v) => L + (v / mxX) * (W - L - R);
      const sy = (v) => T + (H - T - B) - (v / mxY) * (H - T - B);
      svg = `<svg viewBox="0 0 ${W} ${H}" direction="ltr" class="svg-chart" role="img">
        <text x="${W / 2}" y="16" text-anchor="middle" font-size="11.5" font-weight="700" fill="currentColor">${esc(tr('النقاط الصحيحة الممكنة', 'Feasible Integer Lattice (2D)'))}</text>
        <path d="M${L} ${T}V${H - B}H${W - R}" fill="none" stroke="currentColor" stroke-opacity="0.7"/>`;
      for (let gx = 0; gx <= Math.min(mxX, 20); gx++) {
        for (let gy = 0; gy <= Math.min(mxY, 20); gy++) {
          const ok = baseCons.every((cn) => {
            const lhs = cn.a[0] * gx + cn.a[1] * gy;
            return cn.op === '<=' ? lhs <= cn.b + 1e-6 : (cn.op === '>=' ? lhs >= cn.b - 1e-6 : Math.abs(lhs - cn.b) <= 1e-6);
          });
          if (ok) svg += `<circle cx="${sx(gx).toFixed(1)}" cy="${sy(gy).toFixed(1)}" r="3.2" fill="#38bdf8" fill-opacity="0.75"/>`;
        }
      }
      svg += `<circle cx="${sx(rootLP.x[0]).toFixed(1)}" cy="${sy(rootLP.x[1]).toFixed(1)}" r="5" fill="none" stroke="#f59e0b" stroke-width="2"/>
        <text x="${(sx(rootLP.x[0]) + 7).toFixed(1)}" y="${(sy(rootLP.x[1]) + 3).toFixed(1)}" font-size="9" fill="#f59e0b">LP(${fmt(rootLP.x[0], 2)}, ${fmt(rootLP.x[1], 2)})</text>
        <circle cx="${sx(dispX[0]).toFixed(1)}" cy="${sy(dispX[1]).toFixed(1)}" r="5.5" fill="#10b981"/>
        <text x="${(sx(dispX[0]) + 7).toFixed(1)}" y="${(sy(dispX[1]) - 6).toFixed(1)}" font-size="9" font-weight="700" fill="#10b981">IP*(${fmt(dispX[0], 0)}, ${fmt(dispX[1], 0)})</text>
      </svg>`;
    }

    showResult(warn + kpiHtml(kpis) + svg + tbl);
  }

  registerModel('integer_prog', {
    arName: 'البرمجة الصحيحة والثنائية', arShort: 'التفريع والتحديد (Branch & Bound)',
    enName: 'Integer / Binary LP', enShort: 'Branch & Bound (MILP / 0-1)'
  }, render);
})();
