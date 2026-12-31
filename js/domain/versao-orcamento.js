// Planilha atualizada da MESMA obra (a planilha de orçamento é a base; o sistema nunca escreve nela).
// 1. compararOrcamento: o que mudou entre o orçamento que está na obra e a planilha nova.
// 2. aplicarOrcamento: troca o orçamento e mantém compras, escopo, cronograma, avanço e pagamentos.
// Nenhuma compra é apagada nem muda de valor. Se o item dela saiu do orçamento, ela vai para o item
// escolhido na conferência ou volta para a fila "Para apropriar".
import { folhas, posicoes, metaDoItem, sugerirVerbasInternas, marcarEmAndamento, TIPO } from './obra.js';
import { nomesParecidos } from './notas.js';
import { norm } from './texto.js';

const disc = (codigo) => String(codigo).split('.')[0];
const nomeDisc = (itens) => { const m = new Map(itens.filter((i) => i.nivel === 1).map((i) => [i.codigo, norm(i.descricao)])); return (i) => m.get(disc(i.codigo)) || ''; };
const palavras = (s) => new Set(norm(s).split(/[^a-z0-9]+/).filter((p) => p.length > 2));
function semelhanca(a, b) { const A = palavras(a), B = palavras(b); if (!A.size || !B.size) return 0; let n = 0; for (const p of A) if (B.has(p)) n += 1; return n / Math.min(A.size, B.size); }

// Liga cada item antigo ao mesmo item na planilha nova, mesmo que o código tenha mudado de lugar.
function parear(antes, depois) {
  const dA = nomeDisc(antes), dB = nomeDisc(depois);
  let A = folhas({ itens: antes }), B = folhas({ itens: depois });
  const pares = [];
  const ligar = (a, b, tipo) => { pares.push({ de: a, para: b, tipo }); A = A.filter((x) => x !== a); B = B.filter((x) => x !== b); };
  const porCodigo = new Map(B.map((b) => [b.codigo, b]));
  for (const a of [...A]) { const b = porCodigo.get(a.codigo); if (b && norm(b.descricao) === norm(a.descricao)) ligar(a, b, 'igual'); }
  // mesma descrição, código diferente: só quando não há dúvida (mesma quantidade de itens dos dois lados)
  for (const chave of [(x, d) => `${d(x)}|${norm(x.descricao)}|${x.natureza || ''}`, (x, d) => `${d(x)}|${norm(x.descricao)}`, (x) => norm(x.descricao)]) {
    const g = new Map();
    for (const a of A) { const k = chave(a, dA); if (!g.has(k)) g.set(k, [[], []]); g.get(k)[0].push(a); }
    for (const b of B) g.get(chave(b, dB))?.[1].push(b);
    for (const [k, [x, y]] of g) if (k.replace(/\|/g, '') && x.length === y.length) x.forEach((a, i) => ligar(a, y[i], 'codigo'));
  }
  for (const a of [...A]) { const b = B.find((x) => x.codigo === a.codigo && dA(a) === dB(x) && semelhanca(a.descricao, x.descricao) >= 0.5); if (b) ligar(a, b, 'nome'); }
  return { pares, removidos: A, novos: B };
}

// Notas da aba NOTAS que ainda não estão na obra. Quem lança só no sistema não usa isto.
function compararNotas(obra, proposta) {
  let velhas = obra.lancamentos.filter((l) => l.origem !== 'app'), novas = [...proposta.lancamentos];
  const doc = (l) => norm(l.documentoAnterior?.documento ?? l.documento);
  for (const igual of [(a, b) => norm(a.fornecedor) === norm(b.fornecedor) && a.valor === b.valor && doc(a) === doc(b), (a, b) => a.linhaPlanilha === b.linhaPlanilha && a.valor === b.valor, (a, b) => norm(a.fornecedor) === norm(b.fornecedor) && a.valor === b.valor]) {
    novas = novas.filter((n) => { const i = velhas.findIndex((v) => igual(v, n)); if (i < 0) return true; velhas.splice(i, 1); return false; });
  }
  const app = obra.lancamentos.filter((l) => l.origem === 'app');
  return {
    novas: novas.map((n) => ({ nota: n, repetida: app.find((l) => l.valor === n.valor && (nomesParecidos(l.fornecedor, n.fornecedor) || (/\d/.test(n.documento) && String(l.documento).replace(/\D/g, '') === n.documento.replace(/\D/g, '')))) || null })),
    sumiram: proposta.lancamentos.length ? velhas : [],
  };
}

export function compararOrcamento(obra, proposta) {
  const { pares, removidos, novos } = parear(obra.itens, proposta.itens);
  const ps = posicoes(obra);
  const uso = (codigo) => obra.lancamentos.filter((l) => l.aplicacoes.some((a) => a.codigo === codigo)).length;
  const soma = (itens, k) => folhas({ itens }).reduce((s, i) => s + (i[k] || 0), 0);
  return {
    pares, novos,
    removidos: removidos.map((item) => ({ item, compras: uso(item.codigo), gasto: ps.get(item.codigo)?.consumido || 0, sugerido: novos.find((n) => n.codigo === item.codigo)?.codigo || '' })),
    valores: pares.filter((p) => p.de.custo !== p.para.custo || p.de.quantidade !== p.para.quantidade).map((p) => ({ ...p, gasto: ps.get(p.de.codigo)?.consumido || 0 })),
    codigos: pares.filter((p) => p.de.codigo !== p.para.codigo), nomes: pares.filter((p) => p.tipo === 'nome'),
    custo: [soma(obra.itens, 'custo'), soma(proposta.itens, 'custo')], venda: [soma(obra.itens, 'venda'), soma(proposta.itens, 'venda')], n: [folhas(obra).length, folhas(proposta).length],
    notas: compararNotas(obra, proposta),
  };
}

export const nadaMudou = (c) => !c.novos.length && !c.removidos.length && !c.valores.length && !c.codigos.length && !c.nomes.length && !c.notas.novas.length && c.venda[0] === c.venda[1];

// destinos: { códigoAntigo: códigoNovo | '' }  ('' = volta para a fila). notas: ids da planilha nova para trazer.
export function aplicarOrcamento(obra, proposta, { destinos = {}, notas = [], metaPct = obra.metaPct } = {}, quem) {
  const q = String(quem ?? '').trim();
  if (!q) throw new Error('Informe quem está atualizando.');
  const c = compararOrcamento(obra, proposta);
  const validos = new Set(folhas(proposta).map((i) => i.codigo));
  const para = new Map(c.pares.map((p) => [p.de.codigo, p.para.codigo]));
  for (const r of c.removidos) {
    const d = destinos[r.item.codigo];
    if (r.compras && d === undefined) throw new Error(`Escolha para onde vão as compras de "${r.item.descricao}".`);
    if (d) { if (!validos.has(d)) throw new Error(`O item ${d} não existe na planilha nova.`); para.set(r.item.codigo, d); }
  }

  // disciplinas: pelo nome; se o nome mudou, por onde foi a maioria dos itens
  const votos = new Map();
  for (const p of c.pares) { const k = disc(p.de.codigo); if (!votos.has(k)) votos.set(k, new Map()); const v = votos.get(k), n = disc(p.para.codigo); v.set(n, (v.get(n) || 0) + 1); }
  const novasDisc = proposta.itens.filter((i) => i.nivel === 1);
  const discPara = new Map(obra.itens.filter((i) => i.nivel === 1).map((d) => {
    const igual = novasDisc.filter((n) => norm(n.descricao) === norm(d.descricao));
    const maior = [...(votos.get(d.codigo) || [])].sort((a, b) => b[1] - a[1])[0];
    return [d.codigo, igual.length === 1 ? igual[0].codigo : maior ? maior[0] : null];
  }));

  const ids = new Set(obra.lancamentos.map((l) => l.id));
  const lancamentos = obra.lancamentos.map((l) => {
    const sugestoes = (l.sugestoes || []).map((s) => para.get(s)).filter(Boolean);
    if (!l.aplicacoes.length) return { ...l, sugestoes };
    if (l.aplicacoes.some((a) => !para.get(a.codigo))) {
      return { ...l, aplicacoes: [], motivoPendencia: 'orcamento-mudou', sugestoes, observacao: [l.observacao, `antes em ${l.aplicacoes.map((a) => a.codigo).join(', ')}`].filter(Boolean).join(' · ') };
    }
    const m = new Map();
    for (const a of l.aplicacoes) m.set(para.get(a.codigo), (m.get(para.get(a.codigo)) || 0) + a.valor);
    return { ...l, aplicacoes: [...m].map(([codigo, valor]) => ({ codigo, valor })), sugestoes };
  });
  const trazidas = c.notas.novas.filter((n) => notas.includes(n.nota.id)).map(({ nota }) => {
    let id = nota.id; for (let k = 2; ids.has(id); k++) id = `${nota.id}-v${k}`;
    ids.add(id); return { ...nota, id };
  });

  let escopo = {};
  for (const [cod, e] of Object.entries(proposta.escopo || {})) if (validos.has(cod)) escopo[cod] = e;
  for (const [cod, e] of Object.entries(obra.escopo || {})) if (para.get(cod)) escopo[para.get(cod)] = e; // o que foi feito no sistema vale mais
  escopo = marcarEmAndamento(escopo, trazidas.filter((l) => l.tipo === TIPO.REALIZADO).flatMap((l) => l.aplicacoes.map((a) => a.codigo)), q);

  const novos = new Set(c.novos.map((i) => i.codigo));
  const jaTemDisc = new Set([...discPara.values()].filter(Boolean));
  const planejamento = obra.planejamento && {
    ...obra.planejamento,
    tarefas: [
      ...obra.planejamento.tarefas.map((t) => (t.disciplina ? { ...t, disciplina: discPara.get(t.disciplina) || null } : t)),
      ...novasDisc.filter((d) => !jaTemDisc.has(d.codigo)).map((d) => ({ id: `d-${d.codigo}-${Date.now().toString(36)}`, nome: d.descricao, disciplina: d.codigo, responsavel: 'go', dias: [] })),
    ],
  };
  const nova = {
    ...obra, metaPct, itens: proposta.itens, lancamentos: [...lancamentos, ...trazidas], escopo,
    verbasInternas: [...new Set([...(obra.verbasInternas || []).map((v) => para.get(v)).filter(Boolean), ...sugerirVerbasInternas(proposta.itens).filter((v) => novos.has(v))])],
    cronograma: proposta.cronograma?.length ? proposta.cronograma : (obra.cronograma || []).map((x) => ({ ...x, disciplina: discPara.get(x.disciplina) })).filter((x) => x.disciplina),
    ...(planejamento ? { planejamento } : {}),
    ...(obra.avancos ? { avancos: obra.avancos.map((a) => ({ ...a, disciplina: discPara.get(a.disciplina) })).filter((a) => a.disciplina) } : {}),
    ...(obra.linhaBase ? { linhaBase: { ...obra.linhaBase, orcamentoMudou: obra.linhaBase.orcamentoMudou || c.custo[0] !== c.custo[1], linhas: obra.linhaBase.linhas.map((l) => ({ ...l, codigo: discPara.get(l.codigo) || l.codigo })) } } : {}),
    origem: { ...proposta.origem },
    versoesOrcamento: [...(obra.versoesOrcamento || []), { arquivo: obra.origem?.arquivo || '', custo: c.custo[0], n: c.n[0], ate: new Date().toISOString(), trocadaPor: q }],
  };
  const total = (ls) => ls.reduce((s, l) => s + l.valor, 0);
  if (total(nova.lancamentos) !== total(obra.lancamentos) + total(trazidas)) throw new Error('A soma das compras não fechou. Nada foi alterado.');
  return nova;
}

export const metaTotal = (itens, pct) => folhas({ itens }).reduce((s, i) => s + metaDoItem(i.custo, pct), 0);
