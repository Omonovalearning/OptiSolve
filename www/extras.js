(() => {
  const $ = (id) => document.getElementById(id);
  const ar = () => document.documentElement.lang !== 'en' && localStorage.getItem('optisolve_lang') !== 'en';
  const L = (a, e) => ar() ? a : e;
  const v = (id) => parseFloat($(id)?.value);
  const colors = ['#2563eb', '#dc2626', '#059669'];
  window.osChart = (series, names, xl, markX) => {
    const all = series.flat(), X = Math.max(...all.map(p => p[0])) || 1, Y = Math.max(...all.map(p => p[1])) || 1;
    const x = a => 45 + a / X * 300, y = a => 220 - a / Y * 200;
    let s = `<svg viewBox="0 0 360 250" direction="ltr" style="width:100%;max-width:560px;display:block;margin:12px auto;font-size:10px;fill:currentColor"><path d="M45 15V220H350" fill="none" stroke="currentColor"/><text x="2" y="20">${+Y.toFixed(1)}</text><text x="325" y="234">${+X.toFixed(1)}</text><text x="180" y="246">${xl}</text>`;
    series.forEach((d, i) => {
      s += `<polyline fill="none" stroke="${colors[i]}" stroke-width="2" points="${d.map(p => `${x(p[0])},${y(p[1])}`).join(' ')}"/><text x="${60 + i * 95}" y="12" style="fill:${colors[i]}">${names[i]}</text>`;
    });
    if (markX) s += `<line x1="${x(markX)}" x2="${x(markX)}" y1="20" y2="220" stroke="#d97706" stroke-dasharray="4"/><text x="${x(markX) + 3}" y="35">${+markX.toFixed(2)}</text>`;
    return s + '</svg>';
  };
  function charts() {
    if ($('beFC')) {
      const f = v('beFC'), c = v('beVC'), p = v('beP'), q = f / (p - c);
      if (p > c && q > 0) return osChart([[[0, 0], [2 * q, 2 * q * p]], [[0, f], [2 * q, f + 2 * q * c]], [[0, f], [2 * q, f]]], [L('الإيراد', 'Revenue'), L('التكلفة الكلية', 'Total cost'), L('الثابتة', 'Fixed')], L('الكمية', 'Quantity'), q);
    }
    if ($('invD')) {
      const D = v('invD'), S = v('invS'), H = v('invH'), q = Math.sqrt(2 * D * S / H);
      if (q > 0 && isFinite(q)) {
        const Q = Array.from({ length: 40 }, (_, i) => q * (0.25 + i * 0.07));
        return osChart([Q.map(a => [a, a / 2 * H]), Q.map(a => [a, D / a * S]), Q.map(a => [a, a / 2 * H + D / a * S])], [L('الاحتفاظ', 'Holding'), L('الطلب', 'Ordering'), L('الكلية', 'Total')], 'Q', q);
      }
    }
    if ($('fc_y_0')) {
      const d = [];
      for (let i = 0; $('fc_y_' + i); i++) d.push([i + 1, v('fc_y_' + i)]);
      const f = [...$('modelResult').querySelectorAll('tbody tr')].map(r => [parseFloat(r.cells[0].textContent), parseFloat(r.cells[2]?.textContent.replace(/,/g, ''))]).filter(p => isFinite(p[0]) && isFinite(p[1]));
      return osChart(f.length ? [d, f] : [d], [L('الفعلي', 'Actual'), L('التنبؤ', 'Forecast')], 't');
    }
    return '';
  }
  function csv() {
    const rows = [...$('modelResult').querySelectorAll('.kpi, .kpi-card, tr')].map(e => [...(e.matches('tr') ? e.cells : e.children)].map(c => `"${c.textContent.trim().replace(/"/g, '""')}"`).join(','));
    if (window.Native) return window.Native.saveCsv('\ufeff' + rows.join('\r\n'));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.join('\r\n')], { type: 'text/csv' }));
    a.download = 'optisolve.csv';
    a.click();
  }
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#btnSolve')) return;
    const panel = $('modelResult')?.querySelector('.panel');
    if (!panel || panel.querySelector('.alert-error')) return;
    panel.insertAdjacentHTML('beforeend', charts() + `<div class="toolbar no-print"><button type="button" class="btn btn-secondary" id="osCsv">CSV</button><button type="button" class="btn btn-secondary" id="osPrint">${L('طباعة / PDF', 'Print / PDF')}</button></div>`);
    if ($('invD')) {
      panel.insertAdjacentHTML('beforeend', `<h3>POQ / EPQ</h3><div class="field"><label>${L('معدل الإنتاج السنوي', 'Annual production rate')}</label><input id="poqP" type="number"></div><p id="poqOut"></p>`);
      $('poqP').oninput = () => {
        const D = v('invD'), S = v('invS'), H = v('invH'), P = v('poqP'), k = 1 - D / P, q = Math.sqrt(2 * D * S / (H * k));
        $('poqOut').textContent = P > D && isFinite(q) ? `Q* = ${q.toFixed(2)} | ${L('أقصى مخزون', 'Max inventory')} = ${(q * k).toFixed(2)} | ${L('التكلفة الكلية', 'Total cost')} = ${(D / q * S + q * k / 2 * H).toFixed(2)}` : L('يجب أن يكون معدل الإنتاج أكبر من الطلب', 'Production rate must exceed demand');
      };
    }
    $('osCsv').onclick = csv;
    $('osPrint').onclick = () => (window.Native ? window.Native.print() : window.print());
  });
  // keep typed values when the language changes
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#langToggle')) return;
    const saved = [...document.querySelectorAll('input[id], select[id]')].map(x => [x.id, x.value]);
    setTimeout(() => saved.forEach(([id, val]) => { if ($(id)) $(id).value = val; }), 0);
  }, true);
  // rebuild the table when a size field changes, keeping typed values
  document.addEventListener('change', (e) => {
    const row = e.target.closest('.dims-row');
    const btn = row && row.querySelector('button[id$="Resize"]');
    if (!btn || e.target.type !== 'number') return;
    const saved = [...document.querySelectorAll('input[id], select[id]')].map(x => [x.id, x.value, x.closest('.dims-row')]);
    btn.click();
    saved.forEach(([id, val, dim]) => { const x = $(id); if (x && (!dim || x.tagName === 'SELECT' || x.value === '')) x.value = val; });
  });
  // quantities, costs and times cannot be negative
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#btnSolve')) return;
    const neg = [...document.querySelectorAll('#viewRoot input[type=number]')].some(x => /^(tr_|be[A-Z]|sc_|pt_)/.test(x.id) && parseFloat(x.value) < 0);
    if (!neg) return;
    e.stopImmediatePropagation();
    $('modelResult').innerHTML = `<div class="panel"><div class="alert alert-error">${L('لا يمكن إدخال قيم سالبة للكميات أو التكاليف أو الأزمنة.', 'Quantities, costs and times cannot be negative.')}</div></div>`;
  }, true);
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = '◐'; b.className = 'theme-btn no-print'; b.setAttribute('aria-label', 'theme');
  b.onclick = () => localStorage.setItem('os_light', document.body.classList.toggle('light') ? '1' : '');
  if (localStorage.getItem('os_light')) document.body.classList.add('light');
  document.body.appendChild(b);
})();
