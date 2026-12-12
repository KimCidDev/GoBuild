// Aggregate Obra (contexto de Suprimentos).
// Glossário: aplicação, apropriação, rateio, meta, comprometido, realizado, saldo, estouro.
// "Realizado" = compra registrada com documento. NÃO significa "pago" (isso é do Financeiro).
//
// Invariantes:
//  1. O rateio de um lançamento fecha com o valor do documento antes de gravar.
//  2. Pedido aprovado compromete; documento realiza; pagamento é outro contexto.
//     A mesma compra nunca conta duas vezes (um lançamento é OU comprometido OU realizado).
//  3. Pedido CV acima de meta + tolerância (nunca acima do custo cheio) só passa com autorização
//     nomeada (REGRAS.autorizadores). Compra CA nunca trava: entra e o desvio fica sinalizado.

import { REGRAS } from './regras.js';
import { brl } from './dinheiro.js';
import { semAcento } from './texto.js';

export const TIPO = { COMPROMETIDO: 'comprometido', REALIZADO: 'realizado' };

export function metaDoItem(custo, pct) {
  return Math.round(custo * (1 - pct));
}

export function ehDescendente(codigo, ancestral) {
  return codigo.startsWith(ancestral + '.');
}

export function criarObra({ id, nome, endereco = '', metaPct = REGRAS.metaPctPadrao, itens, lancamentos = [], origem = {}, verbasInternas, avisos, escopo = {} }) {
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
    verbasInternas: verbasInternas ? [...verbasInternas] : sugerirVerbasInternas(itens),
    escopo: { ...escopo },
    avisos: avisos || { destinatarios: REGRAS.destinatariosPadrao.map((d) => ({ ...d })) },
    criadaEm: new Date().toISOString(),
  };
  for (const l of lancamentos) {
    if (l.aplicacoes.length) validarRateio(obra, l.valor, l.aplicacoes);
    obra.lancamentos.push({ ...l, statusDocumento: l.statusDocumento || classificarDocumento(l.documento) });
  }
  return obra;
}

// Itens vendidos sem BDI (venda = custo) são verba interna por padrão. Pietro (12/12): o
// comercial já fica numa parte diferente da planilha; mostrar separado, com volta por toggle.
const vendidoSemBDI = (f) => f.folha && f.custo > 0 && f.venda <= Math.round(f.custo * 1.01);
export function sugerirVerbasInternas(itens) {
  return itens.filter(vendidoSemBDI).map((f) => f.codigo);
}
// Vendidos sem BDI que ainda contam na meta de compras (para sugerir na tela).
export function candidatosVerbaInterna(obra) {
  return obra.itens.filter((f) => vendidoSemBDI(f) && !ehVerbaInterna(obra, f.codigo));
}

// ---------- Natureza do item: material, mão de obra ou misto ----------
// O modelo novo de planilha separa cada disciplina em grupos "MATERIAL ..." e "MÃO DE OBRA ...".
// Ordem: descrição do próprio item → grupo acima dele → colunas de valor (M.O. × material).
function naturezaPorTexto(t) {
  const d = semAcento(t).trim();
  if (/^(mao de obra|mo |m\.o\.)/.test(d)) return 'mao-de-obra';
  if (/^(material|materiais|fornecimento de material)/.test(d)) return 'material';
  return null;
}
export function naturezaDoItem(itens, item) {
  if (!item.folha) return null;
  const propria = naturezaPorTexto(item.descricao);
  if (propria) return propria;
  const ancestrais = itens.filter((g) => !g.folha && ehDescendente(item.codigo, g.codigo)).sort((a, b) => b.nivel - a.nivel);
  for (const g of ancestrais) { const n = naturezaPorTexto(g.descricao); if (n) return n; }
  if (item.custoMO > 0 && item.custoMat > 0) return 'misto';
  if (item.custoMat > 0) return 'material';
  if (item.custoMO > 0) return 'mao-de-obra';
  return null;
}
export const ROTULO_NATUREZA = { material: 'Material', 'mao-de-obra': 'Mão de obra', misto: 'Misto' };

// ---------- Escopo de obra: contratação por item ----------
export const STATUS_CONTRATACAO = { NAO: 'nao-contratado', ANDAMENTO: 'em-andamento', CONTRATADO: 'contratado' };
export const ROTULO_CONTRATACAO = { 'nao-contratado': 'Não contratado', 'em-andamento': 'Em andamento', contratado: 'Contratado' };
export const ROTULO_URGENCIA = { 'em-dia': 'Em dia', 'no-radar': 'No radar', urgente: 'Urgente', 'sem-data': 'Sem data' };

export function lerStatusContratacao(texto) {
  const t = semAcento(texto).toUpperCase().trim();
  if (!t) return null;
  if (t.startsWith('NAO')) return STATUS_CONTRATACAO.NAO;
  if (t.startsWith('EM AND')) return STATUS_CONTRATACAO.ANDAMENTO;
  if (t.startsWith('CONTRAT')) return STATUS_CONTRATACAO.CONTRATADO;
  return null;
}

// Dias entre hoje e a data de entrada (YYYY-MM-DD), em dias corridos.
export function diasAte(entrada, hoje = new Date()) {
  if (!entrada) return null;
  const [y, m, d] = entrada.slice(0, 10).split('-').map(Number);
  const alvo = Date.UTC(y, m - 1, d);
  const h = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  return Math.round((alvo - h) / 864e5);
}

// Regra da planilha (≤ 7 urgente, ≤ 14 no radar), com dois ajustes:
//  - item contratado cuja entrada já passou está em dia (a planilha mostra assim);
//  - item contratado que entra nos próximos 14 dias fica "no radar" (está chegando), nunca urgente;
//  - sem data: contratado = em dia; o resto = "sem data" (a planilha mostrava URGENTE por engano da fórmula).
export function urgenciaDoEscopo(reg, hoje = new Date()) {
  const status = reg?.status || STATUS_CONTRATACAO.NAO;
  const dias = diasAte(reg?.entrada, hoje);
  if (dias === null) return status === STATUS_CONTRATACAO.CONTRATADO ? 'em-dia' : 'sem-data';
  if (status === STATUS_CONTRATACAO.CONTRATADO) return dias >= 0 && dias <= REGRAS.escopoDiasRadar ? 'no-radar' : 'em-dia';
  if (dias <= REGRAS.escopoDiasUrgente) return 'urgente';
  if (dias <= REGRAS.escopoDiasRadar) return 'no-radar';
  return 'em-dia';
}

export function definirEscopo(obra, codigo, { entrada, status }, quem) {
  const item = itemPorCodigo(obra, codigo);
  if (!item?.folha) throw new Error('Escopo só para itens (não grupos).');
  if (status && !Object.values(STATUS_CONTRATACAO).includes(status)) throw new Error('Status inválido.');
  if (entrada && !/^\d{4}-\d{2}-\d{2}$/.test(entrada)) throw new Error('Data inválida.');
  const atual = (obra.escopo || {})[codigo] || {};
  return {
    ...obra,
    escopo: { ...(obra.escopo || {}), [codigo]: {
      entrada: entrada === undefined ? atual.entrada ?? null : entrada || null,
      status: status || atual.status || STATUS_CONTRATACAO.NAO,
      atualizadoPor: String(quem || '').trim() || null,
      atualizadoEm: new Date().toISOString(),
    } },
  };
}

// Curva ABC, conferida com a aba ABC da planilha da Go! (12/12):
// - a planilha agrupa por DISCIPLINA e usa o VALOR FINAL DE MATERIAL (coluna N do ORÇAMENTO), porque o objetivo
//   escrito nela é priorizar a negociação de materiais;
// - classe pela % acumulada INCLUINDO o próprio item: até 80% = A, até 95% = B, o resto = C (células AQ8:AQ9);
// - na planilha a ordenação é manual ("classificar do maior para o menor"); aqui ela é sempre automática.
// Única diferença de regra: o primeiro (maior) é sempre A.
// Também dá para ver por item e pelo valor total (M.O. + material), como o Pietro descreveu na reunião.
export const ABC_LIMITES = { A: 0.8, B: 0.95 };
export const ABC_VALOR = { material: (i) => i.vendaMat || 0, total: (i) => i.custo || 0 }; // total = custo do item (reunião)
export function curvaABC(obra, { agrupar = 'item', valor = 'total' } = {}) {
  const val = ABC_VALOR[valor] || ABC_VALOR.total;
  const folhasValidas = folhasDaMeta(obra);
  let linhas;
  if (agrupar === 'disciplina') {
    linhas = obra.itens.filter((d) => d.nivel === 1 && !d.folha).map((d) => ({
      item: d, valor: folhasValidas.filter((f) => ehDescendente(f.codigo, d.codigo)).reduce((a, f) => a + val(f), 0),
    }));
  } else {
    linhas = folhasValidas.map((i) => ({ item: i, valor: val(i) }));
  }
  linhas = linhas.filter((l) => l.valor > 0).sort((a, b) => b.valor - a.valor);
  const total = linhas.reduce((a, l) => a + l.valor, 0) || 1;
  let acc = 0;
  return linhas.map((l, n) => {
    acc += l.valor; // centavos inteiros; limites em pontos percentuais inteiros → comparação exata
    // Guarda: o maior item é sempre A (na planilha, um item sozinho acima de 80% cairia em B).
    const ate = (lim) => acc * 100 <= total * Math.round(lim * 100);
    const classe = n === 0 || ate(ABC_LIMITES.A) ? 'A' : ate(ABC_LIMITES.B) ? 'B' : 'C';
    return { item: l.item, valor: l.valor, pct: l.valor / total, pctAcum: acc / total, classe };
  });
}

// Obras gravadas por versões anteriores ganham os campos novos sem perder nada.
export function normalizarObra(obra) {
  return {
    ...obra,
    itens: obra.itens.map((i) => (i.folha && i.natureza === undefined ? { ...i, natureza: naturezaDoItem(obra.itens, i) } : i)),
    verbasInternas: obra.verbasInternas || sugerirVerbasInternas(obra.itens),
    escopo: obra.escopo || {},
    avisos: obra.avisos || { destinatarios: REGRAS.destinatariosPadrao.map((d) => ({ ...d })) },
    lancamentos: obra.lancamentos.map((l) => ({ ...l, statusDocumento: l.statusDocumento || classificarDocumento(l.documento) })),
  };
}

// ---------- Situação do documento (flag; NÃO muda comprometido/realizado) ----------
// Pietro (11/12): para comprometer caixa vale qualquer coisa, mas o documento deve ser NF ou orçamento.
// Kim (12/12): cupom fiscal (CF) e fatura de locação (FT) contam como NF recebida. Para mão de obra de
// terceiros, recibo/RPA é provisório; o documento válido será o contrato com medição aprovada (fase 3).
// Quem confere as flags: Marcelo.
export const STATUS_DOC = {
  NF: 'nf',                 // NF, NFC-e (cupom fiscal) ou fatura de locação
  PROVISORIO: 'provisorio', // orçamento, recibo, RPA, comprovante Pix: vale para lançar, falta o documento válido
  SEM: 'sem-documento',     // a planilha não informa documento (não quer dizer que ele não exista)
};
// Na Go!, compra ainda sem NF é "código zero" (Kim, 12/12): provisório e sem documento são os dois tipos de código zero.
export const ROTULO_DOC = { nf: 'NF recebida', provisorio: 'Código zero · provisório', 'sem-documento': 'Código zero · sem documento' };
export const DICA_DOC = {
  nf: 'NF, cupom fiscal (CF) ou fatura de locação (FT)',
  provisorio: 'orçamento, recibo, RPA ou comprovante de Pix',
  'sem-documento': 'a planilha não registra o documento',
};

// Leitura automática do que veio da planilha. Quem confere (Marcelo) pode trocar.
export function classificarDocumento(documento) {
  const d = String(documento ?? '').trim();
  if (!d) return STATUS_DOC.SEM;
  if (/^(nf|nfe|nf-e|nfs|nfse|nfs-e|nfc|nfce|nfc-e|cf|ft)?\s*[-:nº°.]*\s*\d[\d.\-/ ]*$/i.test(d)) return STATUS_DOC.NF;
  return STATUS_DOC.PROVISORIO;
}

export function definirStatusDocumento(obra, lancamentoId, status, quem) {
  if (!Object.values(STATUS_DOC).includes(status)) throw new Error('Situação de documento inválida.');
  if (!quem || !String(quem).trim()) throw new Error('Informe quem está alterando.');
  return {
    ...obra,
    lancamentos: obra.lancamentos.map((l) => (l.id === lancamentoId
      ? { ...l, statusDocumento: status, documentoAlteradoPor: String(quem).trim(), documentoAlteradoEm: new Date().toISOString() }
      : l)),
  };
}

// ---------- Verbas internas (ex.: 1.1.6 Comercial) ----------
// Continuam no orçamento exatamente como o Pietro montou; só saem da META DE COMPRAS
// e aparecem à parte. Meta de verba interna = o próprio valor orçado (sem redução).
export function ehVerbaInterna(obra, codigo) {
  return (obra.verbasInternas || []).includes(codigo);
}

export function alternarVerbaInterna(obra, codigo) {
  const item = itemPorCodigo(obra, codigo);
  if (!item?.folha) throw new Error('Só itens (não grupos) podem ser verba interna.');
  const atual = obra.verbasInternas || [];
  return { ...obra, verbasInternas: atual.includes(codigo) ? atual.filter((c) => c !== codigo) : [...atual, codigo] };
}

// ---------- Avisos ----------
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function definirDestinatarios(obra, destinatarios) {
  const limpos = destinatarios
    .map((d) => ({ nome: String(d.nome || '').trim(), email: String(d.email || '').trim().toLowerCase() }))
    .filter((d) => d.nome || d.email);
  for (const d of limpos) {
    if (!d.nome) throw new Error(`Falta o nome de ${d.email}.`);
    if (d.email && !RE_EMAIL.test(d.email)) throw new Error(`E-mail inválido: ${d.email}`);
  }
  if (!limpos.length) throw new Error('Deixe pelo menos uma pessoa recebendo os avisos.');
  return { ...obra, avisos: { ...(obra.avisos || {}), destinatarios: limpos } };
}

export function nomesDosAvisos(obra) {
  return (obra?.avisos?.destinatarios || REGRAS.destinatariosPadrao).map((d) => d.nome);
}

export function folhas(obra) {
  return obra.itens.filter((i) => i.folha);
}

// Itens que contam na meta de compras (folhas que não são verba interna).
export function folhasDaMeta(obra) {
  return obra.itens.filter((i) => i.folha && !ehVerbaInterna(obra, i.codigo));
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
    const interna = ehVerbaInterna(obra, f.codigo);
    const p = posicao(interna ? f.custo : metaDoItem(f.custo, obra.metaPct), f.custo, f.venda, a.comprometido, a.realizado);
    res.set(f.codigo, { ...p, interna });
  }
  for (const g of obra.itens.filter((i) => !i.folha)) {
    let meta = 0, custo = 0, venda = 0, comp = 0, real = 0;
    for (const f of fs) {
      if (!ehDescendente(f.codigo, g.codigo) || ehVerbaInterna(obra, f.codigo)) continue;
      const p = res.get(f.codigo);
      meta += p.meta; custo += p.custo; venda += p.venda; comp += p.comprometido; real += p.realizado;
    }
    res.set(g.codigo, posicao(meta, custo, venda, comp, real));
  }
  return res;
}

export function totaisDaObra(obra) {
  const ps = posicoes(obra);
  const t = { meta: 0, custo: 0, venda: 0, comprometido: 0, realizado: 0, pendente: 0, nPendentes: 0,
    internas: { n: 0, orcado: 0, realizado: 0, venda: 0 } };
  for (const f of folhas(obra)) {
    const p = ps.get(f.codigo);
    if (p.interna) {
      t.internas.n += 1; t.internas.orcado += p.custo; t.internas.realizado += p.realizado + p.comprometido; t.internas.venda += p.venda;
      continue;
    }
    t.meta += p.meta; t.custo += p.custo; t.venda += p.venda;
    t.comprometido += p.comprometido; t.realizado += p.realizado;
  }
  for (const l of pendentes(obra)) { t.pendente += l.valor; t.nPendentes += 1; }
  t.saldo = t.meta - t.comprometido - t.realizado;
  // Realizado por situação do documento (inclui notas ainda não apropriadas)
  t.porDocumento = { nf: { n: 0, valor: 0 }, provisorio: { n: 0, valor: 0 }, 'sem-documento': { n: 0, valor: 0 } };
  for (const l of obra.lancamentos) {
    if (l.tipo !== TIPO.REALIZADO) continue;
    const k = t.porDocumento[l.statusDocumento] ? l.statusDocumento : classificarDocumento(l.documento);
    t.porDocumento[k].n += 1; t.porDocumento[k].valor += l.valor;
  }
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

export function avaliarPedidoCV(pos, valor, tolerancia = REGRAS.toleranciaTrava, destinatarios = REGRAS.destinatariosPadrao.map((d) => d.nome)) {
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
    avisar: nivel === 'ok' ? [] : destinatarios,
  };
}

// Compra já realizada (CA): nunca trava. Só diz se houve desvio.
export function avaliarCompraCA(pos, valor, destinatarios = REGRAS.destinatariosPadrao.map((d) => d.nome)) {
  const depois = pos.consumido + valor;
  return {
    trava: false,
    desvio: statusDaPosicao({ meta: pos.meta, custo: pos.custo, consumido: depois }),
    avisar: depois > pos.meta ? destinatarios : [],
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
