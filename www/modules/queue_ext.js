/* OptiSolve Module: Waiting Lines Extensions (M/D/1, M/G/1, M/Ek/1, Finite System, Finite Population) */
(() => {
  'use strict';
  const U = window.OptiModules.ui;
  const M = window.OptiModules.math;
  const { tr, el, esc, fmt, fmtFixed, requirePos, requireNonNeg, requireInt,
          kpiHtml, showResult, toolbarHtml, bindToolbar, clearInputsIn,
          tableHtml, registerExtension, svgBarChart } = U;

  function renderMetricsAndStates(kpis, probs = null, title = '') {
    let extra = '';
    if (probs && probs.length) {
      const tbl = tableHtml(
        ['n', 'P(n)', tr('التراكمي', 'Cumulative')],
        probs.map((p, n) => {
          const cum = probs.slice(0, n + 1).reduce((a, b) => a + b, 0);
          return [n, { v: fmtFixed(p, 5), cls: 'mono-ltr' }, { v: fmtFixed(cum, 5), cls: 'mono-ltr' }];
        })
      );
      const chart = svgBarChart({
        labels: probs.map((_, i) => String(i)),
        values: probs,
        title: title || tr('توزيع احتمالات عدد العملاء بالنظام P(n)', 'State Probability Distribution P(n)'),
        yLabel: 'P(n)'
      });
      extra = chart + tbl;
    }
    showResult(kpiHtml(kpis) + extra);
  }

  function makeBasicSingle(idPrefix, mode) {
    return (root) => {
      root.innerHTML = `<div class="panel">
        <div class="form-grid">
          <div class="field"><label>${tr('معدل الوصول (λ)', 'Arrival Rate (λ)')}</label><input id="${idPrefix}Lam" type="number" step="any" min="0" placeholder="0"></div>
          <div class="field"><label>${tr('معدل الخدمة (μ)', 'Service Rate (μ)')}</label><input id="${idPrefix}Mu" type="number" step="any" min="0" placeholder="0"></div>
          ${mode === 'mg1' ? `<div class="field"><label>${tr('الانحراف المعياري لزمن الخدمة (σ)', 'Service Time Std Dev (σ)')}</label><input id="${idPrefix}SD" type="number" step="any" min="0" placeholder="0"></div>` : ''}
          ${mode === 'mek1' ? `<div class="field"><label>${tr('معامل إيرلانغ (k ≥ 1 صحيح)', 'Erlang Shape (k ≥ 1)')}</label><input id="${idPrefix}K" type="number" step="1" min="1" max="200" placeholder="2"></div>` : ''}
        </div>
        ${toolbarHtml()}
      </div><div id="modelResult"></div>`;

      bindToolbar(() => {
        const lam = requirePos(`${idPrefix}Lam`, 'λ');
        const mu = requirePos(`${idPrefix}Mu`, 'μ');
        const rho = lam / mu;
        if (rho >= 1) throw new Error(tr('النظام غير مستقر لأن λ ≥ μ.', 'Unstable queue: λ must be less than μ.'));
        let Lq;
        if (mode === 'md1') {
          Lq = (rho * rho) / (2 * (1 - rho));
        } else if (mode === 'mg1') {
          const sd = requireNonNeg(`${idPrefix}SD`, 'σ');
          Lq = (lam * lam * sd * sd + rho * rho) / (2 * (1 - rho));
        } else {
          const k = requireInt(`${idPrefix}K`, 'k', 1, 200);
          Lq = ((1 + k) / (2 * k)) * (lam * lam) / (mu * (mu - lam));
        }
        const Ls = Lq + rho;
        const Wq = Lq / lam;
        const Ws = Wq + 1 / mu;
        const P0 = 1 - rho;
        renderMetricsAndStates([
          { label: tr('معدل الإشغال ρ', 'Utilization ρ'), value: `${fmt(rho * 100, 2)}%` },
          { label: 'P0', value: fmtFixed(P0, 4) },
          { label: 'Lq', value: fmtFixed(Lq, 4) },
          { label: 'Ls', value: fmtFixed(Ls, 4) },
          { label: 'Wq', value: fmtFixed(Wq, 4) },
          { label: 'Ws', value: fmtFixed(Ws, 4) }
        ]);
      }, () => {
        el(`${idPrefix}Lam`).value = 2; el(`${idPrefix}Mu`).value = 3;
        if (mode === 'mg1') el(`${idPrefix}SD`).value = 0.25;
        if (mode === 'mek1') el(`${idPrefix}K`).value = 3;
      }, () => clearInputsIn(root.querySelector('.panel')));
    };
  }

  // --- Finite System: M/M/1/K and M/M/s/K ---
  function makeFiniteSys(idPrefix, multi) {
    return (root) => {
      root.innerHTML = `<div class="panel">
        <div class="form-grid">
          <div class="field"><label>${tr('معدل الوصول (λ)', 'Arrival Rate (λ)')}</label><input id="${idPrefix}Lam" type="number" step="any" min="0" placeholder="0"></div>
          <div class="field"><label>${tr('معدل الخدمة للخادم (μ)', 'Service Rate / Server (μ)')}</label><input id="${idPrefix}Mu" type="number" step="any" min="0" placeholder="0"></div>
          ${multi ? `<div class="field"><label>${tr('عدد الخوادم (s)', 'Servers (s)')}</label><input id="${idPrefix}S" type="number" step="1" min="1" max="50" placeholder="2"></div>` : ''}
          <div class="field"><label>${tr('سعة النظام الكلية (K)', 'System Capacity (K)')}</label><input id="${idPrefix}K" type="number" step="1" min="1" max="100" placeholder="3"></div>
        </div>
        ${toolbarHtml()}
      </div><div id="modelResult"></div>`;

      bindToolbar(() => {
        const lam = requirePos(`${idPrefix}Lam`, 'λ');
        const mu = requirePos(`${idPrefix}Mu`, 'μ');
        const s = multi ? requireInt(`${idPrefix}S`, 's', 1, 50) : 1;
        const K = requireInt(`${idPrefix}K`, 'K', s, 100);
        const a = lam / mu;
        const weights = [1];
        for (let n = 1; n <= K; n++) {
          const serv = Math.min(n, s) * mu;
          weights.push(weights[n - 1] * (lam / serv));
        }
        const sumW = weights.reduce((acc, v) => acc + v, 0);
        const probs = weights.map((w) => w / sumW);
        const P0 = probs[0], PK = probs[K];
        const lamEff = lam * (1 - PK);
        const lamLost = lam * PK;
        const Ls = probs.reduce((acc, p, n) => acc + n * p, 0);
        const Lq = probs.reduce((acc, p, n) => acc + Math.max(0, n - s) * p, 0);
        const Ws = lamEff > 0 ? Ls / lamEff : 0;
        const Wq = lamEff > 0 ? Lq / lamEff : 0;
        const rhoEff = lamEff / (s * mu);

        renderMetricsAndStates([
          { label: 'P0', value: fmtFixed(P0, 4) },
          { label: `P(${K}) ${tr('مرفوض', 'Full')}`, value: fmtFixed(PK, 4) },
          { label: 'λ_eff', value: fmtFixed(lamEff, 4) },
          { label: tr('المعدل المفقود', 'Lost Rate'), value: fmtFixed(lamLost, 4) },
          { label: 'Lq', value: fmtFixed(Lq, 4) },
          { label: 'Ls', value: fmtFixed(Ls, 4) },
          { label: 'Wq', value: fmtFixed(Wq, 4) },
          { label: 'Ws', value: fmtFixed(Ws, 4) },
          { label: tr('الإشغال الفعلي', 'Eff. Util.'), value: `${fmt(rhoEff * 100, 2)}%` }
        ], probs);
      }, () => {
        el(`${idPrefix}Lam`).value = 2; el(`${idPrefix}Mu`).value = 3;
        if (multi) { el(`${idPrefix}S`).value = 2; el(`${idPrefix}K`).value = 5; }
        else el(`${idPrefix}K`).value = 3;
      }, () => clearInputsIn(root.querySelector('.panel')));
    };
  }

  // --- Finite Population: M/M/1/N/N and M/M/s/N/N ---
  function makeFinitePop(idPrefix, multi) {
    return (root) => {
      root.innerHTML = `<div class="panel">
        <div class="form-grid">
          <div class="field"><label>${tr('معدل وصول العميل الواحد (λ)', 'Arrival Rate / Customer (λ)')}</label><input id="${idPrefix}Lam" type="number" step="any" min="0" placeholder="0"></div>
          <div class="field"><label>${tr('معدل الخدمة للخادم (μ)', 'Service Rate / Server (μ)')}</label><input id="${idPrefix}Mu" type="number" step="any" min="0" placeholder="0"></div>
          ${multi ? `<div class="field"><label>${tr('عدد الخوادم (s)', 'Servers (s)')}</label><input id="${idPrefix}S" type="number" step="1" min="1" max="50" placeholder="2"></div>` : ''}
          <div class="field"><label>${tr('حجم المجتمع الكلي (N)', 'Population Size (N)')}</label><input id="${idPrefix}N" type="number" step="1" min="1" max="100" placeholder="5"></div>
        </div>
        ${toolbarHtml()}
      </div><div id="modelResult"></div>`;

      bindToolbar(() => {
        const lam = requirePos(`${idPrefix}Lam`, 'λ');
        const mu = requirePos(`${idPrefix}Mu`, 'μ');
        const s = multi ? requireInt(`${idPrefix}S`, 's', 1, 50) : 1;
        const N = requireInt(`${idPrefix}N`, 'N', s, 100);
        // Birth-death recurrence: avoids factorial overflow for large N
        const weights = [1];
        for (let n = 1; n <= N; n++) {
          const birth = (N - (n - 1)) * lam;
          const death = Math.min(n, s) * mu;
          weights.push(weights[n - 1] * (birth / death));
        }
        const sumW = weights.reduce((acc, v) => acc + v, 0);
        const probs = weights.map((w) => w / sumW);
        const P0 = probs[0];
        const Ls = probs.reduce((acc, p, n) => acc + n * p, 0);
        const Lq = probs.reduce((acc, p, n) => acc + Math.max(0, n - s) * p, 0);
        const lamEff = lam * (N - Ls);
        const Ws = lamEff > 0 ? Ls / lamEff : 0;
        const Wq = lamEff > 0 ? Lq / lamEff : 0;
        const avgBusy = probs.reduce((acc, p, n) => acc + Math.min(n, s) * p, 0);
        const rho = avgBusy / s;

        renderMetricsAndStates([
          { label: 'P0', value: fmtFixed(P0, 4) },
          { label: 'λ_eff', value: fmtFixed(lamEff, 4) },
          { label: 'Lq', value: fmtFixed(Lq, 4) },
          { label: 'Ls', value: fmtFixed(Ls, 4) },
          { label: 'Wq', value: fmtFixed(Wq, 4) },
          { label: 'Ws', value: fmtFixed(Ws, 4) },
          { label: tr('متوسط الخوادم المشغولة', 'Avg Busy Servers'), value: fmtFixed(avgBusy, 4) },
          { label: tr('معدل الإشغال', 'Utilization'), value: `${fmt(rho * 100, 2)}%` }
        ], probs);
      }, () => {
        el(`${idPrefix}Lam`).value = 0.25; el(`${idPrefix}Mu`).value = 1;
        if (multi) { el(`${idPrefix}S`).value = 2; el(`${idPrefix}N`).value = 6; }
        else el(`${idPrefix}N`).value = 5;
      }, () => clearInputsIn(root.querySelector('.panel')));
    };
  }

  registerExtension('queue', [
    { id: 'md1', ar: 'M/D/1', en: 'M/D/1', render: makeBasicSingle('qmd', 'md1') },
    { id: 'mg1', ar: 'M/G/1', en: 'M/G/1', render: makeBasicSingle('qmg', 'mg1') },
    { id: 'mek1', ar: 'M/Ek/1', en: 'M/Ek/1', render: makeBasicSingle('qek', 'mek1') },
    { id: 'mm1k', ar: 'M/M/1/K', en: 'Finite Sys (1)', render: makeFiniteSys('qfk1', false) },
    { id: 'mmsk', ar: 'M/M/s/K', en: 'Finite Sys (s)', render: makeFiniteSys('qfks', true) },
    { id: 'mm1fp', ar: 'M/M/1/N/N', en: 'Finite Pop (1)', render: makeFinitePop('qfp1', false) },
    { id: 'mmsfp', ar: 'M/M/s/N/N', en: 'Finite Pop (s)', render: makeFinitePop('qfps', true) }
  ]);
})();
