/* OptiSolve Module: Forecasting Extensions (WMA, Holt Trend, Seasonal Index, Multiple Regression, Polynomial) */
(() => {
  'use strict';
  const U = window.OptiModules.ui;
  const M = window.OptiModules.math;
  const { tr, el, esc, fmt, fmtFixed, num, parseList, requireNum, requireNonNeg, requirePos, requireInt,
          kpiHtml, showResult, toolbarHtml, bindToolbar, clearInputsIn,
          tableHtml, registerExtension, svgLineChart, svgBarChart } = U;

  const st = { seasY: 3, seasS: 4, mlrN: 8, mlrK: 2, polyN: 6, polyDeg: 2 };

  function calcErrors(actual, pred) {
    const errs = [];
    for (let i = 0; i < actual.length; i++) {
      if (pred[i] === null || !Number.isFinite(pred[i])) continue;
      const e = actual[i] - pred[i];
      errs.push({ e, ae: Math.abs(e), se: e * e, ape: Math.abs(actual[i]) > 1e-12 ? Math.abs(e / actual[i]) * 100 : null });
    }
    if (!errs.length) return { mad: NaN, mse: NaN, rmse: NaN, mape: NaN, bias: NaN, n: 0 };
    const n = errs.length;
    const mad = errs.reduce((s, x) => s + x.ae, 0) / n;
    const mse = errs.reduce((s, x) => s + x.se, 0) / n;
    const bias = errs.reduce((s, x) => s + x.e, 0) / n;
    const apes = errs.filter((x) => x.ape !== null);
    const mape = apes.length ? apes.reduce((s, x) => s + x.ape, 0) / apes.length : NaN;
    return { mad, mse, rmse: Math.sqrt(mse), mape, bias, n };
  }

  // --- 1. Weighted Moving Average (WMA) ---
  function renderWMA(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field wide"><label>${tr('البيانات التاريخية (مفصولة بفاصلة)', 'Historical Data (comma-separated)')}</label>
          <textarea id="fwmaData" rows="3" placeholder="10, 12, 13, 16, 19, 23, 26, 30"></textarea></div>
        <div class="field wide"><label>${tr('الأوزان (من الأقدم للأحدث)', 'Weights (oldest → newest)')}</label>
          <input id="fwmaWeights" type="text" placeholder="1, 2, 3"></div>
        <div class="field"><label>${tr('تطبيع الأوزان تلقائياً؟', 'Auto-normalize weights?')}</label>
          <select id="fwmaNorm"><option value="yes">${tr('نعم (قسمة على المجموع)', 'Yes (divide by sum)')}</option><option value="no">${tr('لا (يجب أن تساوي 1)', 'No (must sum to 1)')}</option></select></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const y = parseList(el('fwmaData').value);
      const wRaw = parseList(el('fwmaWeights').value);
      if (!y || y.length < 2) throw new Error(tr('أدخل قيمتين تاريخيتين على الأقل.', 'Enter at least 2 historical values.'));
      if (!wRaw || wRaw.length < 1) throw new Error(tr('أدخل وزناً واحداً على الأقل.', 'Enter at least 1 weight.'));
      if (wRaw.some((v) => v < 0)) throw new Error(tr('الأوزان لا يمكن أن تكون سالبة.', 'Weights cannot be negative.'));
      const wSum = wRaw.reduce((a, b) => a + b, 0);
      if (wSum <= 0) throw new Error(tr('مجموع الأوزان يجب أن يكون موجباً.', 'Sum of weights must be positive.'));
      const norm = el('fwmaNorm').value === 'yes';
      if (!norm && Math.abs(wSum - 1) > 0.02) throw new Error(tr('مجموع الأوزان يجب أن يساوي 1 (أو فعّل التطبيع التلقائي).', 'Weights must sum to 1 (or enable auto-normalize).'));
      const w = norm ? wRaw.map((v) => v / wSum) : wRaw.slice();
      const k = w.length;
      if (y.length < k) throw new Error(tr('عدد القيم التاريخية أقل من عدد الأوزان.', 'Data length must be ≥ number of weights.'));

      const f = new Array(y.length).fill(null);
      for (let t = k; t < y.length; t++) {
        let s = 0;
        for (let j = 0; j < k; j++) s += w[j] * y[t - k + j];
        f[t] = s;
      }
      let nextF = 0;
      for (let j = 0; j < k; j++) nextF += w[j] * y[y.length - k + j];
      const err = calcErrors(y, f);

      const rows = y.map((val, i) => [
        i + 1,
        { v: fmt(val, 2), cls: 'mono-ltr' },
        { v: f[i] !== null ? fmt(f[i], 3) : '—', cls: 'mono-ltr' },
        { v: f[i] !== null ? fmt(val - f[i], 3) : '—', cls: 'mono-ltr' }
      ]);
      rows.push({
        cls: 'cell-highlight',
        cells: [`<strong>${y.length + 1} (${tr('التالي', 'Next')})</strong>`, '—', { v: `<strong>${fmt(nextF, 3)}</strong>`, cls: 'mono-ltr' }, '—']
      });
      const chart = svgLineChart({
        series: [
          { name: tr('الفعلي', 'Actual'), color: '#38bdf8', dots: true, data: y.map((v, i) => [i + 1, v]) },
          { name: tr('التنبؤ WMA', 'WMA Forecast'), color: '#10b981', dots: true, data: [...f.map((v, i) => (v !== null ? [i + 1, v] : null)).filter(Boolean), [y.length + 1, nextF]] }
        ],
        xLabel: tr('الفترة', 'Period'), yLabel: tr('القيمة', 'Value'), title: tr('المتوسط المتحرك المرجح', 'Weighted Moving Average')
      });
      showResult(kpiHtml([
        { label: tr(`تنبؤ الفترة ${y.length + 1}`, `Forecast t=${y.length + 1}`), value: fmt(nextF, 3) },
        { label: 'MAD', value: fmt(err.mad, 3) },
        { label: 'MSE', value: fmt(err.mse, 3) },
        { label: 'RMSE', value: fmt(err.rmse, 3) },
        { label: 'MAPE', value: Number.isFinite(err.mape) ? `${fmt(err.mape, 2)}%` : '—' },
        { label: 'Bias', value: fmt(err.bias, 3) }
      ]) + `<div class="alert alert-info mono-ltr">${tr('الأوزان المعتمدة:', 'Normalized Weights:')} [${w.map((v) => fmtFixed(v, 4)).join(', ')}]</div>` +
        tableHtml([tr('الفترة', 't'), tr('الفعلي', 'Actual'), tr('التنبؤ', 'Forecast'), tr('الخطأ', 'Error')], rows) + chart);
    }, () => {
      el('fwmaData').value = '10, 12, 13, 16, 19, 23, 26, 30';
      el('fwmaWeights').value = '1, 2, 3';
      el('fwmaNorm').value = 'yes';
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // --- 2. Exponential Smoothing with Trend (Holt) ---
  function renderHolt(root) {
    root.innerHTML = `<div class="panel">
      <div class="form-grid">
        <div class="field wide"><label>${tr('البيانات التاريخية', 'Historical Data')}</label>
          <textarea id="fholtData" rows="3" placeholder="12, 17, 20, 19, 24, 21, 31, 28, 36"></textarea></div>
        <div class="field"><label>α (0..1)</label><input id="fholtA" type="number" step="any" min="0" max="1" placeholder="0.2"></div>
        <div class="field"><label>β (0..1)</label><input id="fholtB" type="number" step="any" min="0" max="1" placeholder="0.4"></div>
        <div class="field"><label>${tr('المستوى الأولي F1 (اختياري)', 'Initial Level F1 (opt)')}</label><input id="fholtF1" type="number" step="any" placeholder=""></div>
        <div class="field"><label>${tr('الاتجاه الأولي T1 (اختياري)', 'Initial Trend T1 (opt)')}</label><input id="fholtT1" type="number" step="any" placeholder=""></div>
        <div class="field"><label>${tr('عدد الفترات المستقبلية (h)', 'Forecast Horizon (h)')}</label><input id="fholtH" type="number" step="1" min="1" max="24" placeholder="3"></div>
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    bindToolbar(() => {
      const y = parseList(el('fholtData').value);
      if (!y || y.length < 3) throw new Error(tr('أدخل 3 قيم تاريخية على الأقل.', 'Enter at least 3 data points.'));
      const alpha = requireNum('fholtA', 'α');
      const beta = requireNum('fholtB', 'β');
      if (alpha <= 0 || alpha > 1 || beta < 0 || beta > 1) throw new Error(tr('α يجب أن تكون في (0,1] و β في [0,1].', 'α must be in (0,1] and β in [0,1].'));
      const h = requireInt('fholtH', 'h', 1, 24);
      const f1Raw = num(el('fholtF1')), t1Raw = num(el('fholtT1'));
      const F = [Number.isNaN(f1Raw) ? y[0] : f1Raw];
      const T = [Number.isNaN(t1Raw) ? (y[1] - y[0]) : t1Raw];
      const FIT = [null];
      for (let t = 1; t < y.length; t++) {
        const fit = F[t - 1] + T[t - 1];
        FIT.push(fit);
        const fNew = alpha * y[t] + (1 - alpha) * fit;
        const tNew = beta * (fNew - F[t - 1]) + (1 - beta) * T[t - 1];
        F.push(fNew);
        T.push(tNew);
      }
      const err = calcErrors(y, FIT);
      const lastF = F[y.length - 1], lastT = T[y.length - 1];
      const fut = Array.from({ length: h }, (_, k) => ({ t: y.length + k + 1, val: lastF + (k + 1) * lastT }));

      const rows = y.map((val, i) => [
        i + 1,
        { v: fmt(val, 2), cls: 'mono-ltr' },
        { v: fmt(F[i], 3), cls: 'mono-ltr' },
        { v: fmt(T[i], 3), cls: 'mono-ltr' },
        { v: FIT[i] !== null ? fmt(FIT[i], 3) : '—', cls: 'mono-ltr' },
        { v: FIT[i] !== null ? fmt(val - FIT[i], 3) : '—', cls: 'mono-ltr' }
      ]);
      fut.forEach((fp) => rows.push({
        cls: 'cell-highlight',
        cells: [`<strong>${fp.t} (${tr('تنبؤ', 'Fcst')})</strong>`, '—', '—', '—', { v: `<strong>${fmt(fp.val, 3)}</strong>`, cls: 'mono-ltr' }, '—']
      }));

      const chart = svgLineChart({
        series: [
          { name: tr('الفعلي', 'Actual'), color: '#38bdf8', dots: true, data: y.map((v, i) => [i + 1, v]) },
          { name: 'FIT (Holt)', color: '#10b981', dots: true, data: [...FIT.map((v, i) => (v !== null ? [i + 1, v] : null)).filter(Boolean), ...fut.map((fp) => [fp.t, fp.val])] }
        ],
        xLabel: tr('الفترة', 'Period'), yLabel: tr('القيمة', 'Value'), title: tr('التمهيد الأسي مع الاتجاه (هولت)', 'Holt Double Exponential Smoothing')
      });
      showResult(kpiHtml([
        { label: tr(`تنبؤ t=${y.length + 1}`, `Forecast t=${y.length + 1}`), value: fmt(fut[0].val, 3) },
        { label: tr('آخر مستوى L_n', 'Final Level'), value: fmt(lastF, 3) },
        { label: tr('آخر اتجاه T_n', 'Final Trend'), value: fmt(lastT, 3) },
        { label: 'MAD', value: fmt(err.mad, 3) },
        { label: 'MSE', value: fmt(err.mse, 3) },
        { label: 'RMSE', value: fmt(err.rmse, 3) },
        { label: 'MAPE', value: Number.isFinite(err.mape) ? `${fmt(err.mape, 2)}%` : '—' }
      ]) + tableHtml(['t', tr('الفعلي', 'Actual'), tr('المستوى L', 'Level L'), tr('الاتجاه T', 'Trend T'), 'FIT', tr('الخطأ', 'Error')], rows) + chart);
    }, () => {
      el('fholtData').value = '12, 17, 20, 19, 24, 21, 31, 28, 36';
      el('fholtA').value = 0.2; el('fholtB').value = 0.4; el('fholtF1').value = 11; el('fholtT1').value = 2; el('fholtH').value = 3;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // --- 3. Multiplicative Seasonal Index ---
  function renderSeasonal(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد السنوات', 'Years')}</label><input id="fseasY" type="number" min="2" max="10" value="${st.seasY}"></div>
        <div class="field"><label>${tr('عدد الفصول بالسنة', 'Seasons / Year')}</label><input id="fseasS" type="number" min="2" max="12" value="${st.seasS}"></div>
        <button type="button" id="fseasResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('الموسم / الفصل', 'Season')}</th>
        ${Array.from({ length: st.seasY }, (_, y) => `<th>${tr('سنة', 'Year')} ${y + 1}</th>`).join('')}
      </tr></thead><tbody>
        ${Array.from({ length: st.seasS }, (_, s) => `<tr>
          <td><strong>S${s + 1}</strong></td>
          ${Array.from({ length: st.seasY }, (_, y) => `<td><input id="fseas_${y}_${s}" type="number" step="any" min="0" placeholder="0"></td>`).join('')}
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('fseasResize').addEventListener('click', () => {
      st.seasY = Math.min(10, Math.max(2, parseInt(el('fseasY').value, 10) || 3));
      st.seasS = Math.min(12, Math.max(2, parseInt(el('fseasS').value, 10) || 4));
      renderSeasonal(root);
    });
    bindToolbar(() => {
      const Y = st.seasY, S = st.seasS;
      const mat = []; // [y][s]
      const flat = [];
      for (let y = 0; y < Y; y++) {
        const row = [];
        for (let s = 0; s < S; s++) {
          const v = requirePos(`fseas_${y}_${s}`, `Y${y + 1} S${s + 1}`);
          row.push(v); flat.push(v);
        }
        mat.push(row);
      }
      const grandMean = flat.reduce((a, b) => a + b, 0) / flat.length;
      const sMeans = [], SI = [];
      for (let s = 0; s < S; s++) {
        let sm = 0;
        for (let y = 0; y < Y; y++) sm += mat[y][s];
        const m = sm / Y;
        sMeans.push(m);
        SI.push(m / grandMean);
      }
      // Deseasonalized series & OLS trend
      const n = flat.length;
      const des = [];
      let sumT = 0, sumD = 0, sumTT = 0, sumTD = 0;
      for (let t = 0; t < n; t++) {
        const sIdx = t % S;
        const dVal = flat[t] / SI[sIdx];
        des.push(dVal);
        const ti = t + 1;
        sumT += ti; sumD += dVal; sumTT += ti * ti; sumTD += ti * dVal;
      }
      const b1 = (n * sumTD - sumT * sumD) / (n * sumTT - sumT * sumT);
      const b0 = (sumD - b1 * sumT) / n;

      // In-sample fitted & next year forecast
      const fit = [];
      for (let t = 0; t < n; t++) fit.push((b0 + b1 * (t + 1)) * SI[t % S]);
      const err = calcErrors(flat, fit);
      const nextYear = [];
      for (let s = 0; s < S; s++) {
        const t = n + s + 1;
        const trv = b0 + b1 * t;
        nextYear.push({ s: s + 1, t, trend: trv, si: SI[s], fcst: trv * SI[s] });
      }

      const siTbl = `<h3>${tr('مؤشرات الموسمية (Multiplicative SI)', 'Seasonal Indices (SI)')}</h3>` +
        tableHtml([tr('الموسم', 'Season'), tr('متوسط الموسم', 'Season Mean'), tr('مؤشر الموسمية (SI)', 'Seasonal Index')],
          SI.map((idxVal, s) => [`<strong>S${s + 1}</strong>`, { v: fmt(sMeans[s], 2), cls: 'mono-ltr' }, { v: fmtFixed(idxVal, 4), cls: 'mono-ltr cell-highlight' }]));

      const fcTbl = `<h3>${tr(`تنبؤ السنة القادمة (سنة ${Y + 1})`, `Next Year Forecast (Year ${Y + 1})`)}</h3>` +
        tableHtml([tr('الموسم', 'Season'), 't', tr('قيمة الاتجاه', 'Trend Value'), 'SI', tr('التنبؤ النهائي', 'Forecast')],
          nextYear.map((r) => [`<strong>S${r.s}</strong>`, r.t, { v: fmt(r.trend, 2), cls: 'mono-ltr' }, { v: fmtFixed(r.si, 4), cls: 'mono-ltr' }, { v: `<strong>${fmt(r.fcst, 2)}</strong>`, cls: 'mono-ltr cell-highlight' }]));

      const chart = svgLineChart({
        series: [
          { name: tr('الفعلي', 'Actual'), color: '#38bdf8', dots: true, data: flat.map((v, i) => [i + 1, v]) },
          { name: tr('التنبؤ الموسمي', 'Seasonal Fit'), color: '#10b981', dots: true, data: [...fit.map((v, i) => [i + 1, v]), ...nextYear.map((r) => [r.t, r.fcst])] },
          { name: tr('الاتجاه المزاح موسمياً', 'Trend'), color: '#f59e0b', dash: '4 3', data: [[1, b0 + b1], [n + S, b0 + b1 * (n + S)]] }
        ],
        xLabel: 't', yLabel: tr('الطلب / القيمة', 'Demand'), title: tr('التحليل الموسمي الضربي', 'Multiplicative Seasonal Decomposition')
      });

      showResult(kpiHtml([
        { label: tr('المتوسط العام', 'Grand Mean'), value: fmt(grandMean, 2) },
        { label: tr('معادلة الاتجاه', 'Trend Line'), value: `${fmt(b0, 2)} + ${fmt(b1, 2)}t` },
        { label: 'MAD', value: fmt(err.mad, 2) },
        { label: 'MAPE', value: Number.isFinite(err.mape) ? `${fmt(err.mape, 2)}%` : '—' }
      ]) + siTbl + fcTbl + chart);
    }, () => {
      st.seasY = 3; st.seasS = 4; renderSeasonal(root);
      const ex = [[80, 75, 80], [100, 85, 110], [105, 102, 115], [90, 88, 100]];
      for (let s = 0; s < 4; s++) for (let y = 0; y < 3; y++) el(`fseas_${y}_${s}`).value = ex[s][y];
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // --- 4. Multiple Linear Regression ---
  function renderMLR(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد المشاهدات (n)', 'Observations (n)')}</label><input id="fmlrN" type="number" min="4" max="30" value="${st.mlrN}"></div>
        <div class="field"><label>${tr('عدد المتغيرات المستقلة (k)', 'Predictors (k)')}</label><input id="fmlrK" type="number" min="2" max="5" value="${st.mlrK}"></div>
        <button type="button" id="fmlrResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      <div class="table-wrap"><table><thead><tr>
        <th>#</th><th>Y</th>
        ${Array.from({ length: st.mlrK }, (_, j) => `<th>X${j + 1}</th>`).join('')}
      </tr></thead><tbody>
        ${Array.from({ length: st.mlrN }, (_, i) => `<tr>
          <td>${i + 1}</td>
          <td><input id="fmlr_y_${i}" type="number" step="any" placeholder="0"></td>
          ${Array.from({ length: st.mlrK }, (_, j) => `<td><input id="fmlr_x_${i}_${j}" type="number" step="any" placeholder="0"></td>`).join('')}
        </tr>`).join('')}
      </tbody></table></div>
      <div class="form-grid" style="margin-top:10px">
        ${Array.from({ length: st.mlrK }, (_, j) => `<div class="field"><label>${tr('توقع عند', 'Predict at')} X${j + 1}</label><input id="fmlr_p_${j}" type="number" step="any" placeholder="${tr('اختياري', 'opt')}"></div>`).join('')}
      </div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('fmlrResize').addEventListener('click', () => {
      st.mlrK = Math.min(5, Math.max(2, parseInt(el('fmlrK').value, 10) || 2));
      st.mlrN = Math.min(30, Math.max(st.mlrK + 2, parseInt(el('fmlrN').value, 10) || 8));
      renderMLR(root);
    });
    bindToolbar(() => {
      const n = st.mlrN, k = st.mlrK, p = k + 1;
      if (n <= p) throw new Error(tr(`يجب أن يكون عدد المشاهدات (${n}) أكبر من عدد المعاملات (${p}).`, `Observations (${n}) must exceed parameters (${p}).`));
      const X = [], y = [];
      for (let i = 0; i < n; i++) {
        y.push(requireNum(`fmlr_y_${i}`, `Y${i + 1}`));
        const row = [1];
        for (let j = 0; j < k; j++) row.push(requireNum(`fmlr_x_${i}_${j}`, `X${i + 1},${j + 1}`));
        X.push(row);
      }
      // Compute X^T X and X^T y
      const XtX = Array.from({ length: p }, () => new Array(p).fill(0));
      const Xty = new Array(p).fill(0);
      for (let r = 0; r < p; r++) {
        for (let c = 0; c < p; c++) {
          let s = 0; for (let i = 0; i < n; i++) s += X[i][r] * X[i][c];
          XtX[r][c] = s;
        }
        let s = 0; for (let i = 0; i < n; i++) s += X[i][r] * y[i];
        Xty[r] = s;
      }
      const inv = M.invertMatrix(XtX);
      const b = M.solveLinearSystem(XtX, Xty);
      if (!b || !inv) throw new Error(tr('مصفوفة المتغيرات متلازمة (تعدد خطي تام Collinearity).', 'Singular matrix: exact multicollinearity detected.'));

      const yMean = y.reduce((a, c) => a + c, 0) / n;
      const yHat = X.map((row) => row.reduce((s, xj, j) => s + xj * b[j], 0));
      const residuals = y.map((yi, i) => yi - yHat[i]);
      const SSE = residuals.reduce((s, e) => s + e * e, 0);
      const SST = y.reduce((s, yi) => s + Math.pow(yi - yMean, 2), 0);
      const SSR = Math.max(0, SST - SSE);
      const dfReg = k, dfErr = n - p, dfTot = n - 1;
      const MSR = SSR / dfReg, MSE = SSE / dfErr, se = Math.sqrt(MSE);
      const r2 = SST > 0 ? SSR / SST : 1;
      const adjR2 = 1 - (1 - r2) * (n - 1) / (n - p);
      const Fstat = MSE > 0 ? MSR / MSE : Infinity;

      const eqStr = `Ŷ = ${fmt(b[0], 4)}` + b.slice(1).map((bj, j) => ` ${bj >= 0 ? '+' : '−'} ${fmt(Math.abs(bj), 4)}·X${j + 1}`).join('');
      const coefTbl = tableHtml(
        [tr('المعامل', 'Term'), tr('التقدير (b)', 'Coeff'), tr('الخطأ المعياري (SE)', 'Std Error'), 't-Stat'],
        b.map((bj, j) => {
          const sb = Math.sqrt(Math.max(0, MSE * inv[j][j]));
          const t = sb > 0 ? bj / sb : 0;
          return [j === 0 ? tr('القاطع (b0)', 'Intercept') : `X${j}`, { v: fmtFixed(bj, 4), cls: 'mono-ltr' }, { v: fmtFixed(sb, 4), cls: 'mono-ltr' }, { v: fmtFixed(t, 4), cls: 'mono-ltr' }];
        })
      );
      const anovaTbl = tableHtml(
        [tr('المصدر', 'Source'), 'df', 'SS', 'MS', 'F'],
        [
          [tr('الانحدار', 'Regression'), dfReg, { v: fmt(SSR, 3), cls: 'mono-ltr' }, { v: fmt(MSR, 3), cls: 'mono-ltr' }, { v: fmt(Fstat, 3), cls: 'mono-ltr' }],
          [tr('الخطأ', 'Residual'), dfErr, { v: fmt(SSE, 3), cls: 'mono-ltr' }, { v: fmt(MSE, 3), cls: 'mono-ltr' }, '—'],
          [tr('الإجمالي', 'Total'), dfTot, { v: fmt(SST, 3), cls: 'mono-ltr' }, '—', '—']
        ]
      );

      let predHtml = '';
      const px = [];
      let allPred = true;
      for (let j = 0; j < k; j++) {
        const v = num(el(`fmlr_p_${j}`));
        if (Number.isNaN(v)) allPred = false; else px.push(v);
      }
      if (allPred && px.length === k) {
        const yP = b[0] + px.reduce((s, xj, j) => s + xj * b[j + 1], 0);
        predHtml = `<div class="alert alert-info"><strong>${tr('القيمة المتوقعة Ŷ =', 'Predicted Ŷ =')} <span class="mono-ltr">${fmt(yP, 4)}</span></strong></div>`;
      }

      const chart = svgLineChart({
        series: [
          { name: tr('الفعلي Y', 'Actual Y'), color: '#38bdf8', dots: true, data: y.map((v, i) => [i + 1, v]) },
          { name: tr('المتوقع Ŷ', 'Predicted Ŷ'), color: '#10b981', dots: true, data: yHat.map((v, i) => [i + 1, v]) }
        ],
        xLabel: tr('المشاهدة', 'Obs'), yLabel: 'Y', title: tr('القيم الفعلية مقابل المتوقعة', 'Actual vs Predicted')
      });
      showResult(`<div class="alert alert-info mono-ltr">${eqStr}</div>` + kpiHtml([
        { label: 'R²', value: fmtFixed(r2, 4) },
        { label: 'Adjusted R²', value: fmtFixed(adjR2, 4) },
        { label: 'Multiple R', value: fmtFixed(Math.sqrt(Math.max(0, r2)), 4) },
        { label: tr('الخطأ المعياري Se', 'Std Error (Se)'), value: fmtFixed(se, 4) },
        { label: 'F-Stat', value: fmt(Fstat, 3) }
      ]) + predHtml + `<h3>${tr('المعاملات', 'Coefficients')}</h3>` + coefTbl + `<h3>ANOVA</h3>` + anovaTbl + chart);
    }, () => {
      st.mlrN = 8; st.mlrK = 2; renderMLR(root);
      const ex = [
        [2, 100, 1], [3, 120, 2], [4, 150, 2], [5, 160, 3],
        [6, 190, 3], [7, 210, 4], [8, 220, 4], [9, 250, 5]
      ];
      ex.forEach((r, i) => {
        el(`fmlr_y_${i}`).value = r[0];
        el(`fmlr_x_${i}_0`).value = r[1];
        el(`fmlr_x_${i}_1`).value = r[2];
      });
      el('fmlr_p_0').value = 200; el('fmlr_p_1').value = 3;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // --- 5. Polynomial Regression ---
  function renderPoly(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد النقاط (n)', 'Points (n)')}</label><input id="fpolyN" type="number" min="3" max="30" value="${st.polyN}"></div>
        <div class="field"><label>${tr('درجة كثير الحدود', 'Degree')}</label>
          <select id="fpolyDeg">${[2, 3, 4].map((d) => `<option value="${d}" ${st.polyDeg === d ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
        <div class="field"><label>${tr('توقع عند X (اختياري)', 'Predict at X (opt)')}</label><input id="fpolyPX" type="number" step="any" placeholder=""></div>
        <button type="button" id="fpolyResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      <div class="table-wrap"><table><thead><tr><th>#</th><th>X</th><th>Y</th></tr></thead><tbody>
        ${Array.from({ length: st.polyN }, (_, i) => `<tr>
          <td>${i + 1}</td>
          <td><input id="fpoly_x_${i}" type="number" step="any" placeholder="0"></td>
          <td><input id="fpoly_y_${i}" type="number" step="any" placeholder="0"></td>
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('fpolyResize').addEventListener('click', () => {
      st.polyDeg = parseInt(el('fpolyDeg').value, 10) || 2;
      st.polyN = Math.min(30, Math.max(st.polyDeg + 1, parseInt(el('fpolyN').value, 10) || 6));
      renderPoly(root);
    });
    bindToolbar(() => {
      const deg = parseInt(el('fpolyDeg').value, 10) || 2;
      const n = st.polyN, p = deg + 1;
      if (n <= p) throw new Error(tr(`عدد النقاط يجب أن يكون أكبر من ${p}.`, `Points must exceed degree+1 (${p}).`));
      const xs = [], ys = [];
      for (let i = 0; i < n; i++) {
        xs.push(requireNum(`fpoly_x_${i}`, `X${i + 1}`));
        ys.push(requireNum(`fpoly_y_${i}`, `Y${i + 1}`));
      }
      const XtX = Array.from({ length: p }, () => new Array(p).fill(0));
      const Xty = new Array(p).fill(0);
      for (let r = 0; r < p; r++) {
        for (let c = 0; c < p; c++) {
          let s = 0; for (let i = 0; i < n; i++) s += Math.pow(xs[i], r + c);
          XtX[r][c] = s;
        }
        let s = 0; for (let i = 0; i < n; i++) s += Math.pow(xs[i], r) * ys[i];
        Xty[r] = s;
      }
      const b = M.solveLinearSystem(XtX, Xty);
      if (!b) throw new Error(tr('تعذر حل النظام (تحقق من عدم تكرار قيم X).', 'Singular Vandermonde matrix (check duplicate X values).'));
      const evalP = (x) => b.reduce((s, bj, j) => s + bj * Math.pow(x, j), 0);
      const yMean = ys.reduce((a, c) => a + c, 0) / n;
      const SSE = ys.reduce((s, y, i) => s + Math.pow(y - evalP(xs[i]), 2), 0);
      const SST = ys.reduce((s, y) => s + Math.pow(y - yMean, 2), 0);
      const r2 = SST > 0 ? 1 - SSE / SST : 1;
      const adjR2 = 1 - (1 - r2) * (n - 1) / (n - p);
      const rmse = Math.sqrt(SSE / n);

      const eqStr = `Ŷ = ${fmt(b[0], 4)}` + b.slice(1).map((bj, j) => ` ${bj >= 0 ? '+' : '−'} ${fmt(Math.abs(bj), 4)}·X${j === 0 ? '' : '^' + (j + 1)}`).join('');
      const kpis = [
        { label: 'R²', value: fmtFixed(r2, 4) },
        { label: 'Adj R²', value: fmtFixed(adjR2, 4) },
        { label: 'RMSE', value: fmtFixed(rmse, 4) },
        { label: 'SSE', value: fmt(SSE, 4) }
      ];
      const px = num(el('fpolyPX'));
      if (!Number.isNaN(px)) kpis.push({ label: `Ŷ(X=${fmt(px, 2)})`, value: fmt(evalP(px), 4) });

      const xMin = Math.min(...xs), xMax = Math.max(...xs);
      const curve = [];
      for (let k = 0; k <= 50; k++) {
        const xv = xMin + (k / 50) * (xMax - xMin);
        curve.push([xv, evalP(xv)]);
      }
      const chart = svgLineChart({
        series: [
          { name: tr('النقاط الفعلية', 'Data'), type: 'scatter', color: '#38bdf8', dotR: 4, data: xs.map((x, i) => [x, ys[i]]) },
          { name: tr('المنحنى الملائم', 'Polynomial Fit'), color: '#10b981', data: curve }
        ],
        xLabel: 'X', yLabel: 'Y', title: tr(`انحدار كثير الحدود (درجة ${deg})`, `Polynomial Regression (deg ${deg})`)
      });
      showResult(`<div class="alert alert-info mono-ltr">${eqStr}</div>` + kpiHtml(kpis) + chart);
    }, () => {
      st.polyN = 6; st.polyDeg = 2; renderPoly(root);
      [[1, 3], [2, 6], [3, 11], [4, 18], [5, 27], [6, 38]].forEach((r, i) => {
        el(`fpoly_x_${i}`).value = r[0]; el(`fpoly_y_${i}`).value = r[1];
      });
      el('fpolyPX').value = 7;
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  registerExtension('forecast', [
    { id: 'wma', ar: 'المتوسط المرجح WMA', en: 'Weighted MA', render: renderWMA },
    { id: 'holt', ar: 'هولت (مع اتجاه)', en: 'Holt Trend', render: renderHolt },
    { id: 'seasonal', ar: 'الموسمية الضربية', en: 'Seasonal Index', render: renderSeasonal },
    { id: 'mlr', ar: 'الانحدار المتعدد', en: 'Multiple Reg.', render: renderMLR },
    { id: 'poly', ar: 'كثير الحدود', en: 'Polynomial', render: renderPoly }
  ]);
})();
