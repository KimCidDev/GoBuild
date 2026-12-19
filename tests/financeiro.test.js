import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cnpjValido, cpfValido, lerLinhaDigitavel, vencimentoDoFator, conferirBoleto, salvarBoleto, confirmarCobranca,
  marcarFinanceiroOK, pendenciasFinanceiroOK, darBaixa, desfazerPagamento, definirDadosPagamento, estadoCobranca,
  registrarSolicitacaoBoleto, linhasEmUso, emailSolicitacao,
} from '../js/domain/financeiro.js';
import { criarObra, TIPO, definirStatusDocumento } from '../js/domain/obra.js';

// Monta uma linha digitável válida (mesmo algoritmo da FEBRABAN) para os testes.
function mod10(n) { let s = 0, p = 2; for (let i = n.length - 1; i >= 0; i--) { let x = Number(n[i]) * p; if (x > 9) x = Math.floor(x / 10) + (x % 10); s += x; p = p === 2 ? 1 : 2; } return (10 - (s % 10)) % 10; }
function mod11(n) { let s = 0, p = 2; for (let i = n.length - 1; i >= 0; i--) { s += Number(n[i]) * p; p = p === 9 ? 2 : p + 1; } const d = 11 - (s % 11); return d === 0 || d === 10 || d === 11 ? 1 : d; }
function linha({ banco = '341', valor, vencimento, livre = '1234567890123456789012345' }) {
  const fator = vencimento ? 1000 + Math.round((Date.parse(`${vencimento}T00:00:00Z`) - Date.parse('2025-02-22T00:00:00Z')) / 86400000) : 0;
  const semDV = `${banco}9${String(fator).padStart(4, '0')}${String(valor).padStart(10, '0')}${livre}`;
  const dv = mod11(semDV);
  const c1 = `${banco}9${livre.slice(0, 5)}`, c2 = livre.slice(5, 15), c3 = livre.slice(15, 25);
  return `${c1}${mod10(c1)}${c2}${mod10(c2)}${c3}${mod10(c3)}${dv}${String(fator).padStart(4, '0')}${String(valor).padStart(10, '0')}`;
}
const CNPJ_SC = '11.222.333/0001-81';
const CNPJ_RJ = '45.997.418/0001-53';

test('CNPJ numérico, CNPJ alfanumérico (exemplo oficial da Receita) e CPF', () => {
  assert.ok(cnpjValido(CNPJ_SC));
  assert.ok(!cnpjValido('11.222.333/0001-82'));
  assert.ok(cnpjValido('12.ABC.345/01DE-35'));
  assert.ok(!cnpjValido('12.ABC.345/01DE-36'));
  assert.ok(cpfValido('529.982.247-25'));
  assert.ok(!cpfValido('111.111.111-11'));
});

test('fator de vencimento: ciclo antigo e o recomeço de 22/02/2025', () => {
  assert.equal(vencimentoDoFator(1000, '2000-07-01'), '2000-07-03');
  assert.equal(vencimentoDoFator(1000, '2026-12-01'), '2025-02-22');
  assert.equal(vencimentoDoFator(0), null);
});

test('linha digitável: lê valor e vencimento; dígito errado é recusado', () => {
  const l = linha({ valor: 123456, vencimento: '2027-01-15' });
  const r = lerLinhaDigitavel(l, '2026-12-18');
  assert.equal(r.valida, true);
  assert.equal(r.valor, 123456);
  assert.equal(r.vencimento, '2027-01-15');
  const adulterada = l.slice(0, 40) + (l[40] === '9' ? '8' : '9') + l.slice(41); // mexe no valor
  assert.equal(lerLinhaDigitavel(adulterada).valida, false);
  assert.match(lerLinhaDigitavel('123').erro, /47 dígitos/);
  assert.equal(lerLinhaDigitavel('8'.padEnd(48, '0')).arrecadacao, true);
});

test('caso de teste da ata: NF de SC, boleto de mesmo valor com beneficiário de outro CNPJ (RJ) → bloqueia', () => {
  const b = { linhaDigitavel: linha({ valor: 500000, vencimento: '2027-01-10' }), valor: 500000, vencimento: '2027-01-10', cnpjBeneficiario: CNPJ_RJ };
  const c = conferirBoleto(b, { cnpjEmitente: CNPJ_SC, linhasEmUso: new Map() });
  assert.equal(c.resultado, 'divergente');
  assert.ok(c.itens.some((i) => i.nivel === 'falha' && /beneficiário diferente/.test(i.texto)));
  const certo = conferirBoleto({ ...b, cnpjBeneficiario: CNPJ_SC }, { cnpjEmitente: CNPJ_SC, linhasEmUso: new Map() });
  assert.equal(certo.resultado, 'conferido');
});

test('conferência pega valor, vencimento, duplicidade e pagador', () => {
  const l = linha({ valor: 10000, vencimento: '2027-02-01' });
  const base = { linhaDigitavel: l, valor: 10000, vencimento: '2027-02-01', cnpjBeneficiario: CNPJ_SC };
  const falhas = (b, ctx = {}) => conferirBoleto(b, { cnpjEmitente: CNPJ_SC, linhasEmUso: new Map(), ...ctx }).itens.filter((i) => i.nivel === 'falha').map((i) => i.texto).join(' | ');
  assert.match(falhas({ ...base, valor: 10001 }), /Valor na linha/);
  assert.match(falhas({ ...base, vencimento: '2027-02-02' }), /Vencimento na linha/);
  assert.match(falhas(base, { linhasEmUso: new Map([[l, 'Obra X']]) }), /duplicado/);
  assert.match(falhas({ ...base, cnpjPagador: CNPJ_RJ }, { cnpjEmpresa: CNPJ_SC }), /Pagador/);
  assert.match(falhas(base, { cnpjEmitente: '' }), /emitente da NF/);
});

function obraCom() {
  return criarObra({ nome: 'X', itens: [{ codigo: '1', descricao: 'G', folha: false, nivel: 1 }, { codigo: '1.1', descricao: 'a', folha: true, nivel: 2, custo: 100000000, venda: 150000000 }],
    lancamentos: [{ id: 'n1', tipo: TIPO.REALIZADO, fornecedor: 'Tintas Sul', documento: '', valor: 300000, aplicacoes: [] }] });
}

test('NF recebida exige número; nota não apropriada não bloqueia o financeiro', () => {
  let o = obraCom();
  assert.throws(() => definirStatusDocumento(o, 'n1', 'nf', 'Marcelo'), /número da nota/);
  o = definirStatusDocumento(o, 'n1', 'nf', 'Marcelo', '4521');
  assert.equal(o.lancamentos[0].documento, '4521');
  o = definirDadosPagamento(o, 'n1', { formaPagamento: 'pix', vencimento: '2027-01-05' }, 'Mariana');
  assert.deepEqual(pendenciasFinanceiroOK(o.lancamentos[0]), []); // sem item apropriado e mesmo assim pode
  o = marcarFinanceiroOK(o, 'n1', 'Mariana');
  assert.equal(o.lancamentos[0].pagamento.estado, 'financeiro-ok');
  assert.equal(o.lancamentos[0].pagamento.dataPagamento, undefined, 'Financeiro OK não é pago');
});

test('fluxo do boleto: a solicitar → solicitado → recebido → em conferência → confirmado → Financeiro OK → baixa', () => {
  let o = obraCom();
  o = definirStatusDocumento(o, 'n1', 'nf', 'Marcelo', '4521');
  o = definirDadosPagamento(o, 'n1', { formaPagamento: 'boleto', cnpjEmitente: CNPJ_SC }, 'Mariana');
  assert.equal(estadoCobranca(o.lancamentos[0]), 'a-solicitar');
  const mail = emailSolicitacao(o, o.lancamentos[0], { email: 'cobranca@tintas.com' });
  assert.match(mail.assunto, /NF 4521/);
  o = registrarSolicitacaoBoleto(o, 'n1', { para: mail.para }, 'Mariana');
  assert.equal(estadoCobranca(o.lancamentos[0]), 'solicitado');
  // duas parcelas; a segunda com beneficiário diferente
  o = salvarBoleto(o, 'n1', { parcela: '1/2', valor: 150000, vencimento: '2027-01-10', linhaDigitavel: linha({ valor: 150000, vencimento: '2027-01-10' }), cnpjBeneficiario: CNPJ_SC }, 'Mariana', { linhasEmUso: new Map() });
  const l2 = linha({ valor: 150000, vencimento: '2027-02-10', livre: '9999567890123456789012345' });
  o = salvarBoleto(o, 'n1', { parcela: '2/2', valor: 150000, vencimento: '2027-02-10', linhaDigitavel: l2, cnpjBeneficiario: CNPJ_RJ }, 'Mariana', { linhasEmUso: new Map() });
  assert.equal(estadoCobranca(o.lancamentos[0]), 'em-conferencia');
  assert.throws(() => marcarFinanceiroOK(o, 'n1', 'Mariana'), /divergência/);
  const b2 = o.lancamentos[0].boletos[1].id;
  assert.throws(() => confirmarCobranca(o, 'n1', b2, { contato: '' }, 'Mariana'), /contato/);
  o = confirmarCobranca(o, 'n1', b2, { contato: 'telefone do cadastro (47) 3333-0000', observacao: 'cobrança por factoring' }, 'Mariana');
  assert.equal(estadoCobranca(o.lancamentos[0]), 'conferido');
  o = marcarFinanceiroOK(o, 'n1', 'Mariana');
  assert.throws(() => darBaixa(o, 'n1', {}, 'Mariana'), /data efetiva/);
  assert.throws(() => darBaixa(o, 'n1', { dataPagamento: '2999-01-10' }, 'Mariana'), /futura/);
  o = darBaixa(o, 'n1', { dataPagamento: '2026-12-10' }, 'Mariana');
  assert.equal(o.lancamentos[0].pagamento.estado, 'pago');
  assert.throws(() => definirDadosPagamento(o, 'n1', { vencimento: '2027-01-11' }, 'Mariana'), /já pago/);
  o = desfazerPagamento(o, 'n1', 'Mariana');
  assert.equal(o.lancamentos[0].pagamento.estado, 'financeiro-ok');
  // duplicidade entre lançamentos
  assert.equal(linhasEmUso([o]).size, 2);
});

test('soma das parcelas diferente da NF impede Financeiro OK; linha inválida não aceita confirmação manual', () => {
  let o = obraCom();
  o = definirStatusDocumento(o, 'n1', 'nf', 'Marcelo', '4521');
  o = definirDadosPagamento(o, 'n1', { formaPagamento: 'boleto', cnpjEmitente: CNPJ_SC }, 'Mariana');
  o = salvarBoleto(o, 'n1', { valor: 100000, vencimento: '2027-01-10', linhaDigitavel: linha({ valor: 100000, vencimento: '2027-01-10' }), cnpjBeneficiario: CNPJ_SC }, 'Mariana', { linhasEmUso: new Map() });
  assert.match(pendenciasFinanceiroOK(o.lancamentos[0]).join(' '), /Soma das parcelas/);
  o = salvarBoleto(o, 'n1', { valor: 200000, vencimento: '2027-02-10', linhaDigitavel: '1234', cnpjBeneficiario: CNPJ_SC }, 'Mariana', { linhasEmUso: new Map() });
  assert.throws(() => confirmarCobranca(o, 'n1', o.lancamentos[0].boletos[1].id, { contato: 'tel' }, 'Mariana'), /não pode ser confirmada/);
});
