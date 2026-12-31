// Ordenar qualquer tabela clicando no título da coluna (Pietro, 19/12: "o que clicar ali ele ordena").
// Vale para todas as tabelas do sistema sem cada tela precisar programar isso:
//   1º clique ordena · 2º clique inverte · 3º clique volta à ordem original.
// Tabelas com disciplinas e itens (data-nivel nas linhas) ordenam as disciplinas entre si e os
// itens dentro de cada uma, sem misturar. Linha de total (data-fixa) fica sempre no fim.
// A escolha é lembrada enquanto a página estiver aberta, por data-tabela.
import { semAcento } from '../domain/texto.js';

const lembradas = new Map(); // data-tabela → { col, dir }
const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

// Texto de uma célula → valor comparável. Vazio e "—" devolvem null e vão para o fim.
// data-v na célula manda (usado quando o texto não basta, ex.: "dia 12" junto com datas).
export function valorDaCelula(texto, numerica) {
  const t = String(texto ?? '').replace(/\u00a0/g, ' ').trim();
  if (!t || t === '—' || t === '-') return null;
  const data = t.match(/^(\d{2})\/(\d{2})\/(\d{2,4})(?:[ ,]+(\d{2}):(\d{2}))?/);
  if (data) return Date.UTC(Number(data[3].length === 2 ? `20${data[3]}` : data[3]), Number(data[2]) - 1, Number(data[1]), Number(data[4] || 0), Number(data[5] || 0));
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return Date.parse(`${t}T00:00:00Z`);
  if (numerica) {
    const m = t.replace(/−/g, '-').match(/-?\s*(?:R\$\s*)?-?\d[\d.]*(?:,\d+)?/);
    if (m) {
      const n = Number(m[0].replace(/[R$\s.]/g, '').replace(',', '.'));
      if (Number.isFinite(n)) return n;
    }
    return null;
  }
  return semAcento(t);
}

export function comparar(a, b, dir) {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1; // vazio sempre no fim
  const r = typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b));
  return r * dir;
}

// linhas: [{ nivel, valor }] em ordem → a mesma lista ordenada, respeitando a hierarquia.
export function ordenarHierarquia(linhas, dir) {
  const montar = (ls) => {
    const blocos = [];
    const topo = Math.min(...ls.map((l) => l.nivel));
    for (const l of ls) {
      if (l.nivel === topo || !blocos.length) blocos.push({ cabeca: l, filhos: [] });
      else blocos[blocos.length - 1].filhos.push(l);
    }
    blocos.sort((x, y) => comparar(x.cabeca.valor, y.cabeca.valor, dir));
    return blocos.flatMap((b) => [b.cabeca, ...(b.filhos.length ? montar(b.filhos) : [])]);
  };
  return linhas.length ? montar(linhas) : [];
}

function lerCelula(td, numerica) {
  if (!td) return null;
  if (td.dataset.v !== undefined) return td.dataset.v === '' ? null : valorDaCelula(td.dataset.v, numerica);
  const campo = td.querySelector('select, input:not([type=checkbox])');
  if (campo) return valorDaCelula(campo.tagName === 'SELECT' ? campo.selectedOptions[0]?.textContent : campo.value, numerica);
  return valorDaCelula(td.textContent, numerica);
}

function preparar(tabela) {
  tabela.dataset.ordPronta = '1';
  const ths = [...tabela.querySelectorAll(':scope > thead th')];
  const corpo = tabela.tBodies[0];
  if (!ths.length || !corpo || tabela.dataset.semOrdem !== undefined) return;
  const original = [...corpo.rows];
  const moveis = original.filter((r) => r.dataset.fixa === undefined);
  if (moveis.length < 2) return;
  const fixas = original.filter((r) => r.dataset.fixa !== undefined);
  const hierarquica = moveis.some((r) => r.dataset.nivel !== undefined);
  const id = tabela.dataset.tabela;
  let atual = id ? lembradas.get(id) || null : null;

  const aplicar = () => {
    let ordem = moveis;
    if (atual) {
      const num = ths[atual.col].classList.contains('num');
      const comValor = moveis.map((tr) => ({ tr, nivel: Number(tr.dataset.nivel ?? 0), valor: lerCelula(celula(tr, atual.col), num) }));
      ordem = (hierarquica ? ordenarHierarquia(comValor, atual.dir) : comValor.sort((a, b) => comparar(a.valor, b.valor, atual.dir))).map((x) => x.tr);
    }
    corpo.append(...ordem, ...fixas);
    ths.forEach((th, i) => {
      const on = atual?.col === i;
      th.classList.toggle('on', on);
      if (!th.classList.contains('ord')) return;
      th.setAttribute('aria-sort', on ? (atual.dir > 0 ? 'ascending' : 'descending') : 'none');
      th.dataset.seta = on ? (atual.dir > 0 ? '▲' : '▼') : '';
    });
  };

  ths.forEach((th, i) => {
    if (!th.textContent.trim() || th.querySelector('input, button')) return;
    th.classList.add('ord');
    th.tabIndex = 0;
    th.title = th.title || 'Clique para ordenar';
    const primeiro = th.classList.contains('num') ? -1 : 1; // valores: maior primeiro; texto e data: do começo
    const clicar = () => {
      if (atual?.col !== i) atual = { col: i, dir: primeiro };
      else if (atual.dir === primeiro) atual = { col: i, dir: -primeiro };
      else atual = null;
      if (id) { if (atual) lembradas.set(id, atual); else lembradas.delete(id); }
      aplicar();
    };
    th.addEventListener('click', clicar);
    th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clicar(); } });
  });
  if (atual && ths[atual.col]) aplicar();
}

// Célula na coluna i, contando colspan (linhas de disciplina usam colspan).
function celula(tr, i) {
  let c = 0;
  for (const td of tr.cells) { if (i < c + td.colSpan) return c === i ? td : null; c += td.colSpan; }
  return null;
}

// Toda tabela que aparecer na página (telas e gavetas) ganha a ordenação.
export function ligarOrdenacao(raiz = document.body) {
  const varrer = () => raiz.querySelectorAll('table:not([data-ord-pronta])').forEach(preparar);
  new MutationObserver(varrer).observe(raiz, { childList: true, subtree: true });
  varrer();
}
