// Notas fiscais recebidas (NF-e e NFS-e), sem depender do Conta Azul.
// 1. lerNota: XML → resumo da nota (número, emitente, valor, itens, parcelas).
// 2. receberNotas: guarda na caixa de notas da empresa, sem repetir e sem perder o cancelamento.
// 3. acharCandidatos: sugere a compra já lançada que corresponde à nota. Quem aprova é a pessoa.
// 4. vincularNota: liga a nota à compra. Nota nunca cria gasto em dobro.
// Só o resumo fica guardado no navegador; os XMLs originais continuam na pasta da empresa.
import { STATUS_DOC, TIPO, registrarCompra } from './obra.js';
import { normalizarDocumento, pagamentoDe, boletosDe } from './financeiro.js';
import { acharFornecedor } from './cadastros.js';
import { semAcento } from './texto.js';
import { lerXML, filho, filhos, val, buscar } from './xml.js';

const agora = () => new Date().toISOString();
const centavos = (s) => { const n = Number(String(s ?? '').trim()); return Number.isFinite(n) && String(s ?? '').trim() ? Math.round(n * 100) : 0; };
const dia = (s) => { const m = String(s ?? '').match(/^(\d{4}-\d{2}-\d{2})/); return m ? m[1] : ''; };
const curto = (s, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const semZeros = (s) => String(s ?? '').replace(/\D/g, '').replace(/^0+/, '');
const doc = (no) => normalizarDocumento(val(no, 'CNPJ') || val(no, 'CPF') || val(no, 'Cnpj') || val(no, 'Cpf'));

// ---------- 1. leitura ----------
const base = (x) => ({ serie: '', itens: [], parcelas: [], completa: true, cancelada: false, devolucao: false, observacao: '', ...x });

function lerNFe(raiz) {
  const inf = buscar(raiz, 'infNFe');
  const chave = String(inf.atributos.Id || '').replace(/^NFe/, '') || val(buscar(raiz, 'infProt'), 'chNFe');
  if (!/^[0-9A-Z]{44}$/.test(chave)) throw new Error('NF-e sem chave de acesso.');
  const mod = val(inf, 'ide/mod');
  const emit = filho(inf, 'emit'), dest = filho(inf, 'dest');
  const cStat = val(buscar(raiz, 'infProt'), 'cStat');
  if (!buscar(raiz, 'infProt')) throw new Error('NF-e sem o protocolo de autorização da SEFAZ (peça o XML autorizado ao fornecedor).');
  return base({
    tipo: 'nota', chave, modelo: mod === '65' ? 'nfce' : 'nfe',
    numero: val(inf, 'ide/nNF'), serie: val(inf, 'ide/serie'), emissao: dia(val(inf, 'ide/dhEmi') || val(inf, 'ide/dEmi')),
    emitente: { documento: doc(emit), nome: curto(val(emit, 'xNome')), fantasia: curto(val(emit, 'xFant')), cidade: curto(val(emit, 'enderEmit/xMun')), uf: val(emit, 'enderEmit/UF') },
    destinatario: { documento: doc(dest), nome: curto(val(dest, 'xNome')) },
    valor: centavos(val(inf, 'total/ICMSTot/vNF')),
    itens: filhos(inf, 'det').slice(0, 200).map((d) => ({
      descricao: curto(val(d, 'prod/xProd'), 120), ncm: val(d, 'prod/NCM'), quantidade: Number(val(d, 'prod/qCom')) || 0, unidade: curto(val(d, 'prod/uCom'), 10), valor: centavos(val(d, 'prod/vProd')),
    })),
    parcelas: filhos(filho(inf, 'cobr'), 'dup').map((p, i) => ({ numero: val(p, 'nDup') || String(i + 1), vencimento: dia(val(p, 'dVenc')), valor: centavos(val(p, 'vDup')) })),
    devolucao: val(inf, 'ide/finNFe') === '4',
    cancelada: ['101', '151', '155'].includes(cStat),
    observacao: curto(val(inf, 'infAdic/infCpl'), 400),
  });
}

// Resumo que a SEFAZ entrega antes da Ciência da Operação: dá para achar a compra, mas não traz itens nem parcelas.
function lerResumo(raiz) {
  const r = buscar(raiz, 'resNFe');
  const chave = val(r, 'chNFe');
  if (!/^[0-9A-Z]{44}$/.test(chave)) throw new Error('Resumo de NF-e sem chave.');
  return base({
    tipo: 'nota', chave, modelo: 'nfe', numero: String(Number(chave.slice(25, 34))), serie: String(Number(chave.slice(22, 25))), emissao: dia(val(r, 'dhEmi')),
    emitente: { documento: doc(r) || chave.slice(6, 20), nome: curto(val(r, 'xNome')), fantasia: '', cidade: '', uf: '' },
    destinatario: { documento: '', nome: '' }, valor: centavos(val(r, 'vNF')), completa: false,
    cancelada: val(r, 'cSitNFe') === '3',
  });
}

function lerNFSeNacional(raiz) {
  const inf = buscar(raiz, 'infNFSe');
  const dps = buscar(inf, 'infDPS');
  const emit = filho(inf, 'emit') || filho(dps, 'prest'), toma = filho(dps, 'toma');
  const bruto = centavos(val(dps, 'valores/vServPrest/vServ')), liquido = centavos(val(inf, 'valores/vLiq'));
  const numero = val(inf, 'nNFSe');
  const chave = String(inf.atributos.Id || '').replace(/^NFS/, '') || `NFSE-${doc(emit)}-${numero}`;
  return base({
    tipo: 'nota', chave, modelo: 'nfse', numero, emissao: dia(val(dps, 'dhEmi') || val(inf, 'dhProc')),
    emitente: { documento: doc(emit), nome: curto(val(emit, 'xNome')), fantasia: curto(val(emit, 'xFant')), cidade: curto(val(inf, 'xLocEmi')), uf: val(emit, 'enderNac/UF') },
    destinatario: { documento: doc(toma), nome: curto(val(toma, 'xNome')) },
    valor: bruto || liquido, valorLiquido: liquido && liquido !== bruto ? liquido : undefined,
    itens: [{ descricao: curto(val(dps, 'serv/cServ/xDescServ'), 300), ncm: '', quantidade: 1, unidade: 'serviço', valor: bruto || liquido }],
  });
}

// Layout antigo das prefeituras (ABRASF), para notas de serviço de antes do padrão nacional.
function lerNFSeAbrasf(raiz) {
  const inf = buscar(raiz, 'InfNfse');
  const prest = buscar(inf, 'PrestadorServico') || buscar(inf, 'Prestador'), toma = buscar(inf, 'TomadorServico') || buscar(inf, 'Tomador');
  const serv = buscar(inf, 'Servico');
  const numero = val(inf, 'Numero');
  const docP = doc(buscar(prest, 'CpfCnpj') || buscar(prest, 'IdentificacaoPrestador')) || doc(prest);
  const bruto = centavos(buscar(serv, 'ValorServicos')?.texto), liquido = centavos(buscar(inf, 'ValorLiquidoNfse')?.texto);
  return base({
    tipo: 'nota', chave: `NFSE-${docP}-${numero}`, modelo: 'nfse', numero, emissao: dia(val(inf, 'DataEmissao')),
    emitente: { documento: docP, nome: curto(buscar(prest, 'RazaoSocial')?.texto), fantasia: curto(buscar(prest, 'NomeFantasia')?.texto), cidade: '', uf: curto(buscar(prest, 'Uf')?.texto, 2) },
    destinatario: { documento: doc(buscar(toma, 'CpfCnpj')), nome: curto(buscar(toma, 'RazaoSocial')?.texto) },
    valor: bruto || liquido, valorLiquido: liquido && liquido !== bruto ? liquido : undefined,
    itens: [{ descricao: curto(buscar(serv, 'Discriminacao')?.texto, 300), ncm: '', quantidade: 1, unidade: 'serviço', valor: bruto || liquido }],
    cancelada: !!buscar(raiz, 'NfseCancelamento'),
  });
}

function lerEvento(raiz) {
  const chave = (buscar(raiz, 'chNFe') || buscar(raiz, 'chNFSe'))?.texto.trim() || '';
  const codigo = buscar(raiz, 'tpEvento')?.texto.trim() || '';
  // 110111 cancelamento, 110112 cancelamento por substituição; e101101/e105102 = cancelamentos da NFS-e nacional.
  const cancela = ['110111', '110112'].includes(codigo) || !!(buscar(raiz, 'e101101') || buscar(raiz, 'e105102'));
  const em = buscar(raiz, 'dhRegEvento') || buscar(raiz, 'dhEvento');
  return { tipo: 'evento', chave, codigo, cancela, resposta: RESPOSTAS[codigo] ? codigo : null, data: dia(em?.texto.trim() || '') };
}

export function lerNota(xml) {
  const raiz = lerXML(xml);
  if (buscar(raiz, 'infNFe')) return lerNFe(raiz);
  if (buscar(raiz, 'resNFe')) return lerResumo(raiz);
  if (buscar(raiz, 'infNFSe')) return lerNFSeNacional(raiz);
  if (buscar(raiz, 'InfNfse')) return lerNFSeAbrasf(raiz);
  if (['procEventoNFe', 'resEvento', 'evento', 'infPedReg'].some((k) => buscar(raiz, k))) return lerEvento(raiz);
  if (buscar(raiz, 'infCte')) throw new Error('É um CT-e (frete), que ainda não entra aqui.');
  throw new Error('XML não reconhecido: esperava NF-e ou NFS-e.');
}

// ---------- resposta final à SEFAZ (manifestação do destinatário) ----------
// Ajuste SINIEF 07/2005, cláusula 15ª-C (redação do Ajuste 14/2026, desde 1/6/2026): até 90 dias da autorização.
// Quem envia é o captador, no computador do certificado, e só depois do OK do contador.
export const RESPOSTAS = { 210200: 'Confirmar a compra', 210220: 'Não conheço esta compra', 210240: 'A compra não aconteceu' };
export const PRAZO_RESPOSTA = 90;
export function diasParaResponder(nota, hoje = agora().slice(0, 10)) {
  if (nota.modelo !== 'nfe' || !nota.emissao) return null;
  return PRAZO_RESPOSTA - Math.round((Date.parse(hoje) - Date.parse(nota.emissao)) / 864e5);
}
export const podeResponder = (n, situacao) => n.modelo === 'nfe' && !['cancelada', 'cancelada-ligada', 'propria'].includes(situacao) && !n.resposta?.registradaEm;
export function definirResposta(caixa, chaves, { tipo, justificativa = '' }, quem) {
  const q = String(quem ?? '').trim();
  if (!q) throw new Error('Informe quem está respondendo.');
  const alvo = new Set([].concat(chaves));
  if (tipo && !RESPOSTAS[tipo]) throw new Error('Resposta desconhecida.');
  const j = curto(justificativa, 255);
  if (String(tipo) === '210240' && j.length < 15) throw new Error('Explique em pelo menos 15 letras por que a compra não aconteceu (a SEFAZ exige).');
  return caixa.map((n) => {
    if (!alvo.has(n.chave) || n.modelo !== 'nfe' || n.resposta?.registradaEm) return n;
    const { resposta, ...x } = n;
    return tipo ? { ...x, resposta: { tipo: String(tipo), justificativa: j, por: q, em: agora() } } : x;
  });
}
export const respostasProntas = (caixa) => caixa.filter((n) => n.resposta && !n.resposta.registradaEm && !n.cancelada);
// Arquivo que o captador lê: chave;evento;justificativa (sem acento e sem ponto e vírgula).
export const arquivoDeRespostas = (caixa) => ['chave;evento;justificativa', ...respostasProntas(caixa).map((n) => [n.chave, n.resposta.tipo, String(n.resposta.justificativa || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w .,()/-]+/g, ' ').replace(/ +/g, ' ').trim()].join(';'))].join('\r\n') + '\r\n';

// ---------- lista do mês para o contador ----------
const SITUACAO_CONTADOR = { conciliada: 'Ligada à compra', conferir: 'Para conferir', ignorada: 'Fora das obras', cancelada: 'Cancelada', 'cancelada-ligada': 'Cancelada (havia compra)', propria: 'Emitida pela empresa' };
export const mesesDasNotas = (caixa) => [...new Set(caixa.map((n) => String(n.emissao || '').slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)))].sort().reverse();
export function listaDoContador(caixa, vinculos, mes, cnpjEmpresa = '') {
  const pontuar = (d) => (/^\w{14}$/.test(d) ? d.replace(/(..)(...)(...)(....)(..)/, '$1.$2.$3/$4-$5') : /^\d{11}$/.test(d) ? d.replace(/(...)(...)(...)(..)/, '$1.$2.$3-$4') : d);
  const real = (c) => (c / 100).toFixed(2).replace('.', ',');
  const data = (d) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
  const linhas = caixa.filter((n) => String(n.emissao || '').startsWith(mes)).sort((a, b) => a.emissao.localeCompare(b.emissao) || String(a.numero).localeCompare(String(b.numero), 'pt', { numeric: true }))
    .map((n) => {
      const v = vinculos.get(n.chave) || [], sit = situacaoDaNota(n, vinculos, cnpjEmpresa);
      const pagos = v.map((x) => x.lancamento.pagamento).filter((p) => p?.estado === 'pago');
      return [data(n.emissao), { nfe: 'NF-e', nfce: 'Cupom', nfse: 'NFS-e' }[n.modelo] || '', n.numero, n.serie || '', pontuar(n.emitente.documento), n.emitente.nome || n.emitente.fantasia, real(n.valor), SITUACAO_CONTADOR[sit],
        [...new Set(v.map((x) => x.obra.nome))].join(', ') || n.ignorada?.motivo || '', v.length && pagos.length === v.length ? data(pagos.map((p) => p.dataPagamento).sort().pop()) : '', n.completa ? 'completa' : 'só resumo', n.resposta ? `${RESPOSTAS[n.resposta.tipo]}${n.resposta.registradaEm ? '' : ' (a enviar)'}` : '', n.chave.replace(/(.{4})(?=.)/g, '$1 ')]; // em blocos, como no DANFE: o Excel não vira número
    });
  return [['Emissão', 'Tipo', 'Número', 'Série', 'CNPJ/CPF do emitente', 'Emitente', 'Valor (R$)', 'Situação', 'Obra ou motivo', 'Pago em', 'XML', 'Resposta à SEFAZ', 'Chave de acesso'], ...linhas];
}

// ---------- 2. caixa de notas ----------
export function receberNotas(caixa, documentos) {
  const m = new Map(caixa.map((n) => [n.chave, n]));
  const r = { novas: 0, completadas: 0, repetidas: 0, canceladas: 0 };
  for (const d of documentos.filter((x) => x.tipo === 'nota')) {
    const { tipo, ...n } = d;
    const antiga = m.get(n.chave);
    if (!antiga) { m.set(n.chave, { ...n, recebidaEm: agora() }); r.novas += 1; if (n.cancelada) r.canceladas += 1; continue; }
    const completa = n.completa && !antiga.completa;
    if (completa) r.completadas += 1; else r.repetidas += 1;
    if (n.cancelada && !antiga.cancelada) r.canceladas += 1;
    m.set(n.chave, { ...antiga, ...(completa ? n : {}), cancelada: antiga.cancelada || n.cancelada });
  }
  for (const e of documentos.filter((x) => x.tipo === 'evento' && x.cancela)) {
    const n = m.get(e.chave);
    if (n && !n.cancelada) { m.set(e.chave, { ...n, cancelada: true }); r.canceladas += 1; }
  }
  // comprovante de que a SEFAZ registrou a resposta final (gravado pelo captador)
  for (const e of documentos.filter((x) => x.tipo === 'evento' && x.resposta)) {
    const n = m.get(e.chave);
    if (n) m.set(e.chave, { ...n, resposta: { ...(n.resposta?.tipo === e.resposta ? n.resposta : {}), tipo: e.resposta, registradaEm: e.data || agora().slice(0, 10) } });
  }
  return { caixa: [...m.values()], resumo: r };
}

export function ignorarNota(caixa, chave, motivo, quem) {
  const q = String(quem ?? '').trim();
  if (!q) throw new Error('Informe quem está fazendo.');
  if (!String(motivo ?? '').trim()) throw new Error('Diga o motivo (ex.: escritório, outra empresa).');
  return caixa.map((n) => (n.chave === chave ? { ...n, ignorada: { motivo: curto(motivo), por: q, em: agora() } } : n));
}
export const voltarNota = (caixa, chave) => caixa.map((n) => { if (n.chave !== chave) return n; const { ignorada, ...x } = n; return x; });

// Onde a nota está ligada. A compra é a fonte da verdade (sem cópia na caixa).
export function vinculosPorChave(obras) {
  const m = new Map();
  for (const o of obras) for (const l of o.lancamentos) if (l.nota?.chave) { if (!m.has(l.nota.chave)) m.set(l.nota.chave, []); m.get(l.nota.chave).push({ obra: o, lancamento: l }); }
  return m;
}

export function situacaoDaNota(nota, vinculos, cnpjEmpresa = '') {
  const ligada = vinculos.has(nota.chave);
  if (nota.cancelada) return ligada ? 'cancelada-ligada' : 'cancelada';
  if (ligada) return 'conciliada';
  if (nota.ignorada) return 'ignorada';
  if (cnpjEmpresa && nota.emitente.documento === normalizarDocumento(cnpjEmpresa)) return 'propria';
  return 'conferir';
}

// ---------- 3. sugestão de par ----------
const VAZIAS = new Set(['ltda', 'eireli', 'comercio', 'comercial', 'industria', 'servicos', 'servico', 'materiais', 'material', 'mat', 'construcao', 'construcoes', 'distribuidora', 'brasil', 'cia', 'epp', 'dos', 'das', 'para', 'sociedade', 'empresa']);
const palavras = (s) => semAcento(s).replace(/\d+\s*[-/]\s*\d+/g, ' ').split(/[^a-z0-9]+/).filter((p) => p.length >= 3 && !VAZIAS.has(p) && !/^\d+$/.test(p));
const parecidas = (A, B) => A.some((x) => B.some((y) => x === y || (x.length >= 5 && y.length >= 5 && (x.startsWith(y) || y.startsWith(x)))));
export const nomesParecidos = (a, b) => parecidas(palavras(a), palavras(b));

// Prepara as compras uma vez só (nomes, CNPJ, número) para comparar com muitas notas sem travar a tela.
export function indexarCompras(obras, fornecedores = []) {
  const indice = [];
  for (const obra of obras) {
    for (const l of obra.lancamentos) {
      if (l.tipo !== TIPO.REALIZADO || l.nota) continue;
      const cad = acharFornecedor(fornecedores, l.fornecedor);
      indice.push({
        obra, l, numero: semZeros(l.documento), cnpj: l.cnpjEmitente || cad?.documento || '',
        proprias: palavras(l.fornecedor), nomes: [l.fornecedor, cad?.nome, cad?.nomeFantasia].filter(Boolean).flatMap(palavras),
      });
    }
  }
  return indice;
}

// Uma nota pode corresponder a várias linhas: a planilha lança cada parcela da mesma NF numa linha.
// Então as compras com o mesmo número de nota e fornecedor são somadas antes de comparar.
export function acharCandidatos(nota, indice) {
  const numero = semZeros(nota.numero);
  const daNota = [nota.emitente.nome, nota.emitente.fantasia].flatMap(palavras);
  const valores = [nota.valor, nota.valorLiquido].filter(Boolean);
  const grupos = [];
  const porNumero = new Map();
  for (const x of indice) {
    const { obra, l } = x;
    const mesmoNumero = !!numero && x.numero === numero;
    const k = mesmoNumero ? `${obra.id}|${x.proprias.join(' ')}` : null;
    if (k !== null && porNumero.has(k)) { const g = porNumero.get(k); g.lancamentos.push(l); g.soma += l.valor; continue; }
    const g = {
      obra, lancamentos: [l], soma: l.valor, mesmoNumero,
      mesmoCnpj: !!x.cnpj && x.cnpj === nota.emitente.documento, cnpjDiferente: !!x.cnpj && x.cnpj !== nota.emitente.documento,
      mesmoNome: parecidas(daNota, x.nomes), data: l.data || '',
    };
    if (k !== null) porNumero.set(k, g);
    grupos.push(g);
  }
  const pontuados = [];
  for (const g of grupos) {
    const dif = valores.length ? valores.map((v) => g.soma - v).sort((a, b) => Math.abs(a) - Math.abs(b))[0] : g.soma;
    const exato = Math.abs(dif) <= g.lancamentos.length; // 1 centavo de arredondamento por linha
    const perto = Math.abs(dif) <= Math.max(100, nota.valor * 0.02);
    const identifica = g.mesmoNumero || g.mesmoCnpj || g.mesmoNome;
    if (!((perto && identifica) || exato || (g.mesmoNumero && (g.mesmoCnpj || g.mesmoNome)))) continue;
    let pontos = (g.mesmoNumero ? 50 : 0) + (g.mesmoCnpj ? 40 : 0) + (g.mesmoNome ? 20 : 0) + (exato ? 30 : perto ? 12 : 0) - (g.cnpjDiferente ? 40 : 0);
    if (g.data && nota.emissao && Math.abs(Date.parse(g.data) - Date.parse(nota.emissao)) <= 15 * 864e5) pontos += 5;
    const porque = [
      g.mesmoNumero ? 'mesmo número de nota' : '', g.mesmoCnpj ? 'mesmo CNPJ' : g.cnpjDiferente ? 'CNPJ DIFERENTE do cadastro' : '',
      g.mesmoNome ? 'nome parecido' : '', exato ? 'mesmo valor' : `valor difere`, g.lancamentos.length > 1 ? `soma de ${g.lancamentos.length} linhas` : '',
    ].filter(Boolean);
    pontuados.push({ ...g, dif: exato ? 0 : dif, exato, pontos, porque });
  }
  pontuados.sort((a, b) => b.pontos - a.pontos);
  const soValor = pontuados.filter((g) => !(g.mesmoNumero || g.mesmoCnpj || g.mesmoNome));
  const lista = soValor.length > 3 ? pontuados.filter((g) => !soValor.includes(g)) : pontuados; // valor comum demais não ajuda
  // "certo" = valor igual + número ou CNPJ, sem concorrente à altura. Ainda assim a pessoa aprova.
  const [a, b] = lista;
  if (a) a.certo = a.exato && (a.mesmoNumero || a.mesmoCnpj) && !a.cnpjDiferente && (a.mesmoNumero || a.mesmoNome) && (!b || a.pontos - b.pontos >= 15);
  return lista.slice(0, 6);
}

// ---------- 4. vínculo ----------
export const documentoDaNota = (n) => `${n.modelo === 'nfse' ? 'NFS-e' : n.modelo === 'nfce' ? 'CF' : 'NF'} ${n.numero}`;

export function vincularNota(obra, nota, ids, quem) {
  const q = String(quem ?? '').trim();
  if (!q) throw new Error('Informe quem está aprovando.');
  if (nota.cancelada) throw new Error('Esta nota foi cancelada na SEFAZ. Não dá para ligar a uma compra.');
  const alvo = obra.lancamentos.filter((l) => ids.includes(l.id));
  if (!alvo.length || alvo.length !== ids.length) throw new Error('Compra não encontrada nesta obra.');
  for (const l of alvo) {
    if (l.nota && l.nota.chave !== nota.chave) throw new Error(`A compra de ${l.fornecedor} já está ligada a outra nota (${l.nota.numero}).`);
    const outro = l.cnpjEmitente && nota.emitente.documento && l.cnpjEmitente !== nota.emitente.documento;
    if (outro && (boletosDe(l).length || pagamentoDe(l).estado !== 'aberto')) throw new Error('O CNPJ desta nota é diferente do CNPJ usado para conferir o pagamento desta compra. Confira em Contas a pagar antes de ligar.');
  }
  const porParcela = alvo.length > 1 && alvo.length === nota.parcelas.length;
  return {
    ...obra,
    lancamentos: obra.lancamentos.map((l) => {
      const i = ids.indexOf(l.id);
      if (i < 0) return l;
      const venc = porParcela ? nota.parcelas[i].vencimento : nota.parcelas.length ? nota.parcelas[0].vencimento : '';
      return {
        ...l,
        documento: documentoDaNota(nota), statusDocumento: STATUS_DOC.NF,
        documentoAnterior: l.nota ? l.documentoAnterior : { documento: l.documento, statusDocumento: l.statusDocumento, cnpjEmitente: l.cnpjEmitente || '', vencimento: l.vencimento || null },
        cnpjEmitente: nota.emitente.documento || l.cnpjEmitente || '',
        ...(!l.vencimento && venc && pagamentoDe(l).estado === 'aberto' ? { vencimento: venc } : {}),
        nota: {
          chave: nota.chave, numero: nota.numero, emissao: nota.emissao, emitente: nota.emitente.nome, valor: nota.valor,
          parcelas: porParcela ? [nota.parcelas[i]] : nota.parcelas, conciliadaPor: q, conciliadaEm: agora(),
        },
      };
    }),
  };
}

export function desvincularNota(obra, chave, quem) {
  if (!String(quem ?? '').trim()) throw new Error('Informe quem está fazendo.');
  return {
    ...obra,
    lancamentos: obra.lancamentos.map((l) => {
      if (l.nota?.chave !== chave) return l;
      if (pagamentoDe(l).estado !== 'aberto') throw new Error('Esta compra já tem Financeiro OK ou baixa. Desfaça em Contas a pagar antes.');
      const { nota, documentoAnterior, ...resto } = l;
      return { ...resto, ...(documentoAnterior || {}) };
    }),
  };
}

// Nota sem compra lançada: vira uma compra nova, já ligada à nota.
export function compraDaNota(obra, nota, quem, aplicacoes = []) {
  const nova = registrarCompra(obra, {
    data: nota.emissao || undefined, fornecedor: nota.emitente.fantasia || nota.emitente.nome || nota.emitente.documento,
    documento: documentoDaNota(nota), statusDocumento: STATUS_DOC.NF, valor: nota.valor, aplicacoes,
    observacao: nota.itens.slice(0, 3).map((i) => i.descricao).filter(Boolean).join('; ').slice(0, 160),
  }, quem);
  const l = nova.lancamentos[nova.lancamentos.length - 1];
  return { obra: vincularNota(nova, nota, [l.id], quem), lancamentoId: l.id };
}
