import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diaLocal } from '../js/domain/comum.js';
import { criarObra, registrarCompra } from '../js/domain/obra.js';
import { darBaixa } from '../js/domain/financeiro.js';
import { diasParaResponder } from '../js/domain/notas.js';

// 22h30 de 4 de janeiro em Joinville já é dia 5 em UTC. O sistema tem que trabalhar com o dia 4.
test('à noite, "hoje" continua sendo o dia de quem usa', (t) => {
  const fuso = process.env.TZ;
  process.env.TZ = 'America/Sao_Paulo';
  t.after(() => { if (fuso === undefined) delete process.env.TZ; else process.env.TZ = fuso; });
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-05T01:30:00Z') });

  assert.equal(diaLocal(), '2027-01-04');
  const itens = [{ codigo: '1', descricao: 'PINTURA', nivel: 1 }, { codigo: '1.1', descricao: 'Tinta', nivel: 2, custo: 1000 }];
  const obra = registrarCompra(criarObra({ nome: 'X', itens }), { fornecedor: 'F', valor: 100 }, 'Ana');
  const compra = obra.lancamentos.at(-1);
  assert.equal(compra.data, '2027-01-04', 'compra sem data entra com o dia de hoje');
  assert.throws(() => darBaixa(obra, compra.id, { dataPagamento: '2027-01-05' }, 'Mariana'), /não pode ser futura/);
  assert.equal(diasParaResponder({ modelo: 'nfe', emissao: '2027-01-04' }), 90, 'o prazo da nota começa inteiro');
});
