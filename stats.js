/* Motor estatístico da Mega-Sena — uFiscal
 * Funções puras, sem DOM. Funciona no navegador (window.MS) e no Node (require).
 *
 * Formato interno de um concurso (array compacto, igual ao data/megasena.json):
 *   [concurso, "AAAA-MM-DD", [6 dezenas em ordem crescente], [ordem do sorteio],
 *    ganhadores6, premio6, ganhadores5, premio5, ganhadores4, premio4, acumulou(0|1)]
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.MS = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TOTAL = 60;
  const SORTEADAS = 6;
  const PRECO_SIMPLES = 6.0; // R$ 6,00 desde 09/07/2025
  const PRIMOS = new Set([2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59]);

  // ---------- combinatória ----------
  function comb(n, k) {
    if (k < 0 || k > n) return 0;
    k = Math.min(k, n - k);
    let r = 1;
    for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
    return Math.round(r);
  }
  const C60_6 = comb(TOTAL, SORTEADAS); // 50.063.860

  // P(exatamente k acertos) para um jogo com n dezenas marcadas
  function probAcertos(n, k) {
    return (comb(n, k) * comb(TOTAL - n, SORTEADAS - k)) / C60_6;
  }
  function precoAposta(n) {
    return comb(n, SORTEADAS) * PRECO_SIMPLES;
  }

  // ---------- normalização dos dados ----------
  const num = (v) => {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return v;
    const s = String(v).replace(/[^\d,.-]/g, '');
    // "1.234.567,89" (BR) ou "1234567.89"
    if (s.includes(',')) return Number(s.replace(/\./g, '').replace(',', '.')) || 0;
    return Number(s) || 0;
  };
  function dataISO(d) {
    if (!d) return '';
    const m = String(d).match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    return String(d).slice(0, 10);
  }
  function faixa(lista, nivel) {
    if (!Array.isArray(lista)) return { g: 0, v: 0 };
    const alvo = { 6: 1, 5: 2, 4: 3 }[nivel];
    const f = lista.find((p) => Number(p.faixa) === alvo)
      || lista.find((p) => String(p.descricao || p.descricaoFaixa || '').trim().startsWith(String(nivel)));
    if (!f) return { g: 0, v: 0 };
    return { g: num(f.ganhadores ?? f.numeroDeGanhadores), v: num(f.valorPremio) };
  }

  /** Converte um registro da API da Caixa ou da API comunitária para o formato compacto. */
  function normalizar(r) {
    if (Array.isArray(r)) return validar(r) ? r : null;
    const c = Number(r.concurso ?? r.numero);
    const ordem = (r.dezenasOrdemSorteio || r.dezenasSorteadasOrdemSorteio || r.dezenas || r.listaDezenas || []).map(Number);
    const dez = (r.dezenas || r.listaDezenas || ordem).map(Number).slice().sort((a, b) => a - b);
    const p = r.premiacoes || r.listaRateioPremio || [];
    const s6 = faixa(p, 6), s5 = faixa(p, 5), s4 = faixa(p, 4);
    const acum = r.acumulou ?? r.acumulado;
    const reg = [c, dataISO(r.data || r.dataApuracao), dez, ordem.length === 6 ? ordem : dez.slice(),
      s6.g, s6.v, s5.g, s5.v, s4.g, s4.v, acum ? 1 : 0];
    return validar(reg) ? reg : null;
  }

  function validar(reg) {
    if (!Array.isArray(reg) || reg.length < 3) return false;
    const [c, d, z] = reg;
    if (!Number.isInteger(c) || c < 1) return false;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
    if (!Array.isArray(z) || z.length !== 6) return false;
    if (new Set(z).size !== 6) return false;
    return z.every((n) => Number.isInteger(n) && n >= 1 && n <= TOTAL);
  }

  /** Junta listas, remove duplicados (o último vence) e ordena por concurso. */
  function mesclar(...listas) {
    const mapa = new Map();
    for (const l of listas) for (const r of l || []) { const n = normalizar(r); if (n) mapa.set(n[0], n); }
    return [...mapa.values()].sort((a, b) => a[0] - b[0]);
  }

  // Mega da Virada: sorteio de 31/12 (o de 2025 foi adiado e saiu com data de 01/01/2026)
  const ehVirada = (reg) => reg[1].slice(5) === '12-31' || reg[1].slice(5) === '01-01';

  /** Filtro por período: {ultimos, de, ate (concurso), anoDe, anoAte, virada, diaSemana} */
  function filtrar(lista, f = {}) {
    let r = lista;
    if (f.de) r = r.filter((x) => x[0] >= f.de);
    if (f.ate) r = r.filter((x) => x[0] <= f.ate);
    if (f.anoDe) r = r.filter((x) => Number(x[1].slice(0, 4)) >= f.anoDe);
    if (f.anoAte) r = r.filter((x) => Number(x[1].slice(0, 4)) <= f.anoAte);
    if (f.virada) r = r.filter(ehVirada);
    if (f.diaSemana != null && f.diaSemana !== '') {
      const ds = Number(f.diaSemana);
      r = r.filter((x) => new Date(x[1] + 'T12:00:00Z').getUTCDay() === ds);
    }
    if (f.ultimos) r = r.slice(-f.ultimos);
    return r;
  }

  // ---------- frequência e atraso ----------
  /** Para cada dezena: vezes, %, último concurso, atraso atual, maior atraso, atraso médio (em sorteios). */
  function frequencias(lista) {
    const n = lista.length;
    const out = [];
    for (let d = 1; d <= TOTAL; d++) out[d] = { dezena: d, vezes: 0, ultimo: null, atraso: n, maiorAtraso: 0, somaGaps: 0, gaps: 0 };
    const ultimaPos = new Array(TOTAL + 1).fill(-1);
    lista.forEach((reg, i) => {
      for (const d of reg[2]) {
        const o = out[d];
        o.vezes++;
        const gap = i - ultimaPos[d] - 1; // sorteios sem sair antes desta aparição
        if (gap > o.maiorAtraso) o.maiorAtraso = gap;
        if (ultimaPos[d] >= 0) { o.somaGaps += gap; o.gaps++; }
        ultimaPos[d] = i;
        o.ultimo = reg[0];
      }
    });
    for (let d = 1; d <= TOTAL; d++) {
      const o = out[d];
      o.atraso = n - 1 - ultimaPos[d];
      if (o.atraso > o.maiorAtraso) o.maiorAtraso = o.atraso;
      o.pct = n ? (o.vezes / n) * 100 : 0;
      o.esperado = (n * SORTEADAS) / TOTAL;
      o.desvio = o.esperado ? ((o.vezes - o.esperado) / o.esperado) * 100 : 0;
      o.atrasoMedio = o.gaps ? o.somaGaps / o.gaps : null;
      // margem de erro da frequência observada (Wilson 95%) e faixa do acaso (p = 6/60 = 10%)
      const w = wilson(o.vezes, n);
      o.pctLo = w.lo * 100; o.pctHi = w.hi * 100; o.margemPct = w.margem * 100;
      const fa = faixaAcaso(o.vezes, n, SORTEADAS / TOTAL);
      o.faixaLo = fa.lo; o.faixaHi = fa.hi; o.z = fa.z; o.dentro = fa.dentro;
      // chance de uma dezena ficar >= atraso atual sem sair, num sorteio justo: 0,9^atraso
      o.chanceAtraso = Math.pow(1 - SORTEADAS / TOTAL, o.atraso);
      delete o.somaGaps; delete o.gaps;
    }
    return out.slice(1);
  }

  // ---------- teste de aderência (qui-quadrado) ----------
  function lnGamma(z) {
    const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
      -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z);
    z -= 1;
    let x = c[0];
    for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
    const t = z + g + 0.5;
    return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
  }
  // Q(a,x) = Γ(a,x)/Γ(a) — função gama incompleta regularizada superior
  function gamaQ(a, x) {
    if (x <= 0) return 1;
    if (x < a + 1) {
      let soma = 1 / a, termo = soma;
      for (let n = 1; n < 500; n++) { termo *= x / (a + n); soma += termo; if (Math.abs(termo) < Math.abs(soma) * 1e-14) break; }
      return 1 - soma * Math.exp(-x + a * Math.log(x) - lnGamma(a));
    }
    let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (let i = 1; i < 500; i++) {
      const an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; const del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-14) break;
    }
    return Math.exp(-x + a * Math.log(x) - lnGamma(a)) * h;
  }
  /** Qui-quadrado de aderência à distribuição uniforme. gl = 59. */
  function quiQuadrado(freq) {
    const total = freq.reduce((s, f) => s + f.vezes, 0);
    const esp = total / freq.length;
    if (!esp) return { chi2: 0, gl: freq.length - 1, p: 1 };
    const chi2 = freq.reduce((s, f) => s + ((f.vezes - esp) ** 2) / esp, 0);
    const gl = freq.length - 1;
    return { chi2, gl, p: gamaQ(gl / 2, chi2 / 2) };
  }

  // ---------- margem de erro ----------
  const Z95 = 1.959964;
  /** Intervalo de Wilson (95%) para uma proporção x/n. Devolve em proporção (0–1). */
  function wilson(x, n, z = Z95) {
    if (!n) return { p: 0, lo: 0, hi: 0, margem: 0 };
    const p = x / n, z2 = z * z;
    const den = 1 + z2 / n;
    const centro = (p + z2 / (2 * n)) / den;
    const meia = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / den;
    return { p, lo: Math.max(0, centro - meia), hi: Math.min(1, centro + meia), margem: meia };
  }
  /**
   * Faixa normal do acaso para uma contagem com probabilidade teórica p em n tentativas:
   * esperado ± 1,96 desvios-padrão (binomial). Diz se o observado está dentro dela e o escore z.
   */
  function faixaAcaso(obs, n, p, z = Z95) {
    const esp = n * p;
    const dp = Math.sqrt(n * p * (1 - p));
    const zObs = dp ? (obs - esp) / dp : 0;
    return { esperado: esp, lo: Math.max(0, esp - z * dp), hi: esp + z * dp, dp, z: zObs, dentro: Math.abs(zObs) <= z };
  }
  /** Classificação textual de um escore z, pensada para leigos. */
  function leituraZ(z) {
    const a = Math.abs(z);
    if (a <= 1.96) return 'dentro do acaso';
    if (a <= 3) return 'fora da margem (pode ser acaso)';
    return 'muito fora da margem';
  }

  // ---------- distribuições teóricas ----------
  /** Hipergeométrica: entre 6 sorteadas, k vêm de um grupo de tamanho m (de 60). */
  function hiper(m, k) { return (comb(m, k) * comb(TOTAL - m, SORTEADAS - k)) / C60_6; }

  let _somaTeorica = null;
  /** Distribuição exata da soma das 6 dezenas (21..345), por programação dinâmica. */
  function somaTeorica() {
    if (_somaTeorica) return _somaTeorica;
    const MAX = 345;
    let dp = Array.from({ length: SORTEADAS + 1 }, () => new Float64Array(MAX + 1));
    dp[0][0] = 1;
    for (let v = 1; v <= TOTAL; v++) {
      for (let k = Math.min(v, SORTEADAS); k >= 1; k--) {
        const ant = dp[k - 1], at = dp[k];
        for (let s = MAX; s >= v; s--) if (ant[s - v]) at[s] += ant[s - v];
      }
    }
    const p = new Float64Array(MAX + 1);
    for (let s = 0; s <= MAX; s++) p[s] = dp[SORTEADAS][s] / C60_6;
    _somaTeorica = p;
    return p;
  }
  /** Probabilidade de a soma estar em [a, b]. */
  function probSoma(a, b) {
    const p = somaTeorica();
    let t = 0;
    for (let s = Math.max(0, a); s <= Math.min(345, b); s++) t += p[s];
    return t;
  }
  /** Percentil teórico (0–100) de uma soma. */
  function percentilSoma(s) {
    return probSoma(0, s) * 100;
  }

  // ---------- características de um jogo ----------
  function perfil(dz) {
    const z = dz.slice().sort((a, b) => a - b);
    let consec = 0;
    for (let i = 1; i < z.length; i++) if (z[i] === z[i - 1] + 1) consec++;
    const linhas = new Array(6).fill(0), colunas = new Array(10).fill(0), decadas = new Array(6).fill(0);
    for (const d of z) { linhas[Math.floor((d - 1) / 10)]++; colunas[(d - 1) % 10]++; decadas[Math.floor((d - 1) / 10)]++; }
    return {
      soma: z.reduce((s, d) => s + d, 0),
      pares: z.filter((d) => d % 2 === 0).length,
      primos: z.filter((d) => PRIMOS.has(d)).length,
      consecutivos: consec,
      baixas: z.filter((d) => d <= 30).length,
      linhas, colunas, decadas,
      amplitude: z[z.length - 1] - z[0],
    };
  }

  /** Contagem de padrões no histórico, com o esperado teórico ao lado. */
  function padroes(lista) {
    const n = lista.length;
    const pares = new Array(7).fill(0), primos = new Array(7).fill(0), baixas = new Array(7).fill(0);
    const consec = new Array(6).fill(0), repetidas = new Array(7).fill(0);
    const linhas = new Array(6).fill(0), colunas = new Array(10).fill(0);
    const somas = [];
    lista.forEach((reg, i) => {
      const p = perfil(reg[2]);
      pares[p.pares]++; primos[p.primos]++; baixas[p.baixas]++;
      consec[Math.min(p.consecutivos, 5)]++;
      p.linhas.forEach((v, j) => (linhas[j] += v));
      p.colunas.forEach((v, j) => (colunas[j] += v));
      somas.push(p.soma);
      if (i > 0) {
        const ant = new Set(lista[i - 1][2]);
        repetidas[reg[2].filter((d) => ant.has(d)).length]++;
      }
    });
    const esp = (fn, len) => Array.from({ length: len }, (_, k) => fn(k) * n);
    // P(nenhum par consecutivo) = C(55,6)/C(60,6); demais faixas pelo contador exato abaixo
    const consecTeo = consecutivosTeorico();
    // categoria k com probabilidade teórica p[k] em N sorteios → faixa binomial de 95%
    const cat = (obs, probs, N) => ({
      obs, prob: probs, esp: probs.map((p) => p * N), n: N,
      faixa: obs.map((o, k) => faixaAcaso(o, N, probs[k])),
    });
    // contagem de dezenas por grupo de tamanho m somada em N sorteios (hipergeométrica por sorteio)
    const grupo = (obs, m, N) => {
      const media = (SORTEADAS * m) / TOTAL;
      const vari = SORTEADAS * (m / TOTAL) * (1 - m / TOTAL) * ((TOTAL - SORTEADAS) / (TOTAL - 1));
      const dp = Math.sqrt(N * vari);
      return {
        obs, esp: obs.map(() => N * media), n: N,
        faixa: obs.map((o) => {
          const e = N * media, z = dp ? (o - e) / dp : 0;
          return { esperado: e, lo: Math.max(0, e - Z95 * dp), hi: e + Z95 * dp, dp, z, dentro: Math.abs(z) <= Z95 };
        }),
      };
    };
    const arr = (fn, len) => Array.from({ length: len }, (_, k) => fn(k));
    return {
      n,
      pares: cat(pares, arr((k) => hiper(30, k), 7), n),
      primos: cat(primos, arr((k) => hiper(PRIMOS.size, k), 7), n),
      baixas: cat(baixas, arr((k) => hiper(30, k), 7), n),
      repetidas: cat(repetidas, arr((k) => hiper(6, k), 7), Math.max(n - 1, 0)),
      consecutivos: cat(consec, consecTeo, n),
      linhas: grupo(linhas, 10, n),   // 10 dezenas por linha → 1 por sorteio
      colunas: grupo(colunas, 6, n),  // 6 dezenas por coluna → 0,6 por sorteio
      somas,
    };
  }

  let _consec = null;
  /** P(número de pares consecutivos = k), k = 0..5 (5 agrupa 5+), por contagem exata via DP. */
  function consecutivosTeorico() {
    if (_consec) return _consec;
    // dp[i][k][c][u]: considerando dezenas 1..i, k escolhidas, c pares consecutivos, u = i escolhida?
    let dp = new Map();
    const chave = (k, c, u) => k * 100 + c * 10 + u;
    dp.set(chave(0, 0, 0), 1);
    for (let i = 1; i <= TOTAL; i++) {
      const nd = new Map();
      for (const [key, val] of dp) {
        const k = Math.floor(key / 100), c = Math.floor((key % 100) / 10), u = key % 10;
        const a = chave(k, c, 0); nd.set(a, (nd.get(a) || 0) + val);
        if (k < SORTEADAS) { const b = chave(k + 1, c + u, 1); nd.set(b, (nd.get(b) || 0) + val); }
      }
      dp = nd;
    }
    const out = new Array(6).fill(0);
    for (const [key, val] of dp) {
      const k = Math.floor(key / 100), c = Math.floor((key % 100) / 10);
      if (k === SORTEADAS) out[Math.min(c, 5)] += val / C60_6;
    }
    _consec = out;
    return out;
  }

  // ---------- combinações frequentes ----------
  function duplas(lista, top = 20) {
    const cont = new Map();
    for (const reg of lista) {
      const z = reg[2];
      for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
        const k = z[i] * 100 + z[j]; cont.set(k, (cont.get(k) || 0) + 1);
      }
    }
    const p = (6 * 5) / (60 * 59);
    return topo(cont, top, (k) => [Math.floor(k / 100), k % 100]).map((x) => ({ ...x, ...faixaAcaso(x.vezes, lista.length, p), combinacoes: comb(60, 2) }));
  }
  function trios(lista, top = 20) {
    const cont = new Map();
    for (const reg of lista) {
      const z = reg[2];
      for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) for (let l = j + 1; l < 6; l++) {
        const k = z[i] * 10000 + z[j] * 100 + z[l]; cont.set(k, (cont.get(k) || 0) + 1);
      }
    }
    const p = (6 * 5 * 4) / (60 * 59 * 58);
    return topo(cont, top, (k) => [Math.floor(k / 10000), Math.floor(k / 100) % 100, k % 100]).map((x) => ({ ...x, ...faixaAcaso(x.vezes, lista.length, p), combinacoes: comb(60, 3) }));
  }
  function topo(mapa, top, dec) {
    return [...mapa.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, top).map(([k, v]) => ({ dezenas: dec(k), vezes: v }));
  }

  // ---------- ciclo das dezenas ----------
  /** Ciclo: sequência de concursos até todas as 60 dezenas saírem ao menos uma vez. */
  function ciclos(lista) {
    const fechados = [];
    let vistos = new Set(), inicio = lista.length ? lista[0][0] : null, qtd = 0;
    for (const reg of lista) {
      if (inicio == null) inicio = reg[0];
      qtd++;
      reg[2].forEach((d) => vistos.add(d));
      if (vistos.size === TOTAL) {
        fechados.push({ inicio, fim: reg[0], concursos: qtd });
        vistos = new Set(); inicio = null; qtd = 0;
      }
    }
    const faltam = [];
    for (let d = 1; d <= TOTAL; d++) if (!vistos.has(d)) faltam.push(d);
    const tam = fechados.map((c) => c.concursos);
    return {
      fechados,
      atual: { inicio, concursos: qtd, faltam: qtd ? faltam : [] },
      media: tam.length ? tam.reduce((s, v) => s + v, 0) / tam.length : null,
      menor: tam.length ? Math.min(...tam) : null,
      maior: tam.length ? Math.max(...tam) : null,
    };
  }

  // ---------- prêmios ----------
  function premios(lista) {
    let seq = 0, maiorSeq = 0, fimMaior = null, semGanhador = 0;
    for (const r of lista) {
      if (r[4] === 0) { seq++; semGanhador++; if (seq > maiorSeq) { maiorSeq = seq; fimMaior = r[0]; } }
      else seq = 0;
    }
    const maiores = lista.filter((r) => r[4] > 0 && r[5] > 0)
      .map((r) => ({ concurso: r[0], data: r[1], ganhadores: r[4], porGanhador: r[5], total: r[4] * r[5], dezenas: r[2] }))
      .sort((a, b) => b.total - a.total).slice(0, 15);
    return { acumuladosSeguidosAgora: seq, maiorSequencia: maiorSeq, fimMaiorSequencia: fimMaior, semGanhador, maiores };
  }

  // ---------- conferência ----------
  /** Confere um jogo (6 a 20 dezenas) contra o histórico. Devolve concursos com 4+ acertos e prêmios teóricos. */
  function conferir(jogo, lista) {
    const set = new Set(jogo);
    const n = jogo.length;
    const hits = [];
    const resumo = { 6: 0, 5: 0, 4: 0 };
    for (const reg of lista) {
      const a = reg[2].filter((d) => set.has(d)).length;
      if (a >= 4) {
        hits.push({ concurso: reg[0], data: reg[1], acertos: a, dezenas: reg[2] });
        resumo[a]++;
      }
    }
    return { hits: hits.reverse(), resumo, apostas: comb(n, 6) };
  }

  /** Quantas combinações de sena/quina/quadra um jogo de n dezenas gera ao acertar k (regra oficial da Caixa). */
  function premiosAposta(n, k) {
    // dentre as C(n,6) apostas simples contidas, quantas têm 6, 5 e 4 acertos
    const ganha = (j) => comb(k, j) * comb(n - k, 6 - j);
    return { sena: ganha(6), quina: ganha(5), quadra: ganha(4) };
  }

  // ---------- gerador ----------
  function rngSeguro() {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const b = new Uint32Array(1);
      return () => { crypto.getRandomValues(b); return b[0] / 4294967296; };
    }
    return Math.random;
  }
  /**
   * Gera jogos aleatórios respeitando filtros opcionais.
   * opts: {qtd, dezenas, fixas[], excluidas[], paresMin, paresMax, somaMin, somaMax, maxConsecutivos, maxPorLinha, rng}
   */
  function gerar(opts = {}) {
    const qtd = Math.min(Math.max(opts.qtd || 1, 1), 100);
    const tam = Math.min(Math.max(opts.dezenas || 6, 6), 20);
    const fixas = [...new Set(opts.fixas || [])].filter((d) => d >= 1 && d <= TOTAL);
    const excl = new Set(opts.excluidas || []);
    const rng = opts.rng || rngSeguro();
    if (fixas.length > tam) throw new Error('Há mais dezenas fixas do que o tamanho do jogo.');
    if (fixas.some((d) => excl.has(d))) throw new Error('Uma dezena não pode ser fixa e excluída ao mesmo tempo.');
    const pool = [];
    for (let d = 1; d <= TOTAL; d++) if (!excl.has(d) && !fixas.includes(d)) pool.push(d);
    if (pool.length + fixas.length < tam) throw new Error('Sobram poucas dezenas depois das exclusões.');
    const filtroAtivo = tam === 6;
    const ok = (z) => {
      if (!filtroAtivo) return true;
      const p = perfil(z);
      if (opts.paresMin != null && p.pares < opts.paresMin) return false;
      if (opts.paresMax != null && p.pares > opts.paresMax) return false;
      if (opts.somaMin != null && p.soma < opts.somaMin) return false;
      if (opts.somaMax != null && p.soma > opts.somaMax) return false;
      if (opts.maxConsecutivos != null && p.consecutivos > opts.maxConsecutivos) return false;
      if (opts.maxPorLinha != null && Math.max(...p.linhas) > opts.maxPorLinha) return false;
      return true;
    };
    const jogos = [], vistos = new Set();
    let tentativas = 0;
    while (jogos.length < qtd && tentativas < 200000) {
      tentativas++;
      const p = pool.slice();
      for (let i = p.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
      const z = fixas.concat(p.slice(0, tam - fixas.length)).sort((a, b) => a - b);
      const k = z.join('-');
      if (vistos.has(k) || !ok(z)) continue;
      vistos.add(k); jogos.push(z);
    }
    return { jogos, tentativas, incompleto: jogos.length < qtd };
  }

  // ---------- jogo sugerido ----------
  /**
   * Pontua o quanto um jogo de 6 dezenas foge dos padrões que muita gente marca.
   * Não muda a chance de acerto; diminui o risco de dividir o prêmio com outros ganhadores.
   * Devolve {ok, motivos[]} — motivos são os padrões populares encontrados.
   */
  function popularidade(z, historico) {
    const s = z.slice().sort((a, b) => a - b);
    const p = perfil(s);
    const motivos = [];
    const ate31 = s.filter((d) => d <= 31).length;
    if (ate31 >= 5) motivos.push('muitas dezenas até 31 (datas de aniversário)');
    if (p.consecutivos >= 2) motivos.push('sequência de números seguidos');
    const difs = s.slice(1).map((d, i) => d - s[i]);
    if (difs.every((d) => d === difs[0])) motivos.push('progressão aritmética (passo fixo)');
    if (Math.max(...p.linhas) >= 4) motivos.push('4 ou mais na mesma linha do volante');
    if (Math.max(...p.colunas) >= 4) motivos.push('4 ou mais na mesma coluna do volante');
    if (p.pares === 0 || p.pares === 6) motivos.push('só pares ou só ímpares');
    if (s.filter((d) => d % 10 === s[0] % 10).length >= 4) motivos.push('mesmo final repetido');
    const pc = percentilSoma(p.soma);
    if (pc < 10 || pc > 90) motivos.push('soma muito fora do comum');
    if (historico && historico.some((r) => r[2].join() === s.join())) motivos.push('repete um resultado já sorteado');
    return { ok: motivos.length === 0, motivos, perfil: p, percentilSoma: pc };
  }

  /**
   * Sugere jogos para o próximo concurso: aleatórios (mesma chance de qualquer outro),
   * filtrados para evitar combinações populares e para ficar no miolo da distribuição.
   */
  function sugerir(historico, opts = {}) {
    const rng = opts.rng || rngSeguro();
    const qtd = Math.min(Math.max(opts.qtd || 1, 1), 20);
    const jogos = [];
    let tent = 0;
    while (jogos.length < qtd && tent < 100000) {
      tent++;
      const { jogos: [z] } = gerar({ qtd: 1, rng, paresMin: 2, paresMax: 4 });
      const pop = popularidade(z, historico);
      if (!pop.ok) continue;
      if (pop.percentilSoma < 20 || pop.percentilSoma > 80) continue;
      if (pop.perfil.consecutivos > 1) continue;
      if (z.filter((d) => d > 31).length < 3) continue;
      if (jogos.some((j) => j.join() === z.join())) continue;
      jogos.push(z);
    }
    return jogos;
  }

  /** Chances de um jogo com n dezenas (6 a 20): por faixa, de algum prêmio e de nada. */
  function chances(n) {
    const sena = probAcertos(n, 6), quina = probAcertos(n, 5), quadra = probAcertos(n, 4);
    return { n, preco: precoAposta(n), apostas: comb(n, 6), sena, quina, quadra, algum: sena + quina + quadra, nada: 1 - (sena + quina + quadra) };
  }

  return {
    popularidade, sugerir, chances,
    TOTAL, SORTEADAS, PRECO_SIMPLES, PRIMOS, C60_6, Z95, wilson, faixaAcaso, leituraZ,
    comb, probAcertos, precoAposta, normalizar, validar, mesclar, filtrar, ehVirada,
    frequencias, quiQuadrado, gamaQ, hiper, somaTeorica, probSoma, percentilSoma,
    perfil, padroes, consecutivosTeorico, duplas, trios, ciclos, premios, conferir, premiosAposta, gerar,
  };
});
