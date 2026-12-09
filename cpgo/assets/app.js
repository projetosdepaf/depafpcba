/* Monitor PPA PCBA — front-end estático, sem dependências.
   Dados em /data/*.json, gerados por scripts/build.py + scripts/ds.py a partir da planilha de monitoramento. */
(() => {
  'use strict';

  // ---------- estado ----------
  const S = { year: 2026, comp: '', usp: '', stage: '', view: 'arvore', order: 'cadeia', sort: 'risco', path: [], aberto: new Set(), det: null };
  const D = {};
  const STAGES = ['Não iniciada', 'Iniciada', 'Em execução', 'Concluída', 'Descontinuada', 'Sem registro'];
  const FILL = { 'Não iniciada': 0, 'Iniciada': 0.25, 'Em execução': 0.5, 'Concluída': 1 };
  const TIME = { 2024: 0.25, 2025: 0.5, 2026: 0.75, 2027: 1 };
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const nf = new Intl.NumberFormat('pt-BR');
  const pf = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });
  const pf1 = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
  const f2 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };

  // ---------- geometria ----------
  const pt = (cx, cy, r, f) => { const a = f * 2 * Math.PI - Math.PI / 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  const arc = (cx, cy, r, f) => {
    if (f <= 0) return '';
    if (f >= 1) return `M${cx},${cy - r} A${r},${r} 0 1 1 ${cx - 0.01},${cy - r} Z`;
    const [x, y] = pt(cx, cy, r, f);
    return `M${cx},${cy - r} A${r},${r} 0 ${f > 0.5 ? 1 : 0} 1 ${x.toFixed(2)},${y.toFixed(2)}`;
  };
  const pie = (cx, cy, r, f) => {
    if (f <= 0) return '';
    if (f >= 1) return `M${cx},${cy - r} A${r},${r} 0 1 1 ${cx - 0.01},${cy - r} Z`;
    const [x, y] = pt(cx, cy, r, f);
    return `M${cx},${cy} L${cx},${cy - r} A${r},${r} 0 ${f > 0.5 ? 1 : 0} 1 ${x.toFixed(2)},${y.toFixed(2)} Z`;
  };

  // Círculo de entrega: anel = tempo do PPA; miolo = etapa.
  const glyph = (stage, time, label) => {
    const s = sv('svg', { viewBox: '0 0 40 40', role: 'img' });
    s.setAttribute('aria-label', label || stage);
    s.append(sv('circle', { class: 'g-track', cx: 20, cy: 20, r: 17, 'stroke-width': 4 }));
    if (time > 0) s.append(sv('path', { class: 'g-time', d: arc(20, 20, 17, time), 'stroke-width': 4 }));
    const hole = sv('circle', { class: 'g-hole', cx: 20, cy: 20, r: 12 });
    if (stage === 'Não iniciada') hole.classList.add('risk');
    if (stage === 'Sem registro') hole.classList.add('none');
    s.append(hole);
    const f = FILL[stage];
    if (f) s.append(sv('path', { class: 'g-core', d: pie(20, 20, 12, f) }));
    if (stage === 'Descontinuada') s.append(sv('line', { class: 'g-slash', x1: 11, y1: 29, x2: 29, y2: 11 }));
    return s;
  };
  const shape = (kind) => {
    const s = sv('svg', { viewBox: '0 0 20 20', class: 'node-ic', 'aria-hidden': 'true' });
    if (kind === 'comp') s.append(sv('rect', { x: 4, y: 4, width: 12, height: 12, transform: 'rotate(45 10 10)', class: 'sh-comp' }));
    else if (kind === 'ini') s.append(sv('rect', { x: 4, y: 4, width: 12, height: 12, class: 'sh-ini' }));
    else if (kind === 'root') { s.append(sv('rect', { x: 5, y: 5, width: 10, height: 10, transform: 'rotate(45 10 10)', class: 'sh-comp' })); s.append(sv('circle', { cx: 10, cy: 10, r: 2.4, fill: 'var(--gold)' })); }
    else s.append(sv('circle', { cx: 10, cy: 10, r: 3, fill: 'var(--muted)' }));
    return s;
  };

  // ---------- dados ----------
  // Status no ano. Sem registro no ano, uma entrega já concluída ou descontinuada mantém o estado final.
  // Situação da entrega em um ano. A planilha só anota o que mudou: ano em branco ou "0" depois de um avanço não
  // quer dizer que voltou ao início. Por isso o status nunca recua em relação ao ano anterior (a não ser
  // descontinuada). A planilha original continua visível no detalhe da entrega.
  const ORD = { 'Sem registro': -1, 'Não iniciada': 0, 'Iniciada': 1, 'Em execução': 2, 'Concluída': 3 };
  const st = (e, y = S.year) => {
    y = Math.min(y, 2026);
    const raw = e['status_' + y];
    if (y === 2024) return raw;
    const before = st(e, y - 1);
    if (before === 'Descontinuada') return before;
    if (raw === 'Descontinuada') return raw;
    return (ORD[raw] ?? -1) >= (ORD[before] ?? -1) ? raw : before;
  };
  const carried = (e, y) => y > 2024 && st(e, y) !== e['status_' + Math.min(y, 2026)];
  // Situação agrupada, como nos cartões do topo: "iniciada" e "em execução" contam juntas como "em andamento".
  const grp = (e) => { const x = st(e); return x === 'Iniciada' || x === 'Em execução' ? 'Em andamento' : x; };
  const passBase = (r) => (!S.comp || r.id_compromisso === S.comp) && (!S.usp || r.usp === S.usp);
  const pass = (r) => passBase(r) && (!S.stage || grp(r) === S.stage);
  const ents = () => D.entregas.filter(pass);
  const progress = (rows) => rows.length ? rows.reduce((a, e) => a + (FILL[st(e)] ?? 0), 0) / rows.length : 0;
  const fmtInd = (v, u) => v == null ? '—' : u === '%' ? pf1.format(v) : u === 'razão' ? f2.format(v) : nf.format(v);
  const plural = (n, a, b) => `${nf.format(n)} ${n === 1 ? a : b}`;

  const fmtMeta = (m) => {
    if (m == null) return '—';
    const t = String(m).trim();
    if (/^NS\*?$/i.test(t)) return 'Não se aplica';
    const k = t.match(/^(\d+)\*\s*\((.*)\)$/);
    if (k) return `${k[1]} · ${k[2].charAt(0).toLowerCase()}${k[2].slice(1)}`;
    return t;
  };

  // ---------- painel lateral e topo ----------
  const markO = () => {
    const E = ents();
    const target = { t: TIME[S.year], c: E.length ? E.filter((e) => st(e) === 'Concluída').length / E.length : 0 };
    const t = $('.wo-time'), c = $('.wo-core');
    const from = markO.cur || { t: 0, c: 0 };
    const draw = (p) => { t.setAttribute('d', arc(50, 50, 40, p.t)); c.setAttribute('d', pie(50, 50, 27, p.c)); };
    if (reduce) { draw(target); markO.cur = target; return; }
    const t0 = performance.now(), dur = 800;
    cancelAnimationFrame(markO.raf);
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur), ease = 1 - Math.pow(1 - k, 3);
      const p = { t: from.t + (target.t - from.t) * ease, c: from.c + (target.c - from.c) * ease };
      draw(p); markO.cur = p;
      if (k < 1) markO.raf = requestAnimationFrame(step);
    };
    markO.raf = requestAnimationFrame(step);
  };

  const renderTop = () => {
    $$('[data-year]').forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.year) === S.year)));
    $('#f-clear').hidden = !S.comp && !S.usp && !S.stage;
    $('#f-reset').hidden = !S.comp && !S.usp && !S.stage && !S.path.length && !S.det;
    const lg = $('#lg-ent'); const old = lg.querySelector('svg'); if (old) old.remove(); lg.prepend(glyph('Em execução', TIME[S.year], 'Entrega'));
    // os cartões contam o recorte sem a situação escolhida, para dar para trocar de um para outro (filtro cruzado)
    const E = D.entregas.filter(passBase); const n = (f) => E.filter(f).length;
    const items = [
      ['Concluída', n((e) => st(e) === 'Concluída'), 'concluídas', 'Concluída'],
      ['Em execução', n((e) => ['Iniciada', 'Em execução'].includes(st(e))), 'em andamento', 'Em andamento'],
      ['Não iniciada', n((e) => st(e) === 'Não iniciada'), 'não iniciadas', 'Não iniciada'],
      ['Sem registro', n((e) => st(e) === 'Sem registro'), 'sem registro', 'Sem registro'],
      ['Descontinuada', n((e) => st(e) === 'Descontinuada'), 'descontinuadas', 'Descontinuada'],
    ].filter((x, i) => i < 3 || x[1] > 0 || x[3] === S.stage);
    const k = $('#kpis'); k.replaceChildren(); k.classList.toggle('filtrando', !!S.stage);
    const pick = (stage) => { S.stage = S.stage === stage ? '' : stage; S.path = []; render(); };
    const tot = h('button', 'kpi total'); tot.type = 'button'; tot.setAttribute('aria-pressed', String(!S.stage)); tot.title = 'Mostrar todas as situações';
    tot.append(h('b', null, nf.format(E.length)), h('span', null, `entregas · ${S.year}`)); tot.addEventListener('click', () => { S.stage = ''; S.path = []; render(); }); k.append(tot);
    items.forEach(([stg, v, lab, key]) => {
      const d = h('button', 'kpi'); d.type = 'button'; d.setAttribute('aria-pressed', String(S.stage === key)); d.title = `Filtrar por: ${lab}`;
      d.append(glyph(stg, TIME[S.year], stg), h('b', null, nf.format(v)), h('span', null, lab)); d.addEventListener('click', () => pick(key)); k.append(d);
    });
    markO();
  };

  const renderCrumb = (labels) => {
    const c = $('#crumb'); c.replaceChildren();
    if (!labels.length) { c.textContent = ''; return; }
    labels.forEach((l, i) => { if (i) c.append(document.createTextNode(' › ')); c.append(h(i === labels.length - 1 ? 'b' : 'span', null, l)); });
  };

  // ---------- árvore de decomposição ----------
  const LV = {
    comp: { title: 'Compromissos', icon: 'comp', key: (r) => r.id_compromisso, label: (r) => r.compromisso, code: (r) => r.cod_compromisso },
    ini: { title: 'Iniciativas', icon: 'ini', key: (r) => r.id_iniciativa, label: (r) => r.iniciativa, code: (r) => r.cod_iniciativa },
    usp: { title: 'Unidades (USP)', icon: 'cut', key: (r) => r.usp || 'Sem USP', label: (r) => r.usp || 'Sem USP' },
    stage: { title: 'Etapas', icon: 'stage', key: (r) => st(r), label: (r) => st(r) },
    ent: { title: 'Entregas', icon: 'ent', key: (r) => r.id_entrega, label: (r) => r.entrega, leaf: true },
  };
  const ORDERS = { cadeia: ['comp', 'ini', 'ent'], usp: ['usp', 'comp', 'ent'], status: ['stage', 'usp', 'ent'] };

  // Números que a planilha traz junto do status: quantidade informada contra a meta do PPA e o indicador da linha.
  const fmtN = (v, un) => (v == null ? '—' : un === '%' ? pf1.format(v) : f2.format(v));
  const numerosEntrega = (e) => {
    const box = h('div', 'nums'); let tem = false;
    const q = e.qtd || {}; const anos = [2024, 2025, 2026].filter((y) => q[y] != null);
    if (e.meta_num != null && anos.length) {
      // a planilha escreve ora o total que já existe (2, 3, 4 = hoje são 4), ora o que entrou no ano (4, 1, 0 = 5)
      const anual = e.qtd_tipo === 'anual'; const total = e.qtd_total;
      const lista = anos.map((y) => `${y}: ${nf.format(q[y])}`).join(' · ');
      const rotulo = anual ? 'Soma dos anos' : 'Posição mais recente';
      const resumo = total > e.meta_num ? `${rotulo}: ${nf.format(total)}, acima da meta do PPA de ${nf.format(e.meta_num)}.`
        : `${rotulo}: ${nf.format(total)} de ${nf.format(e.meta_num)} da meta do PPA (${pf.format(total / e.meta_num)}).`;
      const p = h('p', 'nums-l'); p.append(h('b', null, anual ? 'Quantidade por ano: ' : 'Total informado em cada ano: '), document.createTextNode(`${lista}. ${resumo}`));
      box.append(p); tem = true;
    }
    const blocoInd = (rotulo, explica, lista) => {
      const ids = Array.from(new Set(lista.map((r) => r.id_indicador)));
      ids.forEach((id) => {
        const ind = lista.filter((r) => r.id_indicador === id).sort((a, z) => a.ano - z.ano); const un = ind[0].unidade;
        const p = h('p', 'nums-l'); p.append(h('b', null, `${rotulo}: `), document.createTextNode(`${ind[0].curto}. Meta do PPA: ${fmtN(ind[0].meta_ppa, un)}${ind[0].polaridade === -1 ? ' (quanto menor, melhor)' : ''}.`)); box.append(p);
        box.append(h('p', 'nums-x', `${explica} Na planilha: “${ind[0].indicador.trim().replace(/\s*-\s*$/, '')}”.`));
        const ul = h('ul', 'nums-i');
        ind.forEach((r) => {
          const pol = r.polaridade === -1 ? -1 : 1; let v = '';
          // apuração parcial (2026, corte em 30/06) não é comparada com a meta do ano inteiro
          if (r.apuracao_parcial) v = ' · apuração parcial até 30/06, sem comparar com a meta anual';
          else if (r.apurado != null && r.planejado != null) { const ok = pol > 0 ? r.apurado >= r.planejado : r.apurado <= r.planejado; v = ok ? ' · dentro do planejado' : ' · fora do planejado'; }
          const ns = r.planejado == null && r.apurado == null;
          ul.append(h('li', null, ns ? `${r.ano}: NS · não se apurava no período` : `${r.ano}: planejado ${r.planejado == null ? 'NS' : fmtN(r.planejado, un)} · apurado ${r.apurado == null ? 'sem apuração' : fmtN(r.apurado, un)}${v}`));
          if (r.nota) ul.append(h('li', 'nota', r.nota));
        });
        box.append(ul); tem = true;
      });
    };
    blocoInd('Indicador desta entrega', 'Mede o que a própria entrega faz.', D.indicadores.filter((r) => r.tipo === 'entrega' && r.entregas.includes(e.id_entrega)));
    if (e.ind_ns) { box.append(h('p', 'nums-l', 'Sem indicador de compromisso: a planilha marca NS nesta entrega.')); tem = true; }
    blocoInd('Resultado da iniciativa', 'Mede o efeito do conjunto das entregas da iniciativa, não só desta.', D.indicadores.filter((r) => r.tipo === 'resultado' && r.id_iniciativa === e.id_iniciativa));
    return tem ? box : null;
  };

  const detailCard = (e) => {
    const c = h('article', 'detail-card');
    c.append(h('h3', null, e.entrega));
    const dl = h('dl', 'facts');
    [['Compromisso', `${e.cod_compromisso} · ${e.compromisso}`], ['Iniciativa', `${e.cod_iniciativa} · ${e.iniciativa}`], ['USP', e.usp_inferida ? `${e.usp} (em branco na planilha; atribuída pelo bloco em que a entrega está)` : (e.usp || '—')], ['Meta PPA', fmtMeta(e.meta_ppa)]]
      .forEach(([k, v]) => dl.append(h('dt', null, k), h('dd', null, v)));
    c.append(dl);
    const yrs = h('div', 'yrs');
    [2024, 2025, 2026].forEach((y) => {
      const s = st(e, y); const raw = e['texto_' + y];
      const row = h('div', 'yr' + (y > S.year ? ' future' : ''));
      const t = h('div', 'yr-t' + (raw ? '' : ' nil')); t.append(h('small', null, carried(e, y) ? `${s} · mantido do ano anterior` : s), document.createTextNode(raw || '—'));
      row.append(glyph(s, TIME[y], `${y}: ${s}`), h('span', 'yr-y', String(y)), t);
      yrs.append(row);
    });
    c.append(yrs);
    const nums = numerosEntrega(e); if (nums) c.append(nums);
    if (e.observacao) { const o = h('p', 'buy'); o.append(document.createTextNode('Observação: '), h('b', null, e.observacao)); c.append(o); }
    D.processos.filter((p) => p.id_entrega === e.id_entrega).forEach((p) => { const b = h('p', 'buy'); b.append(document.createTextNode('Aquisição: '), h('b', null, p.etapa), document.createTextNode(` · ${p.objeto}`)); c.append(b); });
    return c;
  };

  const renderDecomp = () => {
    const box = $('#decomp'); box.replaceChildren();
    const E = ents();
    if (!E.length) { box.append(h('p', 'empty', 'Nenhuma entrega nesse recorte.')); renderCrumb([]); return; }
    const levels = ORDERS[S.order].map((k) => LV[k]);
    const links = []; const crumb = [];
    const col = (title, n, cls) => { const c = h('div', 'col' + (cls ? ' ' + cls : '')); const hd = h('div', 'col-h'); hd.append(h('strong', null, title)); if (n != null) hd.append(h('span', null, n)); c.append(hd); box.append(c); return c; };
    const dots = (rows) => { const d = h('div', 'dots'); rows.slice().sort((a, b) => (FILL[st(b)] ?? -1) - (FILL[st(a)] ?? -1)).forEach((e) => d.append(glyph(st(e), TIME[S.year], `${e.entrega}: ${st(e)}`))); return d; };
    const meta = (rows) => { const m = h('div', 'node-meta'); m.append(h('b', null, nf.format(rows.filter((e) => st(e) === 'Concluída').length)), document.createTextNode(` de ${plural(rows.length, 'entrega concluída', 'entregas concluídas')}`)); return m; };

    const rc = col('Programa');
    const root = h('div', 'node root'); root.append(shape('root'), h('span', 'node-nm', '437 · Bahia mais Segura'), meta(E), dots(E));
    rc.append(root);
    let parent = root, rows = E;

    for (let k = 0; k < levels.length; k++) {
      const lv = levels[k];
      const groups = Array.from(rows.reduce((m, r) => { const key = lv.key(r); if (!m.has(key)) m.set(key, []); m.get(key).push(r); return m; }, new Map()), ([key, rs]) => ({ key, rs }));
      groups.sort(S.sort === 'risco' ? (a, b) => (progress(a.rs) - progress(b.rs)) || String(a.key).localeCompare(String(b.key)) : (a, b) => String(a.key).localeCompare(String(b.key), 'pt-BR', { numeric: true }));
      if (S.path[k] != null && !groups.some((g) => g.key === S.path[k])) S.path = S.path.slice(0, k);
      const c = col(lv.title, nf.format(groups.length));
      const sel = S.path[k];
      let selNode = null, selGroup = null;
      groups.forEach((g) => {
        const b = h('button', 'node'); b.type = 'button';
        const on = g.key === sel; b.setAttribute('aria-pressed', String(on));
        if (sel != null && !on) b.classList.add('dim');
        const r0 = g.rs[0];
        if (lv.leaf) {
          const gl = glyph(st(r0), TIME[S.year]); gl.classList.add('node-ic'); b.append(gl);
          b.append(h('span', 'node-nm', lv.label(r0)), h('div', 'node-meta', `${r0.usp || 'Sem USP'} · ${st(r0)}`));
          const tr = h('div', 'traj'); [2024, 2025, 2026].filter((y) => y <= S.year).forEach((y) => tr.append(glyph(st(r0, y), TIME[y], `${y}: ${st(r0, y)}`))); b.append(tr);
        } else {
          if (lv.icon === 'stage') { const gl = glyph(g.key, TIME[S.year]); gl.classList.add('node-ic'); b.append(gl); } else b.append(shape(lv.icon));
          const nm = h('span', 'node-nm'); if (lv.code) nm.append(h('span', 'node-code', lv.code(r0))); nm.append(document.createTextNode(lv.label(r0))); b.append(nm);
          b.append(meta(g.rs));
          if (lv === LV.ini) {
            const res = D.indicadores.filter((r) => r.id_iniciativa === g.key && r.tipo === 'resultado');
            const ult = res.filter((r) => r.ano <= S.year && r.apurado != null).sort((a, z) => z.ano - a.ano)[0];
            if (res.length) {
              const m = h('div', 'node-meta resultado'); m.append(h('small', null, 'Resultado da iniciativa'), h('span', null, res[0].curto));
              if (ult) m.append(h('span', null, `${ult.ano}${ult.apuracao_parcial ? ' (parcial)' : ''}: ${fmtInd(ult.apurado, ult.unidade)} apurado, ${fmtInd(ult.planejado, ult.unidade)} planejado`));
              else m.append(h('span', null, 'sem apuração até aqui'));
              b.append(m);
            }
          }
          b.append(dots(g.rs));
        }
        b.addEventListener('click', () => { S.path = S.path.slice(0, k); if (!on) S.path[k] = g.key; renderDecomp(); requestAnimationFrame(scrollToEnd); });
        b.addEventListener('mouseenter', () => { const l = links.find((x) => x.to === b); if (l) l.el.classList.add('lit'); b.classList.add('lit'); });
        b.addEventListener('mouseleave', () => { const l = links.find((x) => x.to === b); if (l) l.el.classList.remove('lit'); b.classList.remove('lit'); });
        c.append(b);
        links.push({ from: parent, to: b, on });
        if (on) { selNode = b; selGroup = g; }
      });
      if (!selGroup) break;
      const r0 = selGroup.rs[0];
      crumb.push(lv.code ? `${lv.code(r0)} ${lv.label(r0)}` : lv.label(r0));
      if (lv.leaf) { const dc = col('Detalhe', null, 'detail'); const card = detailCard(r0); dc.append(card); links.push({ from: selNode, to: card, on: true }); break; }
      parent = selNode; rows = selGroup.rs;
    }
    renderCrumb(crumb);

    const base = box.getBoundingClientRect();
    const svg = sv('svg', { class: 'links', width: box.scrollWidth, height: box.scrollHeight, 'aria-hidden': 'true' });
    links.forEach((l) => {
      const a = l.from.getBoundingClientRect(), b = l.to.getBoundingClientRect();
      const sx = a.right - base.left, sy = a.top - base.top + Math.min(a.height / 2, 30);
      const tx = b.left - base.left, ty = b.top - base.top + Math.min(b.height / 2, 30);
      const dx = (tx - sx) / 2;
      const p = sv('path', { d: `M${sx},${sy} C${sx + dx},${sy} ${tx - dx},${ty} ${tx},${ty}` });
      if (l.on) p.classList.add('on');
      l.el = p; svg.append(p);
    });
    box.prepend(svg);
  };
  const scrollToEnd = () => { const sc = $('.decomp-scroll'); if (sc) sc.scrollTo({ left: sc.scrollWidth, behavior: reduce ? 'auto' : 'smooth' }); };


  // ---------- visões: barras por USP e matriz ano a ano ----------
  const GRUPOS = [['Concluída', 'concluídas', 'g-conc'], ['Em andamento', 'em andamento', 'g-and'], ['Não iniciada', 'não iniciadas', 'g-nao'], ['Sem registro', 'sem registro', 'g-sem'], ['Descontinuada', 'descontinuadas', 'g-desc']];
  const grpY = (e, y) => { const x = st(e, y); return x === 'Iniciada' || x === 'Em execução' ? 'Em andamento' : x; };
  const corDe = (g) => (GRUPOS.find((x) => x[0] === g) || ['', '', 'g-sem'])[2];
  const legenda = () => { const lg = h('div', 'v-lg'); GRUPOS.forEach(([, lab, cls]) => { const i = h('span'); i.append(h('i', cls), document.createTextNode(lab)); lg.append(i); }); return lg; };

  const renderUsp = () => {
    const box = $('#v-usp'); box.replaceChildren();
    const E = ents();
    box.append(h('h2', 'v-t', `Entregas por unidade responsável (USP), situação no fim de ${S.year}`));
    box.append(legenda());
    // As barras mostram todas as unidades (só o compromisso recorta); a unidade e a situação escolhidas
    // ficam acesas e o resto apagado, e a lista abaixo traz as entregas do recorte (filtro cruzado).
    const todas = D.entregas.filter((e) => !S.comp || e.id_compromisso === S.comp);
    const por = new Map(); todas.forEach((e) => { const u = e.usp || 'Sem USP'; if (!por.has(u)) por.set(u, []); por.get(u).push(e); });
    const lin = [...por.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
    const max = Math.max(1, ...lin.map((x) => x[1].length));
    const escolher = (u, g) => {
      const mesmo = S.usp === u && S.stage === g;
      S.usp = mesmo ? '' : u; S.stage = mesmo ? '' : g; S.det = null; S.path = [];
      $('#f-usp').value = S.usp; render();
      if (!mesmo) requestAnimationFrame(() => { const l = $('#v-lista'); if (l) l.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' }); });
    };
    const tab = h('div', 'v-barras' + (S.usp || S.stage ? ' filtrando' : ''));
    lin.forEach(([u, rs]) => {
      const row = h('div', 'v-row' + (S.usp === u ? ' on' : ''));
      const nome = h('button', 'v-u', u); nome.type = 'button'; nome.title = `Ver todas as entregas de ${u}`;
      nome.addEventListener('click', () => escolher(u, ''));
      row.append(nome);
      const bar = h('div', 'v-bar'); bar.style.width = `${(rs.length / max) * 100}%`;
      GRUPOS.forEach(([g, lab, cls]) => {
        const n = rs.filter((e) => grpY(e, S.year) === g).length; if (!n) return;
        const aceso = (!S.usp || S.usp === u) && (!S.stage || S.stage === g);
        const seg = h('button', 'v-seg ' + cls + (aceso ? '' : ' apagado')); seg.type = 'button'; seg.style.flex = String(n);
        seg.title = S.usp === u && S.stage === g ? `${u}: ${n} ${lab} · clique de novo para desfazer` : `${u}: ${n} ${lab} · ver quais são`;
        seg.setAttribute('aria-pressed', String(S.usp === u && S.stage === g)); seg.textContent = n;
        seg.addEventListener('click', () => escolher(u, g));
        bar.append(seg);
      });
      row.append(bar, h('span', 'v-n', nf.format(rs.length)));
      tab.append(row);
    });
    if (!lin.length) tab.append(h('p', 'empty', 'Nenhuma entrega nesse recorte.'));
    box.append(tab);

    if (!S.usp && !S.stage) { box.append(h('p', 'v-s v-dica', 'Clique num pedaço da barra para ver quais entregas estão ali, ou no nome da unidade para ver todas as dela.')); return; }
    const lista = h('div', 'v-lista'); lista.id = 'v-lista';
    const g = GRUPOS.find((x) => x[0] === S.stage);
    const cab = h('div', 'v-lista-cab');
    cab.append(h('h3', null, `${plural(E.length, 'entrega', 'entregas')}${S.usp ? ` · ${S.usp}` : ''}${g ? ` · ${g[1]}` : ''}`));
    const volta = h('button', 'ghost', 'Voltar ao início'); volta.type = 'button'; volta.addEventListener('click', limparTudo);
    cab.append(volta); lista.append(cab);
    const ul = h('ul', 'v-ents');
    E.slice().sort((a, b) => String(a.cod_compromisso).localeCompare(String(b.cod_compromisso)) || String(a.cod_iniciativa).localeCompare(String(b.cod_iniciativa))).forEach((e) => {
      const li = h('li', S.det === e.id_entrega ? 'sel' : null);
      const b = h('button', 'v-ent'); b.type = 'button'; b.setAttribute('aria-expanded', String(S.det === e.id_entrega));
      const gy = grpY(e, S.year);
      b.append(h('span', 'm-chip ' + corDe(gy), st(e, S.year)), h('span', 'v-ent-n', e.entrega), h('small', null, `${e.cod_compromisso} · ${e.compromisso} › ${e.cod_iniciativa} · ${e.iniciativa}${S.usp ? '' : ` · ${e.usp || 'Sem USP'}`}`));
      b.addEventListener('click', () => { S.det = S.det === e.id_entrega ? null : e.id_entrega; renderUsp(); });
      li.append(b);
      if (S.det === e.id_entrega) li.append(detailCard(e));
      ul.append(li);
    });
    if (!E.length) ul.append(h('li', 'empty', 'Nenhuma entrega nesse recorte.'));
    lista.append(ul); box.append(lista);
  };
  // volta ao estado de abertura: sem compromisso, unidade, situação ou entrega escolhida
  const limparTudo = () => { S.comp = ''; S.usp = ''; S.stage = ''; S.det = null; S.path = []; $('#f-comp').value = ''; $('#f-usp').value = ''; render(); };

  const renderMatriz = () => {
    const box = $('#v-matriz'); box.replaceChildren();
    const E = ents(); const anos = [2024, 2025, 2026];
    box.append(h('h2', 'v-t', 'Situação de cada entrega, ano a ano'));
    box.append(legenda());
    const wrap = h('div', 'm-wrap'); const t = h('table', 'm-tab');
    const thead = h('thead'); const hd = h('tr'); hd.append(h('th', null, 'Compromisso · Iniciativa · Entrega')); anos.forEach((y) => hd.append(h('th', y === S.year ? 'on' : null, String(y)))); thead.append(hd); t.append(thead);
    const tb = h('tbody');
    const resumo = (rs, y) => { const c = rs.filter((e) => grpY(e, y) === 'Concluída').length; const td = h('td', 'm-res', `${c} de ${rs.length}`); td.title = `${c} de ${rs.length} entregas concluídas em ${y}`; return td; };
    const grupo = (rs, key) => { const m = new Map(); rs.forEach((e) => { const k = key(e); if (!m.has(k)) m.set(k, []); m.get(k).push(e); }); return [...m.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0]))); };
    const toggle = (txt, aberto, k) => { const b = h('button', 'm-tg', `${aberto ? '▾' : '▸'} ${txt}`); b.type = 'button'; b.setAttribute('aria-expanded', String(aberto)); b.addEventListener('click', () => { if (aberto) S.aberto.delete(k); else S.aberto.add(k); renderMatriz(); }); return b; };
    grupo(E, (e) => e.id_compromisso).forEach(([cid, rc]) => {
      const kc = 'c:' + cid, ac = S.aberto.has(kc);
      const trc = h('tr', 'm-c'); const th = h('th'); th.append(toggle(`${rc[0].cod_compromisso} · ${rc[0].compromisso}`, ac, kc)); trc.append(th); anos.forEach((y) => trc.append(resumo(rc, y))); tb.append(trc);
      if (!ac) return;
      grupo(rc, (e) => e.id_iniciativa).forEach(([iid, ri]) => {
        const ki = 'i:' + iid, ai = S.aberto.has(ki);
        const tri = h('tr', 'm-i'); const th2 = h('th'); th2.append(toggle(`${ri[0].cod_iniciativa} · ${ri[0].iniciativa}`, ai, ki)); tri.append(th2); anos.forEach((y) => tri.append(resumo(ri, y))); tb.append(tri);
        if (!ai) return;
        ri.forEach((e) => {
          const tr = h('tr', 'm-e' + (S.det === e.id_entrega ? ' sel' : '')); const th3 = h('th'); const b3 = h('button', 'm-en', e.entrega); b3.type = 'button';
          b3.addEventListener('click', () => { S.det = S.det === e.id_entrega ? null : e.id_entrega; renderMatriz(); }); th3.append(b3); tr.append(th3);
          anos.forEach((y) => { const g = grpY(e, y); const td = h('td'); td.append(h('span', 'm-chip ' + corDe(g), st(e, y))); if (carried(e, y)) td.append(h('small', null, 'mantido do ano anterior')); tr.append(td); });
          tb.append(tr);
          if (S.det === e.id_entrega) { const trd = h('tr', 'm-det'); const td = h('td'); td.colSpan = 4; td.append(detailCard(e)); trd.append(td); tb.append(trd); }
        });
      });
    });
    t.append(tb); wrap.append(t); box.append(wrap);
    if (!E.length) box.append(h('p', 'empty', 'Nenhuma entrega nesse recorte.'));
  };

  const renderVista = () => {
    $$('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === S.view)));
    $('.decomp-scroll').hidden = S.view !== 'arvore'; $('#arv-ctl').hidden = S.view !== 'arvore';
    $('#v-usp').hidden = S.view !== 'usp'; $('#v-matriz').hidden = S.view !== 'matriz';
    if (S.view === 'arvore') renderDecomp(); else if (S.view === 'usp') renderUsp(); else renderMatriz();
  };

  const render = () => { renderTop(); renderVista(); };

  // ---------- relatório em PDF ----------
  // Página pronta para imprimir ou salvar como PDF, com o ano e o recorte da tela. Explica a cadeia
  // programa → compromisso → iniciativa → entrega e separa o andamento das entregas do que os indicadores mediram.
  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const CSS_REL = `
    @page{size:A4;margin:12mm}
    *{box-sizing:border-box}
    body{margin:0 auto;max-width:190mm;font:10.5px/1.5 "Atkinson Hyperlegible",system-ui,sans-serif;color:#1d2426;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    h1{font:700 24px/1.15 "Bricolage Grotesque",system-ui,sans-serif;margin:0 0 4px}
    h2{font:700 15px/1.25 "Bricolage Grotesque",system-ui,sans-serif;margin:22px 0 6px;padding-top:8px;border-top:1.5px solid #1d2426}
    h3{font:700 12px/1.3 system-ui,sans-serif;margin:14px 0 4px}
    h4{font:700 10.5px/1.3 system-ui,sans-serif;margin:10px 0 2px}
    p{margin:4px 0}
    .topo{color:#56625f;margin-bottom:10px}
    .quebra{page-break-before:always}
    .cadeia{display:grid;grid-template-columns:120px 1fr;gap:3px 14px;margin:8px 0}
    .cadeia dt{font-weight:700}
    .cadeia dd{margin:0;color:#33403f}
    ul.crit{padding-left:16px;margin:6px 0}
    ul.crit li{margin:4px 0}
    table{width:100%;border-collapse:collapse;margin:6px 0 10px}
    th{text-align:left;font-size:8px;letter-spacing:.05em;text-transform:uppercase;border-bottom:1.5px solid #1d2426;padding:4px 6px 4px 0;vertical-align:bottom}
    td{padding:3px 6px 3px 0;border-bottom:1px solid #e2e6e5;vertical-align:top;font-size:9.5px}
    td.n,th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
    .comp{page-break-before:always}
    .ini{margin:12px 0 4px;padding-top:6px;border-top:1px solid #9aa5a7}
    .ent{break-inside:avoid;margin:8px 0 10px;padding-left:10px;border-left:1px solid #c9d0cf}
    .ent .cab{display:flex;justify-content:space-between;gap:10px}
    .ent .cab b{font-size:10.5px}
    .cod{font-family:ui-monospace,monospace;color:#56625f;font-size:9px;margin-right:4px}
    .anos{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:4px 0}
    .anos div{font-size:9px;color:#33403f}
    .anos small{display:block;font-weight:700;color:#1d2426;font-size:9px}
    .med{font-size:9.5px;margin:3px 0;color:#33403f}
    .med b{color:#1d2426}
    .s-conc{color:#1e7d45}.s-and{color:#2b5ca8}.s-nao{color:#b23a2f}.s-sem{color:#6b7280}.s-desc{color:#6b7280;text-decoration:line-through}
    .nota{color:#56625f;font-size:9.5px}
    .graf{margin:12px 0 16px;break-inside:avoid}
    .graf figcaption{font:700 11px/1.3 system-ui,sans-serif;margin-bottom:3px}
    .graf svg{display:block;width:100%;height:auto;font-family:"Atkinson Hyperlegible",system-ui,sans-serif}
    .lg{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:8.5px;color:#56625f;margin:2px 0 6px}
    .lg span{display:inline-flex;align-items:center;gap:4px}
    .lg i{display:inline-block;width:9px;height:9px;border-radius:1.5px}
    .mult{display:grid;grid-template-columns:repeat(3,1fr);gap:10px 14px;margin-top:6px}
    .sm{break-inside:avoid;border-top:1px solid #c9d0cf;padding-top:4px}
    .sm b{display:block;font-size:9px;line-height:1.25}
    .sm small{display:block;font-size:8px;color:#56625f;line-height:1.25;margin-bottom:2px}
    .bt{position:fixed;top:10px;right:10px;padding:8px 12px;border:2px solid #1d2426;background:#fff;font-weight:700;cursor:pointer}
    @media print{.bt{display:none}}`;
  const clsSit = (g) => ({ 'Concluída': 's-conc', 'Em andamento': 's-and', 'Não iniciada': 's-nao', 'Sem registro': 's-sem', 'Descontinuada': 's-desc' }[g] || '');
  const grpDe = (x) => (x === 'Iniciada' || x === 'Em execução' ? 'Em andamento' : x);

  const relatorioHTML = () => {
    const Y = Math.min(S.year, 2026), E = D.entregas.filter(passBase);
    const recorte = [S.comp && (() => { const e = D.entregas.find((x) => x.id_compromisso === S.comp); return `compromisso ${e.cod_compromisso} · ${e.compromisso}`; })(), S.usp && `unidade ${S.usp}`].filter(Boolean).join(' e ');
    const conta = (rs, y) => { const o = { 'Concluída': 0, 'Em andamento': 0, 'Não iniciada': 0, 'Sem registro': 0, 'Descontinuada': 0 }; rs.forEach((e) => { o[grpDe(st(e, y))]++; }); return o; };
    const COLS = ['Concluída', 'Em andamento', 'Não iniciada', 'Sem registro', 'Descontinuada'];
    const linhaConta = (rot, rs, y) => { const c = conta(rs, y); return `<tr><td>${rot}</td><td class="n">${nf.format(rs.length)}</td>${COLS.map((k) => `<td class="n">${c[k] || ''}</td>`).join('')}<td class="n">${rs.length ? pf.format(c['Concluída'] / rs.length) : '—'}</td></tr>`; };
    const cabConta = (rot) => `<tr><th>${rot}</th><th class="n">Entregas</th><th class="n">Concluídas</th><th class="n">Em andamento</th><th class="n">Não iniciadas</th><th class="n">Sem registro</th><th class="n">Descontinuadas</th><th class="n">% concluídas</th></tr>`;
    const agrupa = (rs, key) => { const m = new Map(); rs.forEach((e) => { const k = key(e); if (!m.has(k)) m.set(k, []); m.get(k).push(e); }); return [...m.entries()]; };

    // ---- gráficos (SVG no próprio relatório; mesmas cores de situação do texto) ----
    const COR = { 'Concluída': '#1e7d45', 'Em andamento': '#2b5ca8', 'Não iniciada': '#b23a2f', 'Sem registro': '#c3c9cc', 'Descontinuada': '#fff' };
    const TXT = { 'Concluída': '#fff', 'Em andamento': '#fff', 'Não iniciada': '#fff', 'Sem registro': '#1d2426', 'Descontinuada': '#56625f' };
    const cut = (s, n) => { s = String(s || '').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
    const r1 = (v) => Math.round(v * 10) / 10;
    const legSit = (ks = COLS) => `<div class="lg">${ks.map((k) => `<span><i style="background:${COR[k]};${k === 'Descontinuada' ? 'border:1px dashed #56625f;' : ''}"></i>${k.toLowerCase()}</span>`).join('')}</div>`;
    const presentes = (rs, ys) => COLS.filter((k) => rs.some((e) => ys.some((y) => grpDe(st(e, y)) === k)));

    // A · barras por USP, divididas pela situação no ano escolhido
    const grafA = (rs) => {
      const lin = agrupa(rs, (e) => e.usp || 'Sem USP').sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
      if (!lin.length) return '';
      const W = 700, L = 96, R = 96, rowH = 17, bw = W - L - R, H = lin.length * rowH + 2, max = Math.max(...lin.map((x) => x[1].length));
      let s = '';
      lin.forEach(([u, es], i) => {
        const y = i * rowH + 1, c = conta(es, Y); let x = L;
        s += `<text x="${L - 6}" y="${y + 10.5}" text-anchor="end" font-size="9" fill="#1d2426">${esc(u)}</text>`;
        COLS.forEach((k) => {
          if (!c[k]) return; const w = (c[k] / max) * bw;
          s += `<rect x="${r1(x)}" y="${y}" width="${r1(Math.max(w - 1.5, 1))}" height="13" rx="1.5" fill="${COR[k]}"${k === 'Descontinuada' ? ' stroke="#56625f" stroke-dasharray="2 1.5"' : ''}/>`;
          if (w >= 12) s += `<text x="${r1(x + (w - 1.5) / 2)}" y="${y + 9.6}" text-anchor="middle" font-size="8" font-weight="700" fill="${TXT[k]}">${c[k]}</text>`;
          x += w;
        });
        s += `<text x="${W - R + 8}" y="${y + 10.5}" font-size="8.5" fill="#56625f">${es.length} · ${pf.format(c['Concluída'] / es.length)} concluídas</text>`;
      });
      return `<figure class="graf"><figcaption>Entregas por unidade responsável (USP), situação no fim de ${Y}</figcaption>${legSit(presentes(rs, [Y]))}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Entregas por USP e situação">${s}</svg></figure>`;
    };

    // B · faixa ano a ano: uma linha por entrega, um quadrado por ano
    const grafB = (rs) => {
      const comps = agrupa(rs, (e) => e.id_compromisso).sort((a, b) => a[0].localeCompare(b[0]));
      if (!comps.length) return '';
      const W = 700, rowH = 10.6, head = 16, sq = 8.2, xs = [0, 11, 22];
      let y = 12, s = `${['2024', '2025', '2026'].map((t, i) => `<text x="${xs[i] + sq / 2}" y="8" text-anchor="middle" font-size="6.5" fill="#56625f">${t.slice(2)}</text>`).join('')}`;
      comps.forEach(([, rc]) => {
        y += 4; s += `<text x="0" y="${r1(y + 9)}" font-size="8.5" font-weight="700" fill="#1d2426">${esc(rc[0].cod_compromisso)} · ${esc(rc[0].compromisso)}</text>`; y += head - 4;
        rc.slice().sort((a, b) => String(a.cod_iniciativa).localeCompare(String(b.cod_iniciativa), 'pt-BR', { numeric: true })).forEach((e) => {
          [2024, 2025, 2026].forEach((ano, i) => {
            const k = grpDe(st(e, ano));
            s += `<rect x="${xs[i]}" y="${r1(y + 1)}" width="${sq}" height="${sq}" rx="1" fill="${COR[k]}"${k === 'Descontinuada' ? ' stroke="#56625f" stroke-dasharray="1.5 1"' : ''}${carried(e, ano) ? ' opacity=".45"' : ''}><title>${ano}: ${esc(st(e, ano))}</title></rect>`;
          });
          s += `<text x="38" y="${r1(y + 8)}" font-size="7" font-family="ui-monospace,monospace" fill="#56625f">${esc(e.id_entrega)}</text><text x="60" y="${r1(y + 8)}" font-size="7.6" fill="#1d2426">${esc(cut(e.entrega, 128))}</text>`;
          y += rowH;
        });
      });
      return `<figure class="graf"><figcaption>Situação de cada entrega, ano a ano (2024, 2025, 2026)</figcaption>${legSit(presentes(rs, [2024, 2025, 2026]))}<p class="nota">Quadrado mais claro: situação mantida do ano anterior, porque a planilha não registrou mudança.</p><svg viewBox="0 0 ${W} ${r1(y + 2)}" role="img" aria-label="Situação de cada entrega por ano">${s}</svg></figure>`;
    };

    // C · quantidade informada × meta do PPA, entregas com meta numérica
    const grafC = (rc) => {
      const L0 = rc.filter((e) => e.meta_num != null && e.meta_num > 0 && e.qtd_total != null);
      if (!L0.length) return '';
      const W = 700, L = 300, bw = 250, rowH = 15, H = L0.length * rowH + 2;
      let s = '';
      L0.forEach((e, i) => {
        const y = i * rowH + 1, t = e.qtd_total, m = e.meta_num, f = Math.min(1, t / m), ok = t >= m;
        s += `<text x="0" y="${y + 9.5}" font-size="7" font-family="ui-monospace,monospace" fill="#56625f">${esc(e.id_entrega)}</text><text x="24" y="${y + 9.5}" font-size="8.3" fill="#1d2426">${esc(cut(e.entrega, 62))}</text>`;
        s += `<rect x="${L}" y="${y + 1}" width="${bw}" height="10" rx="1.5" fill="#e8eceb"/>`;
        if (f > 0) s += `<rect x="${L}" y="${y + 1}" width="${r1(Math.max(f * bw, 2))}" height="10" rx="1.5" fill="${ok ? COR['Concluída'] : '#56625f'}"/>`;
        s += `<text x="${L + bw + 8}" y="${y + 9.5}" font-size="8.3" fill="#1d2426">${nf.format(t)} de ${nf.format(m)} <tspan fill="#56625f">${t > m ? '· acima da meta' : `(${pf.format(t / m)})`}${e.qtd_tipo === 'anual' ? ' · soma dos anos' : ''}</tspan></text>`;
      });
      return `<figure class="graf"><figcaption>Quantidade informada × meta do PPA</figcaption><p class="nota">Só entregas com meta numérica e quantidade na planilha. Vale a posição mais recente; quando a planilha registra o que entrou em cada ano, vale a soma. Verde: meta alcançada.</p><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Quantidade informada em relação à meta do PPA">${s}</svg></figure>`;
    };

    // D · planejado × apurado, um quadro por indicador
    const quadro = (titulo, sub, pontos, un, extra = '') => {
      const W = 210, H = 104, xs = [52, 112, 172], vals = pontos.flatMap((p) => [p.pl, p.ap]).concat(extra && extra.ref != null ? [extra.ref] : []).filter((v) => v != null);
      const lo = Math.min(0, ...vals), hi0 = Math.max(0, ...vals), hi = hi0 === lo ? lo + 1 : hi0;
      const y = (v) => r1(80 - ((v - lo) / (hi - lo)) * 60);
      let s = `<line x1="20" x2="${W - 4}" y1="${y(0)}" y2="${y(0)}" stroke="#c9d0cf" stroke-width="1"/>`;
      if (extra && extra.ref != null) s += `<line x1="20" x2="${W - 4}" y1="${y(extra.ref)}" y2="${y(extra.ref)}" stroke="#56625f" stroke-width="1" stroke-dasharray="3 2"/><text x="20" y="${y(extra.ref) - 3}" font-size="7" fill="#56625f" stroke="#fff" stroke-width="2.6" paint-order="stroke">referência ${esc(extra.refTxt)}</text>`;
      pontos.forEach((p, i) => {
        const x = xs[i];
        s += `<text x="${x}" y="${H - 3}" text-anchor="middle" font-size="7.5" fill="#56625f">${esc(p.rot)}</text>`;
        if (p.ns) { s += `<text x="${x}" y="${y(0) - 4}" text-anchor="middle" font-size="7.5" fill="#9aa5a7">NS</text>`; return; }
        if (p.pl != null) s += `<line x1="${x - 11}" x2="${x + 11}" y1="${y(p.pl)}" y2="${y(p.pl)}" stroke="#1d2426" stroke-width="2"/>`;
        if (p.ap == null) { s += `<text x="${x}" y="${H - 12}" text-anchor="middle" font-size="6.5" fill="#56625f">sem apuração</text>`; return; }
        const fill = p.parcial ? '#fff' : p.cor || '#56625f';
        s += `<circle cx="${x}" cy="${y(p.ap)}" r="3.6" fill="${fill}" stroke="${p.parcial ? '#2b5ca8' : fill}" stroke-width="${p.parcial ? 1.6 : 0}"/>`;
        s += `<text x="${x + 13}" y="${y(p.ap) + 3}" font-size="7.5" font-weight="700" fill="#1d2426" stroke="#fff" stroke-width="2.6" paint-order="stroke">${esc(p.apTxt)}</text>`;
      });
      return `<div class="sm"><b>${esc(titulo)}</b><small>${sub}</small><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titulo)}">${s}</svg></div>`;
    };
    const grafD = (lista) => {
      const ids = [...new Set(lista.map((r) => r.id_indicador))];
      if (!ids.length) return '';
      const q = ids.map((id) => {
        const ind = lista.filter((r) => r.id_indicador === id).sort((a, z) => a.ano - z.ano), un = ind[0].unidade, pol = ind[0].polaridade === -1 ? -1 : 1;
        const pontos = ind.map((r) => ({
          rot: r.apuracao_parcial ? `${r.ano} (até 30/06)` : String(r.ano), ns: r.planejado == null && r.apurado == null,
          pl: r.planejado, ap: r.apurado, parcial: r.apuracao_parcial, apTxt: r.apurado == null ? '' : fmtN(r.apurado, un),
          cor: r.planejado == null || r.apurado == null ? null : ((pol > 0 ? r.apurado >= r.planejado : r.apurado <= r.planejado) ? COR['Concluída'] : COR['Não iniciada']),
        }));
        const dono = ind[0].tipo === 'resultado' ? `resultado da iniciativa ${esc((rsIni(ind[0].id_iniciativa) || {}).cod_iniciativa || '')}` : `indicador de ${esc(ind[0].entregas.join(', '))}`;
        return quadro(ind[0].curto, `${dono} · meta do PPA ${fmtN(ind[0].meta_ppa, un)}${pol < 0 ? ' · quanto menor, melhor' : ''}`, pontos, un);
      });
      return `<figure class="graf"><figcaption>Indicadores: planejado × apurado</figcaption><p class="nota">Traço: planejado no ano. Ponto: apurado (verde dentro do planejado, vermelho fora; vazado em 2026, apuração parcial que não se compara com a meta do ano). NS: não se apurava no período.</p><div class="mult">${q.join('')}</div></figure>`;
    };
    const virg = (t) => String(t ?? '').replace(/^(-?\d+)\.(\d+)(%?)$/, '$1,$2$3');
    const rsIni = (iid) => D.entregas.find((e) => e.id_iniciativa === iid);

    let h = `<button class="bt" onclick="window.print()">Imprimir / salvar como PDF</button>
      <h1>Programa 437 · Bahia mais Segura</h1>
      <p class="topo">Monitoramento das entregas da Polícia Civil da Bahia no PPA 2024–2027. Situação no fim de ${Y}${S.year > 2026 ? ' (2027 ainda sem registro)' : ''}${Y === 2026 ? ', com o que a planilha registra até agora' : ''}. ${recorte ? `Recorte: ${esc(recorte)}.` : 'Todas as entregas da PCBA.'} Gerado em ${new Date().toLocaleDateString('pt-BR')} a partir da planilha de monitoramento do PPA.</p>

      <h2>Como o PPA se organiza</h2>
      <dl class="cadeia">
        <dt>Programa</dt><dd>O nível mais amplo: 437 · Bahia mais Segura. Tem indicadores próprios (taxa de CVLI, armas apreendidas, vitimização policial), que medem a segurança pública como um todo. Eles não são atribuídos a nenhuma iniciativa ou entrega da Polícia Civil.</dd>
        <dt>Compromisso</dt><dd>Grande objetivo do programa, com código da planilha (por exemplo, 02 · Criminalidade violenta e organizações criminosas). Reúne iniciativas.</dd>
        <dt>Iniciativa</dt><dd>Linha de ação dentro do compromisso, com o código da planilha (por exemplo, 012 · Estruturar modelo de atendimento Padrão SAC nas delegacias). Agrupa as entregas. Algumas têm um indicador de resultado, que mede o efeito do conjunto das entregas dela.</dd>
        <dt>Entrega</dt><dd>O que a unidade se comprometeu a fazer: implantar, adquirir, capacitar. Tem uma unidade responsável (USP), uma meta do PPA para os quatro anos e a situação registrada em cada ano.</dd>
        <dt>Indicador</dt><dd>O que é medido, com unidade e sentido (se mais é melhor ou se menos é melhor). Pode medir a própria entrega ou o resultado da iniciativa.</dd>
        <dt>Meta</dt><dd>Há duas. A meta do PPA da entrega é o total previsto para 2024–2027. A meta anual do indicador é o valor planejado para aquele ano, que fica ao lado do valor apurado.</dd>
      </dl>
      <p>O relatório separa duas perguntas que a planilha põe lado a lado: <b>o que foi feito</b> (andamento de cada entrega, por unidade e ano) e <b>o que foi medido</b> (planejado e apurado de cada indicador). Quando uma entrega e um indicador estão ligados, a ligação indica contribuição: o indicador pode mudar por outros motivos além da entrega.</p>

      <h2>Critérios e observações</h2>
      <ul class="crit">
        <li><b>Situação da entrega.</b> Vem do status que a planilha registra em cada ano: não iniciada, iniciada, em execução, concluída ou descontinuada. Neste relatório, iniciada e em execução contam juntas como <b>em andamento</b>. Sem nenhum status no ano, a entrega aparece como <b>sem registro</b>.</li>
        <li><b>A situação não volta atrás.</b> A planilha costuma anotar só o que mudou, então um ano em branco ou com zero depois de um avanço não significa que a entrega voltou ao começo. O relatório mantém a situação do ano anterior e avisa "mantido do ano anterior". A exceção é a descontinuada, que vale a partir do ano em que foi marcada.</li>
        <li><b>Números e indicadores conferem o status.</b> A situação foi conferida com a quantidade informada, a meta do PPA e o indicador ligado à entrega. Quando a quantidade alcança a meta, a entrega conta como concluída mesmo que o status escrito na planilha seja outro, e o caso traz uma observação. Um indicador com valor apurado mostra que a ação aconteceu, então a entrega dele não fica como não iniciada.</li>
        <li><b>Total acumulado ou quantidade do ano.</b> A planilha escreve a quantidade de dois jeitos. Às vezes é o total que já existe (2, 3, 4 quer dizer que hoje são 4); às vezes é o que entrou em cada ano (4, 1, 0 soma 5). O relatório indica qual leitura usou em cada entrega, e as duvidosas ficam marcadas para confirmar com a EGPP.</li>
        <li><b>NS.</b> Na meta ou no indicador, NS quer dizer que naquele momento do PPA aquilo não se apurava. NS não é zero nem falta de dado: vazio quer dizer que não houve apuração e zero é um valor medido.</li>
        <li><b>Apuração de ${2026}.</b> Os valores de 2026 vão até 30/06 e não são comparados com a meta do ano inteiro.</li>
        <li><b>USP.</b> É a unidade responsável pela entrega. Duas entregas estão com a USP em branco na planilha (Centro Policial de Cidadania e Diversidade e Realizar operação); o relatório usa a unidade do bloco em que elas estão e marca isso no detalhe.</li>
        <li><b>Indicadores do programa</b> aparecem numa seção própria e não entram na avaliação de nenhuma entrega.</li>
      </ul>

      <h2>Visão geral</h2>
      <table><thead>${cabConta('Ano')}</thead><tbody>${[2024, 2025, 2026].map((y) => linhaConta(String(y), E, y)).join('')}</tbody></table>
      <h3>Por compromisso, no fim de ${Y}</h3>
      <table><thead>${cabConta('Compromisso')}</thead><tbody>${agrupa(E, (e) => e.id_compromisso).sort((a, b) => a[0].localeCompare(b[0])).map(([, rs]) => linhaConta(`<span class="cod">${esc(rs[0].cod_compromisso)}</span>${esc(rs[0].compromisso)}`, rs, Y)).join('')}</tbody></table>
      ${grafA(E)}
      <div class="quebra">${grafB(E)}</div>`;

    // detalhe: compromisso → iniciativa → entrega
    const indLinhas = (lista) => {
      const ids = [...new Set(lista.map((r) => r.id_indicador))];
      return ids.map((id) => {
        const ind = lista.filter((r) => r.id_indicador === id).sort((a, z) => a.ano - z.ano), un = ind[0].unidade, pol = ind[0].polaridade === -1 ? -1 : 1;
        const anos = ind.map((r) => {
          if (r.planejado == null && r.apurado == null) return `${r.ano}: NS, não se apurava`;
          let v = '';
          if (r.apuracao_parcial) v = ', parcial até 30/06';
          else if (r.apurado != null && r.planejado != null) v = (pol > 0 ? r.apurado >= r.planejado : r.apurado <= r.planejado) ? ', dentro do planejado' : ', fora do planejado';
          return `${r.ano}: planejado ${r.planejado == null ? 'NS' : fmtN(r.planejado, un)}, apurado ${r.apurado == null ? 'sem apuração' : fmtN(r.apurado, un)}${v}`;
        }).join(' · ');
        const notas = ind.filter((r) => r.nota).map((r) => `<p class="nota">${r.ano}: ${esc(r.nota)}</p>`).join('');
        return `<p class="med"><b>${esc(ind[0].curto)}</b> (${esc(id)}). Meta do PPA: ${fmtN(ind[0].meta_ppa, un)}${pol < 0 ? ', quanto menor, melhor' : ''}. ${anos}.</p><p class="nota">Na planilha: “${esc(ind[0].indicador.trim().replace(/\s*-\s*$/, ''))}”.</p>${notas}`;
      }).join('');
    };
    agrupa(E, (e) => e.id_compromisso).sort((a, b) => a[0].localeCompare(b[0])).forEach(([, rc]) => {
      h += `<div class="comp"><h2><span class="cod">${esc(rc[0].cod_compromisso)}</span>${esc(rc[0].compromisso)}</h2><p class="nota">${esc(rc[0].compromisso_completo || '')}</p>`;
      const idsC = new Set(rc.map((e) => e.id_entrega)), inisC = new Set(rc.map((e) => e.id_iniciativa));
      h += grafC(rc) + grafD(D.indicadores.filter((r) => (r.tipo === 'entrega' && r.entregas.some((x) => idsC.has(x))) || (r.tipo === 'resultado' && inisC.has(r.id_iniciativa))));
      agrupa(rc, (e) => e.id_iniciativa).sort((a, b) => a[0].localeCompare(b[0], 'pt-BR', { numeric: true })).forEach(([iid, ri]) => {
        const res = D.indicadores.filter((r) => r.tipo === 'resultado' && r.id_iniciativa === iid);
        const c = conta(ri, Y);
        h += `<div class="ini"><h3><span class="cod">${esc(ri[0].cod_iniciativa)}</span>${esc(ri[0].iniciativa)}</h3>
          <p class="nota">${plural(ri.length, 'entrega', 'entregas')}: ${COLS.filter((k) => c[k]).map((k) => `${c[k]} ${k.toLowerCase()}`).join(', ')}, no fim de ${Y}.</p>
          ${res.length ? `<h4>Resultado da iniciativa</h4><p class="nota">Mede o efeito do conjunto das entregas desta iniciativa, não de uma só.</p>${indLinhas(res)}` : ''}`;
        ri.forEach((e) => {
          const g = grpDe(st(e, Y)), q = e.qtd || {}, anosQ = [2024, 2025, 2026].filter((y) => q[y] != null);
          const indE = D.indicadores.filter((r) => r.tipo === 'entrega' && r.entregas.includes(e.id_entrega));
          let qtd = '';
          if (e.meta_num != null && anosQ.length) {
            const anual = e.qtd_tipo === 'anual', tot = e.qtd_total;
            qtd = `<p class="med"><b>${anual ? 'Quantidade por ano' : 'Total informado em cada ano'}:</b> ${anosQ.map((y) => `${y}: ${nf.format(q[y])}`).join(' · ')}. ${anual ? 'Soma dos anos' : 'Posição mais recente'}: ${tot > e.meta_num ? `${nf.format(tot)}, acima da meta de ${nf.format(e.meta_num)}` : `${nf.format(tot)} de ${nf.format(e.meta_num)} da meta (${pf.format(tot / e.meta_num)})`}.</p>`;
          }
          const usp = e.usp_inferida ? `${esc(e.usp)} (em branco na planilha; atribuída pelo bloco)` : esc(e.usp || 'Sem USP');
          h += `<div class="ent"><div class="cab"><b><span class="cod">${esc(e.id_entrega)}</span>${esc(e.entrega)}</b><span class="${clsSit(g)}" style="white-space:nowrap;font-weight:700">${esc(st(e, Y))}</span></div>
            <p class="nota">USP: ${usp} · Meta do PPA: ${esc(fmtMeta(e.meta_ppa))} · Linha ${esc(e.linha_planilha ?? '—')} da planilha</p>
            <div class="anos">${[2024, 2025, 2026].map((y) => `<div><small class="${clsSit(grpDe(st(e, y)))}">${y}: ${esc(st(e, y))}${carried(e, y) ? ' (mantido do ano anterior)' : ''}</small>${esc(e['texto_' + y] || '—')}</div>`).join('')}</div>
            ${qtd}
            ${indE.length ? `<h4>Indicador desta entrega</h4>${indLinhas(indE)}` : ''}
            ${e.ind_ns ? `<p class="med">Sem indicador de compromisso: a planilha marca NS nesta entrega.</p>` : ''}
            ${e.observacao ? `<p class="med"><b>Observação:</b> ${esc(e.observacao)}</p>` : ''}
            ${D.processos.filter((p) => p.id_entrega === e.id_entrega).map((p) => `<p class="med"><b>Aquisição:</b> ${esc(p.etapa)} · ${esc(p.objeto)} · processo ${esc(p.processo)}</p>`).join('')}
          </div>`;
        });
        h += `</div>`;
      });
      h += `</div>`;
    });

    if (D.programa && D.programa.length) {
      const nomes = [...new Set(D.programa.map((p) => p.indicador))];
      const per = [...new Set(D.programa.map((p) => p.periodo))];
      h += `<div class="quebra"><h2>Indicadores do programa</h2>
        <p>Medem a segurança pública na Bahia como um todo, com a contribuição de vários órgãos. Não são atribuídos a nenhuma entrega da Polícia Civil e não entram na avaliação das entregas acima.</p>
        <table><thead><tr><th>Indicador</th><th>Unidade</th>${per.map((x) => `<th class="n">${esc(x)}</th>`).join('')}<th>Sentido</th></tr></thead><tbody>
        ${nomes.map((n) => { const L = D.programa.filter((p) => p.indicador === n); return `<tr><td>${esc(n)}</td><td>${esc(L[0].unidade)}</td>${per.map((x) => { const r = L.find((p) => p.periodo === x); return `<td class="n">${r ? esc(virg(r.valor_original)) : '—'}</td>`; }).join('')}<td>${L[0].polaridade === -1 ? 'quanto menor, melhor' : 'quanto maior, melhor'}</td></tr>`; }).join('')}</tbody></table>
        <figure class="graf"><figcaption>Valor de referência × anos apurados</figcaption><p class="nota">Linha tracejada: valor de referência. Ponto: valor do ano (verde melhor que a referência, vermelho pior, conforme o sentido do indicador).</p>
        <div class="mult">${nomes.map((n) => {
          const L = D.programa.filter((p) => p.indicador === n), pol = L[0].polaridade === -1 ? -1 : 1, ref = L.find((p) => p.periodo === 'Referência');
          const pontos = L.filter((p) => p.periodo !== 'Referência').map((p) => ({ rot: p.periodo, pl: null, ap: p.valor, apTxt: virg(p.valor_original),
            cor: ref && p.valor != null ? ((pol > 0 ? p.valor >= ref.valor : p.valor <= ref.valor) ? COR['Concluída'] : COR['Não iniciada']) : null }));
          return quadro(n, `${esc(L[0].unidade)} · ${pol < 0 ? 'quanto menor, melhor' : 'quanto maior, melhor'}`, pontos, L[0].unidade, ref ? { ref: ref.valor, refTxt: virg(ref.valor_original) } : '');
        }).join('')}</div>${D.programa.some((p) => p.unidade === '%' && !/%/.test(p.valor_original)) ? '<p class="nota">Armas apreendidas, 2024: a planilha registra -0,65 sem o símbolo de %. O gráfico lê como -65%; se o valor for -0,65%, o ponto de 2024 fica perto de zero e ainda abaixo da referência. A confirmar com a EGPP.</p>' : ''}</figure></div>`;
    }

    if (D.alertas && D.alertas.length) {
      const A = D.alertas.filter((a) => E.some((e) => e.id_entrega === a.id_entrega));
      h += `<div class="quebra"><h2>Pontos da planilha para confirmar com a EGPP (${nf.format(A.length)})</h2>
        <p>Leituras ambíguas, saltos entre anos e entregas sem atualização. Servem para a conferência da planilha, não mudam os números acima.</p>
        <table><thead><tr><th>Entrega</th><th>USP</th><th>Linha</th><th>Tipo</th><th>O que foi visto</th></tr></thead><tbody>
        ${A.map((a) => `<tr><td><span class="cod">${esc(a.id_entrega)}</span>${esc(a.entrega)}</td><td>${esc(a.usp || '—')}</td><td class="n">${esc(a.linha_planilha ?? '—')}</td><td>${esc(a.tipo)}</td><td>${esc(a.alerta)}</td></tr>`).join('')}</tbody></table></div>`;
    }
    return h;
  };

  const abrirRelatorio = () => {
    const w = window.open('', '_blank');
    if (!w) { alert('O navegador bloqueou a nova aba. Permita pop-ups para este site e tente de novo.'); return; }
    w.document.open();
    w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>PPA 2024–2027 · Polícia Civil da Bahia · relatório</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700&family=Atkinson+Hyperlegible:wght@400;700&display=swap"><style>${CSS_REL}</style></head><body>${relatorioHTML()}</body></html>`);
    w.document.close();
  };

  // ---------- painel recolhível ----------
  const setCollapsed = (v) => {
    const app = $('#app'), btn = $('#collapse');
    app.classList.toggle('collapsed', v);
    btn.setAttribute('aria-expanded', String(!v));
    const lab = v ? 'Abrir painel' : 'Recolher painel';
    btn.title = lab; btn.querySelector('.sr').textContent = lab;
    try { localStorage.setItem('ppa-side', v ? '1' : '0'); } catch (e) { /* sem armazenamento */ }
  };

  // ---------- eventos ----------
  const bind = () => {
    $$('[data-year]').forEach((b) => b.addEventListener('click', () => { if (b.disabled) return; S.year = Number(b.dataset.year); render(); }));
    $('.years-rail').addEventListener('keydown', (ev) => {
      const ys = [2024, 2025, 2026]; const i = ys.indexOf(S.year);
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') { ev.preventDefault(); S.year = ys[Math.max(0, Math.min(2, i + (ev.key === 'ArrowRight' ? 1 : -1)))]; render(); $(`[data-year="${S.year}"]`).focus(); }
    });
    $('#f-comp').addEventListener('change', (e) => { S.comp = e.target.value; S.path = []; render(); });
    $('#f-usp').addEventListener('change', (e) => { S.usp = e.target.value; S.path = []; render(); });
    $('#f-clear').addEventListener('click', limparTudo);
    $('#f-reset').addEventListener('click', limparTudo);
    $$('[data-view]').forEach((b) => b.addEventListener('click', () => { S.view = b.dataset.view; renderVista(); }));
    $('#rel-pdf').addEventListener('click', abrirRelatorio);
    $('#d-order').addEventListener('change', (e) => { S.order = e.target.value; S.path = []; renderDecomp(); });
    $$('[data-sort]').forEach((b) => b.addEventListener('click', () => { S.sort = b.dataset.sort; $$('[data-sort]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); renderDecomp(); }));
    $('#collapse').addEventListener('click', () => { setCollapsed(!$('#app').classList.contains('collapsed')); setTimeout(() => { if (S.view === 'arvore') renderDecomp(); }, reduce ? 0 : 280); });
    let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (S.view === 'arvore') renderDecomp(); }, 150); });
  };

  const load = async () => {
    const names = ['entregas', 'processos', 'indicadores'];
    try {
      const all = await Promise.all(names.map((n) => fetch(`data/${n}.json`).then((r) => { if (!r.ok) throw new Error(n); return r.json(); })));
      names.forEach((n, i) => { D[n] = all[i]; });
    } catch (err) {
      $('#decomp').replaceChildren(h('p', 'empty', 'Não foi possível carregar os dados.'));
      return;
    }
    // indicadores do programa e pontos para conferir: só o relatório usa, e ele funciona sem eles
    await Promise.all(['programa', 'alertas'].map((n) => fetch(`data/${n}.json`).then((r) => (r.ok ? r.json() : [])).catch(() => []).then((x) => { D[n] = x; })));
    Array.from(new Map(D.entregas.map((e) => [e.id_compromisso, [e.cod_compromisso, e.compromisso]])).entries()).sort()
      .forEach(([id, [cod, nm]]) => $('#f-comp').append(new Option(`${cod} · ${nm}`, id)));
    Array.from(new Set(D.entregas.map((e) => e.usp).filter(Boolean))).sort().forEach((u) => $('#f-usp').append(new Option(u, u)));
    let saved = window.matchMedia('(max-width: 900px)').matches; try { const v = localStorage.getItem('ppa-side'); if (v != null) saved = v === '1'; } catch (e) { /* sem armazenamento */ }
    setCollapsed(saved);
    bind();
    render();
  };
  load();
})();
