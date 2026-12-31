// Peças de HTML da interface. Regra de segurança: todo texto que vem da planilha ou do usuário
// passa por esc() antes de entrar em innerHTML; nomes de classe passam por cls().
import { ROTULO_NATUREZA } from '../domain/obra.js';
import { brl } from '../domain/dinheiro.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const cls = (s) => String(s ?? '').replace(/[^a-z0-9-]/gi, '');
export const lista = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);
export const pct = (x) => `${(x * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
export const dataBR = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');

export const dataCurta = (iso) => (iso ? `${esc(iso.slice(8, 10))}/${esc(iso.slice(5, 7))}/${esc(iso.slice(0, 4))}` : '');
export const fmtDoc = (d) => {
  const c = String(d ?? '');
  if (c.length === 14) return `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`;
  if (c.length === 11) return `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}`;
  return c;
};

export const ROTULO_STATUS = { ok: 'Dentro da meta', perto: 'Perto da meta', bateu: 'Bateu meta', 'acima-meta': 'Meta estourada', estouro: 'Prejuízo' };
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

// Consumo da meta em % (Pietro, 19/12: "em % e foda-se a barrinha"). 100% = meta; o custo cheio
// fica em 100/(1−redução)% (ex.: 111% com meta a −10%); acima do custo é prejuízo.
export function barra(p) {
  if (!p.meta) return '<span class="mudo">—</span>';
  const v = p.consumido / p.meta;
  const custoPct = p.custo / p.meta;
  return `<span class="consumo s-${cls(p.status)}" title="Consumido ${brl(p.consumido)} · meta ${brl(p.meta)} (100%) · custo ${brl(p.custo)} (${pct(custoPct)})">${pct(v)}</span>`;
}
export const LEGENDA_FAIXAS = (perto, tol) => `<div class="legenda-faixas peq"><span class="pill s-ok">Dentro da meta</span> até ${Math.round(perto * 100)}% <span class="pill s-perto">Perto da meta</span> até 100% <span class="pill s-bateu">Bateu meta</span> até ${100 + Math.round(tol * 100)}% <span class="pill s-acima-meta">Meta estourada</span> até o custo <span class="pill s-estouro">Prejuízo</span> acima do custo</div>`;

// CSV para abrir no Excel (ponto e vírgula, BOM). Célula que começa com = + - @ vira texto,
// para o Excel não executar como fórmula (injeção de fórmula em CSV).
export function baixarCSV(nomeArquivo, linhas) {
  const celula = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
  baixarArquivo(nomeArquivo, '\ufeff' + linhas.map((l) => l.map(celula).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}

export function baixarArquivo(nome, conteudo, tipo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
