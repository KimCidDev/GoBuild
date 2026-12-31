import { test } from 'node:test';
import assert from 'node:assert/strict';
import { valorDaCelula, comparar, ordenarHierarquia } from '../js/ui/ordenar.js';

test('célula: dinheiro, porcentagem, data, vazio e código', () => {
  assert.equal(valorDaCelula('1.234.567,89', true), 1234567.89);
  assert.equal(valorDaCelula('−1.200,50', true), -1200.5);
  assert.equal(valorDaCelula('-R$ 1.200,50', true), -1200.5);
  assert.equal(valorDaCelula('111,1%', true), 111.1);
  assert.equal(valorDaCelula('—', true), null);
  assert.ok(valorDaCelula('31/12/2026', false) < valorDaCelula('01/01/2027', false));
  assert.ok(comparar(valorDaCelula('1.2', false), valorDaCelula('1.10', false), 1) < 0, 'código 1.2 vem antes de 1.10');
});

test('vazio fica no fim nas duas direções', () => {
  assert.ok(comparar(null, 5, 1) > 0);
  assert.ok(comparar(null, 5, -1) > 0);
});

test('disciplinas se ordenam entre si e os itens ficam dentro da sua', () => {
  const l = (nome, nivel, valor) => ({ nome, nivel, valor });
  const r = ordenarHierarquia([l('A', 1, 10), l('a1', 2, 3), l('a2', 2, 7), l('B', 1, 50), l('b1', 3, 20), l('b2', 3, 30)], -1);
  assert.deepEqual(r.map((x) => x.nome), ['B', 'b2', 'b1', 'A', 'a2', 'a1']);
});
