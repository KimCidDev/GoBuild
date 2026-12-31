// Apropriação rápida (Pietro, 19/12): para fechar obras antigas sem apropriar nota por nota.
// "Apropriar no que encaixa melhor": cada nota pendente vai inteira para o item mais provável.
// Continua sendo sugestão aceita por alguém: fica marcada como rápida, com nome e data, e dá para
// corrigir depois abrindo a nota.
import { pendentes, itemPorCodigo, apropriar } from './obra.js';
import { sugerirAplicacoes, sugerirPorHistorico } from './sugestoes.js';
import { exigirQuem } from './comum.js';

// Melhor item para uma nota, com o motivo: histórico do fornecedor > sugestão da importação
// (código de grupo, ponto faltando…) > descrição parecida com o nome do fornecedor/observação.
function melhorAplicacao(obra, l) {
  const maior = (cods) => cods.map((c) => itemPorCodigo(obra, c)).filter((i) => i?.folha).sort((a, b) => b.custo - a.custo)[0];
  const hist = sugerirPorHistorico(l.fornecedor, obra.lancamentos.filter((x) => x.id !== l.id));
  if (hist.length) return { codigo: hist[0].codigo, motivo: `fornecedor já lançado em ${hist[0].codigo}` };
  if ((l.sugestoes || []).length) {
    const it = maior(l.sugestoes);
    if (it) return { codigo: it.codigo, motivo: l.codigoOriginal ? `código da planilha ${l.codigoOriginal}` : 'sugestão da importação' };
  }
  const txt = sugerirAplicacoes(`${l.fornecedor || ''} ${l.observacao || ''}`, obra.itens, 3);
  if (txt.length) return { codigo: txt[0].item.codigo, motivo: 'descrição parecida' };
  return null;
}

export function previaRapida(obra) {
  return pendentes(obra).map((l) => ({ l, sugestao: melhorAplicacao(obra, l) }));
}

// Aplica nas notas escolhidas. Devolve a obra nova e quantas foram / ficaram sem sugestão.
export function apropriarRapido(obra, escolhas, quem) {
  exigirQuem(quem, 'Informe quem está apropriando.');
  let o = obra;
  let feitas = 0;
  for (const { lancamentoId, codigo } of escolhas) {
    const l = o.lancamentos.find((x) => x.id === lancamentoId);
    const it = itemPorCodigo(o, codigo);
    if (!l || l.aplicacoes.length || !it?.folha) continue;
    o = apropriar(o, l.id, [{ codigo, valor: l.valor }], quem);
    o = { ...o, lancamentos: o.lancamentos.map((x) => (x.id === l.id ? { ...x, apropriacaoRapida: true } : x)) };
    feitas += 1;
  }
  return { obra: o, feitas };
}
