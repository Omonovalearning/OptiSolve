/* OptiSolve Module: Networks (Minimum Spanning Tree, Shortest Route, Maximum Flow) */
(() => {
  'use strict';
  const U = window.OptiModules.ui;
  const { tr, el, esc, fmt, requirePos, requireNonNeg,
          kpiHtml, showResult, toolbarHtml, bindToolbar, clearInputsIn,
          tableHtml, makeSubTabs, registerModel } = U;

  let activeTab = 'mst';
  const st = { mstN: 7, spN: 7, mfN: 6 };

  function renderEdgeTable(prefix, n, wLabel, extraRev = false) {
    return `<div class="table-wrap"><table><thead><tr>
      <th>#</th><th>${tr('من', 'From')}</th><th>${tr('إلى', 'To')}</th><th>${wLabel}</th>
      ${extraRev ? `<th>${tr('سعة عكسية', 'Rev Cap')}</th>` : ''}
    </tr></thead><tbody>
      ${Array.from({ length: n }, (_, i) => `<tr>
        <td>${i + 1}</td>
        <td><input id="${prefix}_u_${i}" type="text" placeholder="A" style="min-width:56px"></td>
        <td><input id="${prefix}_v_${i}" type="text" placeholder="B" style="min-width:56px"></td>
        <td><input id="${prefix}_w_${i}" type="number" step="any" min="0" placeholder="0" style="min-width:72px"></td>
        ${extraRev ? `<td><input id="${prefix}_r_${i}" type="number" step="any" min="0" placeholder="0" style="min-width:68px"></td>` : ''}
      </tr>`).join('')}
    </tbody></table></div>`;
  }

  function layoutCircle(nodes, W = 540, H = 300) {
    const cx = W / 2, cy = H / 2, rx = Math.min(200, W * 0.36), ry = Math.min(108, H * 0.36);
    const pos = {};
    nodes.forEach((nd, i) => {
      const ang = -Math.PI / 2 + (2 * Math.PI * i) / nodes.length;
      pos[nd] = { x: cx + rx * Math.cos(ang), y: cy + ry * Math.sin(ang) };
    });
    return { pos, W, H };
  }

  function drawGraphSVG({ nodes, edges, directed = false, highlightSet = new Set(), labelFn = (e) => fmt(e.w, 1), colorFn = null, title = '' }) {
    const { pos, W, H } = layoutCircle(nodes);
    let svg = `<svg viewBox="0 0 ${W} ${H}" direction="ltr" class="svg-chart" role="img">
      <defs><marker id="netArr" viewBox="0 0 10 10" refX="21" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b"/></marker>
      <marker id="netArrHi" viewBox="0 0 10 10" refX="21" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#10b981"/></marker></defs>`;
    if (title) svg += `<text x="${W / 2}" y="18" text-anchor="middle" font-size="11.5" font-weight="700" fill="currentColor">${esc(title)}</text>`;
    edges.forEach((e, idx) => {
      const a = pos[e.u], b = pos[e.v];
      if (!a || !b) return;
      const hi = highlightSet.has(idx);
      const col = colorFn ? colorFn(e, idx) : (hi ? '#10b981' : '#64748b');
      const sw = hi ? 3.2 : 1.6;
      const marker = directed ? (hi ? ' marker-end="url(#netArrHi)"' : ' marker-end="url(#netArr)"') : '';
      svg += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${col}" stroke-width="${sw}"${marker}/>`;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      svg += `<rect x="${(mx - 18).toFixed(1)}" y="${(my - 9).toFixed(1)}" width="36" height="16" rx="4" fill="#0f172a" fill-opacity="0.88"/>`;
      svg += `<text x="${mx.toFixed(1)}" y="${(my + 3).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="700" fill="${hi ? '#34d399' : '#f8fafc'}">${esc(labelFn(e, idx))}</text>`;
    });
    nodes.forEach((nd) => {
      const p = pos[nd];
      svg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="16" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>`;
      svg += `<text x="${p.x.toFixed(1)}" y="${(p.y + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#f8fafc">${esc(nd)}</text>`;
    });
    svg += '</svg>';
    return svg;
  }

  function collectEdges(prefix, n, allowZero = false, readRev = false) {
    const edges = [], nodeSet = new Set();
    for (let i = 0; i < n; i++) {
      const u = (el(`${prefix}_u_${i}`).value || '').trim().toUpperCase();
      const v = (el(`${prefix}_v_${i}`).value || '').trim().toUpperCase();
      const ws = (el(`${prefix}_w_${i}`).value || '').trim();
      if (!u && !v && !ws) continue;
      if (!u || !v) throw new Error(tr(`أكمل طرفي الوصلة في الصف ${i + 1}.`, `Complete From/To nodes at row ${i + 1}.`));
      if (u === v) continue;
      const w = allowZero ? requireNonNeg(`${prefix}_w_${i}`, `${u}-${v}`) : requirePos(`${prefix}_w_${i}`, `${u}-${v}`);
      const rev = readRev && el(`${prefix}_r_${i}`).value.trim() !== '' ? requireNonNeg(`${prefix}_r_${i}`, `${v}-${u}`) : 0;
      edges.push({ u, v, w, rev, idx: edges.length });
      nodeSet.add(u); nodeSet.add(v);
    }
    if (!edges.length) throw new Error(tr('أدخل وصلة واحدة على الأقل.', 'Enter at least one edge.'));
    return { edges, nodes: [...nodeSet].sort() };
  }

  // --- 1. Minimum Spanning Tree (Kruskal) ---
  function renderMST(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد الوصلات', 'Edges')}</label><input id="mstN" type="number" min="1" max="30" value="${st.mstN}"></div>
        <button type="button" id="mstResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      ${renderEdgeTable('mst', st.mstN, tr('الوزن / التكلفة', 'Weight / Cost'))}
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('mstResize').addEventListener('click', () => {
      st.mstN = Math.min(30, Math.max(1, parseInt(el('mstN').value, 10) || 7));
      renderMST(root);
    });
    bindToolbar(() => {
      const { edges, nodes } = collectEdges('mst', st.mstN, true, false);
      const parent = {};
      nodes.forEach((x) => { parent[x] = x; });
      const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
      const sorted = edges.slice().sort((a, b) => a.w - b.w);
      const chosen = [], steps = [], hiSet = new Set();
      let totalW = 0;
      sorted.forEach((e) => {
        const ru = find(e.u), rv = find(e.v);
        if (ru !== rv) {
          parent[ru] = rv;
          chosen.push(e); hiSet.add(e.idx); totalW += e.w;
          steps.push({ cls: 'cell-highlight', cells: [`${esc(e.u)} — ${esc(e.v)}`, { v: fmt(e.w, 2), cls: 'mono-ltr' }, tr('✓ مقبول', '✓ Added')] });
        } else {
          steps.push([`${esc(e.u)} — ${esc(e.v)}`, { v: fmt(e.w, 2), cls: 'mono-ltr' }, tr('✗ يشكل دورة', '✗ Cycle')]);
        }
      });
      const connected = chosen.length === nodes.length - 1;
      const warn = connected ? '' : `<div class="alert alert-error">${tr('الشبكة غير متصلة بالكامل (غابة ممتدة صغرى).', 'Graph is disconnected (Minimum Spanning Forest).')}</div>`;
      const svg = drawGraphSVG({ nodes, edges, directed: false, highlightSet: hiSet, title: tr('الشجرة الممتدة الصغرى (Kruskal)', 'Minimum Spanning Tree (Kruskal)') });
      showResult(warn + kpiHtml([
        { label: tr('إجمالي الوزن الأدنى', 'Total MST Weight'), value: fmt(totalW, 2) },
        { label: tr('الوصلات المختارة', 'Selected Edges'), value: `${chosen.length} / ${nodes.length - 1}` },
        { label: tr('عدد العقد', 'Nodes'), value: String(nodes.length) }
      ]) + svg + `<h3>${tr('خطوات كروسكال', 'Kruskal Steps')}</h3>` + tableHtml([tr('الوصلة', 'Edge'), tr('الوزن', 'Weight'), tr('القرار', 'Decision')], steps));
    }, () => {
      st.mstN = 7; renderMST(root);
      [['A', 'B', 1], ['A', 'C', 3], ['B', 'C', 2], ['B', 'D', 4], ['C', 'D', 5], ['C', 'E', 6], ['D', 'E', 7]].forEach((r, i) => {
        el(`mst_u_${i}`).value = r[0]; el(`mst_v_${i}`).value = r[1]; el(`mst_w_${i}`).value = r[2];
      });
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // --- 2. Shortest Route (Dijkstra) ---
  function renderShortest(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد الوصلات', 'Edges')}</label><input id="spEN" type="number" min="1" max="30" value="${st.spN}"></div>
        <div class="field"><label>${tr('عقدة البداية', 'Source')}</label><input id="spSrc" type="text" placeholder="A" style="max-width:75px"></div>
        <div class="field"><label>${tr('عقدة النهاية', 'Target')}</label><input id="spTgt" type="text" placeholder="E" style="max-width:75px"></div>
        <div class="field wide"><label>${tr('نوع الشبكة', 'Graph Type')}</label>
          <select id="spDir"><option value="undir">${tr('غير موجهة', 'Undirected')}</option><option value="dir">${tr('موجهة', 'Directed')}</option></select></div>
        <button type="button" id="spResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      ${renderEdgeTable('spr', st.spN, tr('المسافة / التكلفة', 'Distance / Cost'))}
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('spResize').addEventListener('click', () => {
      st.spN = Math.min(30, Math.max(1, parseInt(el('spEN').value, 10) || 7));
      renderShortest(root);
    });
    bindToolbar(() => {
      const { edges, nodes } = collectEdges('spr', st.spN, true, false);
      const src = (el('spSrc').value || '').trim().toUpperCase();
      const tgt = (el('spTgt').value || '').trim().toUpperCase();
      const dir = el('spDir').value === 'dir';
      if (!nodes.includes(src) || !nodes.includes(tgt)) throw new Error(tr('تحقق من وجود عقدة البداية والنهاية في الشبكة.', 'Source and Target must exist in the edge list.'));

      const adj = {};
      nodes.forEach((nd) => { adj[nd] = []; });
      edges.forEach((e) => {
        adj[e.u].push({ to: e.v, w: e.w, idx: e.idx });
        if (!dir) adj[e.v].push({ to: e.u, w: e.w, idx: e.idx });
      });

      const dist = {}, prev = {}, prevEdge = {}, visited = new Set();
      nodes.forEach((nd) => { dist[nd] = Infinity; prev[nd] = null; prevEdge[nd] = -1; });
      dist[src] = 0;

      while (visited.size < nodes.length) {
        let u = null, best = Infinity;
        nodes.forEach((nd) => { if (!visited.has(nd) && dist[nd] < best) { best = dist[nd]; u = nd; } });
        if (u === null || !Number.isFinite(best)) break;
        visited.add(u);
        adj[u].forEach((nb) => {
          const alt = dist[u] + nb.w;
          if (alt < dist[nb.to] - 1e-12) {
            dist[nb.to] = alt;
            prev[nb.to] = u;
            prevEdge[nb.to] = nb.idx;
          }
        });
      }
      if (!Number.isFinite(dist[tgt])) throw new Error(tr(`لا يوجد مسار من ${src} إلى ${tgt}.`, `No path from ${src} to ${tgt}.`));

      const path = [], hiSet = new Set();
      let cur = tgt;
      while (cur !== null) {
        path.unshift(cur);
        if (prevEdge[cur] >= 0) hiSet.add(prevEdge[cur]);
        cur = prev[cur];
      }
      const svg = drawGraphSVG({ nodes, edges, directed: dir, highlightSet: hiSet, title: tr(`أقصر مسار: ${src} → ${tgt}`, `Shortest Route: ${src} → ${tgt}`) });
      const tbl = tableHtml(
        [tr('العقدة', 'Node'), tr('أقصر مسافة من البداية', 'Min Distance'), tr('السابقة', 'Prev Node')],
        nodes.map((nd) => ({
          cls: path.includes(nd) ? 'cell-highlight' : '',
          cells: [`<strong>${esc(nd)}</strong>`, { v: Number.isFinite(dist[nd]) ? fmt(dist[nd], 2) : '∞', cls: 'mono-ltr' }, prev[nd] || '—']
        }))
      );
      showResult(kpiHtml([
        { label: tr('أقصر مسافة', 'Shortest Distance'), value: fmt(dist[tgt], 2) },
        { label: tr('المسار الأمثل', 'Optimal Path'), value: path.join(' → ') }
      ]) + svg + tbl);
    }, () => {
      st.spN = 7; renderShortest(root);
      el('spSrc').value = 'A'; el('spTgt').value = 'E'; el('spDir').value = 'undir';
      [['A', 'B', 1], ['A', 'C', 3], ['B', 'C', 2], ['B', 'D', 4], ['C', 'D', 5], ['C', 'E', 6], ['D', 'E', 7]].forEach((r, i) => {
        el(`spr_u_${i}`).value = r[0]; el(`spr_v_${i}`).value = r[1]; el(`spr_w_${i}`).value = r[2];
      });
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  // --- 3. Maximum Flow (Edmonds-Karp) ---
  function renderMaxFlow(root) {
    root.innerHTML = `<div class="panel">
      <div class="dims-row">
        <div class="field"><label>${tr('عدد الوصلات', 'Edges')}</label><input id="mfN" type="number" min="1" max="30" value="${st.mfN}"></div>
        <div class="field"><label>${tr('المصدر (Source)', 'Source')}</label><input id="mfSrc" type="text" placeholder="S" style="max-width:75px"></div>
        <div class="field"><label>${tr('المصب (Sink)', 'Sink')}</label><input id="mfSnk" type="text" placeholder="T" style="max-width:75px"></div>
        <button type="button" id="mfResize" class="btn btn-secondary btn-sm">${tr('تحديث الجدول', 'Update Table')}</button>
      </div>
      ${renderEdgeTable('mf', st.mfN, tr('السعة (u→v)', 'Cap (u→v)'), true)}
      ${toolbarHtml()}
    </div><div id="modelResult"></div>`;

    el('mfResize').addEventListener('click', () => {
      st.mfN = Math.min(30, Math.max(1, parseInt(el('mfN').value, 10) || 6));
      renderMaxFlow(root);
    });
    bindToolbar(() => {
      const { edges, nodes } = collectEdges('mf', st.mfN, true, true);
      const src = (el('mfSrc').value || '').trim().toUpperCase();
      const snk = (el('mfSnk').value || '').trim().toUpperCase();
      if (!nodes.includes(src) || !nodes.includes(snk) || src === snk) {
        throw new Error(tr('حدد مصدر ومصب مختلفين موجودين في الشبكة.', 'Specify distinct valid Source and Sink nodes.'));
      }
      const cap = {}, origCap = {};
      nodes.forEach((u) => { cap[u] = {}; origCap[u] = {}; nodes.forEach((v) => { cap[u][v] = 0; origCap[u][v] = 0; }); });
      edges.forEach((e) => {
        cap[e.u][e.v] += e.w; origCap[e.u][e.v] += e.w;
        cap[e.v][e.u] += e.rev; origCap[e.v][e.u] += e.rev;
      });

      let maxFlow = 0;
      const augSteps = [];
      let guard = 0;
      while (guard++ < 500) {
        // BFS for shortest augmenting path
        const par = {};
        const q = [src];
        par[src] = src;
        while (q.length && !(snk in par)) {
          const u = q.shift();
          for (const v of nodes) {
            if (!(v in par) && cap[u][v] > 1e-9) {
              par[v] = u;
              q.push(v);
            }
          }
        }
        if (!(snk in par)) break;
        let bn = Infinity, v = snk;
        const path = [];
        while (v !== src) {
          const u = par[v];
          path.unshift(v);
          bn = Math.min(bn, cap[u][v]);
          v = u;
        }
        path.unshift(src);
        v = snk;
        while (v !== src) {
          const u = par[v];
          cap[u][v] -= bn;
          cap[v][u] += bn;
          v = u;
        }
        maxFlow += bn;
        augSteps.push([augSteps.length + 1, path.join(' → '), { v: fmt(bn, 2), cls: 'mono-ltr' }, { v: fmt(maxFlow, 2), cls: 'mono-ltr' }]);
      }

      // Min-cut reachable set S from src in final residual graph
      const reach = new Set([src]);
      const bfs = [src];
      while (bfs.length) {
        const u = bfs.shift();
        nodes.forEach((v) => { if (!reach.has(v) && cap[u][v] > 1e-9) { reach.add(v); bfs.push(v); } });
      }
      const cutEdges = [], flowRows = [];
      const hiSet = new Set();
      edges.forEach((e, idx) => {
        const net = origCap[e.u][e.v] - cap[e.u][e.v];
        const flowUV = Math.max(0, net);
        if (flowUV > 1e-9) hiSet.add(idx);
        const isCut = reach.has(e.u) && !reach.has(e.v);
        if (isCut) cutEdges.push(`${e.u}→${e.v}`);
        flowRows.push({
          cls: isCut ? 'cell-highlight' : '',
          cells: [`${esc(e.u)} → ${esc(e.v)}`, { v: fmt(origCap[e.u][e.v], 2), cls: 'mono-ltr' }, { v: fmt(flowUV, 2), cls: 'mono-ltr' }, isCut ? tr('قطع أدنى (مشبعة)', 'Min-Cut') : (flowUV >= origCap[e.u][e.v] - 1e-9 && origCap[e.u][e.v] > 0 ? tr('مشبعة', 'Saturated') : '—')]
        });
      });

      const svg = drawGraphSVG({
        nodes, edges, directed: true, highlightSet: hiSet,
        labelFn: (e) => `${fmt(Math.max(0, origCap[e.u][e.v] - cap[e.u][e.v]), 0)}/${fmt(origCap[e.u][e.v], 0)}`,
        title: tr('التدفق الأقصى (Flow / Capacity)', 'Maximum Flow (Flow / Cap)')
      });
      showResult(kpiHtml([
        { label: tr('التدفق الأقصى', 'Maximum Flow'), value: fmt(maxFlow, 2) },
        { label: tr('عدد مسارات الزيادة', 'Augmenting Paths'), value: String(augSteps.length) },
        { label: tr('وصلات القطع الأدنى', 'Min-Cut Edges'), value: cutEdges.join(', ') || '—' }
      ]) + svg +
        `<h3>${tr('توزيع التدفق على الوصلات', 'Edge Flows')}</h3>` + tableHtml([tr('الوصلة', 'Edge'), tr('السعة', 'Capacity'), tr('التدفق', 'Flow'), tr('الحالة', 'Status')], flowRows) +
        (augSteps.length ? `<h3>${tr('مسارات الزيادة (Edmonds-Karp)', 'Augmenting Paths')}</h3>` + tableHtml(['#', tr('المسار', 'Path'), tr('التدفق المضاف', 'Bottleneck'), tr('التراكمي', 'Total')], augSteps) : ''));
    }, () => {
      st.mfN = 6; renderMaxFlow(root);
      el('mfSrc').value = 'S'; el('mfSnk').value = 'T';
      [['S', 'A', 10, 0], ['S', 'B', 5, 0], ['A', 'B', 15, 0], ['A', 'T', 10, 0], ['B', 'T', 5, 0], ['A', 'C', 0, 0]].forEach((r, i) => {
        el(`mf_u_${i}`).value = r[0]; el(`mf_v_${i}`).value = r[1]; el(`mf_w_${i}`).value = r[2]; el(`mf_r_${i}`).value = r[3];
      });
    }, () => clearInputsIn(root.querySelector('.panel')));
  }

  function render(root) {
    const tabs = makeSubTabs([
      { id: 'mst', ar: 'الشجرة الممتدة الصغرى', en: 'MST (Kruskal)' },
      { id: 'shortest', ar: 'أقصر مسار', en: 'Shortest Route' },
      { id: 'maxflow', ar: 'التدفق الأقصى', en: 'Max Flow' }
    ], activeTab, (id) => { activeTab = id; render(root); }, 'netSubTabs');

    root.innerHTML = tabs.html + '<div id="netBody"></div>';
    tabs.bind(root);
    const body = root.querySelector('#netBody');
    if (activeTab === 'mst') renderMST(body);
    else if (activeTab === 'shortest') renderShortest(body);
    else renderMaxFlow(body);
  }

  registerModel('networks', {
    arName: 'تحليل الشبكات', arShort: 'الشجرة الصغرى، أقصر مسار، التدفق الأقصى',
    enName: 'Networks', enShort: 'MST, Shortest Route, Max Flow'
  }, render);
})();
