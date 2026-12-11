// Sugestões de aplicação a partir do que a pessoa escreveu (código ou texto livre).
// Sugerir nunca é apropriar: quem decide é quem comprou (ou quem confere). Nunca em silêncio.

import { ehDescendente } from './obra.js';

const GENERICAS = new Set(['mat', 'material', 'materiais', 'mao', 'obra', 'para', 'com', 'dos', 'das', 'fornecimento',
  'instalacao', 'instalacoes', 'servico', 'servicos', 'ltda', 'eireli', 'comercio', 'distribuidora', 'conforme', 'projeto', 'diversos', 'comercial', 'central', 'construcao', 'construcoes']);
const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function sugerirAplicacoes(digitado, itens, limite = 8) {
  const fs = itens.filter((i) => i.folha);
  const porCodigo = new Map(itens.map((i) => [i.codigo, i]));
  const txt = String(digitado ?? '').trim();
  const out = [];
  const add = (item, motivo) => {
    if (item && item.folha && !out.some((o) => o.item.codigo === item.codigo)) out.push({ item, motivo });
  };
  if (!txt) return out;

  if (/^\d+(\.\d+)*$/.test(txt)) {
    // 1. Código de grupo → todos os itens dentro dele
    if (porCodigo.has(txt) && !porCodigo.get(txt).folha) {
      fs.filter((f) => ehDescendente(f.codigo, txt)).forEach((f) => add(f, `item dentro de ${txt}`));
      return out.slice(0, limite);
    }
    // 2. Faltou o ponto (ex.: 71 → 7.1)
    if (!txt.includes('.') && txt.length > 1) {
      for (let k = 1; k < txt.length; k++) add(porCodigo.get(`${txt.slice(0, k)}.${txt.slice(k)}`), 'faltou o ponto?');
    }
    // 3. Subindo na hierarquia (ex.: 4.1.2 → 4.1)
    const partes = txt.split('.');
    for (let k = partes.length - 1; k >= 1; k--) {
      const anc = partes.slice(0, k).join('.');
      const it = porCodigo.get(anc);
      if (it?.folha) add(it, `código mais próximo que existe`);
      else if (it) fs.filter((f) => ehDescendente(f.codigo, anc)).forEach((f) => add(f, `mesmo grupo (${anc})`));
      if (out.length) break;
    }
    return out.slice(0, limite);
  }

  // Texto livre: compara o radical das palavras ("eletrico" acha "elétricas"), ignorando termos genéricos.
  const radical = (p) => p.slice(0, Math.max(4, p.length - 2));
  const palavrasDe = (s) => semAcento(s).split(/[^a-z0-9]+/).filter((p) => p.length >= 3 && !GENERICAS.has(p));
  const radicais = [...new Set(palavrasDe(txt).filter((p) => p.length >= 4).map(radical))];
  const casa = (texto) => { const ws = palavrasDe(texto); return radicais.filter((r) => ws.some((w) => w.startsWith(r))).length; };
  const pontuados = fs.map((f) => {
    const grupo = itens.filter((g) => !g.folha && ehDescendente(f.codigo, g.codigo)).map((g) => g.descricao).join(' ');
    return { f, pts: casa(f.descricao) * 2 + casa(grupo) };
  }).filter((x) => x.pts > 0).sort((a, b) => b.pts - a.pts);
  pontuados.forEach((x) => add(x.f, 'descrição parecida'));
  return out.slice(0, limite);
}

// Histórico próprio: em quais itens este fornecedor já foi apropriado nesta obra (mais frequente primeiro).
export function chaveFornecedor(nome) {
  return semAcento(nome).replace(/\s*[-–(].*$/, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).join(' ');
}

export function sugerirPorHistorico(fornecedor, lancamentos, limite = 4) {
  const chave = chaveFornecedor(fornecedor);
  if (!chave) return [];
  const cont = new Map();
  for (const l of lancamentos) {
    if (!l.aplicacoes.length || chaveFornecedor(l.fornecedor) !== chave) continue;
    for (const a of l.aplicacoes) cont.set(a.codigo, (cont.get(a.codigo) || 0) + 1);
  }
  return [...cont.entries()].sort((a, b) => b[1] - a[1]).slice(0, limite).map(([codigo, n]) => ({ codigo, n }));
}
