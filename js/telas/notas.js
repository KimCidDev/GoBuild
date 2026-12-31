// Notas fiscais: recebe os XMLs (da pasta do captador, do fornecedor ou do contador), sugere a compra
// de cada nota e a Mariana aprova. Vale para a empresa toda, porque a nota chega pelo CNPJ da Go!.
import { lerNota, receberNotas, indexarCompras, acharCandidatos, vinculosPorChave, situacaoDaNota, vincularNota, desvincularNota, compraDaNota, ignorarNota, voltarNota } from '../domain/notas.js';
import { folhas, itemPorCodigo } from '../domain/obra.js';
import { normalizarDocumento, cnpjValido } from '../domain/financeiro.js';
import { sugerirPorHistorico } from '../domain/sugestoes.js';
import { brl, numero } from '../domain/dinheiro.js';
import { semAcento } from '../domain/texto.js';
import { store } from '../store.js';
import { esc, seg, ligarSeg, ligarBusca, dataCurta, dataBR, fmtDoc, pill } from '../ui/html.js';
import { podeLigarPasta, situacaoDaPasta, ligarPasta, continuarPasta, desligarPasta, lerPasta } from '../ui/pasta-notas.js';
import { blocoFechamento, ligarFechamento, respostaNaGaveta, ligarRespostaNaGaveta } from './notas-mes.js';

let filtro = 'conferir', busca = '', recado = '';
let treino = false; // modo treino: as mesmas notas, ligadas só às obras de treino; a conferência de verdade não muda
const obrasDoModo = () => store.listar().filter((o) => !!o.treino === treino);
const marcadas = new Set();
const ABAS = [['conferir', 'Para conferir'], ['conciliada', 'Conciliadas'], ['ignorada', 'Fora das obras'], ['cancelada', 'Canceladas'], ['propria', 'Emitidas pela Go!']];
const grupoDe = (s) => (s === 'cancelada-ligada' ? 'cancelada' : s);
const TIPO_NOTA = { nfe: 'NF-e', nfce: 'Cupom', nfse: 'NFS-e' };
const MAX_ARQUIVO = 4 * 1024 * 1024;

async function lerArquivo(f) {
  if (f.size > MAX_ARQUIVO) throw new Error('arquivo grande demais');
  const b = new Uint8Array(await f.arrayBuffer());
  const inicio = String.fromCharCode(...b.slice(0, 120));
  const cod = /encoding=["'](iso-8859-1|windows-1252|latin1)["']/i.test(inicio) ? 'windows-1252' : 'utf-8';
  return lerNota(new TextDecoder(cod).decode(b));
}

// Lê os XMLs e guarda o que é novo. Usado pela tela e pelo observador da pasta.
export async function guardarXmls(xmls) {
  const docs = [], falhas = [];
  for (const f of xmls) { try { docs.push(await lerArquivo(f)); } catch (e) { falhas.push([f.name, e.message]); } }
  const { caixa, resumo } = receberNotas(store.notas(), docs);
  if (docs.length) store.gravarNotas(caixa);
  return { docs, falhas, resumo };
}

// Situação da busca automática, no alto da tela.
function blocoPasta() {
  if (!podeLigarPasta()) return '<button class="btn" id="pastaXml">📁 Ler a pasta das notas</button>';
  const s = situacaoDaPasta();
  if (s.tipo === 'ligada') return `<span class="pasta-ok">✓ Lendo sozinho a pasta <strong>${esc(s.nome)}</strong> <span class="mudo peq">última leitura ${dataBR(s.em)}</span></span> <button class="btn-txt peq" id="pastaAgora">ler agora</button> <button class="btn-txt peq" id="pastaDesliga">desligar</button>`;
  if (s.tipo === 'pedir') return `<button class="btn btn-pri" id="pastaContinua">▶ Continuar lendo a pasta ${esc(s.nome)}</button><span class="mudo peq">O navegador pede a permissão. Escolha “Permitir em todas as visitas” para não perguntar de novo.</span>`;
  return `<button class="btn btn-pri" id="pastaLiga">📁 Ligar a pasta das notas</button><span class="mudo peq">Uma vez só. Depois o sistema lê as notas novas sozinho.</span>${s.tipo === 'erro' ? `<span class="neg peq">${esc(s.mensagem)}</span>` : ''}`;
}

// Arrastar uma pasta: percorre as subpastas.
async function arquivosDoArraste(dt) {
  const entradas = [...(dt.items || [])].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entradas.some((e) => e.isDirectory)) return [...dt.files];
  const out = [];
  const andar = async (e, prof) => {
    if (e.isFile) { out.push(await new Promise((ok, no) => e.file(ok, no))); return; }
    if (prof > 6) return;
    const r = e.createReader();
    for (;;) { const l = await new Promise((ok, no) => r.readEntries(ok, no)); if (!l.length) break; for (const x of l) await andar(x, prof + 1); }
  };
  for (const e of entradas) await andar(e, 0);
  return out;
}

export function viewNotas({ app, gaveta, ir, voltar }) {
  const temTreino = store.listar().some((o) => o.treino);
  if (!temTreino) treino = false;
  const obras = obrasDoModo();
  const caixa = store.notas();
  const vinculos = vinculosPorChave(obras);
  const cnpj = store.empresa().cnpj || '';
  const comSit = caixa.map((n) => ({ n, s: situacaoDaNota(n, vinculos, cnpj) }));
  const conta = Object.fromEntries(ABAS.map(([k]) => [k, comSit.filter((x) => grupoDe(x.s) === k).length]));
  const alertas = comSit.filter((x) => x.s === 'cancelada-ligada');
  const b = semAcento(busca);
  const indice = filtro === 'conferir' ? indexarCompras(obras, store.fornecedores()) : [];
  const lista = comSit.filter((x) => grupoDe(x.s) === filtro && (!b || semAcento(`${x.n.emitente.nome} ${x.n.emitente.fantasia} ${x.n.numero} ${x.n.emitente.documento}`).includes(b)))
    .sort((x, y) => String(y.n.emissao).localeCompare(String(x.n.emissao)))
    .map((x) => ({ ...x, c: filtro === 'conferir' ? acharCandidatos(x.n, indice) : [] }));
  const certas = lista.filter((x) => x.c[0]?.certo);
  for (const k of [...marcadas]) if (!certas.some((x) => x.n.chave === k)) marcadas.delete(k);
  const redesenhar = () => viewNotas({ app, gaveta, ir, voltar });

  const sugestao = (x) => {
    if (filtro === 'conferir') {
      const [c] = x.c;
      if (!c) return '<span class="mudo">nenhuma compra parecida</span>';
      return `${c.certo ? pill('nf', 'par encontrado') : pill('perto', x.c.length > 1 ? `${x.c.length} possíveis` : 'confira')} <span class="peq">${esc(c.lancamentos[0].fornecedor)} · ${esc(c.obra.nome)}</span><div class="mudo peq">${esc(c.porque.join(' · '))}${c.dif ? ` (${brl(c.dif)})` : ''}</div>`;
    }
    const v = vinculos.get(x.n.chave);
    if (v) return `${x.s === 'cancelada-ligada' ? `${pill('estouro', 'nota cancelada')} ` : ''}<span class="peq">${esc(v[0].lancamento.fornecedor)} · ${esc(v[0].obra.nome)}</span><div class="mudo peq">aprovada por ${esc(v[0].lancamento.nota.conciliadaPor)} em ${dataBR(v[0].lancamento.nota.conciliadaEm)}</div>`;
    if (x.n.ignorada) return `<span class="peq">${esc(x.n.ignorada.motivo)}</span><div class="mudo peq">por ${esc(x.n.ignorada.por)} em ${dataBR(x.n.ignorada.em)}</div>`;
    return '';
  };

  app.innerHTML = `${voltar ? '' : '<div class="mudo peq"><a href="#/">Início</a> › Notas fiscais</div>'}<h1>${voltar ? '' : 'Notas fiscais'}</h1>
    <p class="mudo">As notas emitidas contra o CNPJ da Go!, sem passar pelo Conta Azul. O sistema lê o XML, acha a compra que já foi lançada e a Mariana aprova. Ligar a nota não muda o gasto.</p>
    ${temTreino ? `<label class="sugere" style="cursor:pointer;margin:0 0 12px"><input type="checkbox" id="modoTreino" ${treino ? 'checked' : ''}> <span><strong>Modo treino</strong>: ligar as notas só às obras de treino. ${treino ? 'Nada aqui vale para as obras de verdade.' : ''}</span></label>` : ''}
    <label class="solta solta-menor" id="soltaXml"><strong>Trazer notas (XML)</strong><span class="mudo">Arraste os arquivos ou a pasta inteira aqui, ou clique para escolher os arquivos</span><input type="file" id="arqXml" accept=".xml,text/xml" multiple hidden></label>
    <div class="linha-acoes" style="justify-content:flex-start;margin:8px 0 12px">${blocoPasta()}<input type="file" id="inPasta" webkitdirectory multiple hidden>
      <a class="peq" href="#/captador">Como buscar as notas na SEFAZ →</a></div>
    ${cnpj ? '' : '<div class="linha-doc"><span class="peq"><strong>CNPJ da Go!</strong> para conferir se a nota é mesmo da empresa:</span><input type="text" id="cnpjGo" placeholder="00.000.000/0000-00" style="width:190px"><button class="btn" id="salvaCnpjGo">Salvar</button><span class="peq" id="msgCnpjGo"></span></div>'}
    <div id="msgXml">${recado}</div>
    ${alertas.length ? `<div class="erros"><strong>${alertas.length} nota(s) cancelada(s) pelo fornecedor já estava(m) ligada(s) a uma compra.</strong> Veja em Canceladas antes de pagar.</div>` : ''}
    <div class="barra-ferr">${seg('filtroNota', filtro, ABAS.filter(([k]) => k !== 'propria' || conta.propria).map(([k, r]) => [k, `${r} (${conta[k]})`]))}
      <input type="search" id="buscaNota" placeholder="Fornecedor, CNPJ ou nº" value="${esc(busca)}" style="width:220px"></div>
    ${certas.length ? `<div class="lote"><label><input type="checkbox" id="marcaCertas" ${marcadas.size === certas.length ? 'checked' : ''}> marcar as ${certas.length} com par encontrado</label>
      <input type="text" id="quemNota" value="${esc(store.usuario())}" placeholder="Quem está aprovando" style="width:180px"><button class="btn btn-pri" id="aprovaLote" ${marcadas.size ? '' : 'disabled'}>Aprovar ${marcadas.size || ''} marcadas</button><span class="peq" id="msgLote"></span></div>` : ''}
    <div class="tabela-wrap"><table data-tabela="notas-${filtro}">
      <thead><tr>${filtro === 'conferir' ? '<th></th>' : ''}<th>Emissão</th><th>Fornecedor</th><th>Nota</th><th class="num">Valor (R$)</th><th>${filtro === 'conferir' ? 'Compra sugerida' : 'Situação'}</th></tr></thead>
      <tbody>${lista.map((x) => `<tr class="folha" data-nota="${esc(x.n.chave)}">${filtro === 'conferir' ? `<td>${x.c[0]?.certo ? `<input type="checkbox" class="m-nota" ${marcadas.has(x.n.chave) ? 'checked' : ''} aria-label="Marcar nota ${esc(x.n.numero)}">` : ''}</td>` : ''}
        <td class="nw">${dataCurta(x.n.emissao)}</td><td>${esc(x.n.emitente.nome || x.n.emitente.fantasia)}<div class="mudo peq">${esc(fmtDoc(x.n.emitente.documento))}</div></td>
        <td class="nw">${TIPO_NOTA[x.n.modelo] || ''} ${esc(x.n.numero)}${x.n.completa ? '' : '<div class="mudo peq">só o resumo</div>'}</td><td class="num">${numero(x.n.valor)}</td><td>${sugestao(x)}</td></tr>`).join('')
        || `<tr><td colspan="6" class="vazio">${caixa.length ? 'Nada aqui.' : 'Nenhuma nota ainda. Traga os XMLs acima.'}</td></tr>`}</tbody></table></div>
    ${treino ? '' : blocoFechamento(comSit)}
    <p class="mudo peq">Aqui fica só o resumo de cada nota${store.identidade() ? '' : ', neste navegador'}. Guarde os XMLs originais na pasta da empresa: são eles que valem para o contador.</p>`;

  if (!treino) ligarFechamento(comSit, vinculos, cnpj, redesenhar);

  const receber = async (arquivos) => {
    const xmls = arquivos.filter((f) => /\.xml$/i.test(f.name));
    const msg = document.getElementById('msgXml');
    if (!xmls.length) { msg.innerHTML = '<div class="erros">Nenhum arquivo .xml encontrado.</div>'; return; }
    msg.innerHTML = `<p class="mudo">Lendo ${xmls.length} arquivo(s)…</p>`;
    let docs, falhas, r;
    try { ({ docs, falhas, resumo: r } = await guardarXmls(xmls)); } catch (e) { msg.innerHTML = `<div class="erros">${esc(e.message)}</div>`; return; }
    const outroDest = cnpj ? docs.filter((d) => d.destinatario?.documento && d.destinatario.documento !== normalizarDocumento(cnpj) && d.emitente.documento !== normalizarDocumento(cnpj)).length : 0;
    recado = `<div class="resumo-conf ok" style="flex-wrap:wrap">✓ ${r.novas} nota(s) nova(s)${r.completadas ? ` · ${r.completadas} completada(s)` : ''}${r.repetidas ? ` · ${r.repetidas} já estavam aqui` : ''}${r.canceladas ? ` · ${r.canceladas} cancelada(s)` : ''}</div>
      ${outroDest ? `<div class="sugere"><span>${outroDest} nota(s) têm outro destinatário (não é o CNPJ da Go!). Pode ser faturamento direto: confira antes de ligar.</span></div>` : ''}
      ${falhas.length ? `<details class="card peq"><summary>${falhas.length} arquivo(s) não lido(s)</summary><ul>${falhas.slice(0, 50).map(([n, e]) => `<li>${esc(n)}: ${esc(e)}</li>`).join('')}</ul></details>` : ''}`;
    filtro = 'conferir'; redesenhar(); recado = '';
  };
  const solta = document.getElementById('soltaXml'), arq = document.getElementById('arqXml'), pasta = document.getElementById('inPasta');
  arq.onchange = () => receber([...arq.files]);
  pasta.onchange = () => receber([...pasta.files]);
  const naPasta = (id, fn) => { const b = document.getElementById(id); if (b) b.onclick = async () => { try { await fn(); } catch (e) { document.getElementById('msgXml').innerHTML = `<div class="erros">${esc(e.message)}</div>`; } }; };
  naPasta('pastaXml', () => pasta.click()); naPasta('pastaLiga', ligarPasta); naPasta('pastaContinua', continuarPasta); naPasta('pastaAgora', lerPasta);
  naPasta('pastaDesliga', () => (confirm('Parar de ler a pasta sozinho? As notas que já entraram continuam aqui.') ? desligarPasta() : null));
  solta.addEventListener('dragover', (e) => { e.preventDefault(); solta.classList.add('arrastando'); });
  solta.addEventListener('dragleave', () => solta.classList.remove('arrastando'));
  solta.addEventListener('drop', async (e) => { e.preventDefault(); solta.classList.remove('arrastando'); receber(await arquivosDoArraste(e.dataTransfer)); });

  document.getElementById('salvaCnpjGo')?.addEventListener('click', () => {
    const v = document.getElementById('cnpjGo').value, m = document.getElementById('msgCnpjGo');
    if (!cnpjValido(v)) { m.innerHTML = '<span class="neg">CNPJ inválido.</span>'; return; }
    try { store.definirEmpresa({ ...store.empresa(), cnpj: normalizarDocumento(v) }); redesenhar(); } catch (e) { m.innerHTML = `<span class="neg">${esc(e.message)}</span>`; }
  });
  document.getElementById('modoTreino')?.addEventListener('change', (e) => { treino = e.target.checked; marcadas.clear(); redesenhar(); });
  ligarSeg(app, 'filtroNota', (v) => { filtro = v; marcadas.clear(); redesenhar(); });
  ligarBusca('buscaNota', (v) => { busca = v; redesenhar(); });
  document.getElementById('marcaCertas')?.addEventListener('change', (e) => { marcadas.clear(); if (e.target.checked) certas.forEach((x) => marcadas.add(x.n.chave)); redesenhar(); });
  app.querySelectorAll('.m-nota').forEach((c) => c.addEventListener('click', (e) => { e.stopPropagation(); const k = c.closest('tr').dataset.nota; if (c.checked) marcadas.add(k); else marcadas.delete(k); redesenhar(); }));
  document.getElementById('aprovaLote')?.addEventListener('click', () => {
    const quem = document.getElementById('quemNota').value.trim(), msg = document.getElementById('msgLote');
    if (!quem) { msg.innerHTML = '<span class="neg">Informe quem está aprovando.</span>'; return; }
    store.definirUsuario(quem);
    const erros = []; let n = 0;
    for (const x of certas.filter((y) => marcadas.has(y.n.chave))) {
      try { store.salvar(vincularNota(store.obter(x.c[0].obra.id), x.n, x.c[0].lancamentos.map((l) => l.id), quem)); n += 1; } catch (e) { erros.push(`${x.n.numero}: ${e.message}`); }
    }
    marcadas.clear();
    recado = `${n ? `<div class="resumo-conf ok">✓ ${n} nota(s) aprovada(s).</div>` : ''}${erros.length ? `<div class="erros">${erros.map(esc).join('<br>')}</div>` : ''}`;
    redesenhar(); recado = '';
  });
  app.querySelectorAll('tr[data-nota]').forEach((tr) => tr.addEventListener('click', () => gavetaNota(tr.dataset.nota, { gaveta, ir, redesenhar })));
}

function gavetaNota(chave, { gaveta, ir, redesenhar }) {
  const n = store.notas().find((x) => x.chave === chave);
  if (!n) return;
  const obras = obrasDoModo();
  const vinc = vinculosPorChave(obras);
  const s = situacaoDaNota(n, vinc, store.empresa().cnpj || '');
  const cands = s === 'conferir' ? acharCandidatos(n, indexarCompras(obras, store.fornecedores())) : [];
  const v = vinc.get(chave);
  const cnpj = store.empresa().cnpj || '';
  const g = gaveta.abrirGaveta(`
    <header><div><div class="mudo peq">${TIPO_NOTA[n.modelo]} ${esc(n.numero)}${n.serie ? ` · série ${esc(n.serie)}` : ''} · emitida em ${dataCurta(n.emissao)}</div><h2>${esc(n.emitente.nome || n.emitente.fantasia)}</h2>
      <div class="mudo">${brl(n.valor)}${n.valorLiquido ? ` · líquido ${brl(n.valorLiquido)} (com retenções)` : ''} · ${esc(fmtDoc(n.emitente.documento))}</div></div><button class="fechar" aria-label="Fechar">×</button></header>
    <div class="corpo">
      ${n.cancelada ? '<div class="erros"><strong>Nota cancelada na SEFAZ.</strong> Não pague com base nela: fale com o fornecedor.</div>' : ''}
      ${n.devolucao ? '<div class="sugere"><span>É uma nota de <strong>devolução</strong>: não é compra nova.</span></div>' : ''}
      ${cnpj && n.destinatario.documento && n.destinatario.documento !== cnpj ? `<div class="sugere"><span>Destinatário: ${esc(n.destinatario.nome)} (${esc(fmtDoc(n.destinatario.documento))}). Não é a Go!: pode ser faturamento direto.</span></div>` : ''}
      ${n.completa ? '' : '<div class="sugere"><span>A SEFAZ mandou só o <strong>resumo</strong>: dá para achar a compra, mas sem itens nem vencimentos. O XML completo chega depois da Ciência da Operação.</span></div>'}
      ${n.parcelas.length ? `<h3>Vencimentos na nota</h3><p class="peq">${n.parcelas.map((p) => `${esc(p.numero)}: ${dataCurta(p.vencimento)} · ${brl(p.valor)}`).join('<br>')}</p>` : ''}
      ${n.itens.length ? `<details ${n.itens.length <= 6 ? 'open' : ''}><summary><strong>Itens da nota (${n.itens.length})</strong></summary><div class="tabela-wrap" style="margin-top:6px"><table><thead><tr><th>Produto ou serviço</th><th class="num">Quant.</th><th class="num">Valor (R$)</th></tr></thead><tbody>${n.itens.map((i) => `<tr><td>${esc(i.descricao)}${i.ncm ? `<div class="mudo peq">NCM ${esc(i.ncm)}</div>` : ''}</td><td class="num">${Number(i.quantidade).toLocaleString('pt-BR')} ${esc(i.unidade)}</td><td class="num">${numero(i.valor)}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
      ${v ? `<h3 style="margin-top:14px">Ligada a</h3>${v.map((x) => `<div class="card peq"><strong>${esc(x.lancamento.fornecedor)}</strong> · ${brl(x.lancamento.valor)} · ${esc(x.obra.nome)}<div class="mudo">aprovada por ${esc(x.lancamento.nota.conciliadaPor)} em ${dataBR(x.lancamento.nota.conciliadaEm)}</div></div>`).join('')}<button class="btn" id="nDesfaz">Desfazer a ligação</button>` : ''}
      ${s === 'conferir' ? `
        <h3 style="margin-top:14px">Qual compra é esta?</h3>
        ${cands.length ? cands.map((c, i) => `<div class="card cand"><div><strong>${esc(c.lancamentos[0].fornecedor)}</strong> · ${brl(c.soma)}${c.dif ? ` <span class="neg peq">diferença de ${brl(c.dif)}</span>` : ''}<div class="mudo peq">${esc(c.obra.nome)} · ${esc(c.porque.join(' · '))}${c.lancamentos[0].documento ? ` · doc. ${esc(c.lancamentos[0].documento)}` : ''}</div></div><button class="btn ${i ? '' : 'btn-pri'}" data-liga="${i}">É esta</button></div>`).join('') : '<p class="mudo">Nenhuma compra lançada parece com esta nota.</p>'}
        <h3 style="margin-top:14px">Ainda não foi lançada?</h3>
        ${obras.length ? `<div class="grade-campos"><div class="campo"><label for="nObra">Obra</label><select id="nObra"><option value="">escolha…</option>${obras.map((o) => `<option value="${esc(o.id)}">${esc(o.nome)}</option>`).join('')}</select></div>
          <div class="campo"><label for="nItem">Comprado para (item)</label><input type="text" id="nItem" list="dlNota" placeholder="deixe vazio para apropriar depois"><datalist id="dlNota"></datalist></div></div><div id="nSug" class="chips"></div>
          <button class="btn" id="nCria">Lançar como compra nova</button>` : '<p class="mudo">Nenhuma obra neste navegador.</p>'}
        <h3 style="margin-top:14px">Não é de obra?</h3>
        <div class="linha-doc"><input type="text" id="nMotivo" placeholder="Motivo: escritório, veículo, outra…" style="flex:1"><button class="btn" id="nIgnora">Tirar da lista</button></div>` : ''}
      ${s === 'ignorada' ? '<button class="btn" id="nVolta">Voltar para a conferência</button>' : ''}
      ${s === 'propria' ? '<p class="mudo">Nota emitida pela própria Go! (faturamento ao cliente). Vai entrar em contas a receber, na próxima fase.</p>' : ''}
      ${treino ? '' : respostaNaGaveta(n, s)}
      <div class="campo" style="margin-top:14px"><label for="nQuem">Quem está fazendo</label><input type="text" id="nQuem" value="${esc(store.usuario())}" placeholder="Seu nome"></div>
      <div id="nErro"></div>
      <p class="mudo peq" style="overflow-wrap:anywhere">Chave: ${esc(n.chave)}</p>
    </div>`);
  const erro = (m) => { const e = g.querySelector('#nErro'); e.innerHTML = `<div class="erros">${esc(m)}</div>`; e.scrollIntoView({ block: 'nearest' }); };
  const fazer = (fn) => {
    const quem = g.querySelector('#nQuem').value.trim();
    if (!quem) { erro('Informe quem está fazendo.'); return; }
    try { store.definirUsuario(quem); fn(quem); gaveta.fecharGaveta(); redesenhar(); } catch (e) { erro(e.message); }
  };
  ligarRespostaNaGaveta(g, n, fazer);
  g.querySelectorAll('[data-liga]').forEach((bt) => bt.addEventListener('click', () => fazer((q) => { const c = cands[Number(bt.dataset.liga)]; store.salvar(vincularNota(store.obter(c.obra.id), n, c.lancamentos.map((l) => l.id), q)); })));
  g.querySelector('#nDesfaz')?.addEventListener('click', () => fazer((q) => { for (const o of new Set(v.map((x) => x.obra.id))) store.salvar(desvincularNota(store.obter(o), chave, q)); }));
  g.querySelector('#nIgnora')?.addEventListener('click', () => fazer((q) => store.gravarNotas(ignorarNota(store.notas(), chave, g.querySelector('#nMotivo').value, q))));
  g.querySelector('#nVolta')?.addEventListener('click', () => fazer(() => store.gravarNotas(voltarNota(store.notas(), chave))));
  const sel = g.querySelector('#nObra');
  sel?.addEventListener('change', () => {
    const o = store.obter(sel.value);
    const rot = (i) => `${i.codigo} — ${i.descricao}`;
    g.querySelector('#dlNota').innerHTML = o ? folhas(o).map((f) => `<option value="${esc(rot(f))}"></option>`).join('') : '';
    const hist = o ? [n.emitente.fantasia, n.emitente.nome].filter(Boolean).flatMap((x) => sugerirPorHistorico(x, o.lancamentos)).map((h) => itemPorCodigo(o, h.codigo)).filter((i, k, a) => i?.folha && a.indexOf(i) === k) : [];
    g.querySelector('#nSug').innerHTML = hist.slice(0, 4).map((i) => `<button class="chip" data-s="${esc(rot(i))}">${esc(rot(i))}</button>`).join('');
    g.querySelectorAll('[data-s]').forEach((c) => c.addEventListener('click', () => { g.querySelector('#nItem').value = c.dataset.s; }));
  });
  g.querySelector('#nCria')?.addEventListener('click', () => fazer((q) => {
    const o = store.obter(sel.value);
    if (!o) throw new Error('Escolha a obra.');
    const cod = g.querySelector('#nItem').value.split(' — ')[0].trim();
    if (cod && !itemPorCodigo(o, cod)?.folha) throw new Error('Escolha um item da lista ou deixe vazio.');
    store.salvar(compraDaNota(o, n, q, cod ? [{ codigo: cod, valor: n.valor }] : []).obra);
  }));
}
