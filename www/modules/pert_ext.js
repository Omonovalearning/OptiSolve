/* OptiSolve Module: PERT/CPM Extensions (Probabilistic a/m/b & Exact LP Time-Cost Crashing) */
(() => {
  'use strict';
  const U = window.OptiModules.ui;
  const M = window.OptiModules.math;
  const { tr, el, esc, fmt, fmtFixed, num, requireNonNeg,
          kpiHtml, showResult, toolbarHtml, bindToolbar, clearInputsIn,
          tableHtml, registerExtension, svgCurveShade, svgLineChart } = U;

  const st = { pN: 6, cN: 5 };

  function runCPM(acts) {
    // acts: [{ id, preds: string[], dur }]
    const byId = {};
    acts.forEach((a) => { byId[a.id] = a; });
    acts.forEach((a) => {
      a.preds.forEach((p) => {
        if (!byId[p]) throw new Error(tr(`النشاط السابق «${p}» غير موجود للنشاط ${a.id}.`, `Predecessor "${p}" not found for ${a.id}.`));
      });
    });
    // Topological order + cycle check
    const inDeg = {}, succ = {};
    acts.forEach((a) => { inDeg[a.id] = a.preds.length; succ[a.id] = []; });
    acts.forEach((a) => a.preds.forEach((p) => succ[p].push(a.id)));
    const q = acts.filter((a) => inDeg[a.id] === 0).map((a) => a.id);
    const topo = [];
    while (q.length) {
      const id = q.shift();
      topo.push(id);
      succ[id].forEach((sid) => { inDeg[sid]--; if (inDeg[sid] === 0) q.push(sid); });
    }
    if (topo.length !== acts.length) throw new Error(tr('توجد دورة اعتمادية (Cycle) في شبكة الأنشطة.', 'Cycle detected in activity precedence network.'));

    const es = {}, ef = {};
    topo.forEach((id) => {
      const a = byId[id];
      es[id] = a.preds.length ? Math.max(...a.preds.map((p) => ef[p])) : 0;
      ef[id] = es[id] + a.dur;
    });
    const projDur = Math.max(...topo.map((id) => ef[id]));
    const ls = {}, lf = {}, slack = {};
    topo.slice().reverse().forEach((id) => {
      const a = byId[id];
      lf[id] = succ[id].length ? Math.min(...succ[id].map((s) => ls[s])) : projDur;
      ls[id] = lf[id] - a.dur;
      slack[id] = ls[id] - es[id];
    });
    const crit = topo.filter((id) => Math.abs(slack[id]) < 1e-7);

    // Find all distinct critical paths (cap at 10)
    const paths = [];
    const starts = topo.filter((id) => byId[id].preds.length === 0 && Math.abs(slack[id]) < 1e-7);
    function dfs(id, cur) {
      if (paths.length >= 10) return;
      const next = succ[id].filter((s) => Math.abs(slack[s]) < 1e-7 && Math.abs(es[s] - ef[id]) < 1e-7);
      if (!next.length) { paths.push([...cur]); return; }
      next.forEach((s) => { cur.push(s); dfs(s, cur); cur.pop(); });
    }
    starts.forEach((s) => dfs(s, [s]));

    return { topo, es, ef, ls, lf, slack, projDur, crit, paths, succ };
  }

  // --- 1. PERT Probabilistic (a, m, b) ---
  function renderPERTProb(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد الأنشطة', 'Activities')}</label><input id="ppN" type="number" min="2" max="20" value="${st.pN}"></div>
        <div class="field"><label>${tr('الوقت المستهدف T (اختياري)', 'Target Time T (opt)')}</label><input id="ppTarget" type="number" step="any" min="0" placeholder="25"></div>
        <div class="field"><label>${tr('مستوى الثقة % للوقت المطلوب', 'Confidence %')}</label><input id="ppConf" type="number" step="any" min="1" max="99.9" value="95"></div>
        <button type="button" id="ppResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>ID</th><th>${tr('السابقة (مثال: A,B)', 'Preds (e.g. A,B)')}</th><th>a (${tr('متفائل', 'Opt')})</th><th>m (${tr('الأرجح', 'ML')})</th><th>b (${tr('متشائم', 'Pess')})</th>
      </tr></thead><tbody>
        ${Array.from({ length: st.pN }, (_, i) => `<tr>
          <td><input id="pp_id_${i}" type="text" placeholder="${String.fromCharCode(65 + (i % 26))}" style="min-width:50px"></td>
          <td><input id="pp_pr_${i}" type="text" placeholder="" style="min-width:76px"></td>
          <td><input id="pp_a_${i}" type="number" step="any" min="0" placeholder="0" style="min-width:58px"></td>
          <td><input id="pp_m_${i}" type="number" step="any" min="0" placeholder="0" style="min-width:58px"></td>
          <td><input id="pp_b_${i}" type="number" step="any" min="0" placeholder="0" style="min-width:58px"></td>
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('ppResize').addEventListener('click', () => {
      st.pN = Math.min(20, Math.max(2, parseInt(el('ppN').value, 10) || 6));
      renderPERTProb(root);
    });
    bindToolbar(() => {
      const acts = [];
      const seen = new Set();
      for (let i = 0; i < st.pN; i++) {
        const id = (el(`pp_id_${i}`).value || '').trim().toUpperCase();
        if (!id) throw new Error(tr(`أدخل رمز النشاط في الصف ${i + 1}.`, `Enter Activity ID at row ${i + 1}.`));
        if (seen.has(id)) throw new Error(tr(`رمز النشاط مكرر: ${id}`, `Duplicate Activity ID: ${id}`));
        seen.add(id);
        const preds = (el(`pp_pr_${i}`).value || '').replace(/،/g, ',').split(/[\s,;]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
        const a = requireNonNeg(`pp_a_${i}`, `${id} a`);
        const m = requireNonNeg(`pp_m_${i}`, `${id} m`);
        const b = requireNonNeg(`pp_b_${i}`, `${id} b`);
        if (a > m || m > b) throw new Error(tr(`في النشاط ${id} يجب أن يتحقق a ≤ m ≤ b.`, `Activity ${id} requires a ≤ m ≤ b.`));
        const dur = (a + 4 * m + b) / 6;
        const vari = Math.pow((b - a) / 6, 2);
        acts.push({ id, preds, a, m, b, dur, vari });
      }
      const res = runCPM(acts);
      const byId = {}; acts.forEach((x) => { byId[x.id] = x; });
      const chosenPath = res.paths[0] || res.crit;
      const projVar = chosenPath.reduce((s, id) => s + byId[id].vari, 0);
      const projSD = Math.sqrt(projVar);

      const Traw = num(el('ppTarget'));
      const confRaw = num(el('ppConf'));
      const kpis = [
        { label: tr('الزمن المتوقع للمشروع (μ)', 'Expected Duration (μ)'), value: fmt(res.projDur, 3) },
        { label: tr('تباين المسار الحرج (σ²)', 'Critical Path Variance'), value: fmtFixed(projVar, 4) },
        { label: tr('الانحراف المعياري (σ)', 'Project Std Dev (σ)'), value: fmtFixed(projSD, 4) },
        { label: tr('المسار الحرج', 'Critical Path'), value: chosenPath.join(' → ') }
      ];
      let chart = '';
      if (!Number.isNaN(Traw) && projSD > 0) {
        const z = (Traw - res.projDur) / projSD;
        const prob = M.normCDF(z);
        kpis.push({ label: `Z (T=${fmt(Traw, 2)})`, value: fmtFixed(z, 4) });
        kpis.push({ label: `P(≤ ${fmt(Traw, 2)})`, value: `${fmt(prob * 100, 2)}%` });
        chart = svgCurveShade({
          fn: (x) => M.normPDF(x, res.projDur, projSD),
          xMin: res.projDur - 4 * projSD, xMax: res.projDur + 4 * projSD,
          shadeFrom: res.projDur - 4 * projSD, shadeTo: Traw,
          xLabel: tr('مدة الإنجاز', 'Completion Time'),
          title: tr('احتمال إنجاز المشروع قبل الوقت المستهدف', 'PERT Completion Probability'),
          markers: [{ x: res.projDur, label: `μ=${fmt(res.projDur, 2)}`, color: '#38bdf8', yOff: 12 }, { x: Traw, label: `T=${fmt(Traw, 2)}`, color: '#10b981', yOff: 26 }]
        });
      }
      if (!Number.isNaN(confRaw) && confRaw > 0 && confRaw < 100 && projSD > 0) {
        const zC = M.normInv(confRaw / 100);
        kpis.push({ label: tr(`الوقت لثقة ${fmt(confRaw, 1)}%`, `Time at ${fmt(confRaw, 1)}%`), value: fmt(res.projDur + zC * projSD, 3) });
      }

      const warnMulti = res.paths.length > 1 ? `<div class="alert alert-info">${tr('يوجد أكثر من مسار حرج:', 'Multiple critical paths:')} ${res.paths.map((p) => p.join('→')).join(' | ')}. ${tr('حُسب التباين على المسار الأول:', 'Variance computed on first path:')} ${chosenPath.join('→')}.</div>` : '';
      const tbl = tableHtml(
        [tr('النشاط', 'ID'), 'te', 'σ²', 'ES', 'EF', 'LS', 'LF', tr('الفائض', 'Slack'), tr('حرج؟', 'Crit?')],
        res.topo.map((id) => {
          const x = byId[id];
          const isC = Math.abs(res.slack[id]) < 1e-7;
          return {
            cls: isC ? 'cell-highlight' : '',
            cells: [
              `<strong>${esc(id)}</strong>`,
              { v: fmtFixed(x.dur, 3), cls: 'mono-ltr' },
              { v: fmtFixed(x.vari, 4), cls: 'mono-ltr' },
              { v: fmt(res.es[id], 2), cls: 'mono-ltr' },
              { v: fmt(res.ef[id], 2), cls: 'mono-ltr' },
              { v: fmt(res.ls[id], 2), cls: 'mono-ltr' },
              { v: fmt(res.lf[id], 2), cls: 'mono-ltr' },
              { v: fmt(res.slack[id], 2), cls: 'mono-ltr' },
              isC ? '✓' : '—'
            ]
          };
        })
      );
      showResult(kpiHtml(kpis) + warnMulti + tbl + chart);
    }, () => {
      st.pN = 6; renderPERTProb(root);
      el('ppTarget').value = 25; el('ppConf').value = 95;
      const ex = [['A', '', 1, 2, 3], ['B', '', 2, 3, 4], ['C', 'A', 1, 3, 5], ['D', 'B', 2, 4, 12], ['E', 'C', 1, 2, 3], ['F', 'D,E', 2, 5, 8]];
      ex.forEach((r, i) => {
        el(`pp_id_${i}`).value = r[0]; el(`pp_pr_${i}`).value = r[1];
        el(`pp_a_${i}`).value = r[2]; el(`pp_m_${i}`).value = r[3]; el(`pp_b_${i}`).value = r[4];
      });
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // --- 2. Time-Cost Crashing (Exact LP Sweep via Two-Phase Simplex!) ---
  function renderCrashing(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد الأنشطة', 'Activities')}</label><input id="pcN" type="number" min="2" max="15" value="${st.cN}"></div>
        <div class="field"><label>${tr('التكلفة غير المباشرة / فترة', 'Indirect Cost / Period')}</label><input id="pcInd" type="number" step="any" min="0" placeholder="0"></div>
        <div class="field"><label>${tr('مدة مستهدفة (اختياري)', 'Target Duration (opt)')}</label><input id="pcTgt" type="number" step="any" min="0" placeholder=""></div>
        <button type="button" id="pcResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>ID</th><th>${tr('السابقة', 'Preds')}</th><th>NT</th><th>CT</th><th>NC</th><th>CC</th>
      </tr></thead><tbody>
        ${Array.from({ length: st.cN }, (_, i) => `<tr>
          <td><input id="pc_id_${i}" type="text" placeholder="${String.fromCharCode(65 + (i % 26))}" style="min-width:48px"></td>
          <td><input id="pc_pr_${i}" type="text" placeholder="" style="min-width:68px"></td>
          <td><input id="pc_nt_${i}" type="number" step="any" min="0" placeholder="0" style="min-width:54px"></td>
          <td><input id="pc_ct_${i}" type="number" step="any" min="0" placeholder="0" style="min-width:54px"></td>
          <td><input id="pc_nc_${i}" type="number" step="any" min="0" placeholder="0" style="min-width:62px"></td>
          <td><input id="pc_cc_${i}" type="number" step="any" min="0" placeholder="0" style="min-width:62px"></td>
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('pcResize').addEventListener('click', () => {
      st.cN = Math.min(15, Math.max(2, parseInt(el('pcN').value, 10) || 5));
      renderCrashing(root);
    });
    bindToolbar(() => {
      const acts = [];
      const seen = new Set();
      for (let i = 0; i < st.cN; i++) {
        const id = (el(`pc_id_${i}`).value || '').trim().toUpperCase();
        if (!id) throw new Error(tr(`أدخل رمز النشاط في الصف ${i + 1}.`, `Enter ID at row ${i + 1}.`));
        if (seen.has(id)) throw new Error(tr(`رمز نشاط مكرر: ${id}`, `Duplicate ID: ${id}`));
        seen.add(id);
        const preds = (el(`pc_pr_${i}`).value || '').replace(/،/g, ',').split(/[\s,;]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
        const nt = requireNonNeg(`pc_nt_${i}`, `${id} NT`);
        const ct = requireNonNeg(`pc_ct_${i}`, `${id} CT`);
        const nc = requireNonNeg(`pc_nc_${i}`, `${id} NC`);
        const cc = requireNonNeg(`pc_cc_${i}`, `${id} CC`);
        if (ct > nt) throw new Error(tr(`في النشاط ${id}: الزمن المضغوط CT لا يتجاوز NT.`, `Activity ${id}: CT cannot exceed NT.`));
        if (cc < nc) throw new Error(tr(`في النشاط ${id}: تكلفة الضغط CC يجب أن تكون ≥ NC.`, `Activity ${id}: CC must be ≥ NC.`));
        const maxCrash = nt - ct;
        const slope = maxCrash > 0 ? (cc - nc) / maxCrash : 0;
        acts.push({ id, preds, nt, ct, nc, cc, maxCrash, slope, dur: nt });
      }
      const indCost = el('pcInd').value.trim() === '' ? 0 : requireNonNeg('pcInd', tr('التكلفة غير المباشرة', 'Indirect Cost'));
      const normalCPM = runCPM(acts);
      const minCPM = runCPM(acts.map((a) => ({ ...a, dur: a.ct })));
      const dMax = normalCPM.projDur, dMin = minCPM.projDur;
      const baseNC = acts.reduce((s, a) => s + a.nc, 0);

      // Helper: exact minimum additional crash cost for target duration D via Two-Phase Simplex
      function solveCrashLP(targetD) {
        const m = acts.length;
        // Variables: [0..m-1] = start times s_i, [m..2m-1] = crash y_i
        const nVars = 2 * m;
        const idToIdx = {}; acts.forEach((a, i) => { idToIdx[a.id] = i; });
        const cons = [];
        // Crash upper bounds y_i <= maxCrash_i
        acts.forEach((a, i) => {
          const row = new Array(nVars).fill(0); row[m + i] = 1;
          cons.push({ a: row, op: '<=', b: a.maxCrash });
        });
        // Precedence: s_i - s_p + y_p >= NT_p
        acts.forEach((a, i) => {
          a.preds.forEach((pid) => {
            const p = idToIdx[pid];
            const row = new Array(nVars).fill(0); row[i] = 1; row[p] = -1; row[m + p] = 1;
            cons.push({ a: row, op: '>=', b: acts[p].nt });
          });
        });
        // Completion: s_i - y_i <= targetD - NT_i  <=>  s_i - y_i <= targetD - NT_i
        acts.forEach((a, i) => {
          const row = new Array(nVars).fill(0); row[i] = 1; row[m + i] = -1;
          cons.push({ a: row, op: '<=', b: targetD - a.nt });
        });
        const obj = new Array(nVars).fill(0);
        acts.forEach((a, i) => { obj[m + i] = a.slope; });
        const res = M.solveLP({ sense: 'min', c: obj, constraints: cons });
        if (res.status !== 'optimal') return null;
        return { addCost: res.z, y: acts.map((_, i) => Math.max(0, res.x[m + i])) };
      }

      const tgtRaw = num(el('pcTgt'));
      const dSteps = [];
      for (let d = dMax; d > dMin + 1e-6; d -= 1) dSteps.push(d);
      dSteps.push(dMin);
      if (!Number.isNaN(tgtRaw)) {
        if (tgtRaw < dMin - 1e-6) throw new Error(tr(`المدة المستهدفة (${fmt(tgtRaw, 2)}) أقل من الحد الأدنى الممكن (${fmt(dMin, 2)}).`, `Target duration (${fmt(tgtRaw, 2)}) is below minimum crash duration (${fmt(dMin, 2)}).`));
        if (!dSteps.some((d) => Math.abs(d - tgtRaw) < 1e-6) && tgtRaw <= dMax) {
          dSteps.push(tgtRaw);
          dSteps.sort((a, b) => b - a);
        }
      }

      const schedule = [];
      dSteps.forEach((d) => {
        const lp = solveCrashLP(d);
        if (!lp) return;
        const direct = baseNC + lp.addCost;
        const indirect = indCost * d;
        schedule.push({ d, addCost: lp.addCost, direct, indirect, total: direct + indirect, y: lp.y });
      });
      if (!schedule.length) throw new Error(tr('تعذر حل نموذج الضغط.', 'Could not solve crashing schedule.'));
      const best = schedule.reduce((a, b) => (b.total < a.total ? b : a));
      const pickRow = (!Number.isNaN(tgtRaw) && schedule.find((r) => Math.abs(r.d - tgtRaw) < 1e-5)) || best;

      const slopeTbl = tableHtml(
        [tr('النشاط', 'ID'), 'NT', 'CT', tr('أقصى ضغط', 'Max Crash'), tr('تكلفة الوحدة', 'Slope $/t'), tr(`المضغوط عند D=${fmt(pickRow.d, 2)}`, `Crash @ D=${fmt(pickRow.d, 2)}`)],
        acts.map((a, i) => ({
          cls: pickRow.y[i] > 1e-5 ? 'cell-highlight' : '',
          cells: [`<strong>${esc(a.id)}</strong>`, { v: fmt(a.nt, 2), cls: 'mono-ltr' }, { v: fmt(a.ct, 2), cls: 'mono-ltr' }, { v: fmt(a.maxCrash, 2), cls: 'mono-ltr' }, { v: fmt(a.slope, 2), cls: 'mono-ltr' }, { v: fmt(pickRow.y[i], 3), cls: 'mono-ltr' }]
        }))
      );
      const schedTbl = tableHtml(
        [tr('المدة D', 'Duration'), tr('تكلفة الضغط الإضافية', 'Crash Cost+'), tr('المباشرة', 'Direct'), tr('غير المباشرة', 'Indirect'), tr('الإجمالي', 'Total Cost')],
        schedule.map((r) => ({
          cls: r === best ? 'cell-highlight' : '',
          cells: [{ v: fmt(r.d, 2), cls: 'mono-ltr' }, { v: fmt(r.addCost, 2), cls: 'mono-ltr' }, { v: fmt(r.direct, 2), cls: 'mono-ltr' }, { v: fmt(r.indirect, 2), cls: 'mono-ltr' }, { v: `<strong>${fmt(r.total, 2)}</strong>`, cls: 'mono-ltr' }]
        }))
      );
      const chart = svgLineChart({
        series: [
          { name: tr('الإجمالي', 'Total'), color: '#10b981', dots: true, data: schedule.map((r) => [r.d, r.total]) },
          { name: tr('المباشرة', 'Direct'), color: '#38bdf8', data: schedule.map((r) => [r.d, r.direct]) },
          { name: tr('غير المباشرة', 'Indirect'), color: '#f59e0b', dash: '4 3', data: schedule.map((r) => [r.d, r.indirect]) }
        ],
        xLabel: tr('مدة المشروع', 'Project Duration'), yLabel: tr('التكلفة', 'Cost'), title: tr('منحنى المقايضة بين الزمن والتكلفة', 'Time-Cost Crashing Curve')
      });

      showResult(kpiHtml([
        { label: tr('المدة العادية', 'Normal Duration'), value: fmt(dMax, 2) },
        { label: tr('أقل مدة ممكنة', 'Min Crash Duration'), value: fmt(dMin, 2) },
        { label: tr('أمثل مدة (أقل تكلفة)', 'Optimal Duration'), value: fmt(best.d, 2) },
        { label: tr('أقل تكلفة كلية', 'Min Total Cost'), value: fmt(best.total, 2) },
        { label: tr('تكلفة الضغط عند الهدف', 'Crash Cost @ Pick'), value: fmt(pickRow.addCost, 2) }
      ]) + `<h3>${tr('خطة ضغط الأنشطة', 'Activity Crash Plan')}</h3>` + slopeTbl + `<h3>${tr('جدول الضغط التدريجي (حل خطي دقيق)', 'Time-Cost Schedule (Exact LP)')}</h3>` + schedTbl + chart);
    }, () => {
      st.cN = 5; renderCrashing(root);
      el('pcInd').value = 50; el('pcTgt').value = '';
      [['A', '', 4, 2, 100, 200], ['B', '', 6, 4, 150, 250], ['C', 'A', 5, 3, 200, 320], ['D', 'B', 3, 2, 100, 140], ['E', 'C,D', 2, 1, 80, 160]].forEach((r, i) => {
        el(`pc_id_${i}`).value = r[0]; el(`pc_pr_${i}`).value = r[1];
        el(`pc_nt_${i}`).value = r[2]; el(`pc_ct_${i}`).value = r[3];
        el(`pc_nc_${i}`).value = r[4]; el(`pc_cc_${i}`).value = r[5];
      });
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  registerExtension('pert', [
    { id: 'pert_prob', ar: 'PERT الاحتمالي (a,m,b)', en: 'PERT (a,m,b)', render: renderPERTProb },
    { id: 'crashing', ar: 'ضغط الزمن والتكلفة', en: 'Crashing', render: renderCrashing }
  ]);
})();
