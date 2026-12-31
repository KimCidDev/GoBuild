// Cópia de segurança e passagem de obra entre computadores (enquanto não há servidor), e obra de treino.
// O arquivo pode vir de qualquer lugar: tudo é validado antes de entrar.
import { normalizarObra } from './obra.js';

export const FORMATO = 'gobuild-copia';

export function montarCopia({ obras, clientes = [], fornecedores = [], notas = [] }, quem = '') {
  return { formato: FORMATO, versao: 1, feitaEm: new Date().toISOString(), feitaPor: String(quem || '').trim(), obras, clientes, fornecedores, notas };
}

const inteiro = (n) => Number.isSafeInteger(n);
const txt = (s) => typeof s === 'string';
const numOuNada = (n) => n === null || n === undefined || Number.isFinite(n);
const objeto = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

// Datas em qualquer lugar da obra precisam ser datas (elas vão direto para a tela).
const CAMPOS_DATA = new Set(['data', 'vencimento', 'emissao', 'entrada', 'dataInicio', 'dataPagamento']);
function datasValidas(v, prof = 0) {
  if (prof > 12) return false;
  if (Array.isArray(v)) return v.every((x) => datasValidas(x, prof + 1));
  if (!objeto(v)) return true;
  return Object.entries(v).every(([k, x]) => (CAMPOS_DATA.has(k) && x ? /^\d{4}-\d{2}-\d{2}(T[\d:.Z+-]*)?$/.test(x) : datasValidas(x, prof + 1)));
}

function validarObra(o) {
  const erro = (m) => { throw new Error(`Obra "${String(o?.nome ?? '?').slice(0, 60)}": ${m}`); };
  if (!objeto(o) || !txt(o.id) || !o.id || !txt(o.nome)) erro('faltam nome ou identificação.');
  if (!Array.isArray(o.itens) || !o.itens.length) erro('sem itens do orçamento.');
  if (!(Number.isFinite(o.metaPct) && o.metaPct >= 0 && o.metaPct < 1)) erro('percentual da meta inválido.');
  const codigos = new Set();
  for (const i of o.itens) {
    if (!objeto(i) || !/^\d+(\.\d+)*$/.test(i.codigo)) erro('código de item inválido.');
    if (codigos.has(i.codigo)) erro(`código ${i.codigo} repetido.`);
    codigos.add(i.codigo);
    if (i.folha && !inteiro(i.custo)) erro(`custo inválido no item ${i.codigo}.`);
    if (![i.linha, i.quantidade, i.nivel, i.venda, i.custoMO, i.custoMat].every(numOuNada)) erro(`número inválido no item ${i.codigo}.`);
  }
  if (!Array.isArray(o.lancamentos)) erro('sem a lista de compras.');
  const ids = new Set();
  for (const l of o.lancamentos) {
    if (!objeto(l) || !txt(l.id) || ids.has(l.id)) erro('compra sem identificação ou repetida.');
    ids.add(l.id);
    if (!inteiro(l.valor) || !Array.isArray(l.aplicacoes) || !numOuNada(l.linhaPlanilha)) erro('compra com valor inválido.');
    for (const a of l.aplicacoes) if (!codigos.has(a?.codigo) || !inteiro(a.valor)) erro('compra ligada a um item que não existe.');
  }
  for (const c of o.cronograma || []) if (!numOuNada(c?.diaInicio) || !numOuNada(c?.diaFim)) erro('cronograma inválido.');
  if (!datasValidas(o)) erro('data inválida.');
  if (o.planejamento && !(numOuNada(o.planejamento.prazoDias) && Array.isArray(o.planejamento.tarefas) && o.planejamento.tarefas.every((t) => objeto(t) && Array.isArray(t.dias) && t.dias.every(inteiro)))) erro('cronograma inválido.');
  return normalizarObra(o);
}

export function lerCopia(texto) {
  let c;
  try { c = JSON.parse(texto); } catch { throw new Error('O arquivo não é uma cópia do sistema (ou está incompleto).'); }
  if (!objeto(c) || c.formato !== FORMATO) throw new Error('O arquivo não é uma cópia deste sistema.');
  if (c.versao !== 1) throw new Error('Cópia feita por uma versão mais nova do sistema. Atualize a página (Ctrl+F5).');
  if (!Array.isArray(c.obras)) throw new Error('A cópia não tem obras.');
  const listaDe = (v, k) => (Array.isArray(v) ? v.filter((x) => objeto(x) && txt(x[k]) && x[k]) : []);
  return { ...c, obras: c.obras.map(validarObra), clientes: listaDe(c.clientes, 'id'), fornecedores: listaDe(c.fornecedores, 'id'), notas: listaDe(c.notas, 'chave').filter((n) => objeto(n.emitente) && Array.isArray(n.itens) && Array.isArray(n.parcelas) && inteiro(n.valor) && datasValidas(n)) };
}

// Compara a cópia com o que já existe aqui. situacao: nova | igual | mais-nova | mais-antiga
export function compararCopia(copia, obrasAqui) {
  return copia.obras.map((o) => {
    const a = obrasAqui.find((x) => x.id === o.id);
    if (!a) return { obra: o, aqui: null, situacao: 'nova' };
    const ta = a.alteradaEm || a.criadaEm || '', to = o.alteradaEm || o.criadaEm || '';
    return { obra: o, aqui: a, situacao: ta === to ? 'igual' : to > ta ? 'mais-nova' : 'mais-antiga' };
  });
}

// Junta cadastros sem apagar o que existe aqui: por id (ou chave da nota), o que já está aqui fica.
export const juntarLista = (aqui, veio, k = 'id') => [...aqui, ...veio.filter((x) => !aqui.some((y) => y[k] === x[k]))];

// Obra de treino: cópia separada para praticar sem medo. "Em branco" começa sem compras nem status.
export function obraDeTreino(obra, { emBranco = false } = {}) {
  const c = structuredClone(obra);
  const nome = `TREINO · ${obra.nome.replace(/^TREINO · /, '')}`;
  return {
    ...c, id: `treino-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, nome, treino: true, criadaEm: new Date().toISOString(),
    // compra de treino nunca fica ligada à nota de verdade
    lancamentos: emBranco ? [] : c.lancamentos.map(({ nota, ...l }) => l),
    escopo: emBranco ? {} : c.escopo,
  };
}
