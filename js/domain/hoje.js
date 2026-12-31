// O que cada pessoa tem para fazer hoje. Só lê a obra e devolve uma lista curta, por papel.
// Papéis (atas de 14/12 e conversa de 19/12): a Ana é a ponte com a obra e lança as compras; a Mariana
// cuida de notas e pagamentos; o Marcelo, do orçamento, do cronograma e dos documentos; a diretoria decide.
import { REGRAS } from './regras.js';
import { curvaABC, escopoDoItem, diasAte, folhasDaMeta, posicoes, pendentes, somarDias, AGUARDANDO_NOTA, STATUS_CONTRATACAO } from './obra.js';
import { curvaS, lerCurva } from './curva-s.js';
import { pagamentoDe, boletosDe } from './financeiro.js';

export const PAPEIS = {
  diretoria: { rotulo: 'Diretoria (tudo)', quem: 'Pietro e Anderson', faz: 'acompanha as obras e decide o que passou do custo' },
  suprimentos: { rotulo: 'Compras e obra', quem: 'Ana', faz: 'lança as compras, manda o saldo para a obra e informa o avanço' },
  engenharia: { rotulo: 'Engenharia', quem: 'Marcelo', faz: 'cuida do orçamento, do cronograma, das contratações e dos documentos' },
  financeiro: { rotulo: 'Financeiro', quem: 'Mariana', faz: 'aprova as notas e prepara os pagamentos' },
};
// Preço de venda e BDI não aparecem para quem tem acesso limitado (resumo de 14/12).
export const vePrecoDeVenda = (papel) => papel !== 'suprimentos';

const isoDe = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const s = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// Itens que pesam no custo (classes A e B) e ainda não têm contrato nem compra, do prazo mais próximo ao mais distante.
export function faltaContratar(obra, classes = ['A', 'B']) {
  return curvaABC(obra).filter((l) => classes.includes(l.classe))
    .map((l) => ({ ...l, escopo: escopoDoItem(obra, l.item.codigo) }))
    .filter((l) => l.escopo.status === STATUS_CONTRATACAO.NAO)
    .sort((a, b) => (a.escopo.entrada || '9999').localeCompare(b.escopo.entrada || '9999') || b.valor - a.valor);
}

// Contas com vencimento até a data, ainda não pagas (parcela por parcela, quando há boleto).
export function contasAte(obra, ate) {
  return obra.lancamentos.filter((l) => pagamentoDe(l).estado !== 'pago')
    .flatMap((l) => (boletosDe(l).length ? boletosDe(l).map((b) => ({ l, vencimento: b.vencimento, valor: b.valor || 0 })) : [{ l, vencimento: l.vencimento, valor: l.valor }]))
    .filter((c) => c.vencimento && c.vencimento <= ate)
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
}

// extra: { notas: nº para conferir na empresa, fila: contagem de Contas a pagar, copiaEm: última cópia baixada }
export function tarefasDeHoje(obra, papel, extra = {}, hoje = new Date()) {
  const dia = isoDe(hoje), r = [];
  const add = (cond, tom, texto, ir) => { if (cond) r.push({ tom, texto, ir }); };
  const ps = posicoes(obra), fs = folhasDaMeta(obra);
  const n = (st) => fs.filter((f) => ps.get(f.codigo).status === st).length;
  const prejuizo = n('estouro'), estourou = n('acima-meta'), perto = n('perto');
  const falta = faltaContratar(obra);
  const chegando = falta.filter((l) => { const d = diasAte(l.escopo.entrada, hoje); return d !== null && d <= REGRAS.escopoDiasRadar; });
  const comecou = !!obra.cadastro?.dataInicio && obra.cadastro.dataInicio <= dia;

  if (papel === 'suprimentos') {
    const p = pendentes(obra).length;
    add(p, 'alerta', `${s(p, 'compra sem item', 'compras sem item')}: perguntar à obra para que foi`, 'apropriacoes');
    add(prejuizo + estourou + perto, prejuizo + estourou ? 'alerta' : 'aviso', `Mandar o saldo para a obra: ${s(prejuizo + estourou, 'item passou da meta', 'itens passaram da meta')} e ${perto} perto`, 'metas');
    const ult = (obra.avancos || []).reduce((m, a) => (a.data > m ? a.data : m), '');
    add(comecou && ult < somarDias(dia, -6), 'aviso', ult ? 'Perguntar à obra quanto está pronto: o último avanço tem mais de uma semana' : 'Perguntar à obra quanto está pronto em cada etapa', 'relatorio');
    add(obra.alteradaEm && (!extra.copiaEm || extra.copiaEm < obra.alteradaEm), 'aviso', extra.copiaEm ? 'Baixar a cópia de segurança: a obra mudou depois da última' : 'Baixar a primeira cópia de segurança desta obra', '#/copia');
  }
  if (papel === 'financeiro') {
    const c = extra.fila || {};
    add(extra.notas, 'aviso', `${s(extra.notas, 'nota fiscal', 'notas fiscais')} para ligar à compra`, '#/notas');
    const atras = contasAte(obra, somarDias(dia, -1)), sem = contasAte(obra, somarDias(dia, 7)).length - atras.length;
    add(atras.length, 'alerta', `${s(atras.length, 'conta vencida', 'contas vencidas')} sem baixa`, 'boletos');
    add(sem > 0, 'aviso', `${s(sem, 'conta vence', 'contas vencem')} nos próximos 7 dias`, 'boletos');
    add(c['em-conferencia'], 'alerta', `${s(c['em-conferencia'], 'boleto com divergência', 'boletos com divergência')}: confirmar com o fornecedor`, 'boletos');
    add(c['a-solicitar'], 'aviso', `${s(c['a-solicitar'], 'boleto', 'boletos')} para pedir ao fornecedor`, 'boletos');
    add(c.pronto, 'aviso', `${s(c.pronto, 'pagamento pronto', 'pagamentos prontos')} para o Financeiro OK`, 'boletos');
    add(c.definir, 'neutro', `${s(c.definir, 'compra com nota', 'compras com nota')} sem forma de pagamento`, 'boletos');
  }
  if (papel === 'engenharia') {
    add(!obra.cadastro?.dataInicio, 'alerta', 'Informar o início da obra: sem ele não há datas de entrada nem curva S', 'cadastro');
    add(chegando.length, 'alerta', `${s(chegando.length, 'item importante entra', 'itens importantes entram')} em até ${REGRAS.escopoDiasRadar} dias sem contrato`, 'abc');
    add(!chegando.length && falta.length, 'neutro', `${s(falta.length, 'item A ou B', 'itens A e B')} ainda sem contrato`, 'abc');
    add(!obra.linhaBase && (obra.cronograma || []).length, 'aviso', 'Fixar o previsto da curva S', 'relatorio');
    const doc = obra.lancamentos.filter((l) => AGUARDANDO_NOTA.includes(l.statusDocumento)).length;
    add(doc, 'neutro', `${s(doc, 'compra aguarda', 'compras aguardam')} documento fiscal`, 'documentos');
  }
  if (papel === 'diretoria') {
    add(prejuizo, 'alerta', `${s(prejuizo, 'item em prejuízo', 'itens em prejuízo')} (acima do custo)`, 'metas');
    add(estourou, 'aviso', `${s(estourou, 'item com meta estourada', 'itens com meta estourada')}`, 'metas');
    add(chegando.length, 'aviso', `${s(chegando.length, 'item importante entra', 'itens importantes entram')} em até ${REGRAS.escopoDiasRadar} dias sem contrato`, 'abc');
    if (comecou) for (const f of lerCurva(curvaS(obra, dia))) add(f.tom === 'alerta', 'alerta', `${f.titulo}: ${f.texto}`, 'relatorio');
  }
  return r;
}
