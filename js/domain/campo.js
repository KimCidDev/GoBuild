// A obra no celular (fevereiro). Pietro, 19/12: "a obra deve saber quanto está sendo gasto, quanto tem
// pra gastar em tal item". Mostra gasto e saldo por item: nunca custo, preço de venda, BDI ou redução.
import { posicoes, folhasDaMeta, ehDescendente, itemPorCodigo, FORMAS_PAGAMENTO } from './obra.js';
import { brl, lerValorDigitado } from './dinheiro.js';
import { semAcento } from './texto.js';

const COR = (p) => (p.saldo < 0 ? 'passou' : p.status === 'perto' || p.saldo === 0 ? 'acabando' : 'livre');
export const ROTULO_CAMPO = { passou: 'Passou do limite', acabando: 'Acabando', livre: 'Pode comprar' };

export function visaoDaObra(obra) {
  const ps = posicoes(obra);
  const fs = folhasDaMeta(obra).filter((f) => ps.get(f.codigo).meta > 0);
  return {
    id: obra.id, nome: obra.nome,
    etapas: obra.itens.filter((i) => i.nivel === 1).map((d) => ({
      codigo: d.codigo, descricao: d.descricao,
      itens: fs.filter((f) => f.codigo === d.codigo || ehDescendente(f.codigo, d.codigo)).map((f) => {
        const p = ps.get(f.codigo);
        return { codigo: f.codigo, descricao: f.descricao, gasto: p.consumido, saldo: p.saldo, cor: COR(p) };
      }),
    })).filter((d) => d.itens.length),
  };
}

// Aviso de compra padronizado: a obra manda no WhatsApp como hoje, e a Ana cola no sistema sem redigitar.
export function textoDaCompra(obra, { codigo, valor, fornecedor, formaPagamento = '', temNota = false }) {
  const item = itemPorCodigo(obra, codigo);
  if (!item?.folha) throw new Error('Escolha para que foi a compra.');
  if (!Number.isInteger(valor) || valor <= 0) throw new Error('Informe o valor.');
  if (!String(fornecedor ?? '').trim()) throw new Error('Informe onde comprou.');
  return ['*COMPRA*', `Obra: ${obra.nome}`, `Para: ${item.codigo} ${item.descricao}`, `Valor: ${brl(valor).replace(/\u00a0/g, ' ')}`, `Onde: ${String(fornecedor).trim()}`,
    `Pagou com: ${FORMAS_PAGAMENTO[formaPagamento] || 'não informado'}`, `Nota: ${temNota ? 'sim, foto em seguida' : 'não'}`].join('\n');
}
export function lerTextoDaCompra(texto, obra) {
  const campo = (r) => (String(texto).match(new RegExp(`^\\W*${r}:\\s*(.+)$`, 'im')) || [])[1]?.trim() || '';
  if (!/\bCOMPRA\b/i.test(texto) || !campo('Valor')) return null;
  const valor = lerValorDigitado(campo('Valor').replace(/^R\$\s*/, ''));
  const codigo = (campo('Para').match(/^([\d.]+)\s/) || [])[1] || '';
  const forma = Object.entries(FORMAS_PAGAMENTO).find(([, r]) => semAcento(r) === semAcento(campo('Pagou com')));
  return {
    mesmaObra: semAcento(campo('Obra')) === semAcento(obra.nome), valor: Number.isFinite(valor) && valor > 0 ? valor : null,
    codigo: itemPorCodigo(obra, codigo)?.folha ? codigo : '', fornecedor: campo('Onde'), formaPagamento: forma?.[0] || '', temNota: /^sim/i.test(campo('Nota')),
  };
}
