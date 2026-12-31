import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarObra, registrarCompra, posicoes, definirEscopo, pendentes, totaisDaObra } from '../js/domain/obra.js';
import { marcarDias } from '../js/domain/planejamento.js';
import { fixarLinhaBase, registrarAvanco, curvaS } from '../js/domain/curva-s.js';
import { compararOrcamento, aplicarOrcamento, nadaMudou } from '../js/domain/versao-orcamento.js';

const g = (codigo, descricao, nivel) => ({ codigo, descricao, nivel, folha: false });
const i = (codigo, descricao, custo, x = {}) => ({ codigo, descricao, nivel: codigo.split('.').length, folha: true, custo, venda: Math.round(custo * 1.5), quantidade: 1, ...x });
const antes = () => [g('1', 'DEMOLIÇÃO', 1), i('1.1', 'Retirada de piso', 100000), i('1.2', 'Caçamba', 30000), g('2', 'PINTURA', 1), i('2.1', 'Tinta acrílica', 50000), i('2.2', 'Mão de obra pintura', 80000)];
// entrou uma disciplina no meio (os códigos andaram), a tinta encareceu, a caçamba saiu, entrou "Selador"
const depois = () => [g('1', 'DEMOLIÇÃO', 1), i('1.1', 'Retirada de piso', 100000), g('2', 'GESSO', 1), i('2.1', 'Forro de gesso', 40000), g('3', 'PINTURA', 1), i('3.1', 'Tinta acrílica', 65000), i('3.2', 'Mão de obra pintura', 80000), i('3.3', 'Selador', 9000)];
const prop = (itens = depois(), x = {}) => ({ itens, lancamentos: [], escopo: {}, cronograma: [], origem: { arquivo: 'v2.xlsx' }, metaPct: 0.1, ...x });
const compra = (o, valor, aplicacoes, extra = {}) => registrarCompra(o, { fornecedor: `F${valor}`, valor, aplicacoes, ...extra }, 'Ana');
function obra() {
  let o = criarObra({ nome: 'Obra', itens: antes(), metaPct: 0.2, origem: { arquivo: 'v1.xlsx' }, verbasInternas: [], cadastro: { dataInicio: '2026-12-01' } });
  o = compra(o, 20000, [{ codigo: '2.1', valor: 20000 }]);
  o = compra(o, 5000, [{ codigo: '1.2', valor: 5000 }]);
  o = compra(o, 9000, [{ codigo: '1.2', valor: 4000 }, { codigo: '1.1', valor: 5000 }]);
  o = definirEscopo(o, '2.2', { status: 'contratado', fornecedor: 'Pintor' }, 'Marcelo');
  o = marcarDias(marcarDias(o, 'd-1', [1, 2], true, 'M'), 'd-2', [5, 6], true, 'M');
  return registrarAvanco(fixarLinhaBase(o, 'M'), { data: '2026-12-02', valores: { 2: 25 } }, 'Ana');
}

test('compara pela descrição mesmo quando os códigos andam', () => {
  const c = compararOrcamento(obra(), prop());
  assert.deepEqual(c.codigos.map((p) => [p.de.codigo, p.para.codigo]), [['2.1', '3.1'], ['2.2', '3.2']]);
  assert.deepEqual(c.novos.map((x) => x.descricao), ['Forro de gesso', 'Selador']);
  assert.deepEqual(c.removidos.map((r) => [r.item.codigo, r.compras, r.gasto]), [['1.2', 2, 9000]]);
  assert.deepEqual(c.valores.map((v) => [v.de.custo, v.para.custo, v.gasto]), [[50000, 65000, 20000]]);
  assert.deepEqual(c.custo, [260000, 294000]);
});

test('atualiza mantendo compras, escopo, cronograma, avanço e a % da meta', () => {
  const o = obra(), n = aplicarOrcamento(o, prop(), { destinos: { 1.2: '' } }, 'Marcelo');
  assert.equal(n.id, o.id); assert.equal(n.metaPct, 0.2); assert.equal(n.lancamentos.length, 3);
  assert.equal(posicoes(n).get('3.1').realizado, 20000); assert.equal(posicoes(n).get('3.1').meta, 52000);
  assert.equal(pendentes(n).length, 2, 'as compras da caçamba voltam para a fila inteiras'); assert.match(pendentes(n)[1].observacao, /antes em 1\.2, 1\.1/);
  assert.equal(n.escopo['3.2'].fornecedor, 'Pintor'); assert.equal(n.escopo['2.2'], undefined);
  assert.deepEqual(n.planejamento.tarefas.map((t) => [t.disciplina, t.dias.length]), [['1', 2], ['3', 2], ['2', 0]]);
  assert.equal(n.avancos[0].disciplina, '3'); assert.equal(n.linhaBase.linhas[1].codigo, '3'); assert.equal(n.linhaBase.orcamentoMudou, true);
  assert.deepEqual(n.versoesOrcamento.map((v) => v.arquivo), ['v1.xlsx']); assert.equal(n.origem.arquivo, 'v2.xlsx');
  assert.ok(curvaS(n, '2026-12-05').hoje.executado > 0);
  const t = (x) => totaisDaObra(x).realizado + totaisDaObra(x).pendente; assert.equal(t(n), t(o), 'nenhum centavo some');
});

test('item que saiu com compra: exige destino, e junta quando os dois vão para o mesmo item', () => {
  assert.throws(() => aplicarOrcamento(obra(), prop(), {}, 'M'), /Escolha para onde vão as compras de "Caçamba"/);
  assert.throws(() => aplicarOrcamento(obra(), prop(), { destinos: { 1.2: '9.9' } }, 'M'), /não existe/);
  const n = aplicarOrcamento(obra(), prop(), { destinos: { 1.2: '1.1' } }, 'M');
  assert.deepEqual(n.lancamentos[2].aplicacoes, [{ codigo: '1.1', valor: 9000 }]); assert.equal(pendentes(n).length, 0);
});

test('mesmo código com outra coisa escrita não herda as compras; nome só corrigido herda', () => {
  const troca = antes().map((x) => (x.codigo === '1.2' ? { ...x, descricao: 'Andaime tubular' } : x.codigo === '2.1' ? { ...x, descricao: 'Tinta acrílica premium' } : x));
  const c = compararOrcamento(obra(), prop(troca));
  assert.deepEqual(c.nomes.map((p) => p.para.descricao), ['Tinta acrílica premium']);
  assert.equal(c.removidos[0].item.descricao, 'Caçamba'); assert.equal(c.removidos[0].sugerido, '1.2');
});

test('planilha igual não muda nada', () => { const o = obra(); assert.ok(nadaMudou(compararOrcamento(o, prop(antes())))); });

test('notas novas da planilha: só as que faltam, avisando a que já foi lançada no sistema', () => {
  const nota = (linha, fornecedor, valor, documento = '') => ({ id: `notas-${linha}`, tipo: 'realizado', origem: 'planilha-notas', linhaPlanilha: linha, fornecedor, documento, valor, observacao: '', aplicacoes: [{ codigo: '1.1', valor }], sugestoes: [] });
  let o = criarObra({ nome: 'O', itens: antes(), lancamentos: [nota(5, 'A', 100), nota(6, 'B', 200), nota(7, 'B', 200)] });
  o = compra(o, 300, [], { fornecedor: 'Tintas Sul', documento: 'NF 77' });
  // linha nova no começo empurra as outras; uma nota corrigida; uma repetida do sistema
  const p = prop(antes(), { lancamentos: [nota(5, 'NOVA', 50), nota(6, 'A', 100), nota(7, 'B', 200), nota(8, 'B', 200), nota(9, 'TINTAS SUL LTDA', 300, '77')] });
  const c = compararOrcamento(o, p);
  assert.deepEqual(c.notas.novas.map((n) => [n.nota.fornecedor, !!n.repetida]), [['NOVA', false], ['TINTAS SUL LTDA', true]]); assert.equal(c.notas.sumiram.length, 0);
  const n = aplicarOrcamento(o, p, { notas: ['notas-5'] }, 'Ana');
  assert.deepEqual(n.lancamentos.map((l) => l.valor), [100, 200, 200, 300, 50]); assert.equal(new Set(n.lancamentos.map((l) => l.id)).size, 5);
});
