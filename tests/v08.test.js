import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarObra, registrarCompra, definirCadastro, TIPO } from '../js/domain/obra.js';
import { curvaS, fixarLinhaBase, registrarAvanco, lerCurva } from '../js/domain/curva-s.js';
import { marcarDias } from '../js/domain/planejamento.js';
import { textoDoRecado, itensDoRecado } from '../js/domain/recado.js';
import { montarCopia, lerCopia, compararCopia, obraDeTreino, juntarLista } from '../js/domain/copia.js';

const itens = [
  { codigo: '1', descricao: 'DEMOLIÇÃO', folha: false, nivel: 1 }, { codigo: '1.1', descricao: 'Retirada', folha: true, nivel: 2, custo: 100000, venda: 150000 },
  { codigo: '2', descricao: 'PINTURA', folha: false, nivel: 1 }, { codigo: '2.1', descricao: 'Tinta', folha: true, nivel: 2, custo: 200001, venda: 300000 },
  { codigo: '3', descricao: 'LIMPEZA', folha: false, nivel: 1 }, { codigo: '3.1', descricao: 'Limpeza final', folha: true, nivel: 2, custo: 50000, venda: 70000 },
];
const nova = () => {
  const o = criarObra({ nome: 'Obra X', itens, metaPct: 0, verbasInternas: [], cronograma: [{ disciplina: '1', diaInicio: 1, diaFim: 2 }, { disciplina: '2', diaInicio: 3, diaFim: 5 }] });
  return definirCadastro(o, { ...o.cadastro, nome: 'Obra X', dataInicio: '2027-01-05' });
};
const comprar = (o, valor, data, codigo) => registrarCompra(o, { fornecedor: 'F', valor, data, aplicacoes: codigo ? [{ codigo, valor }] : [] }, 'Ana');

const perto = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test('curva S: previsto pesa cada disciplina pela meta e avisa o que não tem dias', () => {
  const c = curvaS(nova(), '2027-01-08');
  perto(c.pontos[2].previsto, 100000 / 350001);                      // demolição pronta no dia 2
  perto(c.pontos[c.pontos.length - 1].previsto, 300001 / 350001);    // limpeza sem dias não entra
  assert.deepEqual(c.semDias.map((d) => d.codigo), ['3']); perto(c.pesoSemDias, 50000 / 350001);
  assert.equal(c.pontos[2].data, '2027-01-06'); assert.equal(c.hoje.executado, null);
});

test('curva S: gasto pela data da compra, sem desenhar futuro nem inventar data', () => {
  let o = comprar(comprar(nova(), 30000, '2027-01-05', '1.1'), 50000, '2027-01-07', '2.1');
  o = comprar(o, 1000, '2026-12-30');
  o.lancamentos.push({ id: 'x', tipo: TIPO.REALIZADO, valor: 500, aplicacoes: [], fornecedor: 'F' });
  const c = curvaS(o, '2027-01-08');
  assert.equal(c.pontos[0].gastoValor, 1000); assert.equal(c.pontos[4].gastoValor, 81000); assert.equal(c.pontos[5].gasto, null);
  assert.deepEqual(c.semData, { n: 1, valor: 500 });
});

test('curva S: linha de base congelada não muda quando o cronograma muda', () => {
  const o = fixarLinhaBase(nova(), 'Marcelo');
  const antes = curvaS(o, '2027-01-08').pontos.map((p) => p.previsto);
  const mudou = marcarDias(o, 'd-2', [10, 11, 12], true, 'Marcelo');
  const c = curvaS(mudou, '2027-01-08');
  assert.deepEqual(c.pontos.slice(0, antes.length).map((p) => p.previsto), antes);
  assert.equal(c.mudouDepois, 12); assert.equal(c.fimPrevisto, 5);
  assert.equal(fixarLinhaBase(mudou, 'Marcelo').linhaBase.versao, 2);
});

test('curva S: executado informado por disciplina e leitura de prazo e custo', () => {
  let o = comprar(nova(), 200000, '2027-01-05', '2.1');
  o = registrarAvanco(o, { data: '2026-12-30', valores: { 1: 50 } }, 'Ana');
  o.avancos[0].data = '2027-01-06'; // dia 2: previsto 100% da demolição
  const c = curvaS(o, '2027-01-06');
  perto(c.hoje.executado, 0.5 * 100000 / 350001);
  const [prazo, custo] = lerCurva(c);
  assert.match(prazo.texto, /atrasada: 14 pontos/); assert.match(custo.texto, /Gasto 43 pontos à frente/);
  assert.throws(() => registrarAvanco(o, { data: '2999-01-01', valores: { 1: 50 } }, 'Ana'), /futuro/);
  assert.throws(() => registrarAvanco(o, { data: '2026-12-01', valores: { 1: 150 } }, 'Ana'), /0 a 100/);
});

test('recado para a obra: saldo, sem custo, venda nem BDI', () => {
  const o = comprar(comprar(nova(), 120000, '2027-01-05', '1.1'), 180000, '2027-01-05', '2.1');
  const t = textoDoRecado(o, 'alertas', new Date('2027-01-08T12:00:00'));
  assert.match(t, /PASSOU DO LIMITE[\s\S]*Retirada: gastou R\$ 1\.200,00, passou R\$ 200,00/);
  assert.match(t, /ACABANDO[\s\S]*Tinta: ainda pode gastar \*R\$ 200,01\*/);
  assert.doesNotMatch(t, /Limpeza final|BDI|venda|1\.500,00|3\.000,00/i);
  assert.match(textoDoRecado(o, 'todos'), /Limpeza final/);
  assert.deepEqual(itensDoRecado(o, '2').flatMap((g) => g.itens.map((x) => x.item.codigo)), ['2.1']);
});

test('cópia: vai e volta igual, e arquivo adulterado é recusado', () => {
  const o = comprar(nova(), 120000, '2027-01-05', '1.1');
  const c = lerCopia(JSON.stringify(montarCopia({ obras: [o] }, 'Ana')));
  assert.equal(c.obras[0].lancamentos[0].valor, 120000); assert.equal(c.feitaPor, 'Ana');
  assert.throws(() => lerCopia('{"formato":"outro"}'), /não é uma cópia/);
  assert.throws(() => lerCopia('PK...'), /não é uma cópia/);
  const ruim = (f) => { const x = structuredClone(montarCopia({ obras: [o] })); f(x.obras[0]); return JSON.stringify(x); };
  assert.throws(() => lerCopia(ruim((x) => { x.lancamentos[0].valor = '120000'; })), /valor inválido/);
  assert.throws(() => lerCopia(ruim((x) => { x.itens[1].codigo = '"><img>'; })), /código de item/);
  assert.throws(() => lerCopia(ruim((x) => { x.lancamentos[0].data = '<img src=x>'; })), /data inválida/);
  assert.throws(() => lerCopia(ruim((x) => { x.lancamentos[0].linhaPlanilha = '<b>'; })), /valor inválido/);
  assert.throws(() => lerCopia(ruim((x) => { x.lancamentos[0].aplicacoes[0].codigo = '9.9'; })), /não existe/);
});

test('cópia: diz se é mais nova ou mais antiga que a obra daqui', () => {
  const o = { ...nova(), alteradaEm: '2027-01-05T10:00:00Z' };
  const s = (x, y) => compararCopia({ obras: [x] }, y)[0].situacao;
  assert.equal(s(o, []), 'nova'); assert.equal(s(o, [o]), 'igual');
  assert.equal(s({ ...o, alteradaEm: '2027-01-06T10:00:00Z' }, [o]), 'mais-nova'); assert.equal(s({ ...o, alteradaEm: '2027-01-04T10:00:00Z' }, [o]), 'mais-antiga');
  assert.deepEqual(juntarLista([{ id: 1, a: 'aqui' }], [{ id: 1, a: 'veio' }, { id: 2 }]), [{ id: 1, a: 'aqui' }, { id: 2 }]);
});

test('obra de treino não mexe na original', () => {
  const o = comprar(nova(), 120000, '2027-01-05', '1.1');
  const t = obraDeTreino(o);
  assert.notEqual(t.id, o.id); assert.equal(t.nome, 'TREINO · Obra X'); assert.equal(t.lancamentos.length, 1);
  t.lancamentos[0].aplicacoes[0].valor = 1; assert.equal(o.lancamentos[0].aplicacoes[0].valor, 120000);
  assert.equal(obraDeTreino(t, { emBranco: true }).lancamentos.length, 0); assert.equal(obraDeTreino(t).nome, 'TREINO · Obra X');
});
