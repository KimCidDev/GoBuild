// Boletos e pagamentos (ata com a Mariana, 14/12): da NF recebida até a baixa, com a conferência
// antifraude do boleto feita aqui mesmo, sem banco nem internet.
import {
  ESTADO_COBRANCA, ESTADO_PAGAMENTO, estadoCobranca, pagamentoDe, boletosDe, somaParcelas, lerLinhaDigitavel,
  definirDadosPagamento, registrarSolicitacaoBoleto, salvarBoleto, removerBoleto, confirmarCobranca,
  pendenciasFinanceiroOK, marcarFinanceiroOK, darBaixa, desfazerPagamento, linhasEmUso, emailSolicitacao, normalizarDocumento,
} from '../domain/financeiro.js';
import { STATUS_DOC, ROTULO_DOC, FORMAS_PAGAMENTO, definirStatusDocumento } from '../domain/obra.js';
import { acharFornecedor } from '../domain/cadastros.js';
import { brl, numero, lerValorDigitado } from '../domain/dinheiro.js';
import { semAcento } from '../domain/texto.js';
import { store } from '../store.js';
import { esc, cls, seg, ligarSeg, ligarBusca, dataBR, dataCurta, fmtDoc as fmtDocumento } from '../ui/html.js';

const fmtDoc = (d) => fmtDocumento(normalizarDocumento(d));

let filtro = 'definir';
let busca = '';

// Em que aba da fila o lançamento está. Só entram compras com NF recebida (compra × NF).
export function etapaFinanceira(l) {
  const pg = pagamentoDe(l).estado;
  if (pg === 'pago') return 'pago';
  if (pg === 'financeiro-ok') return 'ok';
  if (!l.formaPagamento) return 'definir';
  if (l.formaPagamento === 'boleto') {
    const e = estadoCobranca(l);
    if (e !== 'conferido') return e;
  }
  return pendenciasFinanceiroOK(l).length ? 'pendente' : 'pronto';
}
const ABAS = [
  ['definir', 'Definir pagamento'], ['a-solicitar', 'Boleto a solicitar'], ['solicitado', 'Solicitado'], ['recebido', 'Recebido'],
  ['em-conferencia', 'Em conferência'], ['pendente', 'Com pendência'], ['pronto', 'Pronto p/ Financeiro OK'], ['ok', 'Financeiro OK'], ['pago', 'Pagos'],
];
const COR_ETAPA = { 'em-conferencia': 's-estouro', recebido: 's-perto', 'a-solicitar': 's-perto', solicitado: 's-semdata', pendente: 's-perto', pronto: 's-ok', ok: 's-nf', pago: 's-nf', definir: 's-semdata' };
const ROTULO_ETAPA = Object.fromEntries(ABAS);

export function contarFila(obra) {
  const c = Object.fromEntries(ABAS.map(([k]) => [k, 0]));
  for (const l of obra.lancamentos) if (l.statusDocumento === STATUS_DOC.NF) c[etapaFinanceira(l)] += 1;
  return c;
}

export function modBoletos(alvo, obra, ctx) {
  const comNF = obra.lancamentos.filter((l) => l.statusDocumento === STATUS_DOC.NF);
  const c = contarFila(obra);
  const semNF = obra.lancamentos.length - comNF.length;
  const b = semAcento(busca);
  const lista = comNF.filter((l) => etapaFinanceira(l) === filtro && (!b || semAcento(`${l.fornecedor} ${l.documento}`).includes(b)));
  alvo.innerHTML = `
    <div class="card passos"><strong>Como funciona</strong> — cada compra com NF passa por 4 passos, da esquerda para a direita:
      <ol><li><strong>Definir pagamento:</strong> boleto, Pix, cartão ou caixinha, e o vencimento.</li>
        <li><strong>Boleto:</strong> pedir ao fornecedor, registrar o que chegou; o sistema confere se é verdadeiro (CNPJ de quem recebe = CNPJ da NF, valor, vencimento, sem duplicidade).</li>
        <li><strong>Financeiro OK:</strong> está tudo certo para pagar (ainda não foi pago).</li>
        <li><strong>Baixa:</strong> depois de pagar, informar a data do pagamento.</li></ol>
      <span class="mudo peq">Não paga nada e não substitui o banco: é a lista de contas a pagar de cada obra. Nota ainda não apropriada não trava.</span></div>
    <div class="barra-ferr" style="flex-wrap:wrap">${seg('filtroFin', filtro, ABAS.map(([k, r]) => [k, `${r} (${c[k]})`]))}</div>
    <div class="barra-ferr"><input type="search" id="buscaFin" placeholder="Fornecedor ou nº da NF" value="${esc(busca)}" style="width:260px">
      <span class="mudo peq">${comNF.length} compras com NF recebida · ${semNF} ainda sem NF (ficam em Documentos das notas)</span></div>
    <div class="tabela-wrap"><table data-tabela="contas">
      <thead><tr><th>Fornecedor</th><th>NF</th><th class="num">Valor (R$)</th><th>Pagamento</th><th>Vencimento</th><th>Situação</th><th>Apropriação</th></tr></thead>
      <tbody>${lista.map((l) => {
        const bs = boletosDe(l);
        const venc = l.formaPagamento === 'boleto' ? bs.map((x) => dataCurta(x.vencimento)).filter(Boolean).join(', ') : dataCurta(l.vencimento);
        const vencPrimeiro = l.formaPagamento === 'boleto' ? bs.map((x) => x.vencimento).filter(Boolean).sort()[0] : l.vencimento;
        const et = etapaFinanceira(l);
        return `<tr class="folha" data-fin="${esc(l.id)}"><td>${esc(l.fornecedor)}</td><td class="nw">${esc(l.documento)}</td><td class="num">${numero(l.valor)}</td>
          <td>${l.formaPagamento ? esc(FORMAS_PAGAMENTO[l.formaPagamento]) : '<span class="mudo">—</span>'}${bs.length ? ` <span class="mudo peq">${bs.length} parc.</span>` : ''}</td>
          <td class="nw" data-v="${esc(vencPrimeiro || '')}">${venc || '<span class="mudo">—</span>'}</td>
          <td><span class="pill ${COR_ETAPA[et]}">${esc(ROTULO_ETAPA[et])}</span>${pagamentoDe(l).dataPagamento ? ` <span class="mudo peq">${dataCurta(pagamentoDe(l).dataPagamento)}</span>` : ''}</td>
          <td>${l.aplicacoes.length ? '<span class="mudo peq">apropriada</span>' : '<span class="pill s-semdata">Não apropriada</span>'}</td></tr>`;
      }).join('') || '<tr><td colspan="7" class="vazio">Nada nesta etapa.</td></tr>'}</tbody>
    </table></div>`;
  ligarSeg(alvo, 'filtroFin', (v) => { filtro = v; modBoletos(alvo, store.obter(obra.id), ctx); });
  ligarBusca('buscaFin', (v) => { busca = v; modBoletos(alvo, store.obter(obra.id), ctx); });
  alvo.querySelectorAll('[data-fin]').forEach((tr) => tr.addEventListener('click', () => gavetaFinanceiro(obra.id, tr.dataset.fin, ctx)));
}

function blocoConferencia(b) {
  const conf = b.conferencia;
  if (!conf) return '';
  const icone = { ok: '✓', falha: '✕', aviso: '!' };
  return `<ul class="conf-lista">${conf.itens.map((i) => `<li class="c-${cls(i.nivel)}"><span>${icone[i.nivel]}</span>${esc(i.texto)}</li>`).join('')}</ul>
    ${conf.confirmadoManual ? `<div class="mudo peq">Divergência confirmada por ${esc(conf.confirmadoManual.por)} em ${dataBR(conf.confirmadoManual.em)}, pelo contato: ${esc(conf.confirmadoManual.contato)}${conf.confirmadoManual.observacao ? ` · ${esc(conf.confirmadoManual.observacao)}` : ''}</div>` : ''}`;
}

export function gavetaFinanceiro(obraId, lancId, ctx) {
  const { abrirGaveta, fecharGaveta, gravar, render } = ctx;
  const obra = store.obter(obraId);
  const l = obra?.lancamentos.find((x) => x.id === lancId);
  if (!l) return;
  const forn = acharFornecedor(store.fornecedores(), l.fornecedor);
  const cnpjEmit = l.cnpjEmitente || forn?.documento || '';
  const pg = pagamentoDe(l);
  const bs = boletosDe(l);
  const pend = pendenciasFinanceiroOK({ ...l, cnpjEmitente: cnpjEmit });
  const empresa = store.empresa();
  const reabrir = () => { render(); gavetaFinanceiro(obraId, lancId, ctx); };
  const quem = () => {
    const q = g.querySelector('#quemFin').value.trim();
    if (!q) { erro('Informe quem está fazendo.'); return null; }
    store.definirUsuario(q); return q;
  };
  const erro = (m) => { g.querySelector('#erroFin').innerHTML = `<div class="erros">${esc(m)}</div>`; g.querySelector('#erroFin').scrollIntoView({ block: 'nearest' }); };
  const tentar = (fn) => { const q = quem(); if (!q) return; try { if (gravar(fn(store.obter(obraId), q))) reabrir(); } catch (e) { erro(e.message); } };
  const travado = pg.estado === 'pago';

  const g = abrirGaveta(`
    <header><div><div class="mudo peq">${esc(obra.nome)} · Financeiro</div><h2>${esc(l.fornecedor)}</h2>
      <div class="mudo peq">${esc(ROTULO_DOC[l.statusDocumento] || '')}${l.documento ? ` · ${esc(l.documento)}` : ''} · ${brl(l.valor)}
        ${l.aplicacoes.length ? '' : ' · <span class="pill s-semdata">Não apropriada</span> <span class="mudo">(não bloqueia o financeiro)</span>'}</div></div>
      <button class="fechar" aria-label="Fechar">×</button></header>
    <div class="corpo">
      ${l.statusDocumento !== STATUS_DOC.NF ? `<div class="sugere"><span>Esta compra ainda não tem NF recebida. Para entrar no financeiro, informe o número da nota.</span></div>
        <div class="linha-doc"><input type="text" id="numNF" value="${esc(/\d/.test(l.documento || '') ? l.documento : '')}" placeholder="Nº da NF" style="width:140px"><button class="btn" id="marcaNF">Marcar NF recebida</button></div>` : ''}
      ${!forn ? `<div class="sugere"><span>⚠ Fornecedor não cadastrado. Sem cadastro, o CNPJ do emitente e o e-mail para pedir boleto precisam ser informados à mão. <a href="#/fornecedores">Cadastrar →</a></span></div>` : ''}

      <h3>Pagamento</h3>
      <div class="grade-campos">
        <div class="campo"><label for="fForma">Forma</label><select id="fForma" ${travado ? 'disabled' : ''}><option value="">—</option>${Object.entries(FORMAS_PAGAMENTO).map(([k, r]) => `<option value="${k}" ${l.formaPagamento === k ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
        <div class="campo"><label for="fCnpj">CNPJ do emitente da NF</label><input type="text" id="fCnpj" value="${esc(fmtDoc(cnpjEmit))}" placeholder="00.000.000/0000-00" ${travado ? 'disabled' : ''}>
          ${forn?.documento && !l.cnpjEmitente ? '<span class="mudo peq">do cadastro do fornecedor</span>' : ''}</div>
        <div class="campo" id="campoVenc" style="${l.formaPagamento === 'boleto' ? 'display:none' : ''}"><label for="fVenc">Vencimento</label><input type="date" id="fVenc" value="${esc(l.vencimento || '')}" ${travado ? 'disabled' : ''}></div>
      </div>
      ${travado ? '' : '<button class="btn" id="salvaPag">Salvar pagamento</button>'}
      ${l.nota?.parcelas?.length ? `<p class="peq" style="margin-top:8px">📄 Vencimentos que vieram na nota: ${l.nota.parcelas.map((p) => `<strong>${dataCurta(p.vencimento)}</strong> ${brl(p.valor)}`).join(' · ')}</p>` : ''}

      ${l.formaPagamento === 'boleto' ? `
        <h3>Boletos <span class="pill ${estadoCobranca(l) === 'conferido' ? 's-nf' : estadoCobranca(l) === 'em-conferencia' ? 's-estouro' : 's-perto'}">${esc(ESTADO_COBRANCA[estadoCobranca(l)])}</span>
          ${bs.length ? `<span class="mudo peq">soma ${brl(somaParcelas(l))} de ${brl(l.valor)}</span>` : ''}</h3>
        ${l.cobranca?.solicitadoEm ? `<p class="mudo peq">Solicitado por ${esc(l.cobranca.solicitadoPor)} em ${dataBR(l.cobranca.solicitadoEm)}${l.cobranca.para ? ` para ${esc(l.cobranca.para)}` : ''}. O acompanhamento das respostas por e-mail entra com o servidor (fase 2).</p>` : ''}
        ${travado ? '' : `<button class="btn" id="solicitar">✉ Solicitar boleto</button> <span class="mudo peq">${forn?.email ? `abre um e-mail para ${esc(forn.email)} para você revisar e enviar` : 'fornecedor sem e-mail no cadastro: o e-mail abre sem destinatário'}</span>`}
        ${bs.map((b, i) => `<div class="card boleto">
          <div class="linha-acoes" style="justify-content:space-between"><strong>Parcela ${esc(b.parcela || String(i + 1))} · ${brl(b.valor)} · vence ${dataCurta(b.vencimento) || '—'}</strong>
            <span class="pill ${b.conferencia?.resultado === 'conferido' ? 's-nf' : 's-estouro'}">${b.conferencia?.resultado === 'conferido' ? 'Dados conferidos' : 'Em conferência'}</span></div>
          <div class="mudo peq">Linha ${esc(b.linhaDigitavel || '—')} · beneficiário ${esc(fmtDoc(b.cnpjBeneficiario) || '—')}${b.cnpjPagador ? ` · pagador ${esc(fmtDoc(b.cnpjPagador))}` : ''}</div>
          ${blocoConferencia(b)}
          ${travado ? '' : `<div class="linha-acoes">${b.conferencia?.resultado !== 'conferido' ? `<input type="text" data-contato="${esc(b.id)}" placeholder="Contato conhecido usado para confirmar (ex.: telefone do cadastro)" style="flex:1"><input type="text" data-obs="${esc(b.id)}" placeholder="Observação" style="width:160px"><button class="btn" data-confirma="${esc(b.id)}">Confirmei com o fornecedor</button>` : ''}
            <button class="btn-txt btn-perigo peq" data-remove="${esc(b.id)}">remover</button></div>`}
        </div>`).join('')}
        ${travado ? '' : `<details class="card" ${bs.length ? '' : 'open'}><summary><strong>+ Registrar boleto recebido</strong></summary>
          <div class="grade-campos" style="margin-top:8px">
            <div class="campo" style="grid-column:1/-1"><label for="bLinha">Linha digitável</label><input type="text" id="bLinha" inputmode="numeric" placeholder="47 dígitos (cole do PDF do boleto)"><div id="bLido" class="peq"></div></div>
            <div class="campo"><label for="bValor">Valor da parcela (R$)</label><input type="text" id="bValor" inputmode="decimal"></div>
            <div class="campo"><label for="bVenc">Vencimento</label><input type="date" id="bVenc"></div>
            <div class="campo"><label for="bBenef">CNPJ do beneficiário (quem recebe)</label><input type="text" id="bBenef" placeholder="como está no boleto"></div>
            <div class="campo"><label for="bPag">CNPJ do pagador</label><input type="text" id="bPag" value="${esc(fmtDoc(empresa.cnpj))}" placeholder="CNPJ da Go!"></div>
            <div class="campo"><label for="bParc">Parcela</label><input type="text" id="bParc" placeholder="ex.: 1/3"></div>
          </div>
          <button class="btn btn-pri" id="salvaBol">Conferir e registrar</button></details>`}` : ''}

      <h3>Financeiro <span class="pill ${pg.estado === 'aberto' ? 's-semdata' : 's-nf'}">${esc(ESTADO_PAGAMENTO[pg.estado])}</span></h3>
      ${pg.estado === 'aberto' ? (pend.length ? `<ul class="conf-lista">${pend.map((p) => `<li class="c-aviso"><span>!</span>${esc(p)}</li>`).join('')}</ul>` : '<p class="peq">Tudo conferido: pode marcar Financeiro OK para iniciar o pagamento.</p>')
        + `<button class="btn btn-pri" id="finOK" ${pend.length ? 'disabled' : ''}>Financeiro OK</button>` : ''}
      ${pg.estado === 'financeiro-ok' ? `<p class="peq">Financeiro OK por ${esc(pg.okPor)} em ${dataBR(pg.okEm)}. Falta a baixa.</p>
        <div class="linha-doc"><label class="peq">Data efetiva do pagamento <input type="date" id="dtPag"></label><button class="btn btn-pri" id="baixa">Dar baixa</button><button class="btn-txt peq" id="desfaz">desfazer Financeiro OK</button></div>` : ''}
      ${pg.estado === 'pago' ? `<p class="peq">Pago em ${dataCurta(pg.dataPagamento)} · baixa por ${esc(pg.baixaPor)} em ${dataBR(pg.baixaEm)}.</p><button class="btn-txt peq" id="desfaz">desfazer baixa</button>` : ''}

      <div class="campo" style="margin-top:14px"><label for="quemFin">Quem está fazendo</label><input type="text" id="quemFin" value="${esc(store.usuario())}" placeholder="Seu nome"></div>
      <div id="erroFin"></div>
    </div>`);

  const forma = g.querySelector('#fForma');
  forma.onchange = () => { g.querySelector('#campoVenc').style.display = forma.value === 'boleto' ? 'none' : ''; };
  g.querySelector('#marcaNF')?.addEventListener('click', () => tentar((o, q) => definirStatusDocumento(o, lancId, STATUS_DOC.NF, q, g.querySelector('#numNF').value)));
  g.querySelector('#salvaPag')?.addEventListener('click', () => tentar((o, q) => definirDadosPagamento(o, lancId, {
    formaPagamento: forma.value, cnpjEmitente: g.querySelector('#fCnpj').value, vencimento: forma.value === 'boleto' ? null : g.querySelector('#fVenc').value || null,
  }, q)));
  g.querySelector('#solicitar')?.addEventListener('click', () => {
    const q = quem(); if (!q) return;
    const m = emailSolicitacao(obra, l, forn);
    const a = document.createElement('a');
    a.href = `mailto:${encodeURIComponent(m.para)}?subject=${encodeURIComponent(m.assunto)}&body=${encodeURIComponent(m.corpo)}`;
    a.click();
    try { if (gravar(registrarSolicitacaoBoleto(store.obter(obraId), lancId, { para: m.para }, q))) reabrir(); } catch (e) { erro(e.message); }
  });
  const inLinha = g.querySelector('#bLinha');
  inLinha?.addEventListener('input', () => {
    const r = lerLinhaDigitavel(inLinha.value);
    const out = g.querySelector('#bLido');
    if (!inLinha.value.replace(/\D/g, '')) { out.textContent = ''; return; }
    if (!r.valida) { out.innerHTML = `<span class="neg">${esc(r.erro)}</span>`; return; }
    out.innerHTML = `<span class="ok-tag">✓ Linha válida</span> · banco ${esc(r.banco)} · ${brl(r.valor)}${r.vencimento ? ` · vence ${dataCurta(r.vencimento)}` : ''}`;
    if (!g.querySelector('#bValor').value) g.querySelector('#bValor').value = numero(r.valor);
    if (!g.querySelector('#bVenc').value && r.vencimento) g.querySelector('#bVenc').value = r.vencimento;
  });
  g.querySelector('#salvaBol')?.addEventListener('click', () => {
    const v = lerValorDigitado(g.querySelector('#bValor').value);
    if (!Number.isFinite(v)) { erro('Valor da parcela inválido.'); return; }
    // grava o CNPJ do emitente antes, para a conferência comparar
    tentar((o, q) => {
      let x = o;
      const cnpjTela = g.querySelector('#fCnpj').value;
      if (normalizarDocumento(cnpjTela) && normalizarDocumento(cnpjTela) !== normalizarDocumento(l.cnpjEmitente)) x = definirDadosPagamento(x, lancId, { cnpjEmitente: cnpjTela }, q);
      return salvarBoleto(x, lancId, {
        linhaDigitavel: inLinha.value, valor: v, vencimento: g.querySelector('#bVenc').value || null, cnpjBeneficiario: g.querySelector('#bBenef').value,
        cnpjPagador: g.querySelector('#bPag').value, parcela: g.querySelector('#bParc').value,
      }, q, { cnpjEmpresa: empresa.cnpj, linhasEmUso: linhasEmUso(store.listar()) });
    });
  });
  g.querySelectorAll('[data-confirma]').forEach((bt) => bt.addEventListener('click', () => {
    const id = bt.dataset.confirma;
    tentar((o, q) => confirmarCobranca(o, lancId, id, { contato: g.querySelector(`[data-contato="${id}"]`).value, observacao: g.querySelector(`[data-obs="${id}"]`).value }, q));
  }));
  g.querySelectorAll('[data-remove]').forEach((bt) => bt.addEventListener('click', () => {
    if (confirm('Remover este boleto?')) tentar((o, q) => removerBoleto(o, lancId, bt.dataset.remove, q));
  }));
  g.querySelector('#finOK')?.addEventListener('click', () => tentar((o, q) => {
    let x = o;
    if (!l.cnpjEmitente && cnpjEmit) x = definirDadosPagamento(x, lancId, { cnpjEmitente: cnpjEmit }, q);
    return marcarFinanceiroOK(x, lancId, q);
  }));
  g.querySelector('#baixa')?.addEventListener('click', () => tentar((o, q) => darBaixa(o, lancId, { dataPagamento: g.querySelector('#dtPag').value }, q)));
  g.querySelector('#desfaz')?.addEventListener('click', () => tentar((o, q) => desfazerPagamento(o, lancId, q)));
  g.querySelector('.corpo').addEventListener('click', (e) => { if (e.target.closest('a[href^="#/"]')) fecharGaveta(); });
}
