// Testes do núcleo com os exemplos que o próprio Pietro demonstrou. Nenhum dado de obra real aqui.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  criarObra, posicoes, apropriar, pendentes, avaliarPedidoCV, avaliarCompraCA,
  realizarPedido, problemasDoRateio, metaDoItem, extrato, totaisDaObra, TIPO,
} from '../js/domain/obra.js';

const R = (reais) => Math.round(reais * 100);

function itensPintura() {
  return [
    { codigo: '14', descricao: 'PINTURA', folha: false, nivel: 1 },
    { codigo: '14.2', descricao: 'PINTURA (exemplo)', folha: false, nivel: 2 },
    { codigo: '14.2.2', descricao: 'Item de exemplo', folha: true, nivel: 3, custo: R(1000), venda: R(1552) },
    { codigo: '14.2.3', descricao: 'Efeito cimento queimado', folha: true, nivel: 3, unidade: 'm²', quantidade: 10, custo: R(350), venda: R(543) },
  ];
}

test('meta a −10% e −20% (exemplo 14.2.3: R$ 350)', () => {
  assert.equal(metaDoItem(R(350), 0.10), R(315));
  assert.equal(metaDoItem(R(350), 0.20), R(280));
});

test('NF de R$ 300 rateada: R$ 100 no 14.2.3 e R$ 200 no 14.2.2 → saldo de R$ 180 (meta −20%)', () => {
  const obra = criarObra({
    nome: 'Exemplo', metaPct: 0.20, itens: itensPintura(),
    lancamentos: [{ id: 'nf1', tipo: TIPO.REALIZADO, valor: R(300), aplicacoes: [{ codigo: '14.2.3', valor: R(100) }, { codigo: '14.2.2', valor: R(200) }] }],
  });
  const p = posicoes(obra).get('14.2.3');
  assert.equal(p.meta, R(280));
  assert.equal(p.realizado, R(100));
  assert.equal(p.saldo, R(180));
  assert.equal(posicoes(obra).get('14.2').realizado, R(300), 'grupo soma as folhas');
});

test('rateio que não fecha com o documento é recusado', () => {
  assert.throws(() => criarObra({
    nome: 'X', itens: itensPintura(),
    lancamentos: [{ id: 'a', tipo: TIPO.REALIZADO, valor: R(300), aplicacoes: [{ codigo: '14.2.3', valor: R(100) }] }],
  }), /Precisa fechar/);
});

test('rateio não aceita código de grupo nem código inexistente', () => {
  const obra = criarObra({ nome: 'X', itens: itensPintura() });
  assert.match(problemasDoRateio(obra, R(10), [{ codigo: '14.2', valor: R(10) }]).join(), /é um grupo/);
  assert.match(problemasDoRateio(obra, R(10), [{ codigo: '71', valor: R(10) }]).join(), /não existe/);
});

test('saldo: meta 5.000, realizado 2.000, comprometido 1.500 → saldo 1.500; pedido vira compra e o saldo não muda', () => {
  const itens = [{ codigo: '1', descricao: 'G', folha: false }, { codigo: '1.1', descricao: 'Item', folha: true, custo: R(5000), venda: R(7000) }];
  let obra = criarObra({
    nome: 'X', metaPct: 0, itens,
    lancamentos: [
      { id: 'c1', tipo: TIPO.REALIZADO, valor: R(2000), aplicacoes: [{ codigo: '1.1', valor: R(2000) }] },
      { id: 'p1', tipo: TIPO.COMPROMETIDO, valor: R(1500), aplicacoes: [{ codigo: '1.1', valor: R(1500) }] },
    ],
  });
  let p = posicoes(obra).get('1.1');
  assert.deepEqual([p.meta, p.realizado, p.comprometido, p.saldo], [R(5000), R(2000), R(1500), R(1500)]);
  obra = realizarPedido(obra, 'p1', 'NF 123');
  p = posicoes(obra).get('1.1');
  assert.deepEqual([p.realizado, p.comprometido, p.saldo], [R(3500), 0, R(1500)], 'mesma compra não conta duas vezes');
  assert.throws(() => realizarPedido(obra, 'p1'), /já é realizado/);
});

test('CV (regra de 14/12): acima da meta alerta; acima do custo trava', () => {
  const obra = criarObra({ nome: 'X', metaPct: 0.20, itens: itensPintura() });
  const p = posicoes(obra).get('14.2.3'); // meta 280, custo 350
  assert.equal(avaliarPedidoCV(p, R(280)).nivel, 'ok');
  const alerta = avaliarPedidoCV(p, R(300));
  assert.equal(alerta.nivel, 'alerta');
  assert.equal(alerta.faixa, 'acima-meta');
  assert.ok(alerta.avisar.includes('Marcelo'));
  assert.equal(avaliarPedidoCV(p, R(350)).nivel, 'alerta', 'no custo exato ainda não trava');
  const trava = avaliarPedidoCV(p, R(351));
  assert.equal(trava.nivel, 'autorizacao');
  assert.equal(trava.faixa, 'estouro');
  assert.equal(trava.limiteTrava, R(350));
  assert.deepEqual(trava.precisaAutorizacaoDe, ['Anderson', 'Pietro']);
});

test('faixas de meta e custo da ata de 14/12', async () => {
  const { statusDaPosicao } = await import('../js/domain/obra.js');
  const f = (c) => statusDaPosicao({ meta: R(1000), custo: R(1200), consumido: R(c) });
  assert.equal(f(799), 'ok');           // abaixo de 80%: dentro da meta
  assert.equal(f(800), 'perto');        // de 80% até a meta
  assert.equal(f(1000), 'perto');
  assert.equal(f(1001), 'bateu');       // até 5% acima da meta
  assert.equal(f(1050), 'bateu');
  assert.equal(f(1051), 'acima-meta');  // estourou a meta, até o custo
  assert.equal(f(1200), 'acima-meta');
  assert.equal(f(1201), 'estouro');     // prejuízo prevalece
  // meta + 5% acima do custo: o custo manda
  assert.equal(statusDaPosicao({ meta: R(1000), custo: R(1020), consumido: R(1030) }), 'estouro');
});

test('CA nunca trava, só sinaliza o desvio', () => {
  const obra = criarObra({ nome: 'X', metaPct: 0.20, itens: itensPintura() });
  const p = posicoes(obra).get('14.2.3');
  const r = avaliarCompraCA(p, R(1000));
  assert.equal(r.trava, false);
  assert.equal(r.desvio, 'estouro');
  assert.ok(r.avisar.includes('Mariana'));
});

test('apropriação de pendente exige rateio fechado e registra quem apropriou', () => {
  let obra = criarObra({
    nome: 'X', metaPct: 0.20, itens: itensPintura(),
    lancamentos: [{ id: 'cv', tipo: TIPO.REALIZADO, valor: R(191.70), aplicacoes: [], codigoOriginal: null }],
  });
  assert.equal(pendentes(obra).length, 1);
  assert.throws(() => apropriar(obra, 'cv', [{ codigo: '14.2.3', valor: R(100) }], 'Ana'), /Precisa fechar/);
  assert.throws(() => apropriar(obra, 'cv', [{ codigo: '14.2.3', valor: R(191.70) }], ''), /quem/);
  obra = apropriar(obra, 'cv', [{ codigo: '14.2.3', valor: R(56.50) }, { codigo: '14.2.2', valor: R(135.20) }], 'Ana');
  assert.equal(pendentes(obra).length, 0);
  const l = obra.lancamentos[0];
  assert.equal(l.apropriadoPor, 'Ana');
  assert.equal(extrato(obra, '14.2.3')[0].rateado, true);
  assert.equal(totaisDaObra(obra).realizado, R(191.70));
});

test('flags de documento: leitura automática e troca manual, sem mexer no realizado', async () => {
  const { classificarDocumento, definirStatusDocumento } = await import('../js/domain/obra.js');
  assert.equal(classificarDocumento('549189'), 'nf');
  assert.equal(classificarDocumento('NF 123'), 'nf');
  assert.equal(classificarDocumento(''), 'codigo-zero', 'Pietro 19/12: sem documento na planilha entra como código zero');
  assert.equal(classificarDocumento('CF 411986'), 'nf', 'cupom fiscal conta como NF');
  assert.equal(classificarDocumento('FT 00054'), 'nf', 'fatura de locação conta como NF');
  assert.equal(classificarDocumento('recibo'), 'provisorio');
  assert.equal(classificarDocumento('RPA 12'), 'provisorio');
  assert.equal(classificarDocumento('orçamento 33'), 'provisorio');
  assert.equal(classificarDocumento('comprovante pix'), 'provisorio');
  // código zero = compra declarada sem nota (ata 14/12), fora da fila de espera por nota
  for (const d of ['0', 'código zero', 'cod 0', 'sem nota', 'S/NF']) assert.equal(classificarDocumento(d), 'codigo-zero', d);
  let obra = criarObra({ nome: 'X', itens: itensPintura(), lancamentos: [
    { id: 'a', tipo: TIPO.REALIZADO, valor: R(100), documento: '', aplicacoes: [{ codigo: '14.2.3', valor: R(100) }] },
  ] });
  assert.equal(totaisDaObra(obra).porDocumento['codigo-zero'].valor, R(100));
  assert.throws(() => definirStatusDocumento(obra, 'a', 'nf', 'Mariana'), /número da nota/);
  obra = definirStatusDocumento(obra, 'a', 'nf', 'Mariana', 'NF 881');
  const t = totaisDaObra(obra);
  assert.equal(t.porDocumento.nf.valor, R(100));
  assert.equal(t.realizado, R(100), 'flag não muda o realizado');
  assert.throws(() => definirStatusDocumento(obra, 'a', 'pago', 'X'), /inválida/);
});

test('verba interna sai da meta de compras e aparece à parte, sem redução', async () => {
  const { alternarVerbaInterna } = await import('../js/domain/obra.js');
  let obra = criarObra({ nome: 'X', metaPct: 0.20, itens: itensPintura(), verbasInternas: [] });
  const antes = totaisDaObra(obra);
  obra = alternarVerbaInterna(obra, '14.2.2');
  const t = totaisDaObra(obra);
  assert.equal(t.meta, antes.meta - R(800));
  assert.equal(t.internas.orcado, R(1000));
  assert.equal(posicoes(obra).get('14.2.2').meta, R(1000), 'verba interna não tem redução de meta');
  assert.equal(posicoes(obra).get('14.2').custo, R(350), 'grupo não soma a verba interna');
  obra = alternarVerbaInterna(obra, '14.2.2');
  assert.equal(totaisDaObra(obra).meta, antes.meta, 'volta ao normal');
  assert.throws(() => alternarVerbaInterna(obra, '14.2'), /grupos/);
});

test('avisos: destinatários configuráveis por obra, e-mail validado', async () => {
  const { definirDestinatarios, nomesDosAvisos } = await import('../js/domain/obra.js');
  let obra = criarObra({ nome: 'X', metaPct: 0.20, itens: itensPintura() });
  assert.deepEqual(nomesDosAvisos(obra), ['Marcelo', 'Mariana', 'Pietro', 'Anderson']);
  obra = definirDestinatarios(obra, [{ nome: 'Marcelo', email: 'Marcelo@Empresa.com.br' }, { nome: 'Fulano', email: '' }]);
  assert.equal(obra.avisos.destinatarios[0].email, 'marcelo@empresa.com.br');
  const p = posicoes(obra).get('14.2.3');
  assert.deepEqual(avaliarPedidoCV(p, R(290), nomesDosAvisos(obra)).avisar, ['Marcelo', 'Fulano']);
  assert.throws(() => definirDestinatarios(obra, [{ nome: 'A', email: 'sem-arroba' }]), /inválido/);
  assert.throws(() => definirDestinatarios(obra, []), /pelo menos/);
});

test('item vendido sem BDI já nasce como verba interna (comercial separado por padrão)', async () => {
  const { sugerirVerbasInternas } = await import('../js/domain/obra.js');
  const itens = [...itensPintura(), { codigo: '1', descricao: 'G', folha: false }, { codigo: '1.6', descricao: 'Comercial', folha: true, custo: R(1000), venda: R(1000) }];
  assert.deepEqual(sugerirVerbasInternas(itens), ['1.6']);
  const obra = criarObra({ nome: 'X', metaPct: 0.20, itens });
  assert.deepEqual(obra.verbasInternas, ['1.6']);
  assert.equal(totaisDaObra(obra).internas.orcado, R(1000));
});

test('natureza do item: pelo nome, pelo grupo e pelas colunas de valor', async () => {
  const { naturezaDoItem } = await import('../js/domain/obra.js');
  const itens = [
    { codigo: '4', descricao: 'ESTRUTURA', folha: false, nivel: 1 },
    { codigo: '4.1', descricao: 'MATERIAL METÁLICO', folha: false, nivel: 2 },
    { codigo: '4.1.1', descricao: 'Estrutura da fachada', folha: true, nivel: 3, custoMO: 0, custoMat: 0 },
    { codigo: '4.2', descricao: 'MÃO DE OBRA METÁLICO', folha: false, nivel: 2 },
    { codigo: '4.2.1', descricao: 'Estrutura da fachada', folha: true, nivel: 3, custoMO: 0, custoMat: 0 },
    { codigo: '4.3', descricao: 'Mão de obra de solda', folha: true, nivel: 2, custoMO: 0, custoMat: 0 },
    { codigo: '4.4', descricao: 'Portão', folha: true, nivel: 2, custoMO: 100, custoMat: 200 },
  ];
  const n = (c) => naturezaDoItem(itens, itens.find((i) => i.codigo === c));
  assert.equal(n('4.1.1'), 'material');
  assert.equal(n('4.2.1'), 'mao-de-obra');
  assert.equal(n('4.3'), 'mao-de-obra');
  assert.equal(n('4.4'), 'misto');
});

test('curva ABC: regra da aba ABC (acumulado com o próprio item: ≤ 80% A, ≤ 95% B, resto C)', async () => {
  const { curvaABC } = await import('../js/domain/obra.js');
  const itens = [{ codigo: '1', descricao: 'G', folha: false, nivel: 1 }, ...[700, 150, 100, 50].map((c, i) => ({ codigo: `1.${i + 1}`, descricao: `I${i}`, folha: true, nivel: 2, custo: c, venda: c * 2, vendaMat: c }))];
  const obra = criarObra({ nome: 'X', itens, verbasInternas: [] });
  // acumulados 70%, 85%, 95%, 100% → A, B, B (95% exato é B), C
  assert.deepEqual(curvaABC(obra).map((l) => l.classe), ['A', 'B', 'B', 'C']);
});

test('curva ABC por disciplina e só material, como a planilha', async () => {
  const { curvaABC } = await import('../js/domain/obra.js');
  const f = (codigo, mat, mo) => ({ codigo, descricao: codigo, folha: true, nivel: 2, custoMat: mat, custoMO: mo, custo: mat + mo, vendaMat: mat, venda: mat + mo });
  const itens = [
    { codigo: '1', descricao: 'Elétrica', folha: false, nivel: 1 }, f('1.1', 800, 0), f('1.2', 100, 5000),
    { codigo: '2', descricao: 'Pintura', folha: false, nivel: 1 }, f('2.1', 100, 0),
    { codigo: '3', descricao: 'Só M.O.', folha: false, nivel: 1 }, f('3.1', 0, 900),
  ];
  const obra = criarObra({ nome: 'X', itens, verbasInternas: [] });
  const r = curvaABC(obra, { agrupar: 'disciplina', valor: 'material' });
  assert.deepEqual(r.map((l) => [l.item.codigo, l.valor, l.classe]), [['1', 900, 'A'], ['2', 100, 'C']]);
});

test('escopo: urgência pela data de entrada (≤ 7 urgente, ≤ 14 no radar) e pelo status', async () => {
  const { urgenciaDoEscopo } = await import('../js/domain/obra.js');
  const hoje = new Date(2026, 11, 1); // 01/12/2026
  const u = (entrada, status) => urgenciaDoEscopo({ entrada, status }, hoje);
  assert.equal(u('2026-12-02', 'nao-contratado'), 'urgente');   // caçambas
  assert.equal(u('2026-11-25', 'nao-contratado'), 'urgente');   // já passou
  assert.equal(u('2026-12-10', 'nao-contratado'), 'no-radar');
  assert.equal(u('2026-12-13', 'contratado'), 'no-radar');      // contratado e chegando
  assert.equal(u('2026-11-16', 'contratado'), 'em-dia');        // contratado, já entrou
  assert.equal(u('2027-01-20', 'nao-contratado'), 'em-dia');
  assert.equal(u(null, 'contratado'), 'em-dia');
  assert.equal(u(null, 'em-andamento'), 'sem-data');
});

test('escopo: atualizar data e status registra quem', async () => {
  const { definirEscopo } = await import('../js/domain/obra.js');
  let obra = criarObra({ nome: 'X', itens: itensPintura() });
  obra = definirEscopo(obra, '14.2.3', { entrada: '2026-12-20', status: 'em-andamento' }, 'Pietro');
  assert.deepEqual([obra.escopo['14.2.3'].entrada, obra.escopo['14.2.3'].status, obra.escopo['14.2.3'].atualizadoPor], ['2026-12-20', 'em-andamento', 'Pietro']);
  obra = definirEscopo(obra, '14.2.3', { status: 'contratado' }, 'Pietro');
  assert.equal(obra.escopo['14.2.3'].entrada, '2026-12-20', 'mantém a data');
  assert.throws(() => definirEscopo(obra, '14.2', { status: 'contratado' }, 'X'), /grupos/);
});

test('apropriar compra realizada marca item não iniciado como em andamento; contratado não muda', async () => {
  const { escopoDoItem, definirEscopo } = await import('../js/domain/obra.js');
  let obra = criarObra({ nome: 'X', metaPct: 0.20, itens: itensPintura(), lancamentos: [
    { id: 'a', tipo: TIPO.REALIZADO, valor: R(10), aplicacoes: [] },
    { id: 'b', tipo: TIPO.REALIZADO, valor: R(10), aplicacoes: [] },
  ] });
  const cods = posicoes(obra); const [c1, c2] = [...cods.keys()].filter((c) => obra.itens.find((i) => i.codigo === c).folha);
  assert.equal(escopoDoItem(obra, c1).status, 'nao-contratado');
  obra = definirEscopo(obra, c2, { status: 'contratado' }, 'Pietro');
  obra = apropriar(obra, 'a', [{ codigo: c1, valor: R(10) }], 'Ana');
  obra = apropriar(obra, 'b', [{ codigo: c2, valor: R(10) }], 'Ana');
  assert.equal(escopoDoItem(obra, c1).status, 'em-andamento');
  assert.equal(escopoDoItem(obra, c1).automatico, true);
  assert.equal(escopoDoItem(obra, c2).status, 'contratado');
});

test('entrada do escopo vem do cronograma (início + dia − 1) e o ajuste manual prevalece', async () => {
  const { escopoDoItem, definirEscopo, definirCadastro } = await import('../js/domain/obra.js');
  let obra = criarObra({ nome: 'X', itens: itensPintura(), cronograma: [{ disciplina: '14', nome: 'PINTURA', diaInicio: 19, diaFim: 37 }] });
  assert.deepEqual([escopoDoItem(obra, '14.2.3').entrada, escopoDoItem(obra, '14.2.3').diaCronograma], [null, 19]);
  obra = definirCadastro(obra, { dataInicio: '2027-01-04' });
  assert.equal(escopoDoItem(obra, '14.2.3').entrada, '2027-01-22');
  assert.equal(escopoDoItem(obra, '14.2.3').origemEntrada, 'cronograma');
  obra = definirEscopo(obra, '14.2.3', { entrada: '2027-02-01' }, 'Pietro');
  assert.deepEqual([escopoDoItem(obra, '14.2.3').entrada, escopoDoItem(obra, '14.2.3').origemEntrada], ['2027-02-01', 'manual']);
  obra = definirEscopo(obra, '14.2.3', { entrada: '' }, 'Pietro');
  assert.equal(escopoDoItem(obra, '14.2.3').origemEntrada, 'cronograma', 'apagar a data volta ao cronograma');
});

test('compra cadastrada no app: apropriada na hora (com rateio) ou vai para apropriar', async () => {
  const { registrarCompra, pendentes, totaisDaObra } = await import('../js/domain/obra.js');
  let obra = criarObra({ nome: 'X', metaPct: 0.20, itens: itensPintura() });
  obra = registrarCompra(obra, { fornecedor: 'Tintas Sul', valor: R(100), documento: 'NF 55', formaPagamento: 'boleto', aplicacoes: [{ codigo: '14.2.3', valor: R(100) }] }, 'Ana');
  assert.equal(posicoes(obra).get('14.2.3').realizado, R(100));
  assert.equal(obra.lancamentos[0].statusDocumento, 'nf');
  obra = registrarCompra(obra, { fornecedor: 'Ferragem', valor: R(40), documento: '0' }, 'Ana');
  assert.equal(pendentes(obra).length, 1);
  assert.equal(totaisDaObra(obra).porDocumento['codigo-zero'].valor, R(40));
  assert.throws(() => registrarCompra(obra, { fornecedor: 'X', valor: R(10), aplicacoes: [{ codigo: '14.2.3', valor: R(9) }] }, 'Ana'), /soma|rateio|valor/i);
  assert.throws(() => registrarCompra(obra, { fornecedor: '', valor: R(10) }, 'Ana'), /fornecedor/);
  assert.throws(() => registrarCompra(obra, { fornecedor: 'X', valor: 0 }, 'Ana'), /maior que zero/);
  assert.throws(() => registrarCompra(obra, { fornecedor: 'X', valor: R(1) }, ''), /quem/);
});

test('cadastro da obra e cabeçalho interno (BDI por natureza e redução)', async () => {
  const { definirCadastro, cabecalhoDaObra } = await import('../js/domain/obra.js');
  let obra = criarObra({ nome: 'X', metaPct: 0.10, itens: [
    { codigo: '1', descricao: 'G', folha: false, nivel: 1 },
    { codigo: '1.1', descricao: 'a', folha: true, nivel: 2, custoMO: 1000, custoMat: 2000, custo: 3000, vendaMO: 1500, vendaMat: 2400, venda: 3900 },
  ] });
  const c = cabecalhoDaObra(obra);
  assert.equal(c.nItens, 1);
  assert.ok(Math.abs(c.bdiMO - 0.5) < 1e-9 && Math.abs(c.bdiMat - 0.2) < 1e-9);
  assert.equal(c.reducao, 0.10);
  obra = definirCadastro(obra, { tipo: 'restaurante', localTipo: 'shopping', local: 'Shopping Centro', cidade: 'Joinville', uf: 'sc', pavimentos: [{ nome: 'Térreo', area: '120.5' }] });
  assert.equal(obra.cadastro.uf, 'SC');
  assert.equal(obra.cadastro.pavimentos[0].area, 120.5);
  assert.throws(() => definirCadastro(obra, { tipo: 'navio' }), /Tipo/);
  assert.throws(() => definirCadastro(obra, { pavimentos: [{ nome: '', area: 1 }] }), /nome/);
});

test('cadastros gerais: fornecedor cadastrado junta os lançamentos de todas as obras', async () => {
  const { criarFornecedor, criarCliente, fornecedoresGerais } = await import('../js/domain/cadastros.js');
  const o1 = criarObra({ id: 'o1', nome: 'A', itens: itensPintura(), lancamentos: [{ id: 'x', tipo: TIPO.REALIZADO, fornecedor: 'Tintas Sul Ltda', documento: 'NF 1', valor: R(100), aplicacoes: [] }] });
  const o2 = criarObra({ id: 'o2', nome: 'B', itens: itensPintura(), lancamentos: [{ id: 'y', tipo: TIPO.REALIZADO, fornecedor: 'TINTAS SUL - filial', documento: '', valor: R(50), aplicacoes: [] }] });
  const f = criarFornecedor({ nome: 'Tintas Sul', documento: '11.222.333/0001-81' });
  const g = fornecedoresGerais([o1, o2], [f]);
  const ts = g.find((x) => x.cadastro);
  assert.equal(ts.nome, 'Tintas Sul');
  assert.equal(ts.total, R(150));
  assert.equal(ts.obras.size, 2);
  assert.equal(ts.semNF, R(50));
  assert.throws(() => criarFornecedor({ nome: 'X', documento: '123' }), /CNPJ/);
  assert.throws(() => criarCliente({ nome: '' }), /nome/);
  assert.equal(criarCliente({ nome: 'Rede Y', email: 'A@B.COM' }).email, 'a@b.com');
});

test('Pietro 19/12: escopo em lote com fornecedor contratado, premissa de meta editável', async () => {
  const { definirEscopoEmLote, escopoDoItem, definirCadastro } = await import('../js/domain/obra.js');
  let obra = criarObra({ nome: 'X', metaPct: 0.10, itens: itensPintura() });
  const cods = obra.itens.filter((i) => i.folha).map((i) => i.codigo).slice(0, 2);
  obra = definirEscopoEmLote(obra, cods, { status: 'contratado', fornecedor: 'Pinturas Silva' }, 'Pietro');
  assert.deepEqual(cods.map((c) => [escopoDoItem(obra, c).status, escopoDoItem(obra, c).fornecedor]), [['contratado', 'Pinturas Silva'], ['contratado', 'Pinturas Silva']]);
  assert.throws(() => definirEscopoEmLote(obra, [], { status: 'contratado' }, 'Pietro'), /Selecione/);
  const metaAntes = posicoes(obra).get('14.2.3').meta;
  obra = definirCadastro(obra, { metaPct: 0.20 });
  assert.ok(posicoes(obra).get('14.2.3').meta < metaAntes);
  assert.throws(() => definirCadastro(obra, { metaPct: 1.2 }), /Redução/);
});

test('cronograma no sistema: tarefas, quadradinhos, arrastar, Go!/cliente e entrada do escopo', async () => {
  const P = await import('../js/domain/planejamento.js');
  const { escopoDoItem, definirCadastro } = await import('../js/domain/obra.js');
  let obra = criarObra({ nome: 'X', itens: itensPintura(), cronograma: [{ disciplina: '14', nome: 'PINTURA', diaInicio: 5, diaFim: 9 }] });
  obra = definirCadastro(obra, { dataInicio: '2027-01-04' });
  const p0 = P.planejamentoDe(obra);
  assert.equal(p0.origem, 'planilha');
  const t14 = p0.tarefas.find((t) => t.disciplina === '14');
  assert.deepEqual(t14.dias, [5, 6, 7, 8, 9]);
  assert.equal(escopoDoItem(obra, '14.2.3').entrada, '2027-01-08');
  obra = P.marcarDias(obra, t14.id, [5, 6], false, 'Pietro');        // apaga dois quadradinhos
  assert.equal(escopoDoItem(obra, '14.2.3').entrada, '2027-01-10');    // entrada acompanha o cronograma
  obra = P.adicionarTarefa(obra, { nome: 'Mobiliário do cliente', responsavel: 'cliente' }, 'Pietro');
  const nova = P.planejamentoDe(obra).tarefas.at(-1);
  obra = P.marcarDias(obra, nova.id, [1, 2, 3, 4, 5, 6, 7], true, 'Pietro');
  obra = P.moverTarefa(obra, nova.id, 0, 'Pietro');
  assert.equal(P.planejamentoDe(obra).tarefas[0].nome, 'Mobiliário do cliente');
  assert.equal(P.tarefasDaSemana(P.planejamentoDe(obra), 1).length, 2);
  obra = P.definirPrazo(obra, 8, 'Pietro');
  assert.ok(P.planejamentoDe(obra).tarefas.every((t) => t.dias.every((d) => d <= 8)));
  assert.throws(() => P.adicionarTarefa(obra, { nome: '' }, 'Pietro'), /nome/);
});

test('apropriação rápida: cada nota pendente vai inteira para o item mais provável', async () => {
  const { previaRapida, apropriarRapido } = await import('../js/domain/rapida.js');
  const { pendentes } = await import('../js/domain/obra.js');
  const obra = criarObra({ nome: 'X', itens: itensPintura(), lancamentos: [
    { id: 'h', tipo: TIPO.REALIZADO, fornecedor: 'Tintas Sul', valor: R(50), aplicacoes: [{ codigo: '14.2.3', valor: R(50) }] },
    { id: 'p1', tipo: TIPO.REALIZADO, fornecedor: 'Tintas Sul', valor: R(80), aplicacoes: [] },
    { id: 'p2', tipo: TIPO.REALIZADO, fornecedor: 'Fulano', valor: R(10), aplicacoes: [] },
  ] });
  const pv = previaRapida(obra);
  assert.equal(pv.find((x) => x.l.id === 'p1').sugestao.codigo, '14.2.3');
  assert.equal(pv.find((x) => x.l.id === 'p2').sugestao, null);
  const r = apropriarRapido(obra, pv.filter((x) => x.sugestao).map((x) => ({ lancamentoId: x.l.id, codigo: x.sugestao.codigo })), 'Pietro');
  assert.equal(r.feitas, 1);
  assert.equal(pendentes(r.obra).length, 1);
  assert.equal(r.obra.lancamentos.find((l) => l.id === 'p1').apropriacaoRapida, true);
  assert.equal(posicoes(r.obra).get('14.2.3').realizado, R(130));
});

test('compra errada: sai das contas, com motivo e histórico; planilha e compra paga ficam', async () => {
  const { registrarCompra, excluirCompra } = await import('../js/domain/obra.js');
  let obra = criarObra({ nome: 'X', metaPct: 0.20, itens: itensPintura() });
  obra = registrarCompra(obra, { fornecedor: 'Tintas Sul', valor: R(100), documento: 'NF 55', aplicacoes: [{ codigo: '14.2.3', valor: R(100) }] }, 'Ana');
  const id = obra.lancamentos.at(-1).id;
  assert.throws(() => excluirCompra(obra, id, ' ', 'Ana'), /motivo/);
  assert.throws(() => excluirCompra(obra, id, 'repetida', ''), /quem/);
  const nova = excluirCompra(obra, id, 'repetida', 'Ana');
  assert.equal(nova.lancamentos.length, 0);
  assert.equal(posicoes(nova).get('14.2.3').realizado, 0);
  assert.equal(obra.lancamentos.length, 1);
  assert.deepEqual([nova.excluidas[0].motivo, nova.excluidas[0].por, nova.excluidas[0].compra.valor], ['repetida', 'Ana', R(100)]);
  const com = (x) => ({ ...obra, lancamentos: [{ ...obra.lancamentos[0], ...x }] });
  assert.throws(() => excluirCompra(com({ origem: 'planilha-notas' }), id, 'x', 'Ana'), /planilha/);
  assert.throws(() => excluirCompra(com({ pagamento: { estado: 'pago' } }), id, 'x', 'Ana'), /paga/);
});
