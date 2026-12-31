// Conferência do orçamento do vendedor (Pietro, 19/12): "quem garante que o que tu pediu é o que está no
// orçamento? Alguém tem que bater item a item, conferir se as quantidades estão corretas".
// Compara a lista pedida com a lista devolvida. Só aponta: quem decide é uma pessoa.
import { semAcento } from './texto.js';

export const SITUACAO_COTACAO = {
  igual: 'Confere', quantidade: 'Quantidade diferente', unidade: 'Unidade diferente', conferir: 'Parecido: confira', faltou: 'Não veio no orçamento', 'a-mais': 'Veio a mais',
};
const VAZIAS = new Set(['de', 'da', 'do', 'para', 'com', 'em', 'e', 'a', 'o', 'p', 'c', 'tipo', 'cor']);
const UNIDADES = { un: 'un', und: 'un', unid: 'un', unidade: 'un', pc: 'un', pca: 'un', peca: 'un', m: 'm', mt: 'm', mts: 'm', metro: 'm', metros: 'm', m2: 'm2', m3: 'm3', kg: 'kg', kgs: 'kg', l: 'l', lt: 'l', litro: 'l', cx: 'cx', caixa: 'cx', rl: 'rl', rolo: 'rl', sc: 'sc', saco: 'sc', br: 'br', barra: 'br', gl: 'gl', galao: 'gl', lata: 'lata' };
const unidade = (u) => { const k = semAcento(u || '').replace('²', '2').replace('³', '3').replace(/[^a-z0-9]/g, ''); return UNIDADES[k] || k; };
// "2,5 mm²" e "2.5mm" viram a mesma medida; medida diferente nunca é o mesmo produto.
const limpar = (s) => semAcento(s).replace(/(\d),(\d)/g, '$1.$2').replace(/(\d)\s*(mm2|mm²|mm|cm|m2|m²|kg|l|v|w|a|pol|")(?![a-z])/g, '$1$2').replace(/mm²|mm2/g, 'mm').replace(/["]/g, 'pol');
const medidas = (s) => new Set((limpar(s).match(/\d+(?:[./x]\d+)*[a-z]*/g) || []));
const palavras = (s) => limpar(s).replace(/\d+(?:[./x]\d+)*[a-z]*/g, ' ').split(/[^a-z]+/).filter((p) => p.length > 1 && !VAZIAS.has(p));
const mesmaPalavra = (a, b) => a === b || (a.length >= 4 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a)));

export function semelhanca(a, b) {
  const ma = medidas(a), mb = medidas(b);
  if (ma.size && mb.size && ![...ma].every((x) => mb.has(x)) && ![...mb].every((x) => ma.has(x))) return 0;
  const pa = palavras(a), pb = palavras(b);
  if (!pa.length || !pb.length) return 0;
  const iguais = pa.filter((x) => pb.some((y) => mesmaPalavra(x, y))).length;
  const nota = (2 * iguais) / (pa.length + pb.length);
  return ma.size !== mb.size ? nota * 0.75 : nota; // um lado não disse a medida: no máximo "parecido"
}

// pedido: [{ descricao, quantidade, unidade }]   orcamento: o mesmo + { unitario, total } em centavos
export function conferirOrcamento(pedido, orcamento) {
  const pares = [];
  pedido.forEach((p, i) => orcamento.forEach((o, j) => { const s = semelhanca(p.descricao, o.descricao); if (s >= 0.5) pares.push({ i, j, s }); }));
  pares.sort((a, b) => b.s - a.s);
  const usadoP = new Map(), usadoO = new Set();
  for (const x of pares) if (!usadoP.has(x.i) && !usadoO.has(x.j)) { usadoP.set(x.i, x); usadoO.add(x.j); }
  const linhas = pedido.map((p, i) => {
    const x = usadoP.get(i);
    if (!x) return { situacao: 'faltou', pedido: p, orcado: null };
    const o = orcamento[x.j], avisos = [];
    if (Number.isFinite(o.unitario) && Number.isFinite(o.total) && Math.abs(Math.round(o.unitario * o.quantidade) - o.total) > 1) avisos.push('quantidade × preço não dá o total da linha');
    const situacao = x.s < 0.8 ? 'conferir' : unidade(p.unidade) && unidade(o.unidade) && unidade(p.unidade) !== unidade(o.unidade) ? 'unidade' : p.quantidade !== o.quantidade ? 'quantidade' : 'igual';
    return { situacao, pedido: p, orcado: o, diferenca: o.quantidade - p.quantidade, avisos };
  });
  orcamento.forEach((o, j) => { if (!usadoO.has(j)) linhas.push({ situacao: 'a-mais', pedido: null, orcado: o, avisos: [] }); });
  return { linhas, tudoCerto: linhas.every((l) => l.situacao === 'igual' && !l.avisos.length) };
}
