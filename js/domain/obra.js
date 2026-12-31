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

export function criarObra({ id, nome, endereco = '', metaPct = REGRAS.metaPctPadrao, itens, lancamentos = [], origem = {}, verbasInternas, avisos, escopo = {}, cronograma = [], cadastro = {} }) {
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
    cronograma: cronograma.map((c) => ({ ...c })),
    cadastro: { ...CADASTRO_VAZIO, ...cadastro },
    avisos: avisos || { destinatarios: REGRAS.destinatariosPadrao.map((d) => ({ ...d })) },
    criadaEm: new Date().toISOString(),
  };
  for (const l of lancamentos) {
    if (l.aplicacoes.length) validarRateio(obra, l.valor, l.aplicacoes);
    obra.lancamentos.push({ ...l, statusDocumento: l.statusDocumento || classificarDocumento(l.documento) });
  }
  // Itens que já têm compra apropriada entram como "em andamento" (ata 14/12).
  obra.escopo = marcarEmAndamento(obra.escopo, codigosApropriados(obra.lancamentos), 'importação');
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

export function definirEscopo(obra, codigo, { entrada, status, fornecedor }, quem) {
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
      fornecedor: fornecedor === undefined ? atual.fornecedor ?? '' : String(fornecedor).trim(), // quem foi contratado (Pietro, 19/12)
      atualizadoPor: String(quem || '').trim() || null,
      atualizadoEm: new Date().toISOString(),
    } },
  };
}

// Vários itens de uma vez (Pietro, 19/12: "seleciona a linha e muda tudo pra contratado").
export function definirEscopoEmLote(obra, codigos, campos, quem) {
  if (!String(quem || '').trim()) throw new Error('Informe quem está atualizando.');
  if (!codigos.length) throw new Error('Selecione ao menos um item.');
  return codigos.reduce((o, c) => definirEscopo(o, c, campos, quem), obra);
}

// Na primeira apropriação efetiva (compra realizada), item "não contratado" vira "em andamento".
// Ata 14/12: esse status NÃO comprova avanço físico nem contratação; só que já houve gasto no item.
function codigosApropriados(lancamentos) {
  return [...new Set(lancamentos.filter((l) => l.tipo === TIPO.REALIZADO).flatMap((l) => l.aplicacoes.map((a) => a.codigo)))];
}
export function marcarEmAndamento(escopo, codigos, quem) {
  const e = { ...(escopo || {}) };
  for (const c of codigos) {
    const r = e[c];
    if (r && r.status && r.status !== STATUS_CONTRATACAO.NAO) continue;
    e[c] = { entrada: r?.entrada ?? null, status: STATUS_CONTRATACAO.ANDAMENTO, automatico: true, atualizadoPor: quem, atualizadoEm: new Date().toISOString() };
  }
  return e;
}

// Data de entrada pelo cronograma: a aba CRONOGRAMA marca, por disciplina, as faixas de dias da obra
// (DIA 1-4, 5-9...). Entrada = início da obra (cadastro) + primeiro dia marcado − 1.
export function somarDias(iso, n) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export function cronogramaDaDisciplina(obra, codigo) {
  const disc = String(codigo).split('.')[0];
  return (obra.cronograma || []).find((c) => c.disciplina === disc) || null;
}
// Se o cronograma já foi feito/ajustado no sistema (obra.planejamento), ele manda; senão, vale o
// que veio da aba CRONOGRAMA da planilha.
export function entradaPeloCronograma(obra, codigo) {
  let dia = null;
  if (obra.planejamento) {
    const disc = String(codigo).split('.')[0];
    const ts = obra.planejamento.tarefas.filter((t) => t.disciplina === disc && t.dias.length);
    dia = ts.length ? Math.min(...ts.map((t) => t.dias[0])) : null;
  } else {
    dia = cronogramaDaDisciplina(obra, codigo)?.diaInicio ?? null;
  }
  if (dia == null) return { dia: null, data: null };
  const inicio = obra.cadastro?.dataInicio;
  return { dia, data: inicio ? somarDias(inicio, dia - 1) : null };
}
// Escopo de um item com a entrada resolvida: ajuste manual > cronograma.
export function escopoDoItem(obra, codigo) {
  const reg = (obra.escopo || {})[codigo] || {};
  const crono = entradaPeloCronograma(obra, codigo);
  const manual = reg.entrada || null;
  return {
    ...reg,
    status: reg.status || STATUS_CONTRATACAO.NAO,
    entrada: manual || crono.data,
    origemEntrada: manual ? 'manual' : crono.data ? 'cronograma' : null,
    diaCronograma: crono.dia,
  };
}

// ---------- Cadastro da obra (ata 14/12) ----------
export const TIPOS_OBRA = { restaurante: 'Restaurante', 'loja-roupas': 'Loja de roupas', outro: 'Outro' };
export const CADASTRO_VAZIO = { tipo: '', tipoOutro: '', localTipo: 'shopping', local: '', cidade: '', uf: '', pavimentos: [], dataInicio: null, clienteId: null };
// Premissas editáveis depois de criar a obra (Pietro, 19/12: "clico pra criar a obra, depois vejo
// que tem algo errado nas premissas e não sei voltar"): nome e % de redução da meta.
export function definirCadastro(obra, dados) {
  const { metaPct, ...resto } = dados;
  if (metaPct !== undefined && (!Number.isFinite(metaPct) || metaPct < 0 || metaPct >= 1)) throw new Error('Redução da meta entre 0% e 99%.');
  dados = resto;
  if (metaPct !== undefined) obra = { ...obra, metaPct, metaPctOrigem: 'editado no cadastro' };
  const c = { ...CADASTRO_VAZIO, ...obra.cadastro, ...dados };
  if (c.tipo && !TIPOS_OBRA[c.tipo]) throw new Error('Tipo de obra inválido.');
  if (!['shopping', 'endereco'].includes(c.localTipo)) throw new Error('Local inválido.');
  if (c.uf && !/^[A-Za-z]{2}$/.test(c.uf)) throw new Error('UF deve ter duas letras.');
  if (c.dataInicio && !/^\d{4}-\d{2}-\d{2}$/.test(c.dataInicio)) throw new Error('Data de início inválida.');
  const pavimentos = (c.pavimentos || []).map((p) => ({ nome: String(p.nome || '').trim(), area: Number(p.area) || 0 }));
  if (pavimentos.some((p) => !p.nome)) throw new Error('Todo pavimento precisa de nome.');
  if (pavimentos.some((p) => p.area < 0)) throw new Error('Área não pode ser negativa.');
  return {
    ...obra,
    nome: String(dados.nome ?? obra.nome).trim() || obra.nome,
    cadastro: { ...c, uf: c.uf.toUpperCase(), tipoOutro: c.tipo === 'outro' ? String(c.tipoOutro || '').trim() : '', pavimentos, dataInicio: c.dataInicio || null },
  };
}

// Cabeçalho interno (ata 14/12): nº de itens, BDI de M.O., BDI de material e redução (% da meta).
// Só para telas internas; nunca vai no escopo enviado ao fornecedor.
export function cabecalhoDaObra(obra) {
  const fs = folhas(obra);
  const soma = (k) => fs.reduce((a, f) => a + (f[k] || 0), 0);
  const bdi = (venda, custo) => (custo > 0 ? venda / custo - 1 : null);
  return { nItens: fs.length, bdiMO: bdi(soma('vendaMO'), soma('custoMO')), bdiMat: bdi(soma('vendaMat'), soma('custoMat')), reducao: obra.metaPct };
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
    cronograma: obra.cronograma || [],
    cadastro: { ...CADASTRO_VAZIO, ...(obra.cadastro || {}) },
    avisos: obra.avisos || { destinatarios: REGRAS.destinatariosPadrao.map((d) => ({ ...d })) },
    lancamentos: obra.lancamentos.map((l) => {
      // Obras gravadas antes de 19/12: nota sem documento que ninguém conferiu passa a código zero.
      if (l.statusDocumento === STATUS_DOC.SEM && !String(l.documento ?? '').trim() && !l.documentoAlteradoPor) return { ...l, statusDocumento: STATUS_DOC.ZERO };
      return { ...l, statusDocumento: l.statusDocumento || classificarDocumento(l.documento) };
    }),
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
  ZERO: 'codigo-zero',      // compra declarada SEM nota fiscal: não vai haver nota
};
// Ata 14/12: código zero = compra sem nota fiscal. É diferente de nota pendente e NÃO entra na fila
// de espera por nota. Nota pendente = provisório ou sem documento informado.
// Rótulos do Pietro (19/12): "código zero (quando é sem nota)" e "aguardando documento fiscal".
// Planilha sem documento entra como código zero por enquanto ("hoje coloca código zero, depois eu vejo").
export const ROTULO_DOC = { nf: 'NF recebida', provisorio: 'Aguardando documento fiscal', 'sem-documento': 'Aguardando documento fiscal (sem registro)', 'codigo-zero': 'Código zero (sem nota)' };
export const DICA_DOC = {
  nf: 'NF, cupom fiscal (CF) ou fatura de locação (FT)',
  provisorio: 'orçamento, recibo, RPA ou comprovante de Pix: falta a nota',
  'sem-documento': 'a planilha não registra o documento',
  'codigo-zero': 'compra declarada sem nota fiscal; não fica esperando nota',
};
export const AGUARDANDO_NOTA = [STATUS_DOC.PROVISORIO, STATUS_DOC.SEM];

// Leitura automática do que veio da planilha. Quem confere (Marcelo) pode trocar.
export function classificarDocumento(documento) {
  const d = String(documento ?? '').trim();
  if (!d) return STATUS_DOC.ZERO; // decisão do Pietro em 19/12 (antes: sem-documento)
  if (/^(0+|c[oó]d(igo)?\.?\s*(zero|0)|sem\s*(nota|nf)|s\/\s*(nota|nf))$/i.test(d)) return STATUS_DOC.ZERO;
  if (/^(nf|nfe|nf-e|nfs|nfse|nfs-e|nfc|nfce|nfc-e|cf|ft)?\s*[-:nº°.]*\s*\d[\d.\-/ ]*$/i.test(d)) return STATUS_DOC.NF;
  return STATUS_DOC.PROVISORIO;
}

// NF recebida exige o número da nota (ata com a Mariana, 14/12). Se a nota já veio com número
// (planilha, SEFAZ), aproveita; se não, pede. numeroNF opcional atualiza o documento.
export function definirStatusDocumento(obra, lancamentoId, status, quem, numeroNF) {
  if (!Object.values(STATUS_DOC).includes(status)) throw new Error('Situação de documento inválida.');
  if (!quem || !String(quem).trim()) throw new Error('Informe quem está alterando.');
  return {
    ...obra,
    lancamentos: obra.lancamentos.map((l) => {
      if (l.id !== lancamentoId) return l;
      const documento = numeroNF != null && String(numeroNF).trim() ? String(numeroNF).trim() : l.documento;
      if (status === STATUS_DOC.NF && !/\d/.test(String(documento ?? ''))) throw new Error('Para marcar NF recebida, informe o número da nota.');
      return { ...l, documento, statusDocumento: status, documentoAlteradoPor: String(quem).trim(), documentoAlteradoEm: new Date().toISOString() };
    }),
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
// Desfaz uma compra lançada errada ou repetida. Só as lançadas aqui: as da planilha são corrigidas na planilha.
// Nada some em silêncio: a compra vai para "excluidas", com motivo, nome e hora.
export function excluirCompra(obra, lancamentoId, motivo, quem) {
  const l = obra.lancamentos.find((x) => x.id === lancamentoId), q = String(quem || '').trim(), m = String(motivo || '').trim();
  if (!l) throw new Error('Compra não encontrada.');
  if (l.origem !== 'app') throw new Error('Esta compra veio da planilha: corrija na planilha e traga a versão atualizada.');
  if (['financeiro-ok', 'pago'].includes(l.pagamento?.estado)) throw new Error('Esta compra já está liberada ou paga. Desfaça em Contas a pagar antes de excluir.');
  if (!m) throw new Error('Escreva o motivo da exclusão.');
  if (!q) throw new Error('Informe quem está excluindo.');
  return { ...obra, lancamentos: obra.lancamentos.filter((x) => x.id !== lancamentoId),
    excluidas: [...(obra.excluidas || []), { id: l.id, compra: l, motivo: m, por: q, em: new Date().toISOString() }] };
}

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
  return {
    ...obra,
    lancamentos: obra.lancamentos.map((x) => (x.id === lancamentoId ? atualizado : x)),
    escopo: l.tipo === TIPO.REALIZADO ? marcarEmAndamento(obra.escopo, atualizado.aplicacoes.map((a) => a.codigo), String(quem).trim()) : obra.escopo,
  };
}

// Compra cadastrada direto no app (ata 14/12), sem Excel nem WhatsApp. Com aplicação, já entra
// apropriada (pode ratear); sem aplicação, cai em "Para apropriar".
export const FORMAS_PAGAMENTO = { boleto: 'Boleto', cartao: 'Cartão', caixinha: 'Caixinha', pix: 'Pix', outro: 'Outro' };
export function registrarCompra(obra, { data, fornecedor, documento = '', statusDocumento, formaPagamento = '', valor, observacao = '', aplicacoes = [] }, quem) {
  if (!quem || !String(quem).trim()) throw new Error('Informe quem está lançando.');
  if (!String(fornecedor || '').trim()) throw new Error('Informe o fornecedor.');
  if (!Number.isInteger(valor) || valor <= 0) throw new Error('Informe um valor maior que zero.');
  if (data && !/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error('Data inválida.');
  if (formaPagamento && !FORMAS_PAGAMENTO[formaPagamento]) throw new Error('Forma de pagamento inválida.');
  const st = statusDocumento || classificarDocumento(documento);
  if (!Object.values(STATUS_DOC).includes(st)) throw new Error('Situação de documento inválida.');
  if (st === STATUS_DOC.NF && !/\d/.test(String(documento))) throw new Error('Para marcar NF recebida, informe o número da nota.');
  if (aplicacoes.length) validarRateio(obra, valor, aplicacoes);
  const agora = new Date().toISOString();
  const q = String(quem).trim();
  const l = {
    id: `app-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    tipo: TIPO.REALIZADO, origem: 'app', data: data || agora.slice(0, 10),
    fornecedor: String(fornecedor).trim(), documento: String(documento).trim(), statusDocumento: st,
    formaPagamento, valor, codigoOriginal: null, faturamentoDireto: false, observacao: String(observacao).trim(),
    aplicacoes: aplicacoes.map((a) => ({ codigo: a.codigo, valor: a.valor })),
    registradoPor: q, registradoEm: agora,
    ...(aplicacoes.length ? { apropriadoPor: q, apropriadoEm: agora } : {}),
    sugestoes: [],
  };
  return {
    ...obra,
    lancamentos: [...obra.lancamentos, l],
    escopo: marcarEmAndamento(obra.escopo, l.aplicacoes.map((a) => a.codigo), q),
  };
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

// Faixas (ata 14/12): ok < 80% ≤ perto ≤ meta < bateu ≤ meta+5% < acima-meta ≤ custo < estouro (prejuízo).
export function statusDaPosicao({ meta, custo, consumido }) {
  if (consumido > custo) return 'estouro';
  if (consumido > meta) return consumido <= Math.round(meta * (1 + REGRAS.toleranciaMeta)) ? 'bateu' : 'acima-meta';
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
    const p = posicao(interna ? f.custo : metaDoItem(f.custo, obra.metaPct), f.custo, f.venda || 0, a.comprometido, a.realizado);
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
  t.porDocumento = Object.fromEntries(Object.values(STATUS_DOC).map((k) => [k, { n: 0, valor: 0 }]));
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
// Regra de 14/12: acima da meta alerta; acima do custo trava (precisa de autorização).
export function limiteDeTrava(pos) {
  return pos.custo;
}

export function avaliarPedidoCV(pos, valor, destinatarios = REGRAS.destinatariosPadrao.map((d) => d.nome)) {
  const depois = pos.consumido + valor;
  const trava = limiteDeTrava(pos);
  let nivel = 'ok';
  if (depois > trava) nivel = 'autorizacao';
  else if (depois > pos.meta) nivel = 'alerta';
  return {
    nivel,
    faixa: statusDaPosicao({ meta: pos.meta, custo: pos.custo, consumido: depois }),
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
