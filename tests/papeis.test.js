import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarObra, definirEscopo, definirCadastro, apropriar, posicoes, itemPorCodigo } from '../js/domain/obra.js';
import { tarefasDeHoje, faltaContratar, contasAte, vePrecoDeVenda, PAPEIS } from '../js/domain/hoje.js';
import { receberNotas, lerNota, definirResposta, respostasProntas, arquivoDeRespostas, listaDoContador, mesesDasNotas, diasParaResponder, podeResponder, vinculosPorChave } from '../js/domain/notas.js';
import { nfe, nfse, chaveNFe, GO } from './apoio/xml-exemplo.js';

const item = (codigo, descricao, custo, mais = {}) => ({ codigo, descricao, nivel: codigo.split('.').length, folha: true, custo, custoMat: custo, custoMO: 0, venda: custo * 1.55, ...mais });
const obra = () => criarObra({ nome: 'Teste', metaPct: 0.2, itens: [
  { codigo: '1', descricao: 'ELÉTRICA', nivel: 1, folha: false }, item('1.1', 'Cabos', 800000), item('1.2', 'Quadros', 100000), item('1.3', 'Fita', 60000),
], lancamentos: [] });
const HOJE = new Date(2027, 0, 5, 10);

test('falta contratar: só A e B sem contrato nem compra, do prazo mais próximo ao mais distante', () => {
  let o = obra();
  assert.deepEqual(faltaContratar(o).map((l) => l.item.codigo), ['1.1', '1.2']); // sem data: o mais caro primeiro; C fica fora
  o = definirEscopo(o, '1.2', { entrada: '2027-01-10' }, 'M');
  assert.deepEqual(faltaContratar(o).map((l) => l.item.codigo), ['1.2', '1.1']);
  o = definirEscopo(o, '1.2', { status: 'contratado', fornecedor: 'X' }, 'M');
  assert.deepEqual(faltaContratar(o).map((l) => l.item.codigo), ['1.1']);
});

test('para hoje: cada papel recebe só o que é seu', () => {
  let o = obra();
  o = { ...o, alteradaEm: '2027-01-05T12:00:00Z', lancamentos: [
    { id: 'a', fornecedor: 'F1', valor: 700000, tipo: 'realizado', aplicacoes: [{ codigo: '1.1', valor: 700000 }], statusDocumento: 'nf', formaPagamento: 'pix', vencimento: '2027-01-04' },
    { id: 'b', fornecedor: 'F2', valor: 1000, tipo: 'realizado', aplicacoes: [], statusDocumento: 'provisorio' },
    { id: 'c', fornecedor: 'F3', valor: 1000, tipo: 'realizado', aplicacoes: [{ codigo: '1.3', valor: 61000 }], statusDocumento: 'nf', vencimento: '2027-01-08' },
  ] };
  assert.equal(posicoes(o).get('1.1').status, 'acima-meta'); // 700 mil para meta de 640 mil e custo de 800 mil
  const de = (p, x) => tarefasDeHoje(o, p, x, HOJE).map((t) => t.texto).join(' | ');
  assert.match(de('suprimentos'), /1 compra sem item/); assert.match(de('suprimentos'), /Mandar o saldo/); assert.match(de('suprimentos'), /primeira cópia/);
  assert.doesNotMatch(de('suprimentos', { copiaEm: '2027-01-05T13:00:00Z' }), /cópia/);
  assert.match(de('financeiro', { notas: 2, fila: { 'a-solicitar': 1 } }), /2 notas fiscais.*1 conta vencida.*1 conta vence .*1 boleto para pedir/);
  assert.match(de('engenharia'), /início da obra.*1 compra aguarda/);
  assert.match(de('diretoria'), /1 item em prejuízo.*1 item com meta estourada/);
  assert.doesNotMatch(de('financeiro'), /sem item|prejuízo/);
  assert.deepEqual(contasAte(o, '2027-01-31').map((c) => c.l.id), ['a', 'c']);
});

test('acesso limitado não vê preço de venda nem BDI', () => {
  assert.equal(vePrecoDeVenda('suprimentos'), false);
  for (const p of Object.keys(PAPEIS).filter((x) => x !== 'suprimentos')) assert.equal(vePrecoDeVenda(p), true);
});

const caixaDe = (...xmls) => receberNotas([], xmls.map(lerNota)).caixa;
test('resposta final: só NF-e, com motivo quando a compra não aconteceu, e nada depois de registrada', () => {
  let c = caixaDe(nfe({ numero: 10, valor: 100 }), nfe({ numero: 11, valor: 200 }), nfse({ numero: 5 }));
  const k = (n) => c.find((x) => x.numero === String(n)).chave;
  assert.throws(() => definirResposta(c, k(10), { tipo: '210200' }, ''), /quem/);
  assert.throws(() => definirResposta(c, k(10), { tipo: '210240', justificativa: 'curto' }, 'M'), /15 letras/);
  c = definirResposta(c, [k(10)], { tipo: '210200' }, 'M');
  c = definirResposta(c, k(11), { tipo: '210240', justificativa: 'Mercadoria não entregue; devolvida' }, 'M');
  c = definirResposta(c, k(5), { tipo: '210200' }, 'M'); // serviço não tem essa resposta
  assert.equal(respostasProntas(c).length, 2);
  const linhas = arquivoDeRespostas(c).trim().split('\r\n');
  assert.equal(linhas[0], 'chave;evento;justificativa');
  assert.equal(linhas.find((l) => l.startsWith(k(11))), `${k(11)};210240;Mercadoria nao entregue devolvida`); // sem acento nem ";"
  const comprovante = `<procEventoNFe xmlns="http://www.portalfiscal.inf.br/nfe"><retEvento><infEvento><cStat>135</cStat><chNFe>${k(10)}</chNFe><tpEvento>210200</tpEvento><dhRegEvento>2027-01-06T10:00:00-03:00</dhRegEvento></infEvento></retEvento></procEventoNFe>`;
  c = receberNotas(c, [lerNota(comprovante)]).caixa;
  const n = c.find((x) => x.numero === '10');
  assert.equal(n.resposta.registradaEm, '2027-01-06'); assert.equal(podeResponder(n, 'conciliada'), false);
  assert.equal(definirResposta(c, k(10), { tipo: '210220' }, 'M').find((x) => x.numero === '10').resposta.tipo, '210200');
  assert.equal(respostasProntas(c).length, 1);
});

test('prazo de 90 dias contado da emissão', () => {
  assert.equal(diasParaResponder({ modelo: 'nfe', emissao: '2026-10-10' }, '2027-01-05'), 3);
  assert.equal(diasParaResponder({ modelo: 'nfe', emissao: '2026-10-01' }, '2027-01-05'), -6);
  assert.equal(diasParaResponder({ modelo: 'nfse', emissao: '2026-12-01' }, '2027-01-05'), null);
});

test('lista do contador: todas as notas do mês, chave em blocos e situação', () => {
  const c = caixaDe(nfe({ numero: 10, valor: 1234.5 }), nfse({ numero: 5 }));
  const mes = mesesDasNotas(c)[0];
  const l = listaDoContador(c, vinculosPorChave([]), mes, GO);
  assert.equal(l.length, 1 + c.filter((n) => n.emissao.startsWith(mes)).length);
  const nota = l.find((x) => x[1] === 'NF-e');
  assert.match(nota[4], /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/); assert.match(nota[6], /^\d+,\d{2}$/);
  assert.match(nota[12], /^(\w{4} ){10}\w{4}$/); assert.equal(nota[12].replaceAll(' ', ''), chaveNFe(10)); assert.equal(nota[7], 'Para conferir');
});
