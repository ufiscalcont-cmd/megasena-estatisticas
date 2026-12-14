/* Interface — Estatísticas da Mega-Sena (uFiscal) */
(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const ESPELHO = 'https://loteriascaixa-api.herokuapp.com/api/megasena';
  const CAIXA = 'https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena/';
  const INTERVALO_ATUALIZACAO = 10 * 60 * 1000;

  const nf = new Intl.NumberFormat('pt-BR');
  const nf1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const nf2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const dd = (n) => String(n).padStart(2, '0');
  const dataBR = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
  const umEm = (p) => (p > 0 ? '1 em ' + nf.format(Math.round(1 / p)) : '—');
  const pctTxt = (p) => {
    const v = p * 100;
    if (v === 0) return '0%';
        if (v < 1) return v.toLocaleString('pt-BR', { maximumSignificantDigits: 2, maximumFractionDigits: 10 }) + '%';
    return nf2.format(v) + '%';
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const bolas = (z, cls = '') => `<div class="bolas">${z.map((d) => `<span class="bola ${cls}">${dd(d)}</span>`).join('')}</div>`;
  const situacao = (z, dentro) => {
    const a = Math.abs(z);
    if (dentro) return '<span class="pill ok">dentro do acaso</span>';
    if (a <= 3) return '<span class="pill warn">fora da margem</span>';
    return '<span class="pill err">muito fora</span>';
  };
  const lerDezenas = (txt) => [...new Set((txt.match(/\d+/g) || []).map(Number).filter((n) => n >= 1 && n <= 60))];

  const estado = { todos: [], lista: [], meta: null, aoVivo: false, pagina: 0 };

  // ---------------- dados ----------------
  async function buscarJSON(url, ms = 15000) {
    const r = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined, cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  async function carregar() {
    try {
      const d = await buscarJSON('data/megasena.json?v=' + Date.now());
      estado.meta = d;
      estado.todos = MS.mesclar(d.concursos || []);
    } catch (e) { console.warn('Arquivo local indisponível', e); }
    if (!estado.todos.length) {
      // primeira publicação, antes do robô rodar: baixa tudo ao vivo
      try {
        const tudo = await buscarJSON(ESPELHO, 40000);
        estado.todos = MS.mesclar(tudo);
        estado.aoVivo = true;
      } catch (e) { console.warn('Espelho indisponível', e); }
    }
    await atualizarUltimo();
    render();
    setInterval(async () => { if (await atualizarUltimo()) render(); }, INTERVALO_ATUALIZACAO);
    document.addEventListener('visibilitychange', async () => {
      if (!document.hidden && (await atualizarUltimo())) render();
    });
  }

  /** Consulta o último concurso ao vivo. Devolve true se chegou concurso novo. */
  async function atualizarUltimo() {
    const antes = estado.todos.length ? estado.todos[estado.todos.length - 1][0] : 0;
    let ultimo = null;
    for (const url of [CAIXA, ESPELHO + '/latest']) {
      try { ultimo = await buscarJSON(url, 10000); if (ultimo) break; } catch (e) { /* tenta a próxima */ }
    }
    if (!ultimo) return false;
    const reg = MS.normalizar(ultimo);
    if (!reg) return false;
    estado.proximoVivo = {
      concurso: reg[0],
      proximoConcurso: Number(ultimo.proximoConcurso ?? ultimo.numeroConcursoProximo) || reg[0] + 1,
      dataProximo: ultimo.dataProximoConcurso || null,
      estimativa: Number(ultimo.valorEstimadoProximoConcurso) || null,
      acumuladoVirada: Number(ultimo.valorAcumuladoConcursoEspecial) || null,
    };
    // se faltar mais de um concurso entre o arquivo e o ao vivo, busca os do meio no espelho
    if (reg[0] - antes > 1 && antes > 0) {
      try { estado.todos = MS.mesclar(estado.todos, await buscarJSON(ESPELHO, 40000)); } catch (e) { /* segue com o que tem */ }
    }
    estado.todos = MS.mesclar(estado.todos, [reg]);
    estado.ultimaChecagem = new Date();
    return reg[0] > antes;
  }

  // ---------------- filtros ----------------
  function lerFiltro() {
    const p = $('#fPeriodo').value;
    $$('[data-p]').forEach((el) => el.classList.toggle('oculto', el.dataset.p !== p));
    const f = { diaSemana: $('#fDia').value };
    if (/^\d+$/.test(p)) f.ultimos = Number(p);
    if (p === 'virada') f.virada = true;
    if (p === 'anos') { f.anoDe = Number($('#fAnoDe').value) || null; f.anoAte = Number($('#fAnoAte').value) || null; }
    if (p === 'concursos') { f.de = Number($('#fDe').value) || null; f.ate = Number($('#fAte').value) || null; }
    return f;
  }

  // ---------------- tooltip ----------------
  const tip = $('#tip');
  function mostrarTip(ev, html) {
    tip.innerHTML = html; tip.hidden = false;
    const x = Math.min(ev.clientX + 12, window.innerWidth - tip.offsetWidth - 8);
    const y = Math.max(8, ev.clientY - tip.offsetHeight - 12);
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  document.addEventListener('pointermove', (ev) => {
    const alvo = ev.target.closest('[data-tip]');
    if (alvo) mostrarTip(ev, alvo.dataset.tip); else tip.hidden = true;
  });
  document.addEventListener('scroll', () => (tip.hidden = true), { passive: true });

  // ---------------- gráfico observado × esperado ----------------
  function grafico(rotulos, obs, faixas, titulo) {
    const W = 520, H = 210, m = { t: 10, r: 8, b: 34, l: 44 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const max = Math.max(1, ...obs, ...faixas.map((f) => f.hi)) * 1.08;
    const y = (v) => m.t + ih - (v / max) * ih;
    const bw = iw / rotulos.length;
    const larg = Math.min(30, bw * 0.5);
    let ticks = '';
    for (let i = 0; i <= 4; i++) {
      const v = (max / 4) * i, yy = y(v);
      ticks += `<line class="grade" x1="${m.l}" x2="${W - m.r}" y1="${yy}" y2="${yy}"/><text class="eixo" x="${m.l - 6}" y="${yy + 4}" text-anchor="end">${nf.format(Math.round(v))}</text>`;
    }
    let corpo = '';
    rotulos.forEach((r, i) => {
      const cx = m.l + bw * i + bw / 2, f = faixas[i];
      const tipTxt = esc(`<b>${titulo}: ${r}</b><br>Aconteceu: ${nf.format(obs[i])}<br>Esperado: ${nf1.format(f.esperado)}<br>Margem do acaso (95%): ${nf.format(Math.round(f.lo))} a ${nf.format(Math.round(f.hi))}<br>Desvio: ${nf2.format(f.z)} σ — ${f.dentro ? 'dentro do acaso' : 'fora da margem'}`);
      corpo += `<rect class="faixa" x="${cx - bw * 0.42}" y="${y(f.hi)}" width="${bw * 0.84}" height="${Math.max(1, y(f.lo) - y(f.hi))}" rx="2"/>`;
      const h = ih + m.t - y(obs[i]);
      corpo += `<path class="barra" d="${barraPath(cx - larg / 2, y(obs[i]), larg, h)}"/>`;
      corpo += `<line class="esp" x1="${cx - bw * 0.42}" x2="${cx + bw * 0.42}" y1="${y(f.esperado)}" y2="${y(f.esperado)}"/>`;
      if (!f.dentro) corpo += `<text x="${cx}" y="${y(Math.max(obs[i], f.hi)) - 4}" text-anchor="middle" font-size="12" font-weight="700">!</text>`;
      corpo += `<text class="eixo" x="${cx}" y="${H - m.b + 16}" text-anchor="middle">${r}</text>`;
      corpo += `<rect class="alvo" data-tip="${tipTxt}" x="${m.l + bw * i}" y="${m.t}" width="${bw}" height="${ih + 20}"/>`;
    });
    return `<div class="graf"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titulo)}">${ticks}${corpo}<line stroke="#999" x1="${m.l}" x2="${W - m.r}" y1="${m.t + ih}" y2="${m.t + ih}"/></svg></div>`;
  }
  function barraPath(x, y, w, h) {
    if (h <= 0) return '';
    const r = Math.min(4, w / 2, h);
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  }
  const legendaGraf = '<div class="graf-legenda"><span><i style="background:#111"></i>Aconteceu</span><span><i style="background:#555;height:2px;vertical-align:3px"></i>Esperado</span><span><i style="background:var(--faixa)"></i>Margem do acaso (95%)</span></div>';

  function tabelaPadrao(rotulos, d) {
    return `<details class="mais"><summary>Ver tabela</summary><div class="scroll"><table><thead><tr><th></th><th class="v">Aconteceu</th><th class="v">%</th><th class="v">Esperado</th><th class="v">Margem do acaso</th><th>Situação</th></tr></thead><tbody>${rotulos.map((r, i) => {
      const f = d.faixa[i], tot = d.obs.reduce((a, b) => a + b, 0) || 1;
      return `<tr><td>${r}</td><td class="v">${nf.format(d.obs[i])}</td><td class="v">${nf1.format((d.obs[i] / tot) * 100)}%</td><td class="v">${nf1.format(f.esperado)}</td><td class="v">${nf.format(Math.round(f.lo))}–${nf.format(Math.round(f.hi))}</td><td>${situacao(f.z, f.dentro)}</td></tr>`;
    }).join('')}</tbody></table></div></details>`;
  }

  // ---------------- render ----------------
  function render() {
    const f = lerFiltro();
    estado.lista = MS.filtrar(estado.todos, f);
    const L = estado.lista, n = L.length;
    const todos = estado.todos;
    const w = MS.wilson(Math.round(n * 0.1), n);
    const margemPP = n ? w.margem * 100 : null;

    // barra de risco — sempre visível
    $('#barraRisco').innerHTML = n
      ? `Base: <b>${nf.format(n)} concursos</b> · Margem de erro por dezena: <b>±${nf2.format(margemPP)} p.p.</b> (95%) · Chance da sena com 6 dezenas: <b>1 em 50.063.860</b> · O passado não prevê o próximo sorteio`
      : todos.length ? 'Nenhum concurso no filtro escolhido.' : 'Não foi possível carregar os resultados agora. Tente de novo em alguns minutos.';
    $('#resumoFiltro').textContent = n
      ? `${nf.format(n)} concursos, de ${L[0][0]} (${dataBR(L[0][1])}) a ${L[n - 1][0]} (${dataBR(L[n - 1][1])}).` + (n < 100 ? ' Amostra pequena: a margem de erro é grande e quase nada pode ser concluído.' : '')
      : '';
    const fonte = estado.meta && estado.meta.atualizadoEm ? `Arquivo atualizado em ${new Date(estado.meta.atualizadoEm).toLocaleString('pt-BR')}` : 'Dados carregados ao vivo';
    $('#fonteDados').textContent = `${fonte}. Última consulta ao vivo: ${estado.ultimaChecagem ? estado.ultimaChecagem.toLocaleTimeString('pt-BR') : 'indisponível'}. Total no banco: ${nf.format(todos.length)} concursos.`;

    if (!n) { ['#ultimo', '#proximo', '#aderencia', '#destaques', '#ciclo', '#premios'].forEach((s) => ($(s).innerHTML = '<p class="res-vazio">Sem dados.</p>')); renderResultados(); renderConferir(); return; }

    const freq = MS.frequencias(L);
    renderPainel(L, freq, todos);
    renderFrequencia(freq, n);
    renderPadroes(L);
    renderComb(L);
    renderResultados();
    renderConferir();
    $('#tituloSug').textContent = `Jogo sugerido para o concurso ${proximoNumero()}`;
  }

  function proximoNumero() {
    const p = estado.proximoVivo || (estado.meta && estado.meta.proximo);
    if (p && p.proximoConcurso) return p.proximoConcurso;
    const t = estado.todos; return t.length ? t[t.length - 1][0] + 1 : '—';
  }

  function renderPainel(L, freq, todos) {
    const u = todos[todos.length - 1];
    const premioTxt = u[4] ? `${nf.format(u[4])} ganhador(es) da sena, ${brl.format(u[5])} cada` : 'Acumulou — ninguém acertou a sena';
    $('#ultimo').innerHTML = `<p class="ref" style="margin:0 0 8px">Concurso ${u[0]} · ${dataBR(u[1])}</p>${bolas(u[2])}
      <p style="margin:10px 0 0">${premioTxt}</p><p class="ref">Quina: ${nf.format(u[6])} × ${brl.format(u[7])} · Quadra: ${nf.format(u[8])} × ${brl.format(u[9])}</p>
      <p class="ref">Ordem do sorteio: ${u[3].map(dd).join(' · ')}</p>`;

    const p = estado.proximoVivo || (estado.meta && estado.meta.proximo) || {};
    $('#proximo').innerHTML = `<div class="destaques">
      <div class="dest forte"><span>Concurso</span><b>${proximoNumero()}</b><small>${p.dataProximo ? 'Sorteio em ' + esc(p.dataProximo) : ''}</small></div>
      <div class="dest"><span>Prêmio estimado</span><b>${p.estimativa ? brl.format(p.estimativa) : '—'}</b><small>valor divulgado pela Caixa</small></div></div>
      <p class="ref">Chance de cada aposta simples (R$ ${nf2.format(MS.PRECO_SIMPLES)}): sena 1 em 50.063.860 · quina 1 em 154.518 · quadra 1 em 2.332. Probabilidade de não ganhar nada: ${pctTxt(MS.chances(6).nada)}.</p>`;

    const q = MS.quiQuadrado(freq);
    const veredito = q.p >= 0.05
      ? `<span class="pill ok">Compatível com sorteio justo</span><p>As diferenças entre as dezenas que mais e menos saíram cabem no que o acaso produz. Não há evidência de dezena “quente” ou “fria” de verdade.</p>`
      : q.p >= 0.01
        ? `<span class="pill warn">Diferença no limite</span><p>A variação está um pouco acima do comum, mas resultados assim acontecem em 1 a cada ${Math.round(1 / q.p)} históricos justos. Não é prova de viés.</p>`
        : `<span class="pill err">Diferença incomum</span><p>A variação está bem acima do esperado. Pode ser acaso raro ou efeito do filtro escolhido. Ainda assim não indica o próximo resultado.</p>`;
    $('#aderencia').innerHTML = `${veredito}<p class="ref">Teste qui-quadrado com 59 graus de liberdade: χ² = ${nf2.format(q.chi2)}, valor-p = ${nf2.format(q.p * 100)}%. Abaixo de 5% seria sinal de desequilíbrio.</p>`;

    const ord = freq.slice().sort((a, b) => b.vezes - a.vezes || a.dezena - b.dezena);
    const atr = freq.slice().sort((a, b) => b.atraso - a.atraso || a.dezena - b.dezena);
    const fora = freq.filter((x) => !x.dentro).length;
    const ex = (x) => `${dd(x.dezena)} <small style="display:inline">(${nf.format(x.vezes)} · ${nf1.format(x.pct)}% ±${nf1.format(x.margemPct)})</small>`;
    $('#destaques').innerHTML = `<div class="destaques">
      <div class="dest"><span>Mais sorteadas</span><b>${ord.slice(0, 3).map((x) => dd(x.dezena)).join(' · ')}</b></div>
      <div class="dest"><span>Menos sorteadas</span><b>${ord.slice(-3).reverse().map((x) => dd(x.dezena)).join(' · ')}</b></div>
      <div class="dest"><span>Mais atrasadas</span><b>${atr.slice(0, 3).map((x) => dd(x.dezena)).join(' · ')}</b><small>${atr.slice(0, 3).map((x) => x.atraso).join(' · ')} concursos</small></div>
      <div class="dest"><span>Fora da margem</span><b>${fora} de 60</b><small>acaso puro daria ~3</small></div></div>
      <p class="ref">Mais sorteada: ${ex(ord[0])}. Menos sorteada: ${ex(ord[59])}. O quadro “O sorteio é equilibrado?” diz se essa diferença foge do acaso; nenhuma tem chance diferente de 10% no próximo concurso.</p>`;

    const c = MS.ciclos(L);
    $('#ciclo').innerHTML = c.atual.concursos
      ? `<p>Ciclo atual: <b>${c.atual.concursos} concursos</b> desde o ${c.atual.inicio}. Faltam <b>${c.atual.faltam.length}</b> dezenas para todas as 60 terem saído:</p>
        <div class="bolas">${c.atual.faltam.map((d) => `<span class="bola sm claro">${dd(d)}</span>`).join('')}</div>
        <p class="ref">${c.fechados.length} ciclos completos no período. Duração média ${c.media ? nf1.format(c.media) : '—'} concursos (mín. ${c.menor ?? '—'}, máx. ${c.maior ?? '—'}). Fechar o ciclo não muda a chance de nenhuma dezena.</p>`
      : `<p>O último concurso fechou um ciclo. ${c.fechados.length} ciclos no período, média ${c.media ? nf1.format(c.media) : '—'} concursos.</p>`;

    const pr = MS.premios(L);
    $('#premios').innerHTML = `<div class="destaques">
      <div class="dest"><span>Acumulando agora</span><b>${pr.acumuladosSeguidosAgora}</b><small>concursos seguidos</small></div>
      <div class="dest"><span>Maior sequência sem ganhador</span><b>${pr.maiorSequencia}</b><small>até o concurso ${pr.fimMaiorSequencia ?? '—'}</small></div>
      <div class="dest"><span>Sem ganhador da sena</span><b>${nf1.format((pr.semGanhador / L.length) * 100)}%</b><small>dos concursos</small></div></div>
      ${pr.maiores.length ? `<details class="mais"><summary>Maiores prêmios da sena no período</summary><div class="scroll"><table><thead><tr><th>Concurso</th><th>Data</th><th class="v">Ganhadores</th><th class="v">Por ganhador</th><th class="v">Total</th></tr></thead><tbody>${pr.maiores.map((m) => `<tr><td>${m.concurso}</td><td>${dataBR(m.data)}</td><td class="v">${m.ganhadores}</td><td class="v">${brl.format(m.porGanhador)}</td><td class="v">${brl.format(m.total)}</td></tr>`).join('')}</tbody></table></div><p class="ref">Valores nominais, sem correção pela inflação.</p></details>` : ''}`;
  }

  let ordFreq = { col: 'dezena', dir: 1 };
  function renderFrequencia(freq, n) {
    const vs = freq.map((x) => x.vezes).sort((a, b) => a - b);
    const quint = (v) => { const r = vs.indexOf(v) / 59; return 1 + Math.min(4, Math.floor(r * 5)); };
    $('#mapa').innerHTML = freq.map((x) => `<button type="button" class="q${quint(x.vezes)} ${x.dentro ? '' : 'marca'}" data-tip="${esc(`<b>Dezena ${dd(x.dezena)}</b><br>Saiu ${nf.format(x.vezes)} vezes (${nf2.format(x.pct)}% ± ${nf2.format(x.margemPct)} p.p.)<br>Faixa do acaso: ${nf.format(Math.round(x.faixaLo))} a ${nf.format(Math.round(x.faixaHi))}<br>Atraso atual: ${x.atraso} · maior: ${x.maiorAtraso}`)}" aria-label="Dezena ${x.dezena}: ${x.vezes} vezes">${dd(x.dezena)}<small>${nf.format(x.vezes)}</small></button>`).join('');
    const fora = freq.filter((x) => !x.dentro);
    $('#notaMapa').innerHTML = `Com ${nf.format(n)} concursos, o esperado é ${nf1.format(freq[0].esperado)} aparições por dezena, com margem do acaso de ${nf.format(Math.round(freq[0].faixaLo))} a ${nf.format(Math.round(freq[0].faixaHi))}. ${fora.length ? `Fora da margem: ${fora.map((x) => dd(x.dezena)).join(', ')} (${fora.length} de 60; o acaso sozinho deixa cerca de 3 fora).` : 'Todas as 60 estão dentro da margem.'}`;

    const cols = [
      ['dezena', 'Dezena', (x) => `<b>${dd(x.dezena)}</b>`],
      ['vezes', 'Vezes', (x) => nf.format(x.vezes), 'v'],
      ['pct', 'Frequência', (x) => `${nf2.format(x.pct)}%`, 'v'],
      ['margemPct', 'Margem (95%)', (x) => `±${nf2.format(x.margemPct)} p.p.<br><span class="ref">${nf2.format(x.pctLo)}–${nf2.format(x.pctHi)}%</span>`, 'v'],
      ['faixaLo', 'Faixa do acaso', (x) => `${nf.format(Math.round(x.faixaLo))}–${nf.format(Math.round(x.faixaHi))}`, 'v'],
      ['z', 'Situação', (x) => situacao(x.z, x.dentro)],
      ['atraso', 'Atraso', (x) => nf.format(x.atraso), 'v'],
      ['maiorAtraso', 'Maior atraso', (x) => nf.format(x.maiorAtraso), 'v'],
      ['chanceAtraso', 'Chance do atraso', (x) => pctTxt(x.chanceAtraso), 'v'],
      ['ultimo', 'Último', (x) => x.ultimo ?? '—', 'v'],
    ];
    const lin = freq.slice().sort((a, b) => {
      const k = ordFreq.col; const va = k === 'z' ? Math.abs(a.z) : a[k] ?? -1, vb = k === 'z' ? Math.abs(b.z) : b[k] ?? -1;
      return (va - vb) * ordFreq.dir || a.dezena - b.dezena;
    });
    $('#tabFreq').innerHTML = `<thead><tr>${cols.map(([k, t, , c]) => `<th class="${c || ''}" data-col="${k}" ${ordFreq.col === k ? `aria-sort="${ordFreq.dir > 0 ? 'ascending' : 'descending'}"` : ''}>${t}</th>`).join('')}</tr></thead><tbody>${lin.map((x) => `<tr>${cols.map(([, , fn, c]) => `<td class="${c || ''}">${fn(x)}</td>`).join('')}</tr>`).join('')}</tbody>`;
  }
  $('#tabFreq').addEventListener('click', (ev) => {
    const th = ev.target.closest('th'); if (!th) return;
    const c = th.dataset.col;
    ordFreq = ordFreq.col === c ? { col: c, dir: -ordFreq.dir } : { col: c, dir: c === 'dezena' ? 1 : -1 };
    renderFrequencia(MS.frequencias(estado.lista), estado.lista.length);
  });

  function renderPadroes(L) {
    const p = MS.padroes(L);
    const blocos = [
      ['pares', 'Quantidade de dezenas pares', ['0', '1', '2', '3', '4', '5', '6']],
      ['baixas', 'Dezenas baixas (01–30)', ['0', '1', '2', '3', '4', '5', '6']],
      ['primos', 'Números primos (17 dos 60)', ['0', '1', '2', '3', '4', '5', '6']],
      ['repetidas', 'Repetidas do concurso anterior', ['0', '1', '2', '3', '4', '5', '6']],
      ['consecutivos', 'Pares de números seguidos', ['0', '1', '2', '3', '4', '5+']],
      ['linhas', 'Dezenas por linha do volante', ['01–10', '11–20', '21–30', '31–40', '41–50', '51–60']],
      ['colunas', 'Dezenas por final (coluna)', ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']],
    ];
    $('#graficosPadroes').innerHTML = blocos.map(([k, t, rot]) => {
      const d = p[k];
      // nas categorias muito raras, o gráfico mostra só as que têm chance relevante
      let idx = rot.map((_, i) => i);
      if (d.prob) idx = idx.filter((i) => d.prob[i] * d.n >= 0.5 || d.obs[i] > 0);
      const fora = d.faixa.filter((f) => !f.dentro).length;
      return `<div class="card"><h2>${t}</h2>${legendaGraf}${grafico(idx.map((i) => rot[i]), idx.map((i) => d.obs[i]), idx.map((i) => d.faixa[i]), t)}
        <p class="ref">${fora ? `${fora} categoria(s) fora da margem de 95% (marcadas com !).` : 'Todas as categorias dentro da margem do acaso.'} Base: ${nf.format(d.n)} ${k === 'repetidas' ? 'pares de concursos' : 'concursos'}.</p>${tabelaPadrao(rot, d)}</div>`;
    }).join('');

    // soma: histograma em faixas de 20 com esperado exato
    const lim = []; for (let a = 21; a <= 345; a += 25) lim.push([a, Math.min(345, a + 24)]);
    const obs = lim.map(([a, b]) => p.somas.filter((s) => s >= a && s <= b).length);
    const faixas = lim.map(([a, b], i) => MS.faixaAcaso(obs[i], L.length, MS.probSoma(a, b)));
    $('#graficoSoma').innerHTML = legendaGraf + grafico(lim.map(([a]) => String(a)), obs, faixas, 'Soma de');
    const media = p.somas.reduce((s, v) => s + v, 0) / p.somas.length;
    const dpSoma = Math.sqrt(p.somas.reduce((s, v) => s + (v - media) ** 2, 0) / Math.max(1, p.somas.length - 1));
    const margemMedia = (1.96 * Math.sqrt((6 * ((60 * 60 - 1) / 12) * 54) / 59)) / Math.sqrt(L.length); // desvio teórico da soma ≈ 40,6 (sem reposição)
    $('#notaSoma').innerHTML = `<p class="ref">Cada barra agrupa 25 valores de soma (o rótulo é o início da faixa). Média observada: <b>${nf1.format(media)}</b> ± ${nf1.format(margemMedia)} (95%); a média teórica é 183. Desvio-padrão observado: ${nf1.format(dpSoma)}. Metade dos sorteios possíveis tem soma entre ${somaQuantil(0.25)} e ${somaQuantil(0.75)}.</p>`;
  }
  function somaQuantil(q) { const p = MS.somaTeorica(); let a = 0; for (let s = 0; s < p.length; s++) { a += p[s]; if (a >= q) return s; } return 345; }

  function renderComb(L) {
    const du = MS.duplas(L, 15), tr = MS.trios(L, 15);
    const tab = (lista, tipo) => `<table><thead><tr><th>${tipo}</th><th class="v">Vezes</th><th class="v">Esperado</th><th class="v">Margem do acaso</th></tr></thead><tbody>${lista.map((x) => `<tr><td>${x.dezenas.map(dd).join(' · ')}</td><td class="v">${x.vezes}</td><td class="v">${nf1.format(x.esperado)}</td><td class="v">${nf.format(Math.round(x.lo))}–${nf.format(Math.round(x.hi))}</td></tr>`).join('')}</tbody></table>`;
    $('#tabDuplas').innerHTML = tab(du, 'Dupla');
    $('#tabTrios').innerHTML = tab(tr, 'Trio');
    $('#notaComb').innerHTML = `Atenção à leitura: existem 1.770 duplas e 34.220 trios possíveis. O topo de uma lista tão grande quase sempre passa da margem de 95% só por acaso, porque alguém precisa ficar em primeiro. Por isso a coluna de situação não é mostrada aqui: ficar acima da faixa não indica preferência do sorteio.`;
  }

  // ---------------- conferir ----------------
  const selConf = new Set();
  function montarVolante(el, sel, aoMudar) {
    el.innerHTML = Array.from({ length: 60 }, (_, i) => `<button type="button" data-d="${i + 1}" aria-pressed="false">${dd(i + 1)}</button>`).join('');
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      const d = Number(b.dataset.d);
      if (sel.has(d)) sel.delete(d); else if (sel.size < 20) sel.add(d);
      aoMudar();
    });
  }
  function pintarVolante(el, sel) { $$('button', el).forEach((b) => { const on = sel.has(Number(b.dataset.d)); b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); }); }

  function blocoChances(n) {
    const c = MS.chances(n);
    return `<div class="destaques">
      <div class="dest forte"><span>Sena (6 acertos)</span><b>${umEm(c.sena)}</b><small>${pctTxt(c.sena)}</small></div>
      <div class="dest"><span>Quina (5 acertos)</span><b>${umEm(c.quina)}</b><small>${pctTxt(c.quina)}</small></div>
      <div class="dest"><span>Quadra (4 acertos)</span><b>${umEm(c.quadra)}</b><small>${pctTxt(c.quadra)}</small></div>
      <div class="dest"><span>Algum prêmio</span><b>${umEm(c.algum)}</b><small>${pctTxt(c.algum)}</small></div>
    </div>
    <p class="ref">Preço: <b>${brl.format(c.preco)}</b> (${nf.format(c.apostas)} ${c.apostas > 1 ? 'apostas simples' : 'aposta simples'}). Risco de não ganhar nada neste concurso: <b>${pctTxt(c.nada)}</b>. Probabilidade exata, sem margem de erro: vem da contagem das combinações e vale igual para qualquer jogo com ${n} dezenas.</p>`;
  }

  function renderConferir() {
    pintarVolante($('#volConf'), selConf);
    const jogo = [...selConf].sort((a, b) => a - b);
    if (jogo.length < 6) { $('#resConf').innerHTML = `<p class="res-vazio">${jogo.length ? `${jogo.length} marcada(s). ` : ''}Escolha pelo menos 6 dezenas.</p>`; return; }
    const n = jogo.length;
    let html = `${bolas(jogo, 'sm')}<h3 style="margin-top:14px">Chance no próximo concurso (${proximoNumero()})</h3>${blocoChances(n)}`;

    if (n === 6) {
      const pop = MS.popularidade(jogo, estado.todos);
      const pf = pop.perfil;
      html += `<h3>Perfil do jogo</h3><p>Soma ${pf.soma} (percentil ${nf.format(Math.round(pop.percentilSoma))} de todos os jogos possíveis) · ${pf.pares} pares e ${6 - pf.pares} ímpares · ${pf.primos} primo(s) · ${pf.consecutivos} par(es) de seguidos.</p>
        ${pop.ok ? '<p><span class="pill ok">Pouco popular</span> Nenhum padrão comum encontrado: se ganhar, a chance de dividir o prêmio tende a ser menor.</p>'
          : `<p><span class="pill warn">Padrão popular</span> ${pop.motivos.map(esc).join('; ')}. A chance de acerto é a mesma, mas mais gente costuma marcar jogos assim, e o prêmio pode ser dividido.</p>`}`;
    }

    const r = MS.conferir(jogo, estado.lista);
    html += `<h3>No histórico (${nf.format(estado.lista.length)} concursos do filtro)</h3>`;
    if (!estado.lista.length) html += '<p class="ref">Sem concursos para comparar.</p>';
    else {
      const esp = (k) => MS.probAcertos(n, k) * estado.lista.length;
      const linha = (k, nome) => { const fa = MS.faixaAcaso(r.resumo[k], estado.lista.length, MS.probAcertos(n, k)); return `<tr><td>${nome}</td><td class="v">${r.resumo[k]}</td><td class="v">${nf2.format(esp(k))}</td><td class="v">${nf.format(Math.floor(fa.lo))}–${nf.format(Math.ceil(fa.hi))}</td></tr>`; };
      html += `<div class="scroll"><table><thead><tr><th></th><th class="v">Teria acertado</th><th class="v">Esperado</th><th class="v">Margem do acaso</th></tr></thead><tbody>${linha(6, 'Sena')}${linha(5, 'Quina')}${linha(4, 'Quadra')}</tbody></table></div>`;
      if (r.hits.length) {
        const set = new Set(jogo);
        html += `<details class="mais"><summary>Concursos em que teria ganho (${r.hits.length})</summary><div class="scroll"><table><tbody>${r.hits.slice(0, 200).map((h) => {
          const pr = MS.premiosAposta(n, h.acertos);
          const desc = [pr.sena && `${pr.sena} sena`, pr.quina && `${pr.quina} quina(s)`, pr.quadra && `${pr.quadra} quadra(s)`].filter(Boolean).join(', ');
          return `<tr><td>${h.concurso}</td><td>${dataBR(h.data)}</td><td>${h.dezenas.map((d) => `<span class="dz ${set.has(d) ? 'hit' : ''}">${dd(d)}</span>`).join(' ')}</td><td>${h.acertos} acertos${n > 6 ? ` → ${desc}` : ''}</td></tr>`;
        }).join('')}</tbody></table></div></details>`;
      }
      html += `<p class="ref">Ter acertado no passado não aumenta a chance no futuro, e não ter acertado também não diminui.</p>`;
    }
    $('#resConf').innerHTML = html;
  }

  // ---------------- gerador ----------------
  function renderJogos(el, jogos, comPerfil) {
    const n = jogos[0].length;
    el.innerHTML = jogos.map((z, i) => {
      let ref = '';
      if (comPerfil && n === 6) { const p = MS.perfil(z); ref = `<p class="ref">Soma ${p.soma} · ${p.pares} pares · ${p.consecutivos} seguidos</p>`; }
      return `<div class="jogo"><div class="row" style="justify-content:space-between"><b>Jogo ${i + 1}</b><button class="btn sm" data-conf="${z.join(',')}">Conferir</button></div>${bolas(z, 'sm')}${ref}</div>`;
    }).join('') + `<h3>Chance de cada jogo</h3>${blocoChances(n)}
      <p class="ref">Com ${jogos.length} jogo(s) diferentes de ${n} dezenas, a chance de acertar a sena em algum deles é ${umEm(MS.chances(n).sena * jogos.length)} (aprox.), e o custo total é ${brl.format(MS.chances(n).preco * jogos.length)}.</p>
      <div class="row"><button class="btn sm" data-copiar>Copiar jogos</button><a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(textoJogos(jogos))}">Enviar no WhatsApp</a></div>`;
  }
  function textoJogos(jogos) { return `Jogos Mega-Sena — concurso ${proximoNumero()}\n` + jogos.map((z, i) => `${i + 1}) ${z.map(dd).join(' ')}`).join('\n') + '\n(gerados em ufiscalcont-cmd.github.io/megasena-estatisticas)'; }
  document.addEventListener('click', (ev) => {
    const c = ev.target.closest('[data-conf]');
    if (c) { selConf.clear(); c.dataset.conf.split(',').forEach((d) => selConf.add(Number(d))); abrir('conferir'); renderConferir(); window.scrollTo({ top: 0 }); }
    const cp = ev.target.closest('[data-copiar]');
    if (cp) {
      const jogos = $$('.jogo', cp.closest('.card')).map((j) => $$('.bola', j).map((b) => Number(b.textContent)));
      navigator.clipboard && navigator.clipboard.writeText(textoJogos(jogos)).then(() => { cp.textContent = 'Copiado'; setTimeout(() => (cp.textContent = 'Copiar jogos'), 1500); });
    }
  });

  $('#btnSugerir').addEventListener('click', () => {
    const js = MS.sugerir(estado.todos, { qtd: Number($('#sugQtd').value) });
    renderJogos($('#resSug'), js, true);
  });

  $('#gDez').innerHTML = Array.from({ length: 15 }, (_, i) => `<option value="${i + 6}">${i + 6} — ${brl.format(MS.precoAposta(i + 6))}</option>`).join('');
  const numOuNull = (id) => { const v = $(id).value; return v === '' ? null : Number(v); };
  $('#btnGerar').addEventListener('click', () => {
    try {
      const r = MS.gerar({
        qtd: Number($('#gQtd').value) || 1, dezenas: Number($('#gDez').value),
        fixas: lerDezenas($('#gFixas').value), excluidas: lerDezenas($('#gExcl').value),
        paresMin: numOuNull('#gParMin'), paresMax: numOuNull('#gParMax'), somaMin: numOuNull('#gSomaMin'), somaMax: numOuNull('#gSomaMax'),
        maxConsecutivos: numOuNull('#gConsec'), maxPorLinha: numOuNull('#gLinha'),
      });
      if (!r.jogos.length) { $('#resGer').innerHTML = '<p class="aviso-forte">Nenhum jogo atende a todos esses filtros. Afrouxe algum deles.</p>'; return; }
      renderJogos($('#resGer'), r.jogos, true);
      if (r.incompleto) $('#resGer').insertAdjacentHTML('afterbegin', `<p class="aviso-forte">Só deu para gerar ${r.jogos.length} jogos com esses filtros.</p>`);
    } catch (e) { $('#resGer').innerHTML = `<p class="aviso-forte">${esc(e.message)}</p>`; }
  });

  // ---------------- resultados ----------------
  const POR_PAG = 25;
  function renderResultados() {
    const q = $('#busca').value.trim();
    let l = estado.lista.slice().reverse();
    if (q) {
      const nums = (q.match(/\d+/g) || []).map(Number);
      if (/^\d{4}$/.test(q) && Number(q) >= 1996 && Number(q) <= 2100) l = l.filter((r) => r[1].startsWith(q) || r[0] === Number(q));
      else if (nums.length === 1) l = l.filter((r) => r[0] === nums[0] || r[2].includes(nums[0]));
      else if (nums.length > 1) l = l.filter((r) => nums.every((d) => r[2].includes(d)));
    }
    const tot = Math.max(1, Math.ceil(l.length / POR_PAG));
    estado.pagina = Math.min(estado.pagina, tot - 1);
    const pg = l.slice(estado.pagina * POR_PAG, (estado.pagina + 1) * POR_PAG);
    $('#tabRes').innerHTML = `<thead><tr><th>Concurso</th><th>Data</th><th>Dezenas</th><th class="v">Ganhadores</th><th class="v">Prêmio da sena</th></tr></thead><tbody>${pg.map((r) => `<tr><td>${r[0]}${MS.ehVirada(r) ? ' <span class="pill">Virada</span>' : ''}</td><td>${dataBR(r[1])}</td><td>${r[2].map(dd).join(' ')}</td><td class="v">${r[4] ? nf.format(r[4]) : 'Acumulou'}</td><td class="v">${r[4] ? brl.format(r[5]) : '—'}</td></tr>`).join('') || '<tr><td colspan="5" class="res-vazio">Nada encontrado.</td></tr>'}</tbody>`;
    $('#pgInfo').textContent = `${nf.format(l.length)} concursos · página ${estado.pagina + 1} de ${tot}`;
    $('#pgAnt').disabled = estado.pagina === 0; $('#pgProx').disabled = estado.pagina >= tot - 1;
  }
  $('#busca').addEventListener('input', () => { estado.pagina = 0; renderResultados(); });
  $('#pgAnt').addEventListener('click', () => { estado.pagina--; renderResultados(); });
  $('#pgProx').addEventListener('click', () => { estado.pagina++; renderResultados(); });

  // ---------------- abas e eventos ----------------
  function abrir(id) {
    $$('.abas button').forEach((b) => b.setAttribute('aria-selected', b.dataset.aba === id));
    $$('.painel').forEach((p) => p.classList.toggle('ativo', p.id === id));
    $('#filtros').classList.toggle('oculto', ['gerador', 'metodo'].includes(id));
    if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
  }
  $$('.abas button').forEach((b) => b.addEventListener('click', () => abrir(b.dataset.aba)));
  ['#fPeriodo', '#fDia', '#fAnoDe', '#fAnoAte', '#fDe', '#fAte'].forEach((s) => $(s).addEventListener('change', () => { estado.pagina = 0; render(); }));

  montarVolante($('#volConf'), selConf, () => { $('#txtConf').value = [...selConf].sort((a, b) => a - b).map(dd).join(' '); renderConferir(); });
  $('#txtConf').addEventListener('input', () => { selConf.clear(); lerDezenas($('#txtConf').value).slice(0, 20).forEach((d) => selConf.add(d)); renderConferir(); });
  $('#btnLimparConf').addEventListener('click', () => { selConf.clear(); $('#txtConf').value = ''; renderConferir(); });

  window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h && $('#' + h + '.painel')) abrir(h); });
  const inicial = location.hash.slice(1);
  if (inicial && $('#' + inicial + '.painel')) abrir(inicial);
  carregar();
})();
