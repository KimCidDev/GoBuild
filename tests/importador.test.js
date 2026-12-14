// Planilha sintética no layout da planilha padrão (colunas C..O, cabeçalho em duas linhas,
// bloco de totais abaixo). Valores = exemplo do Pietro (14.2.3) + itens inventados marcados como exemplo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importarPlanilhaPadrao } from '../js/import/planilha-padrao.js';
import { criarObra, posicoes } from '../js/domain/obra.js';
import { sugerirAplicacoes } from '../js/domain/sugestoes.js';

const linha = (cols) => { const r = Array(16).fill(null); for (const [c, v] of Object.entries(cols)) r['ABCDEFGHIJKLMNOP'.indexOf(c)] = v; return r; };

function pastaExemplo() {
  const orc = [
    linha({ M: 'Endereço da obra: Obra de exemplo' }),
    linha({}), linha({}), linha({}), linha({}),
    linha({ C: 'ORÇAMENTO DISCRIMINADO' }),
    linha({ H: 'Valor unitário', J: 'Valor sem BDI', M: 'Valor final' }),
    linha({ C: 'Item', D: 'Descrição', E: 'Unid.', F: 'Quant.', G: 'Quebra', H: 'Valor M.O.', I: 'Valor Material', J: 'Valor M.O.', K: 'Valor Material', L: 'Total', M: 'Valor M.O.', N: 'Valor Material', O: 'Total' }),
    linha({ C: 14, D: 'PINTURA', J: 350, K: 1000, L: 1350, M: 543, N: 1552, O: 2095 }),
    linha({ C: '14.2', D: 'PINTURA' }),
    linha({ C: '14.2.2', D: 'Material de exemplo', E: 'vb', F: 1, G: 1, H: 0, I: 1000, J: 0, K: 1000, L: 1000, M: 0, N: 1552, O: 1552 }),
    linha({ C: '14.2.3', D: 'Efeito cimento queimado', E: 'm²', F: 10, G: 1, H: 35, I: 0, J: 350, K: 0, L: 350, M: 543, N: 0, O: 543 }),
    linha({}),
    linha({ D: 'CONTRATO', E: 999999 }),
    linha({ J: 'M.O', K: 'Material', L: 'Total', M: 'M.O BDI', N: 'Material BDI', O: 'TOTAL BDI' }),
    linha({ J: 350, K: 1000, L: 1350, M: 543, N: 1552, O: 2095 }),
  ];
  const formulasOrc = [];
  for (let l = 8; l <= 11; l++) for (const c of [9, 10, 11, 12, 13, 14]) formulasOrc.push(`${l},${c}`);
  const notas = [
    [null, null, 'TOTAL'], [], [],
    ['N°', 'RAZÃO SOCIAL', 'NF', 'VALOR', 'CÓDIGO ORÇAMENTO', 'VALOR APLICADO', 'FD', 'OBSERVAÇÕES / DADOS BANCÁRIOS'],
    [1, 'Fornecedor A', '123', 100, '14.2.3', 100, null, null],
    [2, 'Fornecedor B', null, 300, '14.2', 300, null, null],
    [3, 'Fornecedor C', '9', 50, null, 50, null, null],
    [4, 'Fornecedor D', null, null, '14.2.3', null, null, '99,90 cartão'],
  ];
  const metas = [[null, null, null, null, 0.2, 'TOTAIS']];
  const pasta = { nomeArquivo: 'exemplo.xlsx', abas: {
    'ORÇAMENTO': { grid: orc, formulas: new Set(formulasOrc) },
    'NOTAS': { grid: notas, formulas: new Set() },
    'METAS X REALIZADO': { grid: metas, formulas: new Set() },
  } };
  return pasta;
}

test('lê cabeçalho, hierarquia, folhas, rodapé e confere totais', () => {
  const r = importarPlanilhaPadrao(pastaExemplo());
  assert.deepEqual(r.erros, []);
  assert.equal(r.proposta.nome, 'Obra de exemplo');
  assert.equal(r.proposta.metaPct, 0.2);
  assert.deepEqual(r.proposta.itens.filter((i) => i.folha).map((i) => i.codigo), ['14.2.2', '14.2.3']);
  assert.equal(r.conferencia.ok, true);
  assert.equal(r.conferencia.soma.custo, 135000);
  const i = r.proposta.itens.find((x) => x.codigo === '14.2.3');
  assert.equal(i.custo, 35000);
  assert.equal(i.venda, 54300);
});

test('notas: código de folha vira realizado; grupo, vazio e sem valor ficam para apropriar', () => {
  const r = importarPlanilhaPadrao(pastaExemplo());
  assert.equal(r.notas.n, 3);
  assert.equal(r.notas.pendentes.n, 2);
  assert.equal(r.notas.pendentes.porMotivo['codigo-de-grupo'].valor, 30000);
  assert.ok(r.avisos.some((a) => a.tipo === 'nota-sem-valor' && a.texto.includes('99,90 cartão')));
  const obra = criarObra(r.proposta);
  const p = posicoes(obra).get('14.2.3');
  assert.equal(p.meta, 28000);
  assert.equal(p.realizado, 10000);
  assert.equal(p.saldo, 18000);
});

test('rodapé divergente derruba a conferência', () => {
  const pasta = pastaExemplo();
  pasta.abas['ORÇAMENTO'].grid[15][14] = 9999;
  assert.equal(importarPlanilhaPadrao(pasta).conferencia.ok, false);
});

test('sem aba ORÇAMENTO dá erro claro', () => {
  const r = importarPlanilhaPadrao({ nomeArquivo: 'x', abas: { Plan1: { grid: [], formulas: new Set() } } });
  assert.match(r.erros[0], /ORÇAMENTO/);
});

test('sugestões: grupo, ponto faltando, subir na hierarquia, texto livre', () => {
  const itens = importarPlanilhaPadrao(pastaExemplo()).proposta.itens;
  assert.deepEqual(sugerirAplicacoes('14.2', itens).map((s) => s.item.codigo), ['14.2.2', '14.2.3']);
  assert.deepEqual(sugerirAplicacoes('14.2.3.1', itens).map((s) => s.item.codigo), ['14.2.3']);
  assert.equal(sugerirAplicacoes('cimento queimado', itens)[0].item.codigo, '14.2.3');
});

test('histórico do fornecedor sugere onde ele já foi lançado', async () => {
  const { sugerirPorHistorico } = await import('../js/domain/sugestoes.js');
  const ls = [
    { fornecedor: 'Tintas Exemplo LTDA', aplicacoes: [{ codigo: '14.2.2', valor: 1 }] },
    { fornecedor: 'TINTAS EXEMPLO - nf 2', aplicacoes: [{ codigo: '14.2.2', valor: 1 }] },
    { fornecedor: 'Tintas Exemplo', aplicacoes: [{ codigo: '14.2.3', valor: 1 }] },
    { fornecedor: 'Outro', aplicacoes: [{ codigo: '14.2.3', valor: 1 }] },
  ];
  assert.deepEqual(sugerirPorHistorico('Tintas Exemplo', ls), [{ codigo: '14.2.2', n: 2 }, { codigo: '14.2.3', n: 1 }]);
});

test('códigos repetidos: propõe numeração pela estrutura das linhas', async () => {
  const { proporNumeracao } = await import('../js/import/planilha-padrao.js');
  const b = (codigo, descricao, unidade, linha) => ({ codigo, descricao, unidade, linha, custo: 0, venda: 0 });
  const brutos = [
    b('4', 'ESTRUTURA', null, 1),
    b('4.1', 'MATERIAL METÁLICO', null, 2), b('4.1', 'Material estrutura', 'kg', 3), b('4.4', 'Material escada', 'und', 4),
    b('4.2', 'MÃO DE OBRA METÁLICO', null, 5), b('4.5', 'Mão de obra estrutura', 'm²', 6),
    b('4.6', '', null, 7),
    b('5', 'IMPERMEABILIZAÇÃO', null, 8), b('5.1', 'Material', 'm²', 9), b('5.2', 'Mão de obra', 'm²', 10),
  ];
  const r = proporNumeracao(brutos);
  assert.deepEqual(r.brutos.map((x) => x.codigo), ['4', '4.1', '4.1.1', '4.1.2', '4.2', '4.2.1', '5', '5.1', '5.2']);
  assert.deepEqual(r.ignoradas, [7]);
  assert.equal(r.mapa.find((m) => m.linha === 4).para, '4.1.2');
});

test('aba STATUS CONTRATAÇÃO vira escopo da obra', () => {
  const pasta = pastaExemplo();
  pasta.abas['STATUS CONTRATAÇÃO'] = { formulas: new Set(), grid: [
    [null, null, 'DATA ATUAL', '2026-12-01', null, 'EM DIA', 'CONTRATADO'], [], [], [],
    ['CÓDIGO', 'ITEM', 'VALOR', 'ENTRADA', null, 'URGÊNCIA', 'STATUS'],
    ['14.2.3', 'Efeito cimento queimado', 350, '2026-12-13T00:00:00.000Z', 12, 'NO RADAR', 'NÃO CONTRATADO'],
    ['14.2.2', 'Material', 1000, null, null, 'URGENTE', null],
  ] };
  const r = importarPlanilhaPadrao(pasta);
  assert.equal(r.escopo.n, 1);
  assert.deepEqual(r.proposta.escopo['14.2.3'].entrada, '2026-12-13');
  assert.equal(r.proposta.escopo['14.2.3'].status, 'nao-contratado');
});

test('cronograma: barras pintadas viram dia de entrada por disciplina; nomes diferentes casam por palavra', async () => {
  const { importarCronograma } = await import('../js/import/planilha-padrao.js');
  const grid = [
    [null, 'Cronograma estimado de atividades'],
    [null, null, 'DIA\n1-4', 'DIA\n5-9', 'DIA\n10-14'],
    [null, 'PINTURA'],
    [null, 'COMUNICAÇÃO VISUAL E MÁRMORES'],
    [null, 'FINALIZAÇÕES'],
    [null, 'DEMOLIÇÕES'],
  ];
  const preenchidas = new Set(['2,3', '2,4', '3,4', '4,2']); // demolições sem barra
  const itens = [
    { codigo: '3', descricao: 'DEMOLIÇÕES', nivel: 1, folha: false },
    { codigo: '14', descricao: 'PINTURA', nivel: 1, folha: false },
    { codigo: '16', descricao: 'GRANITOS/MÁRMORES', nivel: 1, folha: false },
    { codigo: '17', descricao: 'COMUNICAÇÃO VISUAL', nivel: 1, folha: true },
  ];
  const r = importarCronograma({ grid, preenchidas }, itens);
  assert.deepEqual(r.cronograma.map((c) => [c.disciplina, c.diaInicio, c.diaFim]), [['14', 5, 14], ['16', 10, 14], ['17', 10, 14]]);
  assert.deepEqual(r.semPar, ['FINALIZAÇÕES']);
});
