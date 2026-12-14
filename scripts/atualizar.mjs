// Atualiza data/megasena.json com os resultados oficiais.
// Roda no GitHub Actions (Node 20+). Fonte principal: API pública da Caixa;
// reserva: loteriascaixa-api (espelho comunitário dos mesmos dados).
// Uso: node scripts/atualizar.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const MS = require('../stats.js');

const ARQ = new URL('../data/megasena.json', import.meta.url);
const CAIXA = 'https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena/';
const ESPELHO = 'https://loteriascaixa-api.herokuapp.com/api/megasena';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function json(url, tentativas = 3) {
  for (let i = 1; i <= tentativas; i++) {
    try {
      const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (uFiscal estatisticas)' }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) {
      if (i === tentativas) throw e;
      await espera(1500 * i);
    }
  }
}

function info(r) {
  if (!r) return null;
  return {
    concurso: Number(r.concurso ?? r.numero),
    proximoConcurso: Number(r.proximoConcurso ?? r.numeroConcursoProximo) || null,
    dataProximo: r.dataProximoConcurso || null,
    estimativa: Number(r.valorEstimadoProximoConcurso) || null,
    acumulado: Number(r.valorAcumuladoProximoConcurso) || null,
    acumuladoVirada: Number(r.valorAcumuladoConcursoEspecial) || null,
    local: r.local || r.localSorteio || null,
  };
}

async function main() {
  let base = { concursos: [] };
  try { base = JSON.parse(await readFile(ARQ, 'utf8')); } catch { /* primeira execução */ }
  let lista = MS.mesclar(base.concursos || []);
  const antes = JSON.stringify(lista);
  let ultimoInfo = base.proximo || null, fonte = [];

  // 1) carga inicial ou buraco grande: pega tudo do espelho de uma vez
  let ultimoCaixa = null;
  try { ultimoCaixa = await json(CAIXA); } catch (e) { console.warn('Caixa indisponível:', e.message); }
  const ultimoNum = ultimoCaixa ? Number(ultimoCaixa.numero) : null;
  const atual = lista.length ? lista[lista.length - 1][0] : 0;

  if (!ultimoNum || ultimoNum - atual > 40) {
    try {
      const tudo = await json(ESPELHO);
      lista = MS.mesclar(lista, tudo);
      fonte.push('espelho');
      const maior = tudo.reduce((m, r) => (Number(r.concurso) > Number(m.concurso) ? r : m), tudo[0]);
      if (!ultimoCaixa) ultimoInfo = info(maior);
    } catch (e) { console.warn('Espelho indisponível:', e.message); }
  }

  // 2) completa concurso a concurso pela Caixa (fonte oficial)
  if (ultimoNum) {
    lista = MS.mesclar(lista, [ultimoCaixa]);
    ultimoInfo = info(ultimoCaixa);
    const tem = new Set(lista.map((r) => r[0]));
    const faltam = [];
    for (let c = 1; c <= ultimoNum; c++) if (!tem.has(c)) faltam.push(c);
    if (faltam.length) console.log(`Buscando ${faltam.length} concursos na Caixa...`);
    const novos = [];
    for (const c of faltam) {
      try { novos.push(await json(CAIXA + c)); } catch (e) { console.warn(`Concurso ${c}:`, e.message); }
      await espera(250);
    }
    lista = MS.mesclar(lista, novos);
    fonte.push('caixa');
  }

  if (!lista.length) throw new Error('Nenhum dado obtido. Nada foi gravado.');

  // 3) checagens de integridade
  const faltando = [];
  for (let c = 1, i = 0; c <= lista[lista.length - 1][0]; c++) {
    if (lista[i] && lista[i][0] === c) i++; else faltando.push(c);
  }
  if (faltando.length) console.warn(`Atenção: ${faltando.length} concursos ausentes (ex.: ${faltando.slice(0, 10).join(', ')})`);

  if (JSON.stringify(lista) === antes && base.proximo && JSON.stringify(base.proximo) === JSON.stringify(ultimoInfo)) {
    console.log('Sem novidades.');
    return;
  }
  const saida = {
    atualizadoEm: new Date().toISOString(),
    fonte: fonte.join('+') || 'cache',
    total: lista.length,
    faltando,
    proximo: ultimoInfo,
    campos: ['concurso', 'data', 'dezenas', 'ordemSorteio', 'ganhadores6', 'premio6', 'ganhadores5', 'premio5', 'ganhadores4', 'premio4', 'acumulou'],
    concursos: lista,
  };
  // uma linha por concurso: diff legível no Git
  const corpo = JSON.stringify({ ...saida, concursos: '__C__' }, null, 1)
    .replace('"__C__"', '[\n' + lista.map((r) => JSON.stringify(r)).join(',\n') + '\n]');
  await writeFile(ARQ, corpo + '\n');
  console.log(`Gravado: ${lista.length} concursos, último ${lista[lista.length - 1][0]} (${fonte.join('+')}).`);
}

main().catch((e) => { console.error(e); process.exit(1); });
