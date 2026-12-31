import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarObra } from '../js/domain/obra.js';
import { visaoDaObra, textoDaCompra, lerTextoDaCompra } from '../js/domain/campo.js';
import { conferirOrcamento, semelhanca } from '../js/domain/cotacao.js';

const obra = criarObra({ nome: 'Loja Exemplo', metaPct: 0.2, itens: [
  { codigo: '9', descricao: 'ELÉTRICA', nivel: 1, folha: false },
  { codigo: '9.1', descricao: 'Cabos', nivel: 2, folha: true, custo: 1000000, custoMat: 1000000, custoMO: 0, venda: 1550000 },
  { codigo: '9.2', descricao: 'Quadros', nivel: 2, folha: true, custo: 500000, custoMat: 500000, custoMO: 0, venda: 775000 },
], lancamentos: [{ id: 'a', fornecedor: 'F', valor: 450000, tipo: 'realizado', aplicacoes: [{ codigo: '9.2', valor: 450000 }], statusDocumento: 'nf' }] });

test('obra no celular: gasto e saldo, sem custo, venda, BDI nem redução', () => {
  const v = visaoDaObra(obra);
  assert.deepEqual(v.etapas[0].itens, [{ codigo: '9.1', descricao: 'Cabos', gasto: 0, saldo: 800000, cor: 'livre' }, { codigo: '9.2', descricao: 'Quadros', gasto: 450000, saldo: -50000, cor: 'passou' }]);
  assert.doesNotMatch(JSON.stringify(v), /custo|venda|bdi|metaPct|1000000|1550000/i);
});

test('aviso de compra: o que a obra manda volta igual quando a Ana cola', () => {
  const t = textoDaCompra(obra, { codigo: '9.1', valor: 123456, fornecedor: 'Loja do Zé', formaPagamento: 'pix', temNota: true });
  assert.deepEqual(lerTextoDaCompra(t, obra), { mesmaObra: true, valor: 123456, codigo: '9.1', fornecedor: 'Loja do Zé', formaPagamento: 'pix', temNota: true });
  assert.equal(lerTextoDaCompra('bom dia, comprei tinta', obra), null);
  assert.throws(() => textoDaCompra(obra, { codigo: '9', valor: 100, fornecedor: 'x' }), /para que/);
});

test('orçamento do vendedor: acha quantidade trocada, item que faltou e item a mais', () => {
  const pedido = [
    { descricao: 'Cabo flexível 2,5mm² azul', quantidade: 300, unidade: 'm' }, { descricao: 'Disjuntor bipolar 40A', quantidade: 4, unidade: 'un' },
    { descricao: 'Eletroduto corrugado 25mm', quantidade: 100, unidade: 'm' }, { descricao: 'Tomada 10A branca', quantidade: 20, unidade: 'un' }];
  const orc = [
    { descricao: 'CABO FLEX. 2.5MM AZUL', quantidade: 300, unidade: 'MT', unitario: 250, total: 75000 }, { descricao: 'DISJUNTOR BIPOLAR 40 A', quantidade: 2, unidade: 'PC', unitario: 4500, total: 9000 },
    { descricao: 'ELETRODUTO CORRUGADO 25MM', quantidade: 2, unidade: 'RL', unitario: 9000, total: 18000 }, { descricao: 'FITA ISOLANTE 20M', quantidade: 5, unidade: 'UN', unitario: 800, total: 4100 }];
  const r = conferirOrcamento(pedido, orc);
  assert.deepEqual(r.linhas.map((l) => l.situacao), ['igual', 'quantidade', 'unidade', 'faltou', 'a-mais']);
  assert.equal(r.linhas[1].diferenca, -2); assert.equal(r.tudoCerto, false);
});
test('orçamento do vendedor: medida diferente não é o mesmo produto', () => {
  assert.equal(semelhanca('Cabo flexível 2,5mm azul', 'Cabo flexível 4mm azul'), 0);
  assert.ok(semelhanca('Cabo flexível 2,5mm² azul', 'CABO FLEX. 2.5MM AZUL') >= 0.8);
  assert.ok(semelhanca('Cabo flexível 2,5mm', 'Cabo flexível') < 0.8);
  const r = conferirOrcamento([{ descricao: 'Tinta acrílica 18L', quantidade: 2, unidade: 'lata' }], [{ descricao: 'Tinta acrílica 18L', quantidade: 2, unidade: 'lata', unitario: 10000, total: 30000 }]);
  assert.equal(r.linhas[0].avisos.length, 1); assert.equal(r.tudoCerto, false);
});
