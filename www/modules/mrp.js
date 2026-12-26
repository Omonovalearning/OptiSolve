/* OptiSolve Module: MRP (Material Requirements Planning — BOM Explosion & Lot Sizing) */
(() => {
  'use strict';
  const U = window.OptiModules.ui;
  const { tr, el, esc, fmt, requireNonNeg, requireInt,
          kpiHtml, showResult, toolbarHtml, bindToolbar, clearInputsIn,
          tableHtml, registerModel } = U;

  const st = { nItems: 4, horizon: 8 };

  function parsePeriodMap(str, T) {
    const out = new Array(T + 1).fill(0);
    if (!str || !String(str).trim()) return out;
    const raw = String(str).replace(/،/g, ',').trim();
    // Accept either "2:50, 5:100" pairs OR space/comma separated list for periods 1..T
    if (raw.includes(':')) {
      raw.split(/[,;]+/).forEach((tok) => {
        const parts = tok.trim().split(':');
        if (parts.length !== 2) return;
        const p = parseInt(parts[0].trim(), 10);
        const q = Number(parts[1].trim());
        if (Number.isInteger(p) && p >= 1 && p <= T && Number.isFinite(q) && q >= 0) out[p] += q;
      });
    } else {
      const vals = raw.split(/[\s,;]+/).map(Number);
      vals.forEach((v, idx) => {
        if (idx + 1 <= T && Number.isFinite(v) && v >= 0) out[idx + 1] = v;
      });
    }
    return out;
  }

  function render(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد الأصناف (BOM)', 'BOM Items')}</label><input id="mrpN" type="number" min="1" max="15" value="${st.nItems}"></div>
        <div class="field"><label>${tr('الأفق الزمني (فترات)', 'Horizon (Periods)')}</label><input id="mrpT" type="number" min="4" max="16" value="${st.horizon}"></div>
        <button type="button" id="mrpResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      <p style="font-size:12px;opacity:0.8;margin:4px 0 8px">${tr(
        'الآباء: اتركه فارغاً للصنف النهائي (المستوى 0). للصنف الفرعي اكتب رمز الأب:الكمية مثل A:2 أو A:2, B:1. الاستلامات المجدولة / الطلب الكلي: بصيغة فترة:كمية (مثل 2:50, 5:100) أو قائمة مفصولة بفواصل.',
        'Parents: blank for Level-0 end item. For components enter Parent:Qty (e.g. A:2 or A:2, B:1). Gross Req / Sched. Rec.: period:qty (e.g. 2:50, 5:100) or comma-separated list.'
      )}</p>
      <div class="table-wrap"><table><thead><tr>
        <th>${tr('الصنف', 'Code')}</th>
        <th>${tr('الأب:الكمية', 'Parents:Qty')}</th>
        <th>LT</th>
        <th>OH</th>
        <th>SS</th>
        <th>${tr('سياسة الدفعة', 'Lot Policy')}</th>
        <th>${tr('حجم الدفعة / الفترات', 'Q / P')}</th>
        <th>${tr('الاستلامات المجدولة', 'Sched. Rec.')}</th>
        <th>${tr('الطلب الإجمالي (لمستوى 0)', 'Gross Req (Lvl 0)')}</th>
      </tr></thead><tbody>
        ${Array.from({ length: st.nItems }, (_, i) => `<tr>
          <td><input id="mrp_c_${i}" type="text" placeholder="Item${i + 1}" style="min-width:60px"></td>
          <td><input id="mrp_p_${i}" type="text" placeholder="${i === 0 ? '' : 'A:1'}" style="min-width:74px"></td>
          <td><input id="mrp_lt_${i}" type="number" step="1" min="0" max="12" placeholder="1" style="min-width:44px"></td>
          <td><input id="mrp_oh_${i}" type="number" step="any" min="0" placeholder="0" style="min-width:52px"></td>
          <td><input id="mrp_ss_${i}" type="number" step="any" min="0" placeholder="0" style="min-width:46px"></td>
          <td><select id="mrp_ls_${i}">
            <option value="L4L">L4L</option>
            <option value="FOQ">FOQ</option>
            <option value="POQ">POQ</option>
          </select></td>
          <td><input id="mrp_q_${i}" type="number" step="1" min="1" placeholder="—" style="min-width:52px"></td>
          <td><input id="mrp_sr_${i}" type="text" placeholder="1:0" style="min-width:95px"></td>
          <td><input id="mrp_gr_${i}" type="text" placeholder="4:100, 6:150" style="min-width:120px"></td>
        </tr>`).join('')}
      </tbody></table></div>
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('mrpResize').addEventListener('click', () => {
      st.nItems = Math.min(15, Math.max(1, parseInt(el('mrpN').value, 10) || 4));
      st.horizon = Math.min(16, Math.max(4, parseInt(el('mrpT').value, 10) || 8));
      render(root);
    });

    bindToolbar(solve, () => {
      st.nItems = 4; st.horizon = 8; render(root);
      const ex = [
        ['A', '', 1, 10, 0, 'L4L', '', '2:0', '4:50, 6:60, 8:40'],
        ['B', 'A:2', 2, 15, 0, 'FOQ', 100, '1:50', ''],
        ['C', 'A:3', 1, 20, 0, 'POQ', 2, '', ''],
        ['D', 'B:1, C:2', 1, 30, 10, 'L4L', '', '', '']
      ];
      ex.forEach((r, i) => {
        el(`mrp_c_${i}`).value = r[0];
        el(`mrp_p_${i}`).value = r[1];
        el(`mrp_lt_${i}`).value = r[2];
        el(`mrp_oh_${i}`).value = r[3];
        el(`mrp_ss_${i}`).value = r[4];
        el(`mrp_ls_${i}`).value = r[5];
        el(`mrp_q_${i}`).value = r[6];
        el(`mrp_sr_${i}`).value = r[7];
        el(`mrp_gr_${i}`).value = r[8];
      });
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function solve() {
    const T = st.horizon;
    const items = [];
    const byCode = {};
    for (let i = 0; i < st.nItems; i++) {
      const code = (el(`mrp_c_${i}`).value || '').trim().toUpperCase();
      if (!code) throw new Error(tr(`أدخل رمز الصنف في الصف ${i + 1}.`, `Enter item code at row ${i + 1}.`));
      if (byCode[code]) throw new Error(tr(`رمز الصنف مكرر: ${code}`, `Duplicate item code: ${code}`));
      const pRaw = (el(`mrp_p_${i}`).value || '').trim();
      const parents = [];
      if (pRaw) {
        pRaw.replace(/،/g, ',').split(/[,;]+/).forEach((tok) => {
          const s = tok.trim();
          if (!s) return;
          const parts = s.split(':');
          const pCode = parts[0].trim().toUpperCase();
          const mult = parts.length > 1 ? Number(parts[1].trim()) : 1;
          if (!pCode || !Number.isFinite(mult) || mult <= 0) {
            throw new Error(tr(`صيغة الأب غير صالحة للصنف ${code}: ${s}`, `Invalid parent entry for ${code}: ${s}`));
          }
          parents.push({ code: pCode, mult });
        });
      }
      const lt = el(`mrp_lt_${i}`).value.trim() === '' ? 0 : requireInt(`mrp_lt_${i}`, `${code} LT`, 0, T);
      const oh = el(`mrp_oh_${i}`).value.trim() === '' ? 0 : requireNonNeg(`mrp_oh_${i}`, `${code} OH`);
      const ss = el(`mrp_ss_${i}`).value.trim() === '' ? 0 : requireNonNeg(`mrp_ss_${i}`, `${code} SS`);
      const policy = el(`mrp_ls_${i}`).value;
      const qParam = el(`mrp_q_${i}`).value.trim() === '' ? 1 : requireInt(`mrp_q_${i}`, `${code} Q/P`, 1, 1000000);
      const sr = parsePeriodMap(el(`mrp_sr_${i}`).value, T);
      const grInit = parsePeriodMap(el(`mrp_gr_${i}`).value, T);

      const item = { code, parents, lt, oh, ss, policy, qParam, sr, gr: grInit.slice(), level: -1, poh: new Array(T + 1).fill(0), nr: new Array(T + 1).fill(0), poRec: new Array(T + 1).fill(0), poRel: new Array(T + 1).fill(0), pastDue: [] };
      items.push(item);
      byCode[code] = item;
    }

    // Validate parents exist & compute low-level codes (max depth from level 0)
    items.forEach((it) => {
      it.parents.forEach((p) => {
        if (!byCode[p.code]) throw new Error(tr(`الأب «${p.code}» غير موجود في قائمة الأصناف.`, `Parent "${p.code}" not found in BOM.`));
      });
    });
    const visiting = new Set();
    function getLevel(it) {
      if (it.level >= 0) return it.level;
      if (visiting.has(it.code)) throw new Error(tr(`يوجد اعتماد دائري في شجرة المواد حول ${it.code}.`, `Circular BOM dependency at ${it.code}.`));
      visiting.add(it.code);
      if (!it.parents.length) it.level = 0;
      else it.level = 1 + Math.max(...it.parents.map((p) => getLevel(byCode[p.code])));
      visiting.delete(it.code);
      return it.level;
    }
    items.forEach(getLevel);

    // Top-down level-by-level MRP explosion
    const ordered = items.slice().sort((a, b) => a.level - b.level);
    let totalOrders = 0, pastDueCount = 0;

    ordered.forEach((it) => {
      // Accumulate dependent demand from parents' PORel
      it.parents.forEach((p) => {
        const par = byCode[p.code];
        for (let t = 1; t <= T; t++) it.gr[t] += par.poRel[t] * p.mult;
      });
      it.poh[0] = it.oh;
      let t = 1;
      while (t <= T) {
        const avail = it.poh[t - 1] + it.sr[t];
        const need = Math.max(0, it.gr[t] + it.ss - avail);
        it.nr[t] = need;
        if (need > 0) {
          let rec = need;
          if (it.policy === 'FOQ') {
            rec = Math.ceil(need / it.qParam) * it.qParam;
          } else if (it.policy === 'POQ') {
            const pSpan = Math.max(1, it.qParam);
            let simAvail = avail;
            rec = 0;
            for (let k = 0; k < pSpan && t + k <= T; k++) {
              if (k > 0) simAvail += it.sr[t + k];
              const g = it.gr[t + k];
              if (simAvail - g < it.ss) {
                const add = g + it.ss - simAvail;
                rec += add;
                simAvail += add;
              }
              simAvail -= g;
            }
          }
          it.poRec[t] = rec;
          totalOrders++;
          const relT = t - it.lt;
          if (relT >= 1) it.poRel[relT] += rec;
          else {
            it.pastDue.push({ relT, rec, dueT: t });
            pastDueCount++;
          }
        }
        it.poh[t] = avail + it.poRec[t] - it.gr[t];
        t++;
      }
    });

    const maxLvl = Math.max(...items.map((it) => it.level));
    const periodsHdr = Array.from({ length: T }, (_, i) => `P${i + 1}`);
    const tablesHtml = ordered.map((it) => {
      const tag = `L${it.level} · LT=${it.lt} · OH=${fmt(it.oh, 0)} · ${it.policy}${it.policy !== 'L4L' ? `(${it.qParam})` : ''}`;
      const pdWarn = it.pastDue.length ? `<div class="alert" style="margin:6px 0">${tr('تنبيه: أمر متأخر!', 'Past-due release!')} ` + it.pastDue.map((d) => `${fmt(d.rec, 0)} (t=${d.relT} → due P${d.dueT})`).join(', ') + '</div>' : '';
      return `<h3 style="margin-top:14px">${esc(it.code)} <small style="opacity:0.75;font-weight:400">(${esc(tag)})</small></h3>` + pdWarn +
        tableHtml([tr('البند', 'Row'), ...periodsHdr], [
          [tr('الطلب الكلي GR', 'Gross Req'), ...periodsHdr.map((_, k) => ({ v: fmt(it.gr[k + 1], 0), cls: 'mono-ltr' }))],
          [tr('استلام مجدول SR', 'Sched. Rec.'), ...periodsHdr.map((_, k) => ({ v: fmt(it.sr[k + 1], 0), cls: 'mono-ltr' }))],
          [tr('المتاح POH', 'Proj. On Hand'), ...periodsHdr.map((_, k) => ({ v: fmt(it.poh[k + 1], 0), cls: 'mono-ltr' }))],
          [tr('الطلب الصافي NR', 'Net Req'), ...periodsHdr.map((_, k) => ({ v: fmt(it.nr[k + 1], 0), cls: 'mono-ltr' }))],
          [tr('استلام مخطط PORec', 'PO Receipts'), ...periodsHdr.map((_, k) => ({ v: fmt(it.poRec[k + 1], 0), cls: it.poRec[k + 1] > 0 ? 'mono-ltr cell-highlight' : 'mono-ltr' }))],
          [tr('إصدار مخطط PORel', 'PO Releases'), ...periodsHdr.map((_, k) => ({ v: fmt(it.poRel[k + 1], 0), cls: it.poRel[k + 1] > 0 ? 'mono-ltr cell-highlight' : 'mono-ltr' }))]
        ]);
    }).join('');

    // Simple layered BOM SVG
    const levels = Array.from({ length: maxLvl + 1 }, (_, l) => ordered.filter((x) => x.level === l));
    const W = 560, H = Math.max(160, (maxLvl + 1) * 78 + 30);
    const pos = {};
    levels.forEach((arr, l) => {
      arr.forEach((it, idx) => {
        pos[it.code] = { x: ((idx + 1) / (arr.length + 1)) * W, y: 40 + l * 74 };
      });
    });
    let svg = `<svg viewBox="0 0 ${W} ${H}" direction="ltr" class="svg-chart" role="img">
      <text x="${W / 2}" y="18" text-anchor="middle" font-size="11.5" font-weight="700" fill="currentColor">${esc(tr('مخطط شجرة المواد (BOM)', 'Product Structure Tree (BOM)'))}</text>`;
    ordered.forEach((it) => {
      it.parents.forEach((p) => {
        const a = pos[p.code], b = pos[it.code];
        svg += `<line x1="${a.x}" y1="${a.y + 14}" x2="${b.x}" y2="${b.y - 14}" stroke="#64748b" stroke-width="1.6"/>`;
        svg += `<text x="${(a.x + b.x) / 2 + 6}" y="${(a.y + b.y) / 2}" font-size="9.5" fill="#f59e0b">×${p.mult}</text>`;
      });
    });
    ordered.forEach((it) => {
      const p = pos[it.code];
      svg += `<rect x="${p.x - 32}" y="${p.y - 14}" width="64" height="28" rx="6" fill="#0f172a" stroke="${it.level === 0 ? '#10b981' : '#38bdf8'}" stroke-width="2"/>`;
      svg += `<text x="${p.x}" y="${p.y + 4}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#f8fafc">${esc(it.code)} (L${it.level})</text>`;
    });
    svg += '</svg>';

    showResult(kpiHtml([
      { label: tr('عدد الأصناف', 'BOM Items'), value: String(items.length) },
      { label: tr('مستويات الشجرة', 'Max Level'), value: `L${maxLvl}` },
      { label: tr('إجمالي الأوامر المخططة', 'Planned Orders'), value: String(totalOrders) },
      { label: tr('أوامر متأخرة', 'Past-Due Orders'), value: String(pastDueCount) }
    ]) + svg + tablesHtml);
  }

  registerModel('mrp', {
    arName: 'تخطيط متطلبات المواد (MRP)', arShort: 'شجرة المواد وتحديد حجم الدفعة (L4L/FOQ/POQ)',
    enName: 'MRP', enShort: 'BOM Explosion & Lot Sizing'
  }, render);
})();
