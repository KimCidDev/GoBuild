// Peças de HTML da interface. Regra de segurança: todo texto que vem da planilha ou do usuário
// passa por esc() antes de entrar em innerHTML; nomes de classe passam por cls().
import { ROTULO_NATUREZA } from '../domain/obra.js';
import { brl } from '../domain/dinheiro.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const cls = (s) => String(s ?? '').replace(/[^a-z0-9-]/gi, '');
export const lista = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);
export const pct = (x) => `${(x * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
export const dataBR = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');

export const ROTULO_STATUS = { ok: 'Dentro da meta', perto: 'Perto da meta', bateu: 'Bateu meta', 'acima-meta': 'Estourou a meta', estouro: 'Prejuízo' };
export const pill = (status, texto) => `<span class="pill s-${cls(status)}">${esc(texto ?? ROTULO_STATUS[status] ?? status)}</span>`;
export const natPill = (natureza) => (natureza ? `<span class="nat nat-${cls(natureza)}">${esc(ROTULO_NATUREZA[natureza] ?? natureza)}</span>` : '');

// Botões segmentados: opcoes = [[valor, rótulo], ...]; o valor vai em data-v.
export const seg = (id, atual, opcoes) => `<div class="seg" id="${cls(id)}">${opcoes.map(([v, r]) => `<button data-v="${esc(v)}" class="${atual === v ? 'on' : ''}">${esc(r)}</button>`).join('')}</div>`;
export function ligarSeg(raiz, id, aoEscolher) {
  raiz.querySelectorAll(`#${cls(id)} [data-v]`).forEach((b) => b.addEventListener('click', () => aoEscolher(b.dataset.v)));
}

// Campo de busca que redesenha a tela a cada tecla sem perder o foco nem a posição do cursor.
export function ligarBusca(id, aoDigitar) {
  const b = document.getElementById(id);
  b?.addEventListener('input', () => {
    aoDigitar(b.value);
    const nb = document.getElementById(id);
    if (nb) { nb.focus(); nb.setSelectionRange(nb.value.length, nb.value.length); }
  });
}

export function barra(p) {
  const escala = Math.max(p.custo, p.consumido, 1);
  const w = Math.min(100, (p.consumido / escala) * 100);
  const m = Math.min(100, (p.meta / escala) * 100);
  return `<div class="barra" title="Consumido ${brl(p.consumido)} · meta ${brl(p.meta)} · custo ${brl(p.custo)}"><i class="s-${cls(p.status)}" style="width:${w}%"></i><b style="left:calc(${m}% - 1px)"></b></div>`;
}

// CSV para abrir no Excel (ponto e vírgula, BOM). Célula que começa com = + - @ vira texto,
// para o Excel não executar como fórmula (injeção de fórmula em CSV).
export function baixarCSV(nomeArquivo, linhas) {
  const celula = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
  const csv = '﻿' + linhas.map((l) => l.map(celula).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = nomeArquivo;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
