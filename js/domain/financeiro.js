// Ponte Compras → Financeiro (ata da reunião com a Mariana, 14/12).
// Tudo aqui roda no navegador, sem banco nem internet. Conciliação com a SEFAZ, DDA do banco,
// consulta oficial de CNPJ e acompanhamento de e-mail ficam para a fase 2 (servidor).
//
// Regras da ata:
//  - "Financeiro OK" quer dizer: compra e NF conferem e o vencimento está lançado. Não é pago nem
//    apropriado. A data efetiva do pagamento só entra na baixa.
//  - Nota não apropriada não bloqueia o financeiro; as verificações do boleto continuam valendo.
//  - Boleto: o dado decisivo é o CNPJ de quem recebe (beneficiário) contra o CNPJ do emitente da NF.
//    Divergência ou falta de confirmação nunca libera sozinha. Sem divergência, fica "Dados conferidos",
//    que NÃO autoriza pagamento.

import { STATUS_DOC } from './obra.js';

const agora = () => new Date().toISOString();
const limpo = (v) => String(v ?? '').trim();

// ---------- CPF / CNPJ (inclui o CNPJ alfanumérico, válido desde julho de 2026) ----------
export function normalizarDocumento(v) {
  return limpo(v).toUpperCase().replace(/[^0-9A-Z]/g, '');
}
const valorCaractere = (c) => c.charCodeAt(0) - 48; // regra da Receita: '0'..'9' = 0..9, 'A' = 17 ...

export function cnpjValido(v) {
  const c = normalizarDocumento(v);
  if (!/^[0-9A-Z]{12}\d{2}$/.test(c) || /^(\d)\1{13}$/.test(c)) return false;
  const dv = (base) => {
    let soma = 0, peso = 2;
    for (let i = base.length - 1; i >= 0; i--) { soma += valorCaractere(base[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = dv(c.slice(0, 12));
  const d2 = dv(c.slice(0, 12) + d1);
  return c.endsWith(`${d1}${d2}`);
}

export function cpfValido(v) {
  const c = normalizarDocumento(v);
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (n) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}

export const documentoFiscalValido = (v) => cnpjValido(v) || cpfValido(v);

// ---------- Linha digitável do boleto bancário (47 dígitos) ----------
function mod10(num) {
  let soma = 0, peso = 2;
  for (let i = num.length - 1; i >= 0; i--) {
    let p = Number(num[i]) * peso;
    if (p > 9) p = Math.floor(p / 10) + (p % 10);
    soma += p; peso = peso === 2 ? 1 : 2;
  }
  return (10 - (soma % 10)) % 10;
}
function mod11Boleto(num) {
  let soma = 0, peso = 2;
  for (let i = num.length - 1; i >= 0; i--) { soma += Number(num[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const dv = 11 - (soma % 11);
  return dv === 0 || dv === 10 || dv === 11 ? 1 : dv;
}

const somarDiasUTC = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const difDias = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);

// Fator de vencimento: dias desde 07/10/1997. Chegou a 9999 em 21/02/2025 e recomeçou em 1000
// no dia 22/02/2025. Escolhe o ciclo mais próximo da data de referência.
export function vencimentoDoFator(fator, referencia = agora().slice(0, 10)) {
  if (!fator) return null; // 0000 = boleto sem vencimento
  const ciclo1 = somarDiasUTC('1997-10-07', fator);
  const ciclo2 = fator >= 1000 ? somarDiasUTC('2025-02-22', fator - 1000) : null;
  if (!ciclo2) return ciclo1;
  return Math.abs(difDias(ciclo2, referencia)) <= Math.abs(difDias(ciclo1, referencia)) ? ciclo2 : ciclo1;
}

// Lê a linha digitável: confere os quatro dígitos verificadores e tira banco, valor e vencimento.
export function lerLinhaDigitavel(texto, referencia) {
  const d = String(texto ?? '').replace(/\D/g, '');
  if (!d) return { valida: false, erro: 'Informe a linha digitável.' };
  if (d.length === 48 && d[0] === '8') return { valida: false, arrecadacao: true, erro: 'Boleto de arrecadação (concessionária ou tributo): conferir manualmente.' };
  if (d.length !== 47) return { valida: false, erro: `A linha digitável do boleto bancário tem 47 dígitos; esta tem ${d.length}.` };
  const campos = [[d.slice(0, 9), d[9]], [d.slice(10, 20), d[20]], [d.slice(21, 31), d[31]]];
  const camposOk = campos.every(([n, dv]) => mod10(n) === Number(dv));
  const barras = d.slice(0, 4) + d[32] + d.slice(33, 47) + d.slice(4, 9) + d.slice(10, 20) + d.slice(21, 31);
  const geralOk = mod11Boleto(barras.slice(0, 4) + barras.slice(5)) === Number(d[32]);
  const fator = Number(d.slice(33, 37));
  const valor = Number(d.slice(37, 47)); // centavos
  if (!camposOk || !geralOk) return { valida: false, erro: 'Dígito verificador não confere: linha digitada errada ou adulterada.', digitos: d };
  return { valida: true, digitos: d, codigoBarras: barras, banco: d.slice(0, 3), valor, vencimento: vencimentoDoFator(fator, referencia), fator };
}

// ---------- Cobrança (boletos de um lançamento) ----------
export const ESTADO_COBRANCA = {
  'a-solicitar': 'A solicitar', solicitado: 'Solicitado', recebido: 'Recebido', 'em-conferencia': 'Em conferência', conferido: 'Dados conferidos',
};
export const ESTADO_PAGAMENTO = { aberto: 'Em aberto', 'financeiro-ok': 'Financeiro OK', pago: 'Pago' };

export const pagamentoDe = (l) => l.pagamento || { estado: 'aberto' };
export const boletosDe = (l) => l.boletos || [];

// Em que ponto da fila de boletos está o lançamento (só faz sentido para pagamento por boleto).
export function estadoCobranca(l) {
  if (l.formaPagamento !== 'boleto') return null;
  const bs = boletosDe(l);
  if (!bs.length) return l.cobranca?.solicitadoEm ? 'solicitado' : 'a-solicitar';
  if (bs.some((b) => b.conferencia?.resultado === 'divergente')) return 'em-conferencia';
  if (bs.some((b) => !b.conferencia || b.conferencia.resultado === 'pendente')) return 'recebido';
  return somaParcelas(l) === l.valor ? 'conferido' : 'em-conferencia';
}
export const somaParcelas = (l) => boletosDe(l).reduce((a, b) => a + (b.valor || 0), 0);

// Conferência automática de UM boleto (ata, item 5). Devolve itens ok/falha/aviso e o resultado.
//   ctx: { cnpjEmitente, cnpjEmpresa, valorNF, linhasEmUso: Map(digitos → descrição) }
export function conferirBoleto(boleto, ctx) {
  const itens = [];
  const ok = (t) => itens.push({ nivel: 'ok', texto: t });
  const falha = (t) => itens.push({ nivel: 'falha', texto: t });
  const aviso = (t) => itens.push({ nivel: 'aviso', texto: t });

  const linha = lerLinhaDigitavel(boleto.linhaDigitavel, boleto.vencimento || undefined);
  if (!linha.valida) falha(linha.erro);
  else {
    ok(`Linha digitável válida (banco ${linha.banco}).`);
    if (linha.valor !== boleto.valor) falha(`Valor na linha digitável (${(linha.valor / 100).toFixed(2)}) diferente do valor da parcela (${(boleto.valor / 100).toFixed(2)}).`);
    else ok('Valor da linha digitável confere com a parcela.');
    if (!linha.vencimento) aviso('Boleto sem vencimento na linha digitável.');
    else if (linha.vencimento !== boleto.vencimento) falha(`Vencimento na linha digitável (${linha.vencimento}) diferente do informado (${boleto.vencimento || 'vazio'}).`);
    else ok('Vencimento confere com a linha digitável.');
    const dup = ctx.linhasEmUso?.get(linha.digitos);
    if (dup) falha(`Boleto duplicado: a mesma linha digitável já está em ${dup}.`);
    else ok('Sem duplicidade nos lançamentos deste navegador.');
  }

  const benef = normalizarDocumento(boleto.cnpjBeneficiario);
  const emit = normalizarDocumento(ctx.cnpjEmitente);
  if (!benef) falha('Falta o CNPJ do beneficiário (quem recebe o dinheiro).');
  else if (!documentoFiscalValido(benef)) falha('CNPJ/CPF do beneficiário inválido.');
  else if (!emit) falha('Falta o CNPJ do emitente da NF: sem ele não dá para comparar com o beneficiário.');
  else if (benef !== emit) falha('CNPJ do beneficiário diferente do CNPJ do emitente da NF. Não liberar: confirmar a cobrança pelo contato conhecido do fornecedor.');
  else ok('CNPJ do beneficiário é o mesmo do emitente da NF.');

  if (boleto.cnpjPagador) {
    if (!ctx.cnpjEmpresa) aviso('CNPJ da Go! não configurado: pagador não conferido.');
    else if (normalizarDocumento(boleto.cnpjPagador) !== normalizarDocumento(ctx.cnpjEmpresa)) falha('Pagador do boleto não é a Go!.');
    else ok('Pagador é a Go!.');
  } else aviso('Pagador não informado.');

  if (!(boleto.valor > 0)) falha('Valor da parcela não informado.');
  const resultado = itens.some((i) => i.nivel === 'falha') ? 'divergente' : 'conferido';
  return { resultado, itens, em: agora() };
}

// ---------- operações no lançamento (imutáveis) ----------
function mudarLancamento(obra, id, fn) {
  let achou = false;
  const lancamentos = obra.lancamentos.map((l) => { if (l.id !== id) return l; achou = true; return fn(l); });
  if (!achou) throw new Error('Lançamento não encontrado.');
  return { ...obra, lancamentos };
}
const exigirQuem = (quem) => { const q = limpo(quem); if (!q) throw new Error('Informe quem está fazendo.'); return q; };
const bloqueadoSePago = (l) => { if (pagamentoDe(l).estado === 'pago') throw new Error('Lançamento já pago: desfaça a baixa antes de mudar.'); };

// NF recebida exige o número da nota (ata, item 1).
export function exigirNumeroNF(status, documento) {
  if (status === STATUS_DOC.NF && !/\d/.test(limpo(documento))) throw new Error('Para marcar NF recebida, informe o número da nota.');
}

export function definirDadosPagamento(obra, id, { formaPagamento, cnpjEmitente, vencimento }, quem) {
  const q = exigirQuem(quem);
  if (cnpjEmitente && !documentoFiscalValido(cnpjEmitente)) throw new Error('CNPJ/CPF do emitente inválido.');
  if (vencimento && !/^\d{4}-\d{2}-\d{2}$/.test(vencimento)) throw new Error('Vencimento inválido.');
  return mudarLancamento(obra, id, (l) => {
    bloqueadoSePago(l);
    return {
      ...l,
      ...(formaPagamento !== undefined ? { formaPagamento } : {}),
      ...(cnpjEmitente !== undefined ? { cnpjEmitente: normalizarDocumento(cnpjEmitente) } : {}),
      ...(vencimento !== undefined ? { vencimento: vencimento || null } : {}),
      // mudar dado conferido derruba o Financeiro OK
      pagamento: pagamentoDe(l).estado === 'financeiro-ok' ? { estado: 'aberto', desfeitoPor: q, desfeitoEm: agora() } : pagamentoDe(l),
      dadosPagamentoPor: q, dadosPagamentoEm: agora(),
    };
  });
}

// "Solicitar boleto": registra o pedido (o e-mail é aberto para a Mariana revisar e enviar).
export function registrarSolicitacaoBoleto(obra, id, { para }, quem) {
  const q = exigirQuem(quem);
  return mudarLancamento(obra, id, (l) => ({ ...l, cobranca: { ...(l.cobranca || {}), solicitadoEm: agora(), solicitadoPor: q, para: limpo(para) } }));
}

export function salvarBoleto(obra, id, boleto, quem, ctx) {
  const q = exigirQuem(quem);
  const b = {
    id: boleto.id || `bol-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    parcela: limpo(boleto.parcela), valor: boleto.valor, vencimento: boleto.vencimento || null,
    linhaDigitavel: String(boleto.linhaDigitavel ?? '').replace(/\D/g, ''), cnpjBeneficiario: normalizarDocumento(boleto.cnpjBeneficiario),
    cnpjPagador: normalizarDocumento(boleto.cnpjPagador), registradoPor: q, registradoEm: agora(),
  };
  if (!Number.isInteger(b.valor) || b.valor <= 0) throw new Error('Informe o valor da parcela.');
  return mudarLancamento(obra, id, (l) => {
    bloqueadoSePago(l);
    const conferencia = conferirBoleto(b, { ...ctx, cnpjEmitente: l.cnpjEmitente, valorNF: l.valor });
    const boletos = [...boletosDe(l).filter((x) => x.id !== b.id), { ...b, conferencia }];
    return { ...l, boletos, pagamento: pagamentoDe(l).estado === 'financeiro-ok' ? { estado: 'aberto' } : pagamentoDe(l) };
  });
}

export function removerBoleto(obra, id, boletoId, quem) {
  exigirQuem(quem);
  return mudarLancamento(obra, id, (l) => { bloqueadoSePago(l); return { ...l, boletos: boletosDe(l).filter((b) => b.id !== boletoId), pagamento: { estado: 'aberto' } }; });
}

// Divergência só sai com confirmação humana pelo contato conhecido do fornecedor (ata, item 5).
// Linha digitável inválida ou duplicada não tem confirmação: é corrigir ou descartar o boleto.
export function confirmarCobranca(obra, id, boletoId, { contato, observacao }, quem) {
  const q = exigirQuem(quem);
  if (!limpo(contato)) throw new Error('Informe por qual contato conhecido a cobrança foi confirmada.');
  return mudarLancamento(obra, id, (l) => ({
    ...l,
    boletos: boletosDe(l).map((b) => {
      if (b.id !== boletoId) return b;
      const graves = (b.conferencia?.itens || []).filter((i) => i.nivel === 'falha' && /linha digitada|duplicado|47 dígitos|Informe a linha/.test(i.texto));
      if (graves.length) throw new Error('Linha digitável inválida ou duplicada não pode ser confirmada: corrija ou remova o boleto.');
      return { ...b, conferencia: { ...b.conferencia, resultado: 'conferido', confirmadoManual: { por: q, em: agora(), contato: limpo(contato), observacao: limpo(observacao) } } };
    }),
  }));
}

// O que ainda impede o Financeiro OK (lista vazia = pode marcar).
export function pendenciasFinanceiroOK(l) {
  const p = [];
  if (l.statusDocumento !== STATUS_DOC.NF) p.push('A NF ainda não foi recebida.');
  else if (!/\d/.test(limpo(l.documento))) p.push('Falta o número da NF.');
  if (!l.formaPagamento) p.push('Informe a forma de pagamento.');
  if (l.formaPagamento === 'boleto') {
    const bs = boletosDe(l);
    if (!bs.length) p.push('Nenhum boleto registrado.');
    if (bs.some((b) => b.conferencia?.resultado !== 'conferido')) p.push('Há boleto com divergência ou sem conferência.');
    if (bs.length && somaParcelas(l) !== l.valor) p.push(`Soma das parcelas (${(somaParcelas(l) / 100).toFixed(2)}) diferente do valor da compra (${(l.valor / 100).toFixed(2)}).`);
    if (bs.some((b) => !b.vencimento)) p.push('Há parcela sem vencimento.');
  } else if (l.formaPagamento && !l.vencimento) p.push('Informe o vencimento.');
  return p;
}

export function marcarFinanceiroOK(obra, id, quem) {
  const q = exigirQuem(quem);
  return mudarLancamento(obra, id, (l) => {
    const p = pendenciasFinanceiroOK(l);
    if (p.length) throw new Error(p.join(' '));
    return { ...l, pagamento: { estado: 'financeiro-ok', okPor: q, okEm: agora() } };
  });
}

export function darBaixa(obra, id, { dataPagamento }, quem) {
  const q = exigirQuem(quem);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataPagamento || '')) throw new Error('Informe a data efetiva do pagamento.');
  if (dataPagamento > agora().slice(0, 10)) throw new Error('A baixa registra um pagamento já feito: a data não pode ser futura.');
  return mudarLancamento(obra, id, (l) => {
    if (pagamentoDe(l).estado !== 'financeiro-ok') throw new Error('Só dá baixa em lançamento com Financeiro OK.');
    return { ...l, pagamento: { ...pagamentoDe(l), estado: 'pago', dataPagamento, baixaPor: q, baixaEm: agora() } };
  });
}

export function desfazerPagamento(obra, id, quem) {
  const q = exigirQuem(quem);
  return mudarLancamento(obra, id, (l) => {
    const p = pagamentoDe(l);
    if (p.estado === 'pago') return { ...l, pagamento: { estado: 'financeiro-ok', okPor: p.okPor, okEm: p.okEm, baixaDesfeitaPor: q, baixaDesfeitaEm: agora() } };
    return { ...l, pagamento: { estado: 'aberto', desfeitoPor: q, desfeitoEm: agora() } };
  });
}

// Linhas digitáveis já usadas em todas as obras do navegador (para achar duplicidade).
export function linhasEmUso(obras, ignorar = null) {
  const m = new Map();
  for (const o of obras) for (const l of o.lancamentos) for (const b of boletosDe(l)) {
    if (b.id === ignorar || !b.linhaDigitavel) continue;
    m.set(b.linhaDigitavel, `${o.nome} · ${l.fornecedor} (${l.documento || 'sem doc.'})`);
  }
  return m;
}

// Texto do e-mail "Solicitar boleto" (a Mariana revisa antes de enviar).
export function emailSolicitacao(obra, l, fornecedor) {
  const valor = (l.valor / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  return {
    para: fornecedor?.email || '',
    assunto: `Solicitação de boleto · NF ${limpo(l.documento) || '(número)'} · Go! Build`,
    corpo: `Olá,\n\nPoderia nos enviar o boleto referente à NF ${limpo(l.documento) || '(número)'}, no valor de ${valor}${obra?.nome ? `, da obra ${obra.nome}` : ''}?\n\nSe houver mais de uma parcela, por favor envie todas com os vencimentos.\n\nObrigada,\nFinanceiro Go! Build`,
  };
}
