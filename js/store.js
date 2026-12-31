// Armazenamento local (fase 1). Os dados da obra ficam só no navegador de quem importou.
// Na fase 2 isto vira o backend compartilhado; a interface deste módulo foi pensada para isso.

import { normalizarObra } from './domain/obra.js';

const CHAVE = 'gobuild:obras:v1';
const CHAVE_USUARIO = 'gobuild:usuario';
const CHAVE_EQUIPE = 'gobuild:equipe';
const CHAVE_CLIENTES = 'gobuild:clientes:v1';
const CHAVE_FORNECEDORES = 'gobuild:fornecedores:v1';
const CHAVE_NOTAS = 'gobuild:notas:v1'; // resumo das notas lidas dos XMLs; os XMLs ficam na pasta da empresa
const CHAVE_COPIA = 'gobuild:copia'; // quando cada obra foi copiada pela última vez (lembrete)
const CHAVE_EMPRESA = 'gobuild:empresa:v1'; // CNPJ da Go! (pagador dos boletos); fica só no navegador
let memoria = null; // reserva se o navegador bloquear o armazenamento

// Se o conteúdo gravado estiver corrompido, guarda uma cópia antes de qualquer gravação nova,
// para nunca sobrescrever obras que ainda dá para recuperar.
function ler() {
  let t;
  try { t = localStorage.getItem(CHAVE); } catch { return memoria || []; }
  if (!t) return memoria || [];
  try {
    const obras = JSON.parse(t);
    if (!Array.isArray(obras)) throw new Error('formato inesperado');
    return obras;
  } catch {
    try { localStorage.setItem(`${CHAVE}:corrompido:${Date.now()}`, t); } catch { /* sem espaço: segue */ }
    const e = new Error('Os dados gravados neste navegador estão corrompidos. Uma cópia foi guardada à parte (dá para recuperar com o Kim).');
    e.corrompido = true;
    throw e;
  }
}

function gravar(obras) {
  memoria = obras;
  try {
    localStorage.setItem(CHAVE, JSON.stringify(obras));
  } catch {
    throw new Error('Não consegui gravar neste navegador (armazenamento bloqueado ou cheio). A mudança vale só enquanto esta aba estiver aberta.');
  }
}

// Cadastros gerais (clientes, fornecedores): lista simples; erro de leitura vira lista vazia com backup.
function lerLista(k) {
  let t;
  try { t = localStorage.getItem(k); } catch { return []; }
  if (!t) return [];
  try { const v = JSON.parse(t); return Array.isArray(v) ? v : []; } catch {
    try { localStorage.setItem(`${k}:corrompido:${Date.now()}`, t); } catch { /* segue */ }
    return [];
  }
}
function gravarLista(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { throw new Error('Não consegui gravar neste navegador (armazenamento bloqueado ou cheio).'); }
}

const lerSimples = (k, padrao) => { try { return localStorage.getItem(k) || padrao; } catch { return padrao; } };
const gravarSimples = (k, v) => { try { localStorage.setItem(k, v); } catch { /* preferência: não é crítico */ } };

export const store = {
  listar: () => ler().map(normalizarObra),
  obter: (id) => { const o = ler().find((x) => x.id === id); return o ? normalizarObra(o) : null; },
  // salvar e excluir lançam erro se não conseguirem gravar: a tela avisa em vez de fingir que gravou.
  // alteradaEm permite saber qual cópia é a mais nova ao passar a obra para outro computador.
  salvar(obra) {
    gravar([...ler().filter((o) => o.id !== obra.id), { ...obra, alteradaEm: new Date().toISOString(), alteradaPor: lerSimples(CHAVE_USUARIO, '') }]);
  },
  // Traz de uma cópia: mantém a data de alteração original.
  restaurar(obras) {
    gravar([...ler().filter((o) => !obras.some((x) => x.id === o.id)), ...obras]);
  },
  excluir(id) {
    gravar(ler().filter((o) => o.id !== id));
  },
  // Depois do backup feito em ler(): libera o navegador para importar de novo.
  recomecar() { try { localStorage.removeItem(CHAVE); } catch { /* ignora */ } memoria = null; },
  clientes: () => lerLista(CHAVE_CLIENTES),
  gravarClientes: (v) => gravarLista(CHAVE_CLIENTES, v),
  fornecedores: () => lerLista(CHAVE_FORNECEDORES),
  gravarFornecedores: (v) => gravarLista(CHAVE_FORNECEDORES, v),
  notas: () => lerLista(CHAVE_NOTAS),
  gravarNotas: (v) => gravarLista(CHAVE_NOTAS, v),
  empresa: () => { try { return JSON.parse(localStorage.getItem(CHAVE_EMPRESA) || '{}') || {}; } catch { return {}; } },
  definirEmpresa: (e) => gravarLista(CHAVE_EMPRESA, e),
  ultimaCopia: (id) => { try { return JSON.parse(localStorage.getItem(CHAVE_COPIA) || '{}')[id] || ''; } catch { return ''; } },
  marcarCopia(ids) { let m = {}; try { m = JSON.parse(localStorage.getItem(CHAVE_COPIA) || '{}') || {}; } catch { /* recomeça */ } for (const i of ids) m[i] = new Date().toISOString(); gravarSimples(CHAVE_COPIA, JSON.stringify(m)); },
  usuario: () => lerSimples(CHAVE_USUARIO, ''),
  definirUsuario: (nome) => gravarSimples(CHAVE_USUARIO, nome),
  equipe: () => lerSimples(CHAVE_EQUIPE, 'diretoria'),
  definirEquipe: (e) => gravarSimples(CHAVE_EQUIPE, e),
};
