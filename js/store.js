// O que as telas usam para ler e gravar. Tudo é gravado na hora neste navegador; com o banco da Go!
// ligado (js/nuvem), quem ouve as gravações manda cada mudança para o servidor.

import { normalizarObra } from './domain/obra.js';
import { reaplicar } from './nuvem/registros.js';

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

// Cada gravação ganha uma revisão. As últimas obras lidas ficam na memória para saber, ao salvar,
// se a pessoa partiu de uma versão antiga (ver reaplicar).
let ouvinte = null, identidade = null;
const lidas = new Map();
const novaRev = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
function lembrar(o) {
  if (o.rev) { lidas.delete(o.rev); lidas.set(o.rev, o); if (lidas.size > 60) lidas.delete(lidas.keys().next().value); }
  return o;
}
function gravarGlobal(k, qual, v) { const antes = lerLista(k); gravarLista(k, v); ouvinte?.globalMudou(qual, antes, v); }

export const store = {
  listar: () => ler().map((o) => lembrar(normalizarObra(o))),
  obter: (id) => { const o = ler().find((x) => x.id === id); return o ? lembrar(normalizarObra(o)) : null; },
  // salvar e excluir lançam erro se não conseguirem gravar: a tela avisa em vez de fingir que gravou.
  // alteradaEm permite saber qual cópia é a mais nova ao passar a obra para outro computador.
  salvar(obra) {
    const todas = ler();
    const guardada = todas.find((o) => o.id === obra.id);
    const antes = guardada ? normalizarObra(guardada) : null;
    const partiuDe = obra.rev && antes && antes.rev !== obra.rev ? lidas.get(obra.rev) : null;
    const nova = { ...(partiuDe ? reaplicar(partiuDe, obra, antes) : obra), rev: novaRev(), alteradaEm: new Date().toISOString(), alteradaPor: store.usuario() };
    gravar(antes ? todas.map((o) => (o.id === obra.id ? nova : o)) : [...todas, nova]);
    ouvinte?.obraMudou(antes, nova);
  },
  // Traz de uma cópia: mantém a data de alteração original.
  restaurar(obras) {
    if (ouvinte && obras.some((o) => ouvinte.compartilhada(o.id))) throw new Error('Esta obra já é compartilhada com a equipe: a versão do servidor é a que vale. Traga a cópia num navegador sem login.');
    gravar([...ler().filter((o) => !obras.some((x) => x.id === o.id)), ...obras]);
  },
  excluir(id) {
    const antes = ler().find((o) => o.id === id);
    gravar(ler().filter((o) => o.id !== id));
    if (antes) ouvinte?.obraMudou(normalizarObra(antes), null);
  },
  // Depois do backup feito em ler(): libera o navegador para importar de novo.
  recomecar() { try { localStorage.removeItem(CHAVE); } catch { /* ignora */ } memoria = null; },
  clientes: () => lerLista(CHAVE_CLIENTES),
  gravarClientes: (v) => gravarGlobal(CHAVE_CLIENTES, 'clientes', v),
  fornecedores: () => lerLista(CHAVE_FORNECEDORES),
  gravarFornecedores: (v) => gravarGlobal(CHAVE_FORNECEDORES, 'fornecedores', v),
  notas: () => lerLista(CHAVE_NOTAS),
  gravarNotas: (v) => gravarGlobal(CHAVE_NOTAS, 'notas', v),
  empresa: () => { try { return JSON.parse(localStorage.getItem(CHAVE_EMPRESA) || '{}') || {}; } catch { return {}; } },
  definirEmpresa: (e) => { const antes = store.empresa(); gravarLista(CHAVE_EMPRESA, e); ouvinte?.empresaMudou(antes, e); },
  ultimaCopia: (id) => { try { return JSON.parse(localStorage.getItem(CHAVE_COPIA) || '{}')[id] || ''; } catch { return ''; } },
  marcarCopia(ids) { let m = {}; try { m = JSON.parse(localStorage.getItem(CHAVE_COPIA) || '{}') || {}; } catch { /* recomeça */ } for (const i of ids) m[i] = new Date().toISOString(); gravarSimples(CHAVE_COPIA, JSON.stringify(m)); },
  // Com login, o nome é o da pessoa que entrou e não dá para trocar.
  usuario: () => identidade?.nome || lerSimples(CHAVE_USUARIO, ''),
  definirUsuario: (nome) => { if (!identidade) gravarSimples(CHAVE_USUARIO, nome); },
  // Com login, a área é a do cadastro da pessoa. Só a diretoria troca de visão.
  areaPresa: () => !!identidade && identidade.papel !== 'diretoria',
  equipe: () => (store.areaPresa() ? identidade.papel : lerSimples(CHAVE_EQUIPE, 'diretoria')),
  definirEquipe: (e) => { if (!store.areaPresa()) gravarSimples(CHAVE_EQUIPE, e); },

  // ---------- usado só pela sincronização (js/nuvem) ----------
  ligar(o, pessoa) { ouvinte = o; identidade = pessoa; },
  desligar() { ouvinte = null; identidade = null; },
  identidade: () => identidade,
  local: {
    ler: () => ({ obras: ler().map(normalizarObra), clientes: lerLista(CHAVE_CLIENTES), fornecedores: lerLista(CHAVE_FORNECEDORES), notas: lerLista(CHAVE_NOTAS), empresa: store.empresa() }),
    gravar(x) {
      if (x.obras) { const eram = new Map(ler().map((o) => [o.id, o.alteradaEm])); gravar(x.obras.map((o) => (eram.has(o.id) && eram.get(o.id) === o.alteradaEm ? o : { ...o, rev: novaRev() }))); }
      if (x.clientes) gravarLista(CHAVE_CLIENTES, x.clientes);
      if (x.fornecedores) gravarLista(CHAVE_FORNECEDORES, x.fornecedores);
      if (x.notas) gravarLista(CHAVE_NOTAS, x.notas);
      if (x.empresa) gravarLista(CHAVE_EMPRESA, x.empresa);
    },
  },
};
