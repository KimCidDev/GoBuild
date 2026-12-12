// Armazenamento local (fase 1). Os dados da obra ficam só no navegador de quem importou.
// Na fase 2 isto vira o backend compartilhado; a interface deste módulo foi pensada para isso.

import { normalizarObra } from './domain/obra.js';

const CHAVE = 'gobuild:obras:v1';
const CHAVE_USUARIO = 'gobuild:usuario';
let memoria = null; // reserva se o navegador bloquear o armazenamento

function ler() {
  try {
    const t = localStorage.getItem(CHAVE);
    return t ? JSON.parse(t) : [];
  } catch {
    return memoria || [];
  }
}

function gravar(obras) {
  memoria = obras;
  try {
    localStorage.setItem(CHAVE, JSON.stringify(obras));
    return true;
  } catch {
    return false;
  }
}

export const store = {
  listar: () => ler().map(normalizarObra),
  obter: (id) => { const o = ler().find((x) => x.id === id); return o ? normalizarObra(o) : null; },
  salvar(obra) {
    const obras = ler().filter((o) => o.id !== obra.id);
    obras.push(obra);
    return gravar(obras);
  },
  excluir(id) {
    return gravar(ler().filter((o) => o.id !== id));
  },
  usuario() {
    try { return localStorage.getItem(CHAVE_USUARIO) || ''; } catch { return ''; }
  },
  definirUsuario(nome) {
    try { localStorage.setItem(CHAVE_USUARIO, nome); } catch { /* ignora */ }
  },
};
