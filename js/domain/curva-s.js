// Curva S da obra: três linhas acumuladas, todas em % (100% = a meta da obra).
//   Previsto  — cronograma × peso de cada disciplina na meta. Fica CONGELADO quando alguém fixa a
//               linha de base: se o cronograma mudar depois, a comparação continua com o combinado.
//   Executado — quanto da obra está pronto, informado por disciplina (a Ana pergunta à obra).
//   Gasto     — compras lançadas, pela data da compra (ou da emissão da nota ligada).
// Previsto × executado mostra o PRAZO. Executado × gasto mostra o CUSTO. Só a curva do dinheiro
// esconde problema: dá para gastar no ritmo certo com a obra atrasada.
// O que não tem data ou dia no cronograma não é inventado: aparece à parte, com o peso dele.
import { posicoes, folhas, ehVerbaInterna, somarDias, TIPO } from './obra.js';
import { planejamentoDe } from './planejamento.js';

const agora = () => new Date().toISOString();
const hojeISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
export const dataDaCompra = (l) => l.data || l.nota?.emissao || '';
export const diaDaObra = (inicio, iso) => Math.round((Date.parse(iso.slice(0, 10)) - Date.parse(inicio)) / 864e5) + 1;

// Disciplinas com meta de compra e o peso de cada uma (soma 1).
export function pesosDaObra(obra) {
  const ps = posicoes(obra);
  const ds = obra.itens.filter((i) => i.nivel === 1 && !ehVerbaInterna(obra, i.codigo))
    .map((d) => ({ codigo: d.codigo, descricao: d.descricao, meta: ps.get(d.codigo)?.meta || 0, consumido: ps.get(d.codigo)?.consumido || 0 })).filter((d) => d.meta > 0);
  const total = ds.reduce((a, d) => a + d.meta, 0);
  return { total, disciplinas: ds.map((d) => ({ ...d, peso: d.meta / total })) };
}

// Previsto a partir do cronograma de agora: { dia: % acumulado }, espalhando cada disciplina por igual nos seus dias.
function previstoDoCronograma(obra) {
  const { disciplinas } = pesosDaObra(obra);
  const plano = planejamentoDe(obra);
  const linhas = disciplinas.map((d) => ({ codigo: d.codigo, peso: d.peso, dias: plano.tarefas.filter((t) => t.disciplina === d.codigo).flatMap((t) => t.dias).sort((a, b) => a - b) }));
  return { prazo: plano.prazoDias || 0, linhas };
}
const previstoEm = (linhas, dia) => linhas.reduce((s, d) => s + (d.dias.length ? d.peso * (d.dias.filter((x) => x <= dia).length / d.dias.length) : 0), 0);
export const previstoDaDisciplina = (linha, dia) => (linha?.dias.length ? linha.dias.filter((x) => x <= dia).length / linha.dias.length : null);

// Linha de base: fotografia do previsto. Refazer guarda quantas vezes já mudou e quem mudou.
export function fixarLinhaBase(obra, quem) {
  const q = String(quem ?? '').trim();
  if (!q) throw new Error('Informe quem está fixando.');
  const p = previstoDoCronograma(obra);
  if (!p.linhas.some((l) => l.dias.length)) throw new Error('Marque os dias das disciplinas no Cronograma antes de fixar.');
  return { ...obra, linhaBase: { ...p, fixadaPor: q, fixadaEm: agora(), versao: (obra.linhaBase?.versao || 0) + 1 } };
}

// Avanço físico: % pronto de uma ou mais disciplinas numa data. No mesmo dia, o último vale.
export function registrarAvanco(obra, { data, valores }, quem) {
  const q = String(quem ?? '').trim();
  if (!q) throw new Error('Informe quem está atualizando.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '')) throw new Error('Informe a data.');
  if (data > hojeISO()) throw new Error('A data do avanço não pode ser no futuro.');
  const validas = new Set(obra.itens.filter((i) => i.nivel === 1).map((i) => i.codigo));
  const novos = Object.entries(valores).map(([disciplina, pct]) => {
    if (!validas.has(disciplina)) throw new Error('Disciplina não encontrada.');
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) throw new Error('O avanço vai de 0 a 100%.');
    return { disciplina, pct, data, por: q, em: agora() };
  });
  if (!novos.length) throw new Error('Nenhum avanço mudou.');
  const ficam = (obra.avancos || []).filter((a) => !(a.data === data && novos.some((n) => n.disciplina === a.disciplina)));
  return { ...obra, avancos: [...ficam, ...novos].sort((a, b) => a.data.localeCompare(b.data)) };
}
export function avancoAtual(obra, disciplina, ate = '9999-12-31') {
  const xs = (obra.avancos || []).filter((a) => a.disciplina === disciplina && a.data <= ate);
  return xs.length ? xs[xs.length - 1] : null;
}

export function curvaS(obra, hoje = hojeISO()) {
  const { total, disciplinas } = pesosDaObra(obra);
  const inicio = obra.cadastro?.dataInicio || null;
  const base = obra.linhaBase || previstoDoCronograma(obra);
  const semDias = disciplinas.filter((d) => !base.linhas.find((l) => l.codigo === d.codigo)?.dias.length);
  const fimPrevisto = Math.max(0, ...base.linhas.flatMap((l) => l.dias));
  const fimAtual = Math.max(0, ...previstoDoCronograma(obra).linhas.flatMap((l) => l.dias));

  // gasto por dia, sem verba interna (como na meta)
  const internas = new Set(folhas(obra).filter((f) => ehVerbaInterna(obra, f.codigo)).map((f) => f.codigo));
  const gasto = new Map();
  const semData = { n: 0, valor: 0 };
  let gastoTotal = 0;
  for (const l of obra.lancamentos) {
    if (l.tipo !== TIPO.REALIZADO) continue;
    const valor = l.valor - l.aplicacoes.filter((a) => internas.has(a.codigo)).reduce((s, a) => s + a.valor, 0);
    if (!valor) continue;
    gastoTotal += valor;
    const data = dataDaCompra(l);
    if (!data || !inicio) { semData.n += 1; semData.valor += valor; continue; }
    const dia = Math.max(0, diaDaObra(inicio, data)); // compra antes do início entra no dia 0
    gasto.set(dia, (gasto.get(dia) || 0) + valor);
  }

  // executado: só nas datas em que alguém informou
  const executado = [];
  if (inicio) {
    for (const data of [...new Set((obra.avancos || []).map((a) => a.data))]) {
      const soma = (ds) => ds.reduce((s, d) => s + d.peso * ((avancoAtual(obra, d.codigo, data)?.pct || 0) / 100), 0);
      // comparavel: só as disciplinas com dias no cronograma, para comparar com o previsto sem distorção
      executado.push({ dia: Math.max(0, diaDaObra(inicio, data)), data, pct: soma(disciplinas), comparavel: soma(disciplinas.filter((d) => !semDias.includes(d))) });
    }
    if (executado.length && executado[0].dia > 0) executado.unshift({ dia: 0, data: null, pct: 0, comparavel: 0 });
  }

  const diaHoje = inicio ? diaDaObra(inicio, hoje) : null;
  const ultimoGasto = gasto.size ? Math.max(...gasto.keys()) : -1;
  const ultimo = Math.max(base.prazo, fimPrevisto, ultimoGasto, ...executado.map((e) => e.dia), Math.min(diaHoje ?? 0, (base.prazo || 0) + 60), 1);
  const ateGasto = gasto.size ? Math.max(ultimoGasto, Math.min(ultimo, Math.max(0, diaHoje ?? 0))) : -1;
  const pontos = [];
  let acc = 0;
  for (let d = 0; d <= ultimo; d++) {
    acc += gasto.get(d) || 0;
    pontos.push({ dia: d, data: inicio ? somarDias(inicio, d - 1) : null, previsto: previstoEm(base.linhas, d), gasto: d <= ateGasto ? (total ? acc / total : 0) : null, gastoValor: d <= ateGasto ? acc : null });
  }
  const noDia = diaHoje == null ? null : Math.max(0, Math.min(ultimo, diaHoje));
  const ultimoExec = executado[executado.length - 1] || null;
  return {
    inicio, total, disciplinas, pontos, executado, semDias, pesoSemDias: semDias.reduce((a, d) => a + d.peso, 0), semData, gastoTotal,
    base: obra.linhaBase ? { fixada: true, ...obra.linhaBase } : { fixada: false, linhas: base.linhas }, fimPrevisto, mudouDepois: !!obra.linhaBase && fimAtual !== fimPrevisto ? fimAtual : null,
    diaHoje, hoje: noDia == null ? null : { previsto: pontos[noDia].previsto, gasto: pontos[Math.min(noDia, pontos.length - 1)].gasto, executado: ultimoExec?.pct ?? null, execData: ultimoExec?.data ?? null },
  };
}

// Leitura em frases simples. Diferença pequena (até 3 pontos) conta como "no ritmo".
export function lerCurva(c, folga = 0.03) {
  if (!c.hoje) return [];
  const pts = (x) => `${Math.round(Math.abs(x) * 100)} ${Math.round(Math.abs(x) * 100) === 1 ? 'ponto' : 'pontos'}`;
  const r = [];
  if (c.hoje.executado == null) r.push({ tom: 'neutro', titulo: 'Prazo', texto: 'Informe o avanço da obra para comparar com o previsto.' });
  else {
    // compara na data em que o avanço foi informado, e não em hoje
    const dia = c.executado[c.executado.length - 1].dia;
    const d = c.executado[c.executado.length - 1].comparavel - c.pontos[Math.min(dia, c.pontos.length - 1)].previsto;
    r.push(Math.abs(d) <= folga ? { tom: 'ok', titulo: 'Prazo', texto: 'Obra no ritmo previsto.' }
      : d < 0 ? { tom: 'alerta', titulo: 'Prazo', texto: `Obra atrasada: ${pts(d)} abaixo do previsto.` }
      : { tom: 'ok', titulo: 'Prazo', texto: `Obra adiantada: ${pts(d)} acima do previsto.` });
    if (c.hoje.gasto != null) {
      const g = c.pontos[Math.min(dia, c.pontos.length - 1)].gasto ?? c.hoje.gasto;
      const k = g - c.hoje.executado;
      r.push(Math.abs(k) <= folga ? { tom: 'ok', titulo: 'Custo', texto: 'Gasto acompanha o que foi executado.' }
        : k > 0 ? { tom: 'alerta', titulo: 'Custo', texto: `Gasto ${pts(k)} à frente do executado. Pode ser material comprado antes de usar ou custo estourando: veja a Meta.` }
        : { tom: 'ok', titulo: 'Custo', texto: `Gasto ${pts(k)} abaixo do executado. Confira se falta lançar compra.` });
    }
  }
  return r;
}
