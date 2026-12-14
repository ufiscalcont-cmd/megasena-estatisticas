# Estatísticas da Mega-Sena — uFiscal

Ferramenta web gratuita que analisa todos os concursos da Mega-Sena desde 1996 e mostra **a margem de erro ao lado de cada número**. Roda no navegador, sem cadastro e sem servidor.

**Acesse:** https://ufiscalcont-cmd.github.io/megasena-estatisticas/

## O que tem

- **Painel**: último resultado, próximo concurso e prêmio estimado, teste de equilíbrio do sorteio (qui-quadrado), dezenas mais e menos sorteadas, mais atrasadas, ciclo das dezenas e estatísticas de prêmios.
- **Frequência e atraso**: mapa do volante e tabela por dezena com frequência, margem de erro de 95% (Wilson), faixa do acaso, situação (dentro ou fora da margem), atraso atual, maior atraso e a chance de um atraso daquele tamanho num sorteio justo.
- **Padrões**: pares/ímpares, baixas/altas, primos, repetidas do concurso anterior, números seguidos, linhas e colunas do volante e soma das dezenas — sempre o observado contra o esperado teórico exato, com a faixa de 95%.
- **Duplas e trios** mais frequentes, com o alerta de comparações múltiplas.
- **Conferir jogo** (6 a 20 dezenas): chance exata de sena, quina, quadra e de algum prêmio, preço, risco de não ganhar nada, perfil do jogo, se é um padrão popular e como ele teria se saído no histórico.
- **Gerador**: jogo sugerido para o próximo concurso (evita combinações populares para reduzir o risco de dividir o prêmio) e gerador livre com dezenas fixas, excluídas e filtros de formato.
- **Resultados**: todos os concursos com busca por número, ano ou dezenas.
- Filtros por período (últimos N, anos, intervalo de concursos, só Mega da Virada) e dia da semana.

## Honestidade estatística

- Cada sorteio é independente. Nenhuma estatística do passado muda a chance do próximo concurso.
- Toda frequência vem com intervalo de confiança de 95%. Com amostra pequena, a ferramenta avisa.
- Probabilidades de aposta (1 em 50.063.860 etc.) são exatas, por contagem de combinações.
- O “jogo sugerido” tem a mesma chance que qualquer outro. Ele só evita padrões que muita gente marca (datas até 31, sequências, desenhos no volante, resultados antigos).

## Atualização automática

O workflow `.github/workflows/atualizar.yml` roda depois de cada sorteio (terça, quinta e sábado) e uma vez por dia como garantia. Ele baixa os concursos novos da API pública da Caixa (com um espelho público como reserva), valida os dados e grava `data/megasena.json`. A página ainda consulta o último resultado ao abrir e a cada 10 minutos enquanto estiver aberta.

Para forçar uma atualização: aba **Actions** → *Atualizar resultados* → *Run workflow*.

## Estrutura

| Arquivo | Função |
|---|---|
| `stats.js` | Motor estatístico (funções puras, testadas) |
| `app.js` | Interface |
| `index.html`, `estilo.css` | Página |
| `data/megasena.json` | Resultados (um concurso por linha) |
| `scripts/atualizar.mjs` | Robô de atualização |
| `tests/stats.test.js` | Testes: `npm test` |

Os testes conferem as probabilidades oficiais da Caixa, a tabela de prêmios de apostas múltiplas, as distribuições teóricas e simulam milhares de sorteios justos para confirmar que a margem de 95% acerta cerca de 95% das vezes.

## Aviso

Ferramenta informativa, sem vínculo com a Caixa. Confira sempre o resultado oficial. Jogue com responsabilidade. Proibido para menores de 18 anos.

---
uFiscal — Contabilidade · Assessoria Tributária · Consultoria Contábil · Paripiranga/BA
WhatsApp (75) 99942-8001 · ufiscal.cont@gmail.com · www.ufiscal.com.br
