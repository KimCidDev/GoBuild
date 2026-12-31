// Recado de saldo para a obra (Pietro, 19/12: "esse item já estourou, olha o saldo aqui").
// Texto pronto para a Ana mandar no WhatsApp. A obra vê só quanto foi gasto e quanto ainda pode
// gastar em cada item: nada de custo cheio, BDI, venda ou margem.
import { posicoes, folhasDaMeta, ehDescendente } from './obra.js';
import { brl } from './dinheiro.js';

export const GRUPOS_RECADO = [
  ['passou', '🔴 *PASSOU DO LIMITE*: não comprar sem falar com o escritório', (p) => p.saldo < 0],
  ['perto', '🟡 *ACABANDO*', (p) => p.saldo >= 0 && p.status === 'perto'],
  ['livre', '🟢 *PODE COMPRAR*', (p) => p.saldo > 0 && p.status === 'ok'],
];

// filtro: 'alertas' (passou + acabando) | 'todos' | código da disciplina
export function itensDoRecado(obra, filtro = 'alertas') {
  const ps = posicoes(obra);
  const fs = folhasDaMeta(obra).filter((f) => ps.get(f.codigo).meta > 0
    && (['alertas', 'todos'].includes(filtro) || f.codigo === filtro || ehDescendente(f.codigo, filtro)));
  return GRUPOS_RECADO.filter(([id]) => filtro !== 'alertas' || id !== 'livre')
    .map(([id, titulo, cabe]) => ({ id, titulo, itens: fs.filter((f) => cabe(ps.get(f.codigo))).map((f) => ({ item: f, p: ps.get(f.codigo) })) }))
    .filter((g) => g.itens.length);
}

export function textoDoRecado(obra, filtro = 'alertas', hoje = new Date()) {
  const disc = !['alertas', 'todos'].includes(filtro) ? obra.itens.find((i) => i.codigo === filtro) : null;
  const linhas = [`*${obra.nome}*`, `Saldo para compras em ${hoje.toLocaleDateString('pt-BR')}${disc ? ` · ${disc.descricao}` : ''}`];
  const grupos = itensDoRecado(obra, filtro);
  for (const g of grupos) {
    linhas.push('', g.titulo);
    for (const { item, p } of g.itens) {
      linhas.push(g.id === 'passou'
        ? `• ${item.descricao}: gastou ${brl(p.consumido)}, passou ${brl(-p.saldo)}`
        : `• ${item.descricao}: ainda pode gastar *${brl(p.saldo)}*`);
    }
  }
  if (!grupos.length) linhas.push('', filtro === 'alertas' ? 'Nenhum item passou do limite nem está acabando. ✅' : 'Nenhum item para mostrar.');
  linhas.push('', 'Vai comprar algo que não está na lista ou passa do saldo? Fala com o escritório antes.');
  return linhas.join('\n').replace(/\u00a0/g, ' ');
}
