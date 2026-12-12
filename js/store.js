// Armazenamento local (fase 1). Os dados da obra ficam só no navegador de quem importou.
// Na fase 2 isto vira o backend compartilhado; a interface deste módulo foi pensada para isso.

import { normalizarObra } from './domain/obra.js';

const CHAVE = 'gobuild:obras:v1';
const CHAVE_USUARIO = 'gobuild:usuario';
const CHAVE_EQUIPE = 'gobuild:equipe';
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

const lerSimples = (k, padrao) => { try { return localStorage.getItem(k) || padrao; } catch { return padrao; } };
const gravarSimples = (k, v) => { try { localStorage.setItem(k, v); } catch { /* preferência: não é crítico */ } };

export const store = {
  listar: () => ler().map(normalizarObra),
  obter: (id) => { const o = ler().find((x) => x.id === id); return o ? normalizarObra(o) : null; },
  // salvar e excluir lançam erro se não conseguirem gravar: a tela avisa em vez de fingir que gravou.
  salvar(obra) {
    gravar([...ler().filter((o) => o.id !== obra.id), obra]);
  },
  excluir(id) {
    gravar(ler().filter((o) => o.id !== id));
  },
  // Depois do backup feito em ler(): libera o navegador para importar de novo.
  recomecar() { try { localStorage.removeItem(CHAVE); } catch { /* ignora */ } memoria = null; },
  usuario: () => lerSimples(CHAVE_USUARIO, ''),
  definirUsuario: (nome) => gravarSimples(CHAVE_USUARIO, nome),
  equipe: () => lerSimples(CHAVE_EQUIPE, 'diretoria'),
  definirEquipe: (e) => gravarSimples(CHAVE_EQUIPE, e),
};
