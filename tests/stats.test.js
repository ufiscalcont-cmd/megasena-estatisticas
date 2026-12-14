// Testes do motor estatístico: node --test tests/
const { test } = require('node:test');
const assert = require('node:assert/strict');
const MS = require('../stats.js');

// gerador pseudoaleatório com semente (mulberry32) para simular sorteios justos
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function simular(n, seed) {
  const r = rng(seed), out = [];
  const d0 = Date.UTC(1996, 2, 11);
  for (let c = 1; c <= n; c++) {
    const urna = Array.from({ length: 60 }, (_, i) => i + 1);
    for (let i = 59; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [urna[i], urna[j]] = [urna[j], urna[i]]; }
    const ordem = urna.slice(0, 6);
    const data = new Date(d0 + c * 3.5 * 864e5).toISOString().slice(0, 10);
    out.push([c, data, ordem.slice().sort((a, b) => a - b), ordem, c % 7 ? 0 : 1, 5e7, 40, 3e4, 2500, 700, c % 7 ? 1 : 0]);
  }
  return out;
}
const perto = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} ≠ ${b} (±${tol})`);

test('combinatória e probabilidades oficiais da Caixa', () => {
  assert.equal(MS.C60_6, 50063860);
  perto(1 / MS.probAcertos(6, 6), 50063860, 1, 'sena 6 dezenas');
  perto(1 / MS.probAcertos(6, 5), 154518, 1, 'quina 6 dezenas');
  perto(1 / MS.probAcertos(6, 4), 2332, 1, 'quadra 6 dezenas');
  perto(1 / MS.probAcertos(7, 6), 7151980, 1, 'sena 7 dezenas');
  perto(1 / MS.probAcertos(15, 6), 10003, 1, 'sena 15 dezenas');
  perto(1 / MS.probAcertos(20, 6), 1292, 1, 'sena 20 dezenas');
  assert.equal(MS.precoAposta(6), 6);
  assert.equal(MS.precoAposta(7), 42);
  assert.equal(MS.precoAposta(15), 30030);
  assert.equal(MS.precoAposta(20), 232560);
  for (const n of [6, 10, 20]) {
    let s = 0; for (let k = 0; k <= 6; k++) s += MS.probAcertos(n, k);
    perto(s, 1, 1e-12, 'soma das probabilidades ' + n);
  }
});

test('prêmios de apostas múltiplas batem com a tabela da Caixa', () => {
  assert.deepEqual(MS.premiosAposta(7, 6), { sena: 1, quina: 6, quadra: 0 });
  assert.deepEqual(MS.premiosAposta(8, 6), { sena: 1, quina: 12, quadra: 15 });
  assert.deepEqual(MS.premiosAposta(8, 5), { sena: 0, quina: 3, quadra: 15 });
  assert.deepEqual(MS.premiosAposta(10, 4), { sena: 0, quina: 0, quadra: 15 });
});

test('distribuições teóricas somam 1 e têm as médias certas', () => {
  const p = MS.somaTeorica();
  let tot = 0, media = 0;
  for (let s = 0; s < p.length; s++) { tot += p[s]; media += s * p[s]; }
  perto(tot, 1, 1e-12, 'soma total');
  perto(media, 183, 1e-9, 'soma média');
  assert.equal(p[21] * MS.C60_6, 1);    // só 1-2-3-4-5-6
  assert.equal(p[345] * MS.C60_6, 1);   // só 55..60
  perto(MS.percentilSoma(183), 50.4, 0.5, 'mediana');
  const c = MS.consecutivosTeorico();
  perto(c.reduce((a, b) => a + b, 0), 1, 1e-12, 'consecutivos');
  perto(c[0], MS.comb(55, 6) / MS.C60_6, 1e-12, 'sem consecutivos');
  let h = 0; for (let k = 0; k <= 6; k++) h += MS.hiper(30, k);
  perto(h, 1, 1e-12, 'hipergeométrica');
});

test('qui-quadrado e intervalo de Wilson batem com valores de referência', () => {
  perto(MS.gamaQ(59 / 2, 77.93 / 2), 0.05, 0.001, 'crítico 5% gl=59');
  perto(MS.gamaQ(59 / 2, 59 / 2), 0.4757, 0.002, 'qui² = gl');
  perto(MS.gamaQ(1, 2), Math.exp(-2), 1e-12, 'gl=2');
  const w = MS.wilson(10, 100);
  perto(w.lo, 0.05523, 0.0001, 'wilson lo');
  perto(w.hi, 0.17437, 0.0001, 'wilson hi');
});

test('normaliza o formato da Caixa e o da API comunitária', () => {
  const caixa = {
    numero: 3098, dataApuracao: '13/12/2026', listaDezenas: ['14', '16', '25', '33', '34', '35'],
    dezenasSorteadasOrdemSorteio: ['14', '16', '33', '35', '34', '25'], acumulado: true,
    listaRateioPremio: [
      { descricaoFaixa: '6 acertos', faixa: 1, numeroDeGanhadores: 0, valorPremio: 0 },
      { descricaoFaixa: '5 acertos', faixa: 2, numeroDeGanhadores: 42, valorPremio: 26984.27 },
      { descricaoFaixa: '4 acertos', faixa: 3, numeroDeGanhadores: 2504, valorPremio: 646.58 },
    ],
  };
  const comunidade = {
    concurso: 3098, data: '13/12/2026', dezenas: ['14', '16', '25', '33', '34', '35'],
    dezenasOrdemSorteio: ['14', '16', '33', '35', '34', '25'], acumulou: true,
    premiacoes: [
      { descricao: '6 acertos', faixa: 1, ganhadores: 0, valorPremio: 0 },
      { descricao: '5 acertos', faixa: 2, ganhadores: 42, valorPremio: 26984.27 },
      { descricao: '4 acertos', faixa: 3, ganhadores: 2504, valorPremio: 646.58 },
    ],
  };
  const esperado = [3098, '2026-12-13', [14, 16, 25, 33, 34, 35], [14, 16, 33, 35, 34, 25], 0, 0, 42, 26984.27, 2504, 646.58, 1];
  assert.deepEqual(MS.normalizar(caixa), esperado);
  assert.deepEqual(MS.normalizar(comunidade), esperado);
  assert.equal(MS.normalizar({ concurso: 1, data: '11/03/1996', dezenas: [1, 1, 2, 3, 4, 5] }), null);
  assert.equal(MS.normalizar({ concurso: 1, data: '11/03/1996', dezenas: [1, 2, 3, 4, 5, 61] }), null);
  assert.equal(MS.mesclar([esperado], [comunidade]).length, 1);
});

test('frequência, atraso e ciclo conferem num caso montado à mão', () => {
  const l = [
    [1, '2020-01-01', [1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6]],
    [2, '2020-01-04', [1, 7, 8, 9, 10, 11], [1, 7, 8, 9, 10, 11]],
    [3, '2020-01-08', [2, 7, 12, 13, 14, 15], [2, 7, 12, 13, 14, 15]],
  ];
  const f = MS.frequencias(l);
  assert.equal(f[0].vezes, 2); assert.equal(f[0].atraso, 1); assert.equal(f[0].ultimo, 2);
  assert.equal(f[2].vezes, 1); assert.equal(f[2].atraso, 2); assert.equal(f[2].maiorAtraso, 2);
  assert.equal(f[59].vezes, 0); assert.equal(f[59].atraso, 3);
  assert.equal(f[1].maiorAtraso, 1);
  assert.equal(f.reduce((s, x) => s + x.vezes, 0), 18);
  const c = MS.ciclos(l);
  assert.equal(c.fechados.length, 0);
  assert.equal(c.atual.faltam.length, 45);
  const p = MS.padroes(l);
  assert.deepEqual(p.repetidas.obs.slice(0, 3), [0, 2, 0]);
});

test('num sorteio justo simulado, ~95% das dezenas ficam dentro da margem do acaso', () => {
  let dentro = 0, total = 0, pBaixo = 0;
  for (let s = 1; s <= 40; s++) {
    const l = simular(3000, s);
    const f = MS.frequencias(l);
    dentro += f.filter((x) => x.dentro).length; total += 60;
    if (MS.quiQuadrado(f).p < 0.05) pBaixo++;
    assert.equal(f.reduce((a, x) => a + x.vezes, 0), 18000);
  }
  perto(dentro / total, 0.95, 0.02, 'cobertura da faixa de 95%');
  assert.ok(pBaixo <= 7, `qui² rejeitou sorteio justo ${pBaixo}/40 vezes`);
});

test('padrões simulados ficam perto do esperado teórico', () => {
  const l = simular(20000, 99);
  const p = MS.padroes(l);
  for (const k of ['pares', 'primos', 'baixas', 'repetidas', 'consecutivos', 'linhas', 'colunas']) {
    const fora = p[k].faixa.filter((x) => Math.abs(x.z) > 3.5).length;
    assert.equal(fora, 0, `${k}: categoria com |z| > 3,5`);
    perto(p[k].obs.reduce((a, b) => a + b, 0), p[k].esp.reduce((a, b) => a + b, 0), 1e-6 * p.n + 1, k + ' total');
  }
  const media = p.somas.reduce((a, b) => a + b, 0) / p.somas.length;
  perto(media, 183, 1.5, 'soma média simulada');
});

test('filtros por período', () => {
  const l = simular(500, 3);
  assert.equal(MS.filtrar(l, { ultimos: 50 }).length, 50);
  assert.equal(MS.filtrar(l, { de: 100, ate: 199 }).length, 100);
  assert.ok(MS.filtrar(l, { anoDe: 1997, anoAte: 1997 }).every((r) => r[1].startsWith('1997')));
});

test('gerador respeita fixas, exclusões e filtros', () => {
  const r = rng(7);
  const g = MS.gerar({ qtd: 30, fixas: [10], excluidas: [1, 2, 3], paresMin: 3, paresMax: 3, somaMin: 150, somaMax: 210, maxConsecutivos: 0, rng: r });
  assert.equal(g.jogos.length, 30);
  for (const z of g.jogos) {
    const p = MS.perfil(z);
    assert.equal(z.length, 6); assert.ok(z.includes(10));
    assert.ok(!z.some((d) => d <= 3));
    assert.equal(p.pares, 3); assert.ok(p.soma >= 150 && p.soma <= 210); assert.equal(p.consecutivos, 0);
  }
  assert.equal(new Set(g.jogos.map((z) => z.join())).size, 30);
  assert.equal(MS.gerar({ qtd: 2, dezenas: 15, rng: r }).jogos[0].length, 15);
  assert.throws(() => MS.gerar({ fixas: [5], excluidas: [5] }));
});

test('conferência acha quadra, quina e sena', () => {
  const l = [
    [1, '2020-01-01', [1, 2, 3, 4, 5, 6]],
    [2, '2020-01-04', [1, 2, 3, 4, 5, 60]],
    [3, '2020-01-08', [1, 2, 3, 4, 50, 60]],
    [4, '2020-01-11', [1, 2, 3, 40, 50, 60]],
  ];
  const r = MS.conferir([1, 2, 3, 4, 5, 6], l);
  assert.deepEqual(r.resumo, { 6: 1, 5: 1, 4: 1 });
  assert.equal(r.hits[0].concurso, 3);
});

test('jogo sugerido evita padrões populares e chances somam certo', () => {
  const r = rng(11);
  const js = MS.sugerir([], { qtd: 20, rng: r });
  assert.equal(js.length, 20);
  for (const z of js) {
    assert.equal(z.length, 6);
    assert.ok(MS.popularidade(z).ok);
    assert.ok(z.filter((d) => d > 31).length >= 3);
  }
  assert.ok(!MS.popularidade([1, 2, 3, 4, 5, 6]).ok);
  assert.ok(!MS.popularidade([5, 10, 15, 20, 25, 30]).ok);
  const c = MS.chances(6);
  perto(1 / c.sena, 50063860, 1, 'sena');
  perto(c.algum + c.nada, 1, 1e-15, 'total');
  perto(1 / c.algum, 2297.56, 0.01, 'algum prêmio com 6 dezenas');
});
