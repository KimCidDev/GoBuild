// Aggregate Obra (contexto de Suprimentos).
// Glossário: aplicação, apropriação, rateio, meta, comprometido, realizado, saldo, estouro.
// "Realizado" = compra registrada com documento. NÃO significa "pago" (isso é do Financeiro).
//
// Invariantes:
//  1. O rateio de um lançamento fecha com o valor do documento antes de gravar.
//  2. Pedido aprovado compromete; documento realiza; pagamento é outro contexto.
//     A mesma compra nunca conta duas vezes (um lançamento é OU comprometido OU realizado).
//  3. Pedido CV acima do custo cheio só passa com autorização nomeada (Anderson ou Pietro).
//     Compra CA nunca trava: entra e o desvio fica sinalizado.

import { REGRAS } from './regras.js';
import { brl } from './dinheiro.js';

export const TIPO = { COMPROMETIDO: 'comprometido', REALIZADO: 'realizado' };

export function metaDoItem(custo, pct) {
  return Math.round(custo * (1 - pct));
}

export function ehDescendente(codigo, ancestral) {
  return codigo.startsWith(ancestral + '.');
}

export function criarObra({ id, nome, endereco = '', metaPct = REGRAS.metaPctPadrao, itens, lancamentos = [], origem = {} }) {
  if (!Array.isArray(itens) || itens.length === 0) throw new Error('Obra sem itens de orçamento.');
  const codigos = new Set();
  for (const it of itens) {
    if (codigos.has(it.codigo)) throw new Error(`Código repetido no orçamento: ${it.codigo}`);
    codigos.add(it.codigo);
  }
  const obra = {
    id: id || `obra-${Date.now().toString(36)}`,
    nome,
    endereco,
    metaPct,
    itens,
    lancamentos: [],
    origem,
    criadaEm: new Date().toISOString(),
  };
  for (const l of lancamentos) {
    if (l.aplicacoes.length) validarRateio(obra, l.valor, l.aplicacoes);
    obra.lancamentos.push(l);
  }
  return obra;
}

export function folhas(obra) {
  return obra.itens.filter((i) => i.folha);
}

export function itemPorCodigo(obra, codigo) {
  return obra.itens.find((i) => i.codigo === codigo);
}

// Retorna a lista de problemas; vazia = rateio válido.
export function problemasDoRateio(obra, valor, aplicacoes) {
  const erros = [];
  if (!aplicacoes.length) erros.push('Informe pelo menos uma aplicação.');
  const vistos = new Set();
  let soma = 0;
  for (const a of aplicacoes) {
    const item = itemPorCodigo(obra, a.codigo);
    if (!item) erros.push(`Código ${a.codigo} não existe no orçamento desta obra.`);
    else if (!item.folha) erros.push(`${a.codigo} é um grupo. Escolha um item dentro dele.`);
    if (vistos.has(a.codigo)) erros.push(`${a.codigo} aparece duas vezes no rateio.`);
    vistos.add(a.codigo);
    if (!Number.isInteger(a.valor) || a.valor < 0) erros.push(`Valor inválido em ${a.codigo}.`);
    soma += a.valor;
  }
  if (aplicacoes.length && soma !== valor) {
    erros.push(`O rateio soma ${brl(soma)} e o documento é de ${brl(valor)}. Precisa fechar.`);
  }
  return erros;
}

export function validarRateio(obra, valor, aplicacoes) {
  const erros = problemasDoRateio(obra, valor, aplicacoes);
  if (erros.length) throw new Error(erros.join(' '));
}

export function pendentes(obra) {
  return obra.lancamentos.filter((l) => l.aplicacoes.length === 0);
}

// Apropria (ou reapropria) um lançamento. Devolve uma obra nova; não altera a original.
export function apropriar(obra, lancamentoId, aplicacoes, quem) {
  if (!quem || !String(quem).trim()) throw new Error('Informe quem está apropriando.');
  const l = obra.lancamentos.find((x) => x.id === lancamentoId);
  if (!l) throw new Error('Lançamento não encontrado.');
  validarRateio(obra, l.valor, aplicacoes);
  const atualizado = {
    ...l,
    aplicacoes: aplicacoes.map((a) => ({ codigo: a.codigo, valor: a.valor })),
    apropriadoPor: String(quem).trim(),
    apropriadoEm: new Date().toISOString(),
  };
  return { ...obra, lancamentos: obra.lancamentos.map((x) => (x.id === lancamentoId ? atualizado : x)) };
}

// Soma comprometido e realizado por código de folha.
function acumulados(obra) {
  const acc = new Map();
  for (const l of obra.lancamentos) {
    for (const a of l.aplicacoes) {
      const cur = acc.get(a.codigo) || { comprometido: 0, realizado: 0 };
      if (l.tipo === TIPO.COMPROMETIDO) cur.comprometido += a.valor;
      else cur.realizado += a.valor;
      acc.set(a.codigo, cur);
    }
  }
  return acc;
}

export function statusDaPosicao({ meta, custo, consumido }) {
  if (consumido > custo) return 'estouro';
  if (consumido > meta) return 'acima-meta';
  if (meta > 0 && consumido >= meta * REGRAS.pertoDoLimite) return 'perto';
  return 'ok';
}

function posicao(meta, custo, venda, comprometido, realizado) {
  const consumido = comprometido + realizado;
  return {
    meta, custo, venda, comprometido, realizado, consumido,
    saldo: meta - consumido,
    saldoCusto: custo - consumido,
    status: statusDaPosicao({ meta, custo, consumido }),
  };
}

// Posição de cada item (folhas e grupos). Map<codigo, posição>
export function posicoes(obra) {
  const acc = acumulados(obra);
  const res = new Map();
  const fs = folhas(obra);
  for (const f of fs) {
    const a = acc.get(f.codigo) || { comprometido: 0, realizado: 0 };
    res.set(f.codigo, posicao(metaDoItem(f.custo, obra.metaPct), f.custo, f.venda, a.comprometido, a.realizado));
  }
  for (const g of obra.itens.filter((i) => !i.folha)) {
    let meta = 0, custo = 0, venda = 0, comp = 0, real = 0;
    for (const f of fs) {
      if (!ehDescendente(f.codigo, g.codigo)) continue;
      const p = res.get(f.codigo);
      meta += p.meta; custo += p.custo; venda += p.venda; comp += p.comprometido; real += p.realizado;
    }
    res.set(g.codigo, posicao(meta, custo, venda, comp, real));
  }
  return res;
}

export function totaisDaObra(obra) {
  const ps = posicoes(obra);
  const t = { meta: 0, custo: 0, venda: 0, comprometido: 0, realizado: 0, pendente: 0, nPendentes: 0 };
  for (const f of folhas(obra)) {
    const p = ps.get(f.codigo);
    t.meta += p.meta; t.custo += p.custo; t.venda += p.venda;
    t.comprometido += p.comprometido; t.realizado += p.realizado;
  }
  for (const l of pendentes(obra)) { t.pendente += l.valor; t.nPendentes += 1; }
  t.saldo = t.meta - t.comprometido - t.realizado;
  return t;
}

// Extrato do item: cada lançamento que compôs realizado e comprometido.
export function extrato(obra, codigo) {
  const linhas = [];
  for (const l of obra.lancamentos) {
    for (const a of l.aplicacoes) {
      if (a.codigo === codigo || ehDescendente(a.codigo, codigo)) {
        linhas.push({ lancamento: l, codigo: a.codigo, valor: a.valor, rateado: l.aplicacoes.length > 1 || a.valor !== l.valor });
      }
    }
  }
  return linhas;
}

// Pedido via Suprimentos (CV). Não grava nada; só avalia.
export function limiteDeTrava(pos, tolerancia = REGRAS.toleranciaTrava) {
  return Math.min(pos.custo, Math.round(pos.meta * (1 + tolerancia)));
}

export function avaliarPedidoCV(pos, valor, tolerancia = REGRAS.toleranciaTrava) {
  const depois = pos.consumido + valor;
  const trava = limiteDeTrava(pos, tolerancia);
  let nivel = 'ok';
  if (depois > trava) nivel = 'autorizacao';
  else if (depois > pos.meta) nivel = 'alerta';
  return {
    nivel,
    limiteTrava: trava,
    saldoAntes: pos.saldo,
    saldoDepois: pos.meta - depois,
    saldoCustoDepois: pos.custo - depois,
    precisaAutorizacaoDe: nivel === 'autorizacao' ? REGRAS.autorizadores : [],
    avisar: nivel === 'ok' ? [] : REGRAS.avisarAoPassarMeta,
  };
}

// Compra já realizada (CA): nunca trava. Só diz se houve desvio.
export function avaliarCompraCA(pos, valor) {
  const depois = pos.consumido + valor;
  return {
    trava: false,
    desvio: statusDaPosicao({ meta: pos.meta, custo: pos.custo, consumido: depois }),
    avisar: depois > pos.meta ? REGRAS.avisarAoPassarMeta : [],
    saldoAntes: pos.saldo,
    saldoDepois: pos.meta - depois,
  };
}

// Pedido aprovado vira compra: o comprometido passa a realizado. Mesmo lançamento, sem duplicar.
export function realizarPedido(obra, lancamentoId, documento) {
  const l = obra.lancamentos.find((x) => x.id === lancamentoId);
  if (!l) throw new Error('Pedido não encontrado.');
  if (l.tipo !== TIPO.COMPROMETIDO) throw new Error('Este lançamento já é realizado.');
  return {
    ...obra,
    lancamentos: obra.lancamentos.map((x) => (x.id === lancamentoId ? { ...x, tipo: TIPO.REALIZADO, documento: documento ?? x.documento } : x)),
  };
}
