// Cadastros gerais (ata 14/12): clientes e fornecedores valem para todas as obras, sem duplicar por obra.
// Fase 1: ficam no navegador, como as obras. Fase 2: tabelas do servidor.
import { chaveFornecedor } from './sugestoes.js';
import { STATUS_DOC } from './obra.js';

const limpo = (v) => String(v ?? '').trim();
const soDigitos = (v) => limpo(v).replace(/\D/g, '');

export function validarDocumentoFiscal(doc) {
  const d = soDigitos(doc);
  if (d && d.length !== 11 && d.length !== 14) throw new Error('CPF tem 11 dígitos e CNPJ tem 14.');
  return d;
}
function validarEmail(email) {
  const e = limpo(email).toLowerCase();
  if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error(`E-mail inválido: ${e}`);
  return e;
}

// Cliente: quem contrata a obra (lojista, rede, franquia).
export function criarCliente(dados, id) {
  const nome = limpo(dados.nome);
  if (!nome) throw new Error('Informe o nome do cliente.');
  return {
    id: id || `cli-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    nome, documento: validarDocumentoFiscal(dados.documento), contato: limpo(dados.contato),
    telefone: limpo(dados.telefone), email: validarEmail(dados.email), observacao: limpo(dados.observacao),
  };
}

// Fornecedor cadastrado. A chave liga o cadastro aos lançamentos de todas as obras pelo nome.
export function criarFornecedor(dados, id) {
  const nome = limpo(dados.nome);
  if (!nome) throw new Error('Informe o nome do fornecedor.');
  return {
    id: id || `for-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    nome, chave: chaveFornecedor(nome), documento: validarDocumentoFiscal(dados.documento),
    categoria: limpo(dados.categoria), contato: limpo(dados.contato), telefone: limpo(dados.telefone),
    email: validarEmail(dados.email), observacao: limpo(dados.observacao),
  };
}

export function salvarNaLista(lista, registro) {
  return [...lista.filter((x) => x.id !== registro.id), registro].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

// Visão geral de fornecedores: cadastro + o que aparece nos lançamentos de todas as obras.
export function fornecedoresGerais(obras, cadastrados = []) {
  const m = new Map();
  const pegar = (chave) => {
    if (!m.has(chave)) m.set(chave, { chave, cadastro: null, nomes: new Map(), obras: new Map(), n: 0, total: 0, semNF: 0, itens: new Map() });
    return m.get(chave);
  };
  for (const c of cadastrados) pegar(c.chave || chaveFornecedor(c.nome)).cadastro = c;
  for (const o of obras) {
    for (const l of o.lancamentos) {
      const f = pegar(chaveFornecedor(l.fornecedor) || '(sem fornecedor)');
      f.n += 1; f.total += l.valor;
      if (l.statusDocumento !== STATUS_DOC.NF) f.semNF += l.valor;
      f.nomes.set(l.fornecedor, (f.nomes.get(l.fornecedor) || 0) + 1);
      f.obras.set(o.id, o.nome);
      for (const a of l.aplicacoes) f.itens.set(`${o.id}|${a.codigo}`, (f.itens.get(`${o.id}|${a.codigo}`) || 0) + a.valor);
    }
  }
  return [...m.values()].map((f) => {
    const maisUsado = [...f.nomes.entries()].sort((a, b) => b[1] - a[1])[0];
    return {
      ...f,
      nome: f.cadastro?.nome || (maisUsado ? String(maisUsado[0] ?? '').replace(/\s+\d+-\d+\s*$/, '') : f.chave),
      principais: [...f.itens.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k.split('|')[1]),
    };
  }).sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
}
