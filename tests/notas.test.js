import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarObra, TIPO, STATUS_DOC, posicoes } from '../js/domain/obra.js';
import { lerXML } from '../js/domain/xml.js';
import { lerNota, receberNotas, acharCandidatos as achar, indexarCompras, vincularNota, desvincularNota, compraDaNota, situacaoDaNota, vinculosPorChave, nomesParecidos, ignorarNota } from '../js/domain/notas.js';
import { nfe, resNFe, cancelamento, nfse, nfseAbrasf, chaveNFe, FORNECEDOR, GO } from './apoio/xml-exemplo.js';

const acharCandidatos = (nota, obras, forn) => achar(nota, indexarCompras(obras, forn));
const itens = [
  { codigo: '14', descricao: 'PINTURA', folha: false, nivel: 1 },
  { codigo: '14.1', descricao: 'Tinta', folha: true, nivel: 2, custo: 500000, venda: 700000 },
];
const compra = (id, valor, extra = {}) => ({ id, tipo: TIPO.REALIZADO, fornecedor: 'TINTAS EXEMPLO', documento: '', statusDocumento: STATUS_DOC.PROVISORIO, valor, aplicacoes: [{ codigo: '14.1', valor }], ...extra });
const obraCom = (...ls) => criarObra({ nome: 'Obra', itens, metaPct: 0.1, lancamentos: ls });

test('lê NF-e: número, emitente, valor em centavos, itens e parcelas', () => {
  const n = lerNota(nfe({ numero: 1234, valor: 123456, parcelas: [{ numero: '001', vencimento: '2027-01-15', valor: 61728 }, { numero: '002', vencimento: '2027-02-15', valor: 61728 }] }));
  assert.equal(n.chave, chaveNFe(1234)); assert.equal(n.chave.length, 44);
  assert.equal(n.numero, '1234'); assert.equal(n.valor, 123456); assert.equal(n.emissao, '2026-12-28');
  assert.equal(n.emitente.documento, FORNECEDOR); assert.equal(n.destinatario.documento, GO);
  assert.equal(n.itens[0].descricao, 'TINTA ACRILICA 18L & CIA');
  assert.deepEqual(n.parcelas.map((p) => p.vencimento), ['2027-01-15', '2027-02-15']);
});

test('lê resumo da SEFAZ, NFS-e nacional e NFS-e antiga (ABRASF)', () => {
  const r = lerNota(resNFe({ numero: 88, valor: 5000 }));
  assert.equal(r.completa, false); assert.equal(r.numero, '88'); assert.equal(r.chave, chaveNFe(88));
  const s = lerNota(nfse({}));
  assert.equal(s.modelo, 'nfse'); assert.equal(s.valor, 250000); assert.equal(s.valorLiquido, 237500); assert.match(s.itens[0].descricao, /forro de gesso/);
  const a = lerNota(nfseAbrasf({}));
  assert.equal(a.numero, '501'); assert.equal(a.emitente.documento, FORNECEDOR); assert.equal(a.itens[0].descricao, 'Pintura <interna>');
});

test('recusa XML quebrado, com DOCTYPE, sem protocolo e de outro tipo', () => {
  assert.throws(() => lerXML('<a><b></a>'));
  assert.throws(() => lerXML('<!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><a>&x;</a>'), /DOCTYPE/);
  assert.throws(() => lerNota(nfe({ protocolo: false })), /protocolo/);
  assert.throws(() => lerNota('<qualquer/>'), /não reconhecido/);
});

test('caixa: não repete, completa o resumo e marca cancelamento', () => {
  let { caixa, resumo } = receberNotas([], [lerNota(resNFe({}))]);
  assert.equal(resumo.novas, 1);
  ({ caixa, resumo } = receberNotas(caixa, [lerNota(nfe({}))]));
  assert.equal(caixa.length, 1); assert.equal(resumo.completadas, 1); assert.equal(caixa[0].itens.length, 1);
  ({ caixa, resumo } = receberNotas(caixa, [lerNota(nfe({})), lerNota(resNFe({}))]));
  assert.equal(resumo.repetidas, 2); assert.equal(caixa[0].completa, true, 'resumo não apaga a nota completa');
  ({ caixa, resumo } = receberNotas(caixa, [lerNota(cancelamento({}))]));
  assert.equal(caixa[0].cancelada, true); assert.equal(resumo.canceladas, 1);
  assert.throws(() => vincularNota(obraCom(compra('a', 100000)), caixa[0], ['a'], 'Mariana'), /cancelada/);
});

test('nomes informais da planilha', () => {
  assert.ok(nomesParecidos('TINTAS EXEMPLO COMERCIO LTDA', 'TINTAS EXEMPLO'));
  assert.ok(!nomesParecidos('MATERIAIS SILVA LTDA', 'COMERCIO DE MATERIAIS SOUZA LTDA'), 'palavra genérica não conta');
});

test('sugere a compra certa e nunca com valor de outro fornecedor na frente', () => {
  const nota = lerNota(nfe({ numero: 1234, valor: 100000 }));
  const obra = obraCom(compra('a', 100000, { documento: 'NF 1234' }), compra('b', 100000, { fornecedor: 'GESSO SUL' }), compra('c', 90000));
  const [m] = acharCandidatos(nota, [obra]);
  assert.equal(m.lancamentos[0].id, 'a'); assert.equal(m.certo, true);
  const semNumero = acharCandidatos(nota, [obraCom(compra('a', 100000), compra('c', 100000))]);
  assert.equal(semNumero[0].certo, false, 'dois candidatos iguais vão para conferência');
});

test('uma NF lançada em três linhas (parcelas 1-3, 2-3, 3-3) é somada', () => {
  const nota = lerNota(nfe({ numero: 549189, valor: 1995683, nome: 'SV COMERCIO DE MATERIAL ELETRICO LTDA', fantasia: 'SV ELETRICO', parcelas: [1, 2, 3].map((k) => ({ numero: `00${k}`, vencimento: `2027-0${k}-10`, valor: 665228 })) }));
  const l = (id, k, v) => compra(id, v, { fornecedor: `SV MAT ELÉTRICO ${k}-3`, documento: '549189', statusDocumento: STATUS_DOC.NF });
  const obra = obraCom(l('p1', 1, 665228), l('p2', 2, 665228), l('p3', 3, 665227));
  const [m] = acharCandidatos(nota, [obra]);
  assert.equal(m.lancamentos.length, 3); assert.equal(m.exato, true); assert.equal(m.certo, true);
  const o = vincularNota(obra, nota, m.lancamentos.map((x) => x.id), 'Mariana');
  assert.deepEqual(o.lancamentos.map((x) => x.vencimento), ['2027-01-10', '2027-02-10', '2027-03-10']);
  assert.equal(posicoes(o).get('14.1').realizado, posicoes(obra).get('14.1').realizado, 'conciliar não muda o gasto');
});

test('vincular, situação e desfazer', () => {
  const nota = lerNota(nfe({ parcelas: [{ numero: '1', vencimento: '2027-01-20', valor: 100000 }] }));
  const obra = obraCom(compra('a', 100000, { documento: 'orçamento' }));
  const v = vincularNota(obra, nota, ['a'], 'Mariana');
  const l = v.lancamentos[0];
  assert.equal(l.documento, 'NF 1234'); assert.equal(l.statusDocumento, STATUS_DOC.NF); assert.equal(l.vencimento, '2027-01-20'); assert.equal(l.cnpjEmitente, FORNECEDOR); assert.equal(l.nota.conciliadaPor, 'Mariana');
  assert.equal(situacaoDaNota(nota, vinculosPorChave([v])), 'conciliada');
  assert.equal(situacaoDaNota({ ...nota, cancelada: true }, vinculosPorChave([v])), 'cancelada-ligada');
  assert.equal(situacaoDaNota(nota, vinculosPorChave([obra]), FORNECEDOR), 'propria');
  assert.equal(situacaoDaNota(ignorarNota([nota], nota.chave, 'escritório', 'Mariana')[0], vinculosPorChave([obra])), 'ignorada');
  assert.equal(acharCandidatos(nota, [v]).length, 0, 'compra já ligada não aparece de novo');
  const d = desvincularNota(v, nota.chave, 'Mariana').lancamentos[0];
  assert.equal(d.documento, 'orçamento'); assert.equal(d.statusDocumento, STATUS_DOC.PROVISORIO); assert.equal(d.nota, undefined); assert.equal(d.vencimento, null);
  assert.throws(() => vincularNota(obra, nota, ['a'], ''), /quem/);
});

test('nota sem compra vira compra nova já ligada, para apropriar', () => {
  const nota = lerNota(nfe({}));
  const { obra, lancamentoId } = compraDaNota(obraCom(), nota, 'Ana');
  const l = obra.lancamentos.find((x) => x.id === lancamentoId);
  assert.equal(l.valor, 100000); assert.equal(l.nota.chave, nota.chave); assert.equal(l.aplicacoes.length, 0); assert.equal(l.data, '2026-12-28');
});
