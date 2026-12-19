// Cadastros gerais (ata 14/12): clientes e fornecedores valem para todas as obras, sem duplicar por obra.
// Fase 1: ficam no navegador, como as obras. Fase 2: tabelas do servidor.
import { chaveFornecedor } from './sugestoes.js';
import { STATUS_DOC } from './obra.js';
import { normalizarDocumento, cnpjValido, cpfValido } from './financeiro.js';

const limpo = (v) => String(v ?? '').trim();
// CNPJ (inclusive o alfanumérico, desde 07/2026) ou CPF, com dígito verificador.
export function validarDocumentoFiscal(doc) {
  const d = normalizarDocumento(doc);
  if (!d) return '';
  if (d.length !== 11 && d.length !== 14) throw new Error('CPF tem 11 dígitos e CNPJ tem 14 caracteres.');
  if (!(d.length === 14 ? cnpjValido(d) : cpfValido(d))) throw new Error(`${d.length === 14 ? 'CNPJ' : 'CPF'} com dígito verificador inválido.`);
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

// Fornecedor cadastrado (ata com a Mariana): razão social e nome fantasia separados, os dois
// pesquisáveis; CNPJ confirma a empresa; e-mail é para onde vai o pedido de boleto.
// As chaves ligam o cadastro aos lançamentos de todas as obras pelos dois nomes.
export function criarFornecedor(dados, id) {
  const nome = limpo(dados.nome || dados.razaoSocial);
  const nomeFantasia = limpo(dados.nomeFantasia);
  if (!nome && !nomeFantasia) throw new Error('Informe a razão social ou o nome fantasia do fornecedor.');
  return {
    id: id || `for-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    nome: nome || nomeFantasia, nomeFantasia, chave: chaveFornecedor(nome || nomeFantasia),
    chaves: [...new Set([nome, nomeFantasia].filter(Boolean).map(chaveFornecedor))], documento: validarDocumentoFiscal(dados.documento),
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
  const apelidos = new Map(); // chave do nome fantasia → chave principal
  for (const c of cadastrados) {
    const principal = c.chave || chaveFornecedor(c.nome);
    pegar(principal).cadastro = c;
    for (const k of c.chaves || []) if (k !== principal) apelidos.set(k, principal);
  }
  for (const o of obras) {
    for (const l of o.lancamentos) {
      const k = chaveFornecedor(l.fornecedor) || '(sem fornecedor)';
      const f = pegar(apelidos.get(k) || k);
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
      nome: f.cadastro?.nomeFantasia || f.cadastro?.nome || (maisUsado ? String(maisUsado[0] ?? '').replace(/\s+\d+-\d+\s*$/, '') : f.chave),
      principais: [...f.itens.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k.split('|')[1]),
    };
  }).sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
}

// Fornecedor cadastrado que corresponde ao nome usado num lançamento (razão social ou fantasia).
export function acharFornecedor(cadastrados, nomeNoLancamento) {
  const k = chaveFornecedor(nomeNoLancamento);
  if (!k) return null;
  return cadastrados.find((c) => (c.chaves || [c.chave || chaveFornecedor(c.nome)]).includes(k)) || null;
}
