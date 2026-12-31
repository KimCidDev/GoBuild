import { lerPasta, pastaDeJSON } from './import/xlsx-adapter.js';
import { importarPlanilhaPadrao, MOTIVOS } from './import/planilha-padrao.js';
import {
  criarObra, posicoes, totaisDaObra, pendentes, extrato, apropriar, excluirCompra, problemasDoRateio,
  avaliarPedidoCV, avaliarCompraCA, itemPorCodigo, folhas, folhasDaMeta, metaDoItem, ehDescendente, candidatosVerbaInterna,
  ROTULO_DOC, DICA_DOC, AGUARDANDO_NOTA, STATUS_DOC, definirStatusDocumento, curvaABC, urgenciaDoEscopo, diasAte, definirEscopo, definirEscopoEmLote, escopoDoItem, ROTULO_URGENCIA, ROTULO_CONTRATACAO,
  sugerirVerbasInternas, alternarVerbaInterna, ehVerbaInterna, definirDestinatarios, nomesDosAvisos,
  cabecalhoDaObra, definirCadastro, TIPOS_OBRA, registrarCompra, FORMAS_PAGAMENTO, classificarDocumento, somarDias,
} from './domain/obra.js';
import { sugerirAplicacoes, sugerirPorHistorico } from './domain/sugestoes.js';
import { fornecedoresGerais } from './domain/cadastros.js';
import { viewCapa, viewObras, viewOrcamentos, viewClientes, viewFornecedores } from './telas/capa.js';
import { modBoletos, gavetaFinanceiro, contarFila } from './telas/financeiro.js';
import { nuvemLigada, prepararNuvem } from './nuvem/entrada.js';
import { telaComparacao } from './telas/atualizar.js';
import { aplicarOrcamento } from './domain/versao-orcamento.js';
import { viewNotas, guardarXmls } from './telas/notas.js';
import { observarPasta } from './ui/pasta-notas.js';
import { viewCopia, baixarObra } from './telas/copia.js';
import { viewCaptador } from './telas/captador.js';
import { gavetaRecado } from './telas/recado.js';
import { modRelatorio } from './telas/relatorio.js';
import { dataDaCompra } from './domain/curva-s.js';
import { PAPEIS, vePrecoDeVenda, tarefasDeHoje, faltaContratar } from './domain/hoje.js';
import { vinculosPorChave, situacaoDaNota } from './domain/notas.js';
import { modCronogramaBN } from './telas/cronograma.js';
import { previaRapida, apropriarRapido } from './domain/rapida.js';
import { cnpjValido, normalizarDocumento } from './domain/financeiro.js';
import { brl, numero, lerValorDigitado } from './domain/dinheiro.js';
import { store } from './store.js';
import { REGRAS } from './domain/regras.js';
import { semAcento, norm } from './domain/texto.js';
import { ligarOrdenacao } from './ui/ordenar.js';
import { esc, cls, lista, pct, dataBR, dataCurta, ROTULO_STATUS, pill, natPill, seg, ligarSeg, ligarBusca, barra, baixarCSV, LEGENDA_FAIXAS } from './ui/html.js';

const VERSAO = nuvemLigada() ? 'v0.9' : 'v0.9 · fase 1';
const app = document.getElementById('app');
document.getElementById('versao').textContent = VERSAO;

let rotaAnterior = '';
const estado = {
  importacao: null,          // resultado do importador aguardando conferência
  atualizar: null,           // obra que vai receber a planilha nova (null = criar obra)
  abertas: new Set(),        // disciplinas abertas na tabela
  filtro: 'todos',
  busca: '',
  buscaLanc: '',
  filtroDoc: 'todos',
  abcAgrupar: 'item',        // 'item' | 'disciplina'
  abcFiltro: 'todos',        // 'todos' | 'falta' (A e B sem contrato)
  abaAprop: 'fila',          // Apropriações: 'fila' (para apropriar) | 'todas'
};

// ---------- utilidades ----------

const ir = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

// Toda gravação passa por aqui: se o navegador recusar, a pessoa fica sabendo.
function gravar(obra) {
  try { store.salvar(obra); return true; } catch (e) { alert(e.message); return false; }
}
function alternarInterna(obraId, codigo) {
  gravar(alternarVerbaInterna(store.obter(obraId), codigo));
  render();
}
// Nome de quem está mexendo: obrigatório para gravar; fica lembrado neste navegador.
function lerQuem(input, ondeAvisar, texto = 'Preencha quem está atualizando.') {
  const quem = input.value.trim();
  if (!quem) { ondeAvisar.innerHTML = `<span class="neg">${esc(texto)}</span>`; return null; }
  store.definirUsuario(quem);
  return quem;
}

// ---------- rotas ----------

window.addEventListener('hashchange', () => { if (aberto) render(); });
// Primeiro desenho só depois que o módulo inteiro carregou (menus e constantes definidos mais abaixo).
// Com o banco da Go! ligado, só depois de a pessoa entrar.
let aberto = false, telaVelha = false;
let observando = false;
const abrir = () => { aberto = true; render(); if (!observando) { observando = true; observarNotas(); } };
queueMicrotask(() => { if (nuvemLigada()) prepararNuvem({ app, aoEntrar: abrir, aoFechar: () => { aberto = false; fecharGaveta(); }, aoMudar: atualizarTela, ctxGaveta }); else abrir(); });
// Notas que o captador salvou entram sozinhas. Só redesenha onde elas aparecem, e nunca com janela aberta ou
// alguém digitando.
function observarNotas() { observarPasta(async (arquivos) => (await guardarXmls(arquivos)).resumo.novas, () => {
  const tela = location.hash.replace(/^#\/?/, '').split('/')[0];
  if (aberto && ['', 'notas'].includes(tela) && !document.getElementById('gaveta') && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) render();
}); }
ligarOrdenacao();

// Chegou mudança de outra pessoa: redesenha, mas nunca por cima de quem está digitando ou com uma janela aberta.
function atualizarTela() {
  if (!aberto) return;
  const digitando = app.contains(document.activeElement) && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName);
  telaVelha = !!document.getElementById('gaveta') || digitando;
  if (!telaVelha) { const y = window.scrollY; render(); window.scrollTo(0, y); }
}
setInterval(() => { if (telaVelha) atualizarTela(); }, 1000);

function render() {
  try { desenhar(); } catch (e) {
    app.innerHTML = `<h1>Algo deu errado</h1><div class="erros">${esc(e.message || e)}</div>
      ${e.corrompido ? '<button class="btn" id="recomecar">Começar do zero neste navegador</button>' : '<p><a href="#/">Voltar ao início</a></p>'}`;
    document.getElementById('recomecar')?.addEventListener('click', () => { store.recomecar(); location.hash = '#/'; render(); });
    console.error(e);
  }
}

function desenhar() {
  fecharGaveta();
  const rota = location.hash.split('/').slice(0, 4).join('/');
  if (rota !== rotaAnterior) { window.scrollTo(0, 0); rotaAnterior = rota; }
  const partes = location.hash.replace(/^#\/?/, '').split('/');
  if (partes[0] === 'obra' && partes[1]) return viewObra(decodeURIComponent(partes[1]), partes[2] || 'visao');
  const ctx = { app, ir, importarArquivo, gaveta: ctxGaveta, atualizando: estado.atualizar && store.obter(estado.atualizar)?.nome, cancelarAtualizar: () => { estado.atualizar = null; render(); } };
  if (['orcamentos', 'conferencia'].includes(partes[0]) && store.areaPresa() && !vePrecoDeVenda(store.equipe())) { app.innerHTML = '<div class="vazio">Quem traz a planilha de orçamento é a engenharia ou a diretoria. <a href="#/">Voltar ao início</a></div>'; return; }
  if (partes[0] === 'conferencia') return estado.importacao ? viewConferencia() : ir('#/');
  const telas = { obras: viewObras, orcamentos: viewOrcamentos, clientes: viewClientes, fornecedores: viewFornecedores, notas: viewNotas, copia: viewCopia, captador: viewCaptador };
  return (telas[partes[0]] || viewCapa)(ctx);
}

// ---------- importação (a tela fica em Orçamentos) ----------

async function importarArquivo(file) {
  const msg = document.getElementById('msg');
  msg.innerHTML = `<p class="mudo">Lendo ${esc(file.name)}…</p>`;
  try {
    const pasta = lerPasta(await file.arrayBuffer(), file.name);
    receberPasta(pasta);
  } catch (e) {
    msg.innerHTML = `<div class="erros">${esc(e.message || e)}</div>`;
  }
}

function receberPasta(pasta) {
  estado.importacao = importarPlanilhaPadrao(pasta);
  // Mesmo nome de uma obra que já existe: o mais provável é ser a planilha atualizada dela.
  const nome = norm(estado.importacao.proposta?.nome);
  if (!estado.atualizar) estado.atualizar = store.listar().find((o) => !o.treino && nome && norm(o.origem?.nomeNaPlanilha || o.nome) === nome)?.id || null;
  ir('#/conferencia');
}

// Gancho de verificação (testes automatizados): importa uma pasta já serializada.
window.__gobuild = { importarPastaJSON: (obj) => receberPasta(pastaDeJSON(obj)) };

// ---------- conferência ----------

const TITULO_AVISO = {
  'sem-bdi': 'Sem BDI', 'quebra-ignorada': 'Quebra ignorada', 'valor-digitado': 'Valor digitado',
  'coluna-trocada': 'Coluna trocada', 'nota-sem-valor': 'Nota sem valor', 'item-zerado': 'Item zerado',
  'soma': 'Soma', 'codigo-numerico': 'Código', 'sem-rodape': 'Totais', 'meta-padrao': 'Meta',
  'sem-notas': 'Notas', 'notas-sem-cabecalho': 'Notas',
};

function viewConferencia() {
  const r = estado.importacao;
  if (!r.proposta) {
    app.innerHTML = `<h1>Não deu para importar</h1><div class="erros">${r.erros.map(esc).join('<br>')}</div>
      <button class="btn" id="voltar">Voltar</button>`;
    document.getElementById('voltar').onclick = () => { estado.importacao = null; estado.atualizar = null; ir('#/orcamentos'); };
    return;
  }
  const { proposta: p, conferencia: c, notas: n } = r;
  const linhaTotal = (rot, excel, imp) => `<tr><td>${rot}</td><td class="num">${excel == null ? '—' : brl(excel)}</td><td class="num">${brl(imp)}</td>
    <td>${excel == null ? '<span class="mudo">sem total na planilha</span>' : excel === imp ? '<span class="ok-tag">✓ bate</span>' : `<span class="nok-tag">✗ diferença de ${brl(imp - excel)}</span>`}</td></tr>`;
  const bloqueado = r.erros.length > 0;
  const avisosAgrupados = {};
  for (const a of r.avisos) (avisosAgrupados[a.tipo] ??= []).push(a);

  const obras = store.listar();
  const alvoAt = obras.find((o) => o.id === estado.atualizar) || null;
  app.innerHTML = `
    <h1>Conferir importação</h1>
    <p class="mudo">${esc(p.origem.arquivo)} · confira os totais contra o Excel antes de ${alvoAt ? 'atualizar a obra' : 'criar a obra'}.</p>
    ${obras.length ? `<div class="card"><h2>O que é esta planilha?</h2><div class="linha-doc" style="margin:0">
      <select id="modoImp" aria-label="O que é esta planilha"><option value="">Uma obra nova</option>${obras.map((o) => `<option value="${esc(o.id)}" ${o.id === alvoAt?.id ? 'selected' : ''}>Planilha atualizada de: ${esc(o.nome)}</option>`).join('')}</select>
      <span class="peq mudo">${alvoAt ? 'A obra continua a mesma, com as compras. Só o orçamento é trocado.' : 'Se é uma obra que já está no sistema, escolha ela aqui.'}</span></div></div>` : ''}
    <div class="resumo-conf ${c.ok ? 'ok' : 'nok'}">${c.ok
      ? `✓ Os totais batem com o Excel: ${folhas({ itens: p.itens }).length} itens em ${c.disciplinas.length} disciplinas.`
      : '✗ Algum total não bate com o Excel. Veja abaixo antes de confirmar.'}</div>
    ${bloqueado ? `<div class="erros"><strong>Precisa corrigir no Excel antes:</strong><br>${r.erros.map(esc).join('<br>')}</div>` : ''}

    ${alvoAt && !bloqueado ? '<div id="comparacao"></div>' : ''}
    <div class="grade-2">
      <div class="card" ${alvoAt ? 'style="display:none"' : ''}>
        <h2>Obra</h2>
        <div class="campo"><label for="nome">Nome da obra</label><input type="text" id="nome" value="${esc(p.nome)}"></div>
        <div class="campo"><label>Endereço (da planilha)</label><div>${esc(p.endereco || '—')}</div></div>
        <div class="campo"><label for="metaPct">Meta de compra: custo menos <span class="provisorio">definido por obra</span></label>
          <div><input type="number" id="metaPct" min="0" max="90" step="1" value="${Math.round(p.metaPct * 100)}" style="width:80px"> %
          <span class="mudo peq">lido de ${esc(p.metaPctOrigem)}</span></div>
          <div class="mudo peq" id="metaTotal"></div></div>
      </div>
      <div class="card">
        <h2>Totais</h2>
        <div class="tabela-wrap"><table>
          <thead><tr><th></th><th class="num">Excel (rodapé)</th><th class="num">Importado</th><th></th></tr></thead>
          <tbody>
            ${linhaTotal('Custo (sem BDI)', c.rodape?.custo ?? null, c.soma.custo)}
            ${linhaTotal('Venda (com BDI)', c.rodape?.venda ?? null, c.soma.venda)}
          </tbody></table></div>
        <h3 style="margin-top:16px${alvoAt ? ';display:none' : ''}">Notas já lançadas (aba NOTAS)</h3>
        <dl class="dl" ${alvoAt ? 'style="display:none"' : ''}>
          <dt>Lançamentos</dt><dd>${n.n} · ${brl(n.total)}</dd>
          <dt>Com item do orçamento</dt><dd>${n.apropriados.n} · ${brl(n.apropriados.valor)} → entram como realizado</dd>
          <dt>Para apropriar</dt><dd><strong>${n.pendentes.n} · ${brl(n.pendentes.valor)}</strong> → não chegam a item nenhum hoje</dd>
          ${Object.entries(n.pendentes.porMotivo).map(([m, v]) => `<dt class="peq">· ${esc(MOTIVOS[m] || m)}</dt><dd class="peq">${v.n} · ${brl(v.valor)}</dd>`).join('')}
          <dt>Sem número de documento</dt><dd>${n.semDocumento.n} · ${brl(n.semDocumento.valor)}</dd>
          <dt>Escopo (aba STATUS)</dt><dd>${r.escopo?.n ? `${r.escopo.n} itens com data ou status` : 'vazio: dá para preencher no app'}</dd>
          <dt>Cronograma</dt><dd>${r.cronograma?.n ? `${r.cronograma.n} disciplinas com dia de entrada${r.cronograma.semPar.length ? ` · ${r.cronograma.semPar.length} linha(s) sem disciplina correspondente` : ''}` : '<span class="neg">nenhuma barra lida</span> · a data de entrada fica manual'}</dd>
        </dl>
      </div>
    </div>

    <div class="card">
      <h2>Por disciplina</h2>
      <div class="tabela-wrap"><table>
        <thead><tr><th>Cód.</th><th>Disciplina</th><th class="num">Itens</th><th class="num">Custo Excel</th><th class="num">Custo importado</th><th class="num">Venda Excel</th><th class="num">Venda importada</th><th></th></tr></thead>
        <tbody>${c.disciplinas.map((d) => `<tr><td class="cod">${esc(d.codigo)}</td><td>${esc(d.descricao)}</td><td class="num">${d.nItens}</td>
          <td class="num">${d.planilha ? numero(d.planilha.custo) : '—'}</td><td class="num">${numero(d.importado.custo)}</td>
          <td class="num">${d.planilha ? numero(d.planilha.venda) : '—'}</td><td class="num">${numero(d.importado.venda)}</td>
          <td>${d.ok ? '<span class="ok-tag">✓</span>' : '<span class="nok-tag">✗</span>'}</td></tr>`).join('')}</tbody>
      </table></div>
    </div>

    ${r.renumeracao ? `<div class="card renum"><h2>Numeração sugerida <span class="provisorio">confirme antes de criar</span></h2>
      <p>O Excel tem <strong>${r.renumeracao.repetidos.length} códigos repetidos</strong> (${esc(r.renumeracao.repetidos.slice(0, 8).join(', '))}${r.renumeracao.repetidos.length > 8 ? '…' : ''}). Código repetido faz a compra cair no item errado, então o sistema propôs uma numeração seguindo a ordem das linhas: cada disciplina mantém o seu número, cada grupo (MATERIAL…, MÃO DE OBRA…) vira um subnível, e os itens são numerados dentro dele.</p>
      <p class="mudo peq">${r.renumeracao.mapa.length} códigos mudam${r.renumeracao.ignoradas.length ? ` · ${r.renumeracao.ignoradas.length} linhas sem descrição e sem valor foram ignoradas (linhas ${r.renumeracao.ignoradas.join(', ')})` : ''}. <strong>Atualize o Excel com a mesma numeração</strong> para que a planilha, o sistema e a equipe usem o mesmo código.</p>
      <div class="tabela-wrap" style="max-height:320px;overflow:auto"><table>
        <thead><tr><th class="num">Linha</th><th>De</th><th>Para</th><th>Descrição</th></tr></thead>
        <tbody>${r.renumeracao.mapa.map((m) => `<tr><td class="num mudo">${m.linha}</td><td class="cod">${esc(m.de)}</td><td class="cod"><strong>${esc(m.para)}</strong></td><td>${esc(m.descricao)}</td></tr>`).join('')}</tbody>
      </table></div>
      <div class="linha-acoes" style="justify-content:space-between;margin-top:12px">
        <button class="btn" id="baixaRenum">Baixar lista de → para (CSV, abre no Excel)</button>
        <label><input type="checkbox" id="aceitaRenum"> Usar a numeração sugerida</label>
      </div></div>` : ''}
    ${!alvoAt && sugerirVerbasInternas(p.itens).length ? `<div class="card"><h2>Verbas internas</h2>
      <p>Vão aparecer <strong>fora da meta de compras</strong>, à parte, por serem vendidas sem BDI: ${sugerirVerbasInternas(p.itens).map((c) => { const i = p.itens.find((x) => x.codigo === c); return `<strong>${esc(c)} ${esc(i.descricao)}</strong> (${brl(i.custo)})`; }).join(', ')}. Dá para trazer de volta para a meta de compras depois, com um clique.</p></div>` : ''}
    ${r.avisos.length ? `<div class="card"><h2>Pontos para olhar na planilha (${r.avisos.length})</h2>
      <p class="mudo peq">Não impedem a importação. Estão aqui porque mudam meta, saldo ou BDI e merecem uma olhada do Pietro.</p>
      <ul class="avisos">${Object.entries(avisosAgrupados).map(([t, as]) => as.map((a) =>
        `<li><span class="tag">${esc(TITULO_AVISO[t] || t)}</span>${esc(a.texto)}</li>`).join('')).join('')}</ul></div>` : ''}

    <div class="card linha-acoes">
      ${!c.ok && !bloqueado ? '<label class="peq"><input type="checkbox" id="assumo"> Entendi a diferença e quero continuar mesmo assim</label>' : ''}
      <span class="peq neg" id="msgConf"></span>
      <button class="btn" id="cancelar">Cancelar</button>
      <button class="btn btn-pri" id="confirmar" ${bloqueado || !c.ok ? 'disabled' : ''}>${alvoAt ? 'Atualizar a obra' : 'Confirmar e criar a obra'}</button>
    </div>`;

  document.getElementById('modoImp')?.addEventListener('change', (e) => { estado.atualizar = e.target.value || null; viewConferencia(); });
  let at = null;
  const inputPct = document.getElementById('metaPct');
  const atualizaMeta = () => {
    const v = Number(inputPct.value) / 100;
    const total = p.itens.filter((i) => i.folha).reduce((a, i) => a + metaDoItem(i.custo, v), 0);
    document.getElementById('metaTotal').textContent = `Meta total da obra: ${brl(total)} (custo ${brl(c.soma.custo)})`;
  };
  inputPct.addEventListener('input', atualizaMeta);
  atualizaMeta();
  const assumo = document.getElementById('assumo');
  const aceitaRenum = document.getElementById('aceitaRenum');
  const atualizaBotao = () => {
    const falta = at?.falta() || '';
    document.getElementById('msgConf').textContent = falta;
    document.getElementById('confirmar').disabled = bloqueado || !!falta || (!c.ok && !assumo?.checked) || (!!r.renumeracao && !aceitaRenum?.checked);
  };
  if (document.getElementById('comparacao')) at = telaComparacao(document.getElementById('comparacao'), alvoAt, p, () => atualizaBotao());
  assumo?.addEventListener('change', atualizaBotao);
  aceitaRenum?.addEventListener('change', atualizaBotao);
  atualizaBotao();
  document.getElementById('baixaRenum')?.addEventListener('click', () => baixarCSV(
    `numeracao-sugerida-${(p.nome || 'obra').replace(/[^\w-]+/g, '-')}.csv`,
    [['linha', 'codigo_antigo', 'codigo_novo', 'descricao'], ...r.renumeracao.mapa.map((m) => [m.linha, m.de, m.para, m.descricao])],
  ));
  document.getElementById('cancelar').onclick = () => { estado.importacao = null; estado.atualizar = null; ir('#/orcamentos'); };
  document.getElementById('confirmar').onclick = () => {
    if (at) {
      const { quem, opcoes } = at.ler();
      try {
        const proposta = { ...p, origem: { ...p.origem, nomeNaPlanilha: p.nome, conferenciaOk: c.ok, numeracaoSugerida: !!r.renumeracao } };
        const agora = store.obter(alvoAt.id); // de agora: outra pessoa pode ter lançado enquanto esta tela estava aberta
        const nova = aplicarOrcamento(agora, proposta, opcoes, quem);
        baixarObra(agora); // como a obra estava, para poder voltar atrás
        store.definirUsuario(quem);
        if (!gravar(nova)) return;
      } catch (e) { document.getElementById('msgConf').textContent = e.message; return; }
      const id = alvoAt.id;
      estado.importacao = null; estado.atualizar = null; estado.abertas = new Set();
      ir(`#/obra/${encodeURIComponent(id)}/metas`);
      return;
    }
    const nome = document.getElementById('nome').value.trim() || p.nome;
    const metaPct = Math.min(0.9, Math.max(0, Number(inputPct.value) / 100));
    const slug = semAcento(nome).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'obra';
    const obra = criarObra({ ...p, id: `${slug}-${Date.now().toString(36)}`, nome, metaPct, origem: { ...p.origem, nomeNaPlanilha: p.nome, conferenciaOk: c.ok, numeracaoSugerida: !!r.renumeracao } });
    if (!gravar(obra)) return;
    estado.importacao = null; estado.atualizar = null;
    estado.abertas = new Set();
    ir(`#/obra/${encodeURIComponent(obra.id)}/cadastro`); // próximo passo: tipo, local, pavimentos e início
  };
}

// ---------- obra: estrutura de app por módulos ----------

const EQUIPES = Object.fromEntries(Object.entries(PAPEIS).map(([k, p]) => [k, `${p.rotulo} · ${p.quem}`]));
// Menu da obra (ata 14/12). Engenharia: Escopo e Cronograma (Planejamento e Diário saíram).
// Suprimentos: Meta, Curva ABC, Medições e Apropriações (Compras lançadas + Para apropriar numa tela só).
// Estoque fora do escopo. Fornecedores viraram cadastro geral, na capa.
const MODULOS = [
  { grupo: 'Obra', equipes: ['diretoria', 'suprimentos', 'financeiro', 'engenharia'], itens: [
    { id: 'visao', rotulo: 'Painel' },
    { id: 'orcamento', rotulo: 'Orçamento', so: ['diretoria', 'financeiro', 'engenharia'] }, // preço de venda e BDI: fora do acesso limitado
    { id: 'cadastro', rotulo: 'Cadastro da obra', so: ['diretoria', 'engenharia'] },
  ] },
  { grupo: 'Engenharia', equipes: ['diretoria', 'engenharia'], itens: [
    { id: 'escopo', rotulo: 'Escopo de obra' },
    { id: 'cronograma', rotulo: 'Cronograma' },
  ] },
  { grupo: 'Suprimentos', equipes: ['diretoria', 'suprimentos', 'engenharia'], itens: [
    { id: 'metas', rotulo: 'Meta' },
    { id: 'abc', rotulo: 'Curva ABC' },
    { id: 'medicoes', rotulo: 'Medições', fase: 'fevereiro', so: ['diretoria', 'suprimentos'] },
    { id: 'apropriacoes', rotulo: 'Apropriações', contador: true, so: ['diretoria', 'suprimentos'] },
  ] },
  { grupo: 'Financeiro', equipes: ['diretoria', 'financeiro', 'engenharia'], itens: [
    { id: 'documentos', rotulo: 'Documentos das notas' }, // quem confere é o Marcelo
    { id: 'notas', rotulo: 'Notas fiscais (XML)', so: ['diretoria', 'financeiro'] },
    { id: 'boletos', rotulo: 'Contas a pagar', contadorFin: true, so: ['diretoria', 'financeiro'] },
    { id: 'conciliacao', rotulo: 'Banco e cartão', fase: 'depois', so: ['diretoria', 'financeiro'] },
  ] },
  { grupo: 'Relatórios', equipes: ['diretoria', 'engenharia', 'suprimentos', 'financeiro'], itens: [
    { id: 'relatorio', rotulo: 'Previsto × realizado' },
  ] },
  { grupo: 'Configurações', equipes: ['diretoria'], itens: [
    { id: 'config', rotulo: 'Avisos e regras' },
  ] },
];
// Endereços antigos continuam funcionando.
const ALIAS_MODULO = { lancamentos: 'apropriacoes', apropriar: 'apropriacoes', vencimentos: 'boletos' };

const EM_BREVE = {
  medicoes: { fase: 'Previsto para fevereiro', texto: 'Contratos de mão de obra de terceiros com parcelas por medição.', itens: ['Contrato gerado a partir do escopo e das condições de pagamento', 'A equipe pede a liberação da parcela; o Anderson aprova (a IA nunca autoriza pagamento)', 'A medição aprovada vira o documento válido do pagamento (hoje é recibo ou nada)'], depende: 'Servidor, login e o modelo de contrato da Go!. Importância 5 de 10: depois do controle por obra.' },
  conciliacao: { fase: 'Próximas fases', texto: 'Conciliação bancária e de cartão de crédito, sem duplicar despesa. A conciliação das notas já funciona em Notas fiscais (XML).', itens: ['Banco: começar por OFX ou CSV do extrato; o sistema sugere os vínculos com pagamentos e recebimentos e a Mariana confere as diferenças', 'Cartão: conferir a compra contra a fatura e o pagamento da fatura contra o extrato', 'Acompanhar as respostas do pedido de boleto no mesmo e-mail', 'Verificar se o banco da Go! oferece API ou DDA (boletos registrados para o CNPJ da empresa)'], depende: 'Servidor e um extrato de exemplo do banco e do cartão.' },
  vencimentos: { fase: 'Próximas fases', texto: 'Compromisso, realização e pagamento como eventos separados.', itens: ['Boleto entra em contas a pagar pelo vencimento', 'Saldo da caixinha e do cartão de emergência com alerta de limite', 'Faturamento direto sem gerar conta a pagar da Go! (regra a definir)'], depende: 'Definir qual evento passa o valor para realizado (nota, recebimento ou medição) e os limites de caixinha e cartão.' },
};

// O que cada papel vê no menu. Enquanto não há login, é foco de tela, não bloqueio de acesso.
const itensDoMenu = (g, equipe) => (g.equipes.includes(equipe) ? g.itens.filter((i) => !i.so || i.so.includes(equipe)) : []);
function moduloVisivel(id, equipe) {
  return MODULOS.some((g) => itensDoMenu(g, equipe).some((i) => i.id === id));
}

// Cabeçalho interno (ata 14/12): nº de itens, BDI de M.O. e de material, redução. Fica fora do escopo.
function cabecalhoInterno(obra) {
  const c = cabecalhoDaObra(obra);
  const p = (x) => (x == null ? '—' : pct(x));
  if (!vePrecoDeVenda(store.equipe())) return `<div class="cab-interno"><span><strong>${c.nItens}</strong> itens</span></div>`;
  return `<div class="cab-interno"><span><strong>${c.nItens}</strong> itens</span><span>BDI M.O. <strong>${p(c.bdiMO)}</strong></span><span>BDI material <strong>${p(c.bdiMat)}</strong></span><span>Redução (meta) <strong>${p(c.reducao)}</strong></span></div>`;
}

function viewObra(id, modulo) {
  const obra = store.obter(id);
  if (!obra) { app.innerHTML = '<div class="vazio">Obra não encontrada neste navegador. <a href="#/obras">Voltar</a></div>'; return; }
  const equipe = EQUIPES[store.equipe()] ? store.equipe() : 'diretoria';
  modulo = ALIAS_MODULO[modulo] || modulo;
  if (modulo === 'notas') { ir('#/notas'); return; } // a nota chega pelo CNPJ da empresa, não por obra
  if (!moduloVisivel(modulo, equipe)) modulo = 'visao';
  const ps = posicoes(obra);
  const t = totaisDaObra(obra);
  const base = `#/obra/${encodeURIComponent(obra.id)}`;
  const atual = MODULOS.flatMap((g) => g.itens).find((i) => i.id === modulo);
  const paraFornecedor = modulo === 'escopo';
  const cf = contarFila(obra);
  const filaFin = cf['a-solicitar'] + cf.recebido + cf['em-conferencia']; // escopo vai para cotação: sem BDI, redução nem valores

  app.innerHTML = `
    <div class="shell">
      <aside class="menu">
        <div class="menu-obra">${obra.treino ? '<span class="pill s-perto">TREINO: não vale</span>' : ''}<div class="peq mudo">Obra</div><strong>${esc(obra.nome)}</strong></div>
        ${store.areaPresa() ? `<div class="menu-equipe peq">Área<strong>${esc(PAPEIS[equipe].rotulo)}</strong></div>` : `<label class="menu-equipe peq">Ver como
          <select id="selEquipe">${Object.entries(EQUIPES).map(([k, r]) => `<option value="${k}" ${k === equipe ? 'selected' : ''}>${r}</option>`).join('')}</select>
        </label>`}
        <details class="menu-lista" ${window.matchMedia('(min-width: 901px)').matches ? 'open' : ''}><summary><span class="mudo">Menu</span> <strong>${esc(atual?.rotulo || 'Painel')}</strong></summary>
        ${MODULOS.filter((g) => itensDoMenu(g, equipe).length).map((g) => `
          <div class="menu-grupo">${esc(g.grupo)}</div>
          ${itensDoMenu(g, equipe).map((i) => `<a href="${base}/${i.id}" class="menu-item ${i.id === modulo ? 'ativo' : ''} ${i.fase ? 'futuro' : ''}">
            <span>${esc(i.rotulo)}</span>
            ${i.contador && t.nPendentes ? `<span class="cont">${t.nPendentes}</span>` : ''}
            ${i.contadorFin && filaFin ? `<span class="cont">${filaFin}</span>` : ''}
            ${i.fase ? `<span class="fase">${esc(/^\d/.test(i.fase) ? `fase ${i.fase}` : i.fase)}</span>` : ''}</a>`).join('')}`).join('')}
        <a href="#/obras" class="menu-item menu-voltar">← Todas as obras</a>
        <a href="#/" class="menu-item menu-voltar">← Início</a></details>
      </aside>
      <section class="conteudo">
        <div class="cab-modulo"><div class="mudo peq">${esc(obra.nome)}</div><h1>${esc(atual?.rotulo || 'Painel')}</h1>
          ${paraFornecedor ? '<div class="mudo peq">Visão para cotação: sem valores, BDI nem redução. Os valores ficam no Orçamento.</div>' : cabecalhoInterno(obra)}</div>
        <div id="modulo"></div>
      </section>
    </div>`;

  if (document.getElementById('selEquipe')) document.getElementById('selEquipe').onchange = (e) => { store.definirEquipe(e.target.value); render(); };
  const alvo = document.getElementById('modulo');
  const mods = {
    visao: () => modVisao(alvo, obra, ps, t, equipe, base),
    orcamento: () => modOrcamento(alvo, obra, ps),
    abc: () => modABC(alvo, obra, ps),
    escopo: () => modEscopo(alvo, obra, base),
    cronograma: () => modCronogramaBN(alvo, obra, base, ctxGaveta),
    metas: () => abaMetas(alvo, obra, ps),
    apropriacoes: () => modApropriacoes(alvo, obra),
    documentos: () => modDocumentos(alvo, obra, t),
    boletos: () => modBoletos(alvo, obra, ctxGaveta),
    relatorio: () => modRelatorio(alvo, obra, ps, t, base, ctxGaveta),
    cadastro: () => modCadastro(alvo, obra),
    config: () => modConfig(alvo, obra, ps),
  };
  (mods[modulo] || (() => modEmBreve(alvo, modulo)))();
}

// Documento das notas (ata 14/12): NF recebida; nota pendente (provisório ou sem documento) = fila
// de espera por nota; código zero = compra sem nota, fora da fila.
function faixaDocumentos(obra, t) {
  return `<div class="docs"><span class="r">Documento das notas</span>${Object.values(STATUS_DOC).filter((k) => k !== 'sem-documento' || t.porDocumento[k].n).map((k) => `<button data-doc="${k}" title="${esc(DICA_DOC[k])}"><span class="dot ${k}"></span>${ROTULO_DOC[k]}: <strong>${t.porDocumento[k].n}</strong> · ${brl(t.porDocumento[k].valor)}</button>`).join('')}
    <span class="mudo peq">Quem confere: ${esc(REGRAS.conferenteDocumentos)}${moSemDoc(obra).n ? ` · ${brl(moSemDoc(obra).valor)} aguardando nota estão em itens de mão de obra: ali o documento válido será o contrato com medição (fase 3)` : ''}</span>
  </div>`;
}
function ligarFaixaDocumentos(raiz, base) {
  raiz.querySelectorAll('[data-doc]').forEach((b) => b.addEventListener('click', () => { estado.filtroDoc = b.dataset.doc; estado.buscaLanc = ''; ir(`${base}/documentos`); }));
}

// ----- Painel (visão geral por equipe) -----
// O que a pessoa tem para fazer agora, conforme o papel escolhido em "Ver como".
function paraHoje(obra, equipe, base) {
  const papel = PAPEIS[equipe];
  const notas = equipe !== 'financeiro' ? 0 : (() => { const v = vinculosPorChave(store.listar().filter((o) => !o.treino)); return store.notas().filter((n) => situacaoDaNota(n, v, store.empresa().cnpj || '') === 'conferir').length; })();
  const ts = tarefasDeHoje(obra, equipe, { notas, fila: contarFila(obra), copiaEm: store.identidade() ? '9999' : store.ultimaCopia(obra.id) });
  return `<div class="card hoje"><h2>Para hoje <span class="mudo peq">${esc(papel.quem)}: ${esc(papel.faz)}</span></h2>
    ${ts.length ? `<ul>${ts.map((x) => `<li class="t-${cls(x.tom)}"><a href="${x.ir.startsWith('#') ? x.ir : `${base}/${x.ir}`}">${esc(x.texto)}</a></li>`).join('')}</ul>` : '<p class="mudo">Nada pendente agora. ✅</p>'}</div>`;
}

function modVisao(alvo, obra, ps, t, equipe, base) {
  const fs = folhasDaMeta(obra);
  const disciplinas = obra.itens.filter((i) => i.nivel === 1 && !i.folha);
  const piores = disciplinas.map((d) => ({ d, p: ps.get(d.codigo) })).filter((x) => x.p.saldo < 0).sort((a, b) => a.p.saldo - b.p.saldo).slice(0, 5);
  const cont = { estouro: 0, 'acima-meta': 0, bateu: 0, perto: 0, ok: 0 };
  for (const f of fs) cont[ps.get(f.codigo).status] += 1;
  const forn = fornecedoresGerais([obra], store.fornecedores()).filter((f) => f.n).slice(0, 5);
  const pend = pendentes(obra);
  const comSugestao = pend.filter((l) => (l.sugestoes || []).length || sugerirPorHistorico(l.fornecedor, obra.lancamentos.filter((x) => x.id !== l.id)).length).length;
  const ver = (e) => equipe === 'diretoria' || equipe === e;

  alvo.innerHTML = `
    ${paraHoje(obra, equipe, base)}
    ${ver('engenharia') ? `<h2 class="sec">Engenharia</h2>
    <div class="kpis">
      <div class="kpi"><div class="r">Meta de compras</div><div class="v">${brl(t.meta)}</div><div class="d">custo cheio ${brl(t.custo)}${t.internas.n ? ' · verbas internas à parte' : ''}</div></div>
      <div class="kpi"><div class="r">Comprometido</div><div class="v">${brl(t.comprometido)}</div><div class="d">pedidos aprovados (próximas fases)</div></div>
      <div class="kpi"><div class="r">Realizado</div><div class="v">${brl(t.realizado)}</div><div class="d">${obra.lancamentos.length - t.nPendentes} lançamentos com item</div></div>
      <div class="kpi"><div class="r">Disponível</div><div class="v ${t.saldo < 0 ? 'neg' : ''}">${brl(t.saldo)}</div><div class="d">meta − realizado − comprometido</div></div>
      <div class="kpi"><div class="r">Itens</div><div class="v">${fs.length}</div><div class="d"><span class="neg">${cont.estouro} em prejuízo</span> · ${cont['acima-meta']} com meta estourada · ${cont.bateu} bateram a meta · ${cont.perto} perto</div></div>
    </div>
    ${resumoEscopo(obra, base)}
    ${piores.length ? `<div class="card"><h3>Disciplinas com saldo negativo</h3><div class="tabela-wrap"><table data-sem-ordem><tbody>
      ${piores.map((x) => `<tr class="folha" data-ir="${base}/metas"><td class="cod">${esc(x.d.codigo)}</td><td>${esc(x.d.descricao)}</td><td>${barra(x.p)}</td><td class="num neg">${brl(x.p.saldo)}</td><td>${pill(x.p.status)}</td></tr>`).join('')}
    </tbody></table></div></div>` : ''}` : ''}

    ${ver('suprimentos') ? `<h2 class="sec">Suprimentos</h2>
    <div class="grade-2">
      <div class="card kpi-card ${pend.length ? 'alerta' : ''}" data-ir="${base}/apropriacoes"><div class="r">Para apropriar</div><div class="v">${brl(t.pendente)}</div>
        <div class="d">${pend.length} notas sem item do orçamento · ${comSugestao} já com sugestão do sistema</div></div>
      <div class="card"><h3>Maiores fornecedores da obra</h3><div class="tabela-wrap"><table data-sem-ordem><tbody>
        ${forn.map((f) => `<tr><td>${esc(f.nome)}</td><td class="num mudo">${f.n} ${f.n === 1 ? 'nota' : 'notas'}</td><td class="num">${brl(f.total)}</td></tr>`).join('')}
      </tbody></table></div><a class="peq" href="#/fornecedores">cadastro geral de fornecedores →</a></div>
    </div>` : ''}

    ${ver('financeiro') ? `<h2 class="sec">Financeiro</h2>${faixaDocumentos(obra, t)}${(() => {
      const c = contarFila(obra);
      return `<div class="card kpi-card ${c['em-conferencia'] ? 'alerta' : ''}" data-ir="${base}/boletos" style="margin-top:12px"><div class="r">Contas a pagar</div>
        <div class="v">${c['em-conferencia']} em conferência</div><div class="d">${c['a-solicitar']} a solicitar · ${c.recebido} recebidos para conferir · ${c.pronto} prontos para Financeiro OK · ${c.ok} aguardando baixa · ${c.definir} sem forma de pagamento</div></div>`;
    })()}` : ''}
    ${store.identidade() ? '' : '<p class="mudo peq">Os dados ficam só neste computador e mudam a cada compra lançada aqui. Com o banco de dados (próximas fases), todos veem a mesma obra ao mesmo tempo.</p>'}`;
  alvo.querySelectorAll('[data-ir]').forEach((el) => el.addEventListener('click', () => ir(el.dataset.ir)));
  ligarFaixaDocumentos(alvo, base);
}

// ----- Orçamento (leitura) -----
function modOrcamento(alvo, obra, ps) {
  const busca = semAcento(estado.buscaOrc || '');
  const linhas = obra.itens.filter((i) => !busca || semAcento(`${i.codigo} ${i.descricao}`).includes(busca));
  alvo.innerHTML = `
    <p class="mudo">O orçamento como veio do Excel, só para consulta: a planilha é a base e o sistema nunca escreve nela.</p>
    <div class="linha-doc"><span class="peq">Mudou o orçamento? Altere a planilha e traga a nova versão. O sistema mostra o que mudou e mantém as compras.${obra.versoesOrcamento?.length ? ` <span class="mudo">Já foi atualizada ${obra.versoesOrcamento.length}×.</span>` : ''}</span><button class="btn btn-pri" id="btVersao">Trazer planilha atualizada</button></div>
    <div class="barra-ferr"><input type="search" id="buscaOrc" placeholder="Buscar código ou descrição" value="${esc(estado.buscaOrc || '')}" style="width:280px">
      <span class="mudo peq">${folhas(obra).length} itens · custo ${brl(folhas(obra).reduce((a, i) => a + i.custo, 0))} · venda ${brl(folhas(obra).reduce((a, i) => a + i.venda, 0))}</span></div>
    <div class="tabela-wrap"><table data-tabela="orcamento">
      <thead><tr><th>Cód.</th><th>Descrição</th><th>Natureza</th><th class="num">Quant.</th><th class="num">M.O. (R$)</th><th class="num">Material (R$)</th><th class="num">Custo</th><th class="num">Meta</th><th class="num">Venda</th></tr></thead>
      <tbody>${linhas.map((i) => {
        const p = ps.get(i.codigo);
        const recuo = `style="padding-left:${(i.nivel - 1) * 18 + 10}px"`;
        if (!i.folha) return `<tr class="${i.nivel === 1 ? 'disc' : 'grupo'} sem-clique" data-nivel="${i.nivel}"><td class="cod">${esc(i.codigo)}</td><td class="desc" ${recuo}>${esc(i.descricao)}</td><td></td><td></td><td></td><td></td><td class="num">${numero(p.custo)}</td><td class="num">${numero(p.meta)}</td><td class="num">${numero(p.venda)}</td></tr>`;
        return `<tr class="folha" data-item="${esc(i.codigo)}" data-nivel="${i.nivel}"><td class="cod">${esc(i.codigo)}</td><td class="desc" ${recuo}>${esc(i.descricao)}${ehVerbaInterna(obra, i.codigo) ? ' <span class="pill s-perto">verba interna</span>' : ''}</td>
          <td>${natPill(i.natureza)}</td>
          <td class="num mudo">${i.quantidade != null ? `${i.quantidade.toLocaleString('pt-BR')} ${esc(i.unidade || '')}` : ''}</td>
          <td class="num">${numero(i.custoMO)}</td><td class="num">${numero(i.custoMat)}</td><td class="num">${numero(i.custo)}</td><td class="num">${numero(p.meta)}</td><td class="num">${numero(i.venda)}</td></tr>`;
      }).join('')}</tbody></table></div>`;
  document.getElementById('btVersao').onclick = () => { estado.atualizar = obra.id; ir('#/orcamentos'); };
  ligarBusca('buscaOrc', (v) => { estado.buscaOrc = v; modOrcamento(alvo, obra, ps); });
  alvo.querySelectorAll('tr.folha[data-item]').forEach((tr) => tr.addEventListener('click', () => gavetaItem(obra.id, tr.dataset.item)));
}

// ----- Curva ABC -----
// Classe pelo custo (ata 14/12), com a data de entrada em cada linha e ordenação por coluna.

function modABC(alvo, obra, ps) {
  const ag = estado.abcAgrupar, porItem = ag === 'item';
  const todas = curvaABC(obra, { agrupar: ag, valor: 'total' }).map((l) => {
    const e = porItem ? escopoDoItem(obra, l.item.codigo) : null;
    const crono = porItem ? null : (obra.cronograma || []).find((c) => c.disciplina === l.item.codigo);
    const entrada = e ? e.entrada : crono && obra.cadastro?.dataInicio ? somarDias(obra.cadastro.dataInicio, crono.diaInicio - 1) : null;
    return { ...l, e, entrada, diaCrono: e ? e.diaCronograma : crono?.diaInicio ?? null, p: ps.get(l.item.codigo) };
  });
  // O que ainda dá para negociar (Pietro: "priorize a negociação" das classes que pesam): A e B sem contrato nem compra.
  const falta = faltaContratar(obra), ordemFalta = new Map(falta.map((l, i) => [l.item.codigo, i]));
  const soFalta = porItem && estado.abcFiltro === 'falta';
  const linhas = soFalta ? todas.filter((l) => ordemFalta.has(l.item.codigo)).sort((a, b) => ordemFalta.get(a.item.codigo) - ordemFalta.get(b.item.codigo)) : todas;
  const resumo = { A: { n: 0, v: 0 }, B: { n: 0, v: 0 }, C: { n: 0, v: 0 } };
  for (const l of todas) { resumo[l.classe].n += 1; resumo[l.classe].v += l.valor; }
  const cor = { A: 's-acima-meta', B: 's-perto', C: 's-ok' };
  const corContr = { 'nao-contratado': 's-semdata', 'em-andamento': 's-perto', contratado: 's-ok' };
  const nome = porItem ? ['item', 'itens'] : ['disciplina', 'disciplinas'];
  const prox = falta.find((l) => l.escopo.entrada);
  const podeMarcar = moduloVisivel('escopo', store.equipe());
  alvo.innerHTML = `
    <p class="mudo">Ordena ${porItem ? 'os itens' : 'as disciplinas'} pelo custo e soma o acumulado: até 80% é classe A (onde negociar rende mais), até 95% é B e o resto é C. A classe é definida sempre pelo custo, qualquer que seja a ordem da tabela.</p>
    <div class="barra-ferr">${seg('abcAgrupar', ag, [['item', 'Por item'], ['disciplina', 'Por disciplina']])}
      ${porItem ? seg('abcFiltro', estado.abcFiltro, [['todos', 'Todos'], ['falta', `Falta contratar, A e B (${falta.length})`]]) : ''}
      ${obra.cadastro?.dataInicio ? '' : `<span class="mudo peq">Sem início da obra no cadastro: a entrada aparece como dia do cronograma. <a href="#/obra/${encodeURIComponent(obra.id)}/cadastro">Informar início →</a></span>`}</div>
    <div class="kpis abc">${['A', 'B', 'C'].map((c) => `<div class="kpi"><div class="r">Classe ${c}</div><div class="v">${resumo[c].n} ${resumo[c].n === 1 ? nome[0] : nome[1]}</div><div class="d">${brl(resumo[c].v)}</div></div>`).join('')}
      <div class="kpi ${falta.length ? 'alerta' : ''}"><div class="r">A e B sem contrato</div><div class="v">${brl(falta.reduce((a, l) => a + l.valor, 0))}</div><div class="d">${falta.length} ${falta.length === 1 ? 'item' : 'itens'}${prox ? ` · primeiro entra em ${dataCurta(prox.escopo.entrada)}` : ''}</div></div></div>
    ${soFalta ? `<p class="peq mudo">Do prazo mais próximo ao mais distante. Item que já tem compra ou contrato sai desta lista.${podeMarcar ? ` Fechou com alguém? Marque no <a href="#/obra/${encodeURIComponent(obra.id)}/escopo">Escopo de obra</a>.` : ''}</p>` : ''}
    <div class="tabela-wrap"><table data-tabela="abc-${soFalta ? 'falta' : ag}">
      <thead><tr><th>Classe</th><th>Cód.</th><th>Descrição</th>${porItem ? '<th>Natureza</th>' : ''}<th>Entrada</th>${porItem ? '<th>Contratação</th>' : ''}<th class="num">Custo (R$)</th><th class="num">% da obra</th><th class="num">% acumulado</th><th class="num">Realizado</th><th>Situação</th></tr></thead>
      <tbody>${linhas.map((l) => `<tr class="${porItem ? 'folha' : 'grupo'}" data-item="${esc(l.item.codigo)}">
        <td><span class="pill ${cor[l.classe]}">${l.classe}</span></td><td class="cod">${esc(l.item.codigo)}</td><td class="desc">${esc(l.item.descricao)}</td>
        ${porItem ? `<td>${natPill(l.item.natureza)}</td>` : ''}
        <td class="nw" data-v="${esc(l.entrada || (l.diaCrono != null ? `dia ${String(l.diaCrono).padStart(4, '0')}` : ''))}">${l.entrada ? dataCurta(l.entrada) : l.diaCrono != null ? `<span class="mudo">dia ${l.diaCrono}</span>` : '<span class="mudo">—</span>'}</td>
        ${porItem ? `<td><span class="pill ${corContr[l.e.status]}">${esc(ROTULO_CONTRATACAO[l.e.status])}</span>${l.e.fornecedor ? `<div class="peq">${esc(l.e.fornecedor)}</div>` : ''}</td>` : ''}
        <td class="num">${numero(l.valor)}</td><td class="num">${pct(l.pct)}</td><td class="num mudo">${pct(l.pctAcum)}</td><td class="num">${l.p ? numero(l.p.realizado) : ''}</td><td>${l.p ? pill(l.p.status) : ''}</td></tr>`).join('') || `<tr><td colspan="${porItem ? 11 : 9}" class="vazio">Nenhum item A ou B sem contrato. ✅</td></tr>`}</tbody>
    </table></div>`;
  ligarSeg(alvo, 'abcAgrupar', (v) => { estado.abcAgrupar = v; modABC(alvo, obra, ps); });
  ligarSeg(alvo, 'abcFiltro', (v) => { estado.abcFiltro = v; modABC(alvo, obra, ps); });
  alvo.querySelectorAll('tr.folha[data-item]').forEach((tr) => tr.addEventListener('click', () => gavetaItem(obra.id, tr.dataset.item)));
}

// ----- Documentos (financeiro) -----
function modDocumentos(alvo, obra, t) {
  alvo.innerHTML = `${faixaDocumentos(obra, t)}<div id="listaDoc"></div>`;
  alvo.querySelectorAll('[data-doc]').forEach((b) => b.addEventListener('click', () => { estado.filtroDoc = b.dataset.doc; abaLancamentos(document.getElementById('listaDoc'), obra); }));
  abaLancamentos(document.getElementById('listaDoc'), obra);
}

// ----- Configurações -----
function modConfig(alvo, obra, ps) {
  alvo.innerHTML = `
    <div class="grade-2">
      <div class="card"><h2>Avisos</h2><p>Quem é avisado quando um item passa da meta: <strong>${esc(lista(nomesDosAvisos(obra)))}</strong>.</p>
        <p class="mudo peq">${store.identidade() ? 'Os e-mails só são vistos pela equipe.' : 'Os e-mails ficam só neste navegador.'} O envio de verdade começa com o banco de dados (próximas fases).</p><button class="btn" id="btnAvisos">Editar lista</button></div>
      <div class="card"><h2>Regras desta obra</h2><dl class="dl">
        <dt>Meta</dt><dd>custo −${pct(obra.metaPct)} (da planilha)</dd>
        <dt>Faixas</dt><dd>dentro &lt; ${pct(REGRAS.pertoDoLimite)} da meta ≤ perto ≤ meta &lt; bateu ≤ meta + ${pct(REGRAS.toleranciaMeta)} &lt; meta estourada ≤ custo &lt; prejuízo</dd>
        <dt>Pedido CV</dt><dd>acima da meta: alerta · acima do custo: trava <span class="provisorio">regra a confirmar</span></dd>
        <dt>Autorizam acima do custo</dt><dd>${esc(lista(REGRAS.autorizadores))}</dd>
        <dt>Confere documentos</dt><dd>${esc(REGRAS.conferenteDocumentos)}</dd></dl>
        <p class="mudo peq">Mudanças de regra são feitas com o Kim, em <code>js/domain/regras.js</code>.</p></div>
    </div>
    <div class="card"><h2>CNPJ da Go! (pagador dos boletos)</h2>
      <div class="linha-doc"><input type="text" id="cnpjEmpresa" value="${esc(store.empresa().cnpj || '')}" placeholder="00.000.000/0000-00" style="width:220px"><button class="btn" id="salvaEmpresa">Salvar</button><span class="peq" id="msgEmpresa"></span></div>
      <p class="mudo peq">Usado para conferir o pagador de cada boleto. Vale para todas as obras${store.identidade() ? '' : ' e fica só neste navegador'}.</p></div>
    ${blocoVerbasInternas(obra, ps) || '<div class="card mudo">Nenhum item marcado como verba interna.</div>'}
    <div class="card linha-acoes" style="justify-content:space-between"><span class="mudo peq">Origem: ${esc(obra.origem?.arquivo || '')}, importada ${dataBR(obra.versoesOrcamento?.length ? obra.versoesOrcamento[obra.versoesOrcamento.length - 1].ate : obra.criadaEm)}${(obra.versoesOrcamento || []).slice().reverse().map((v) => `<br>Trocada em ${dataBR(v.ate)} por ${esc(v.trocadaPor)}. Antes: ${esc(v.arquivo || 'sem nome')}, custo ${brl(v.custo)}, ${Number(v.n)} itens`).join('')}</span>
      <span><button class="btn" id="baixaObra">⬇ Baixar cópia</button> <button class="btn btn-txt btn-perigo" id="excluir">Excluir obra${store.identidade() && !obra.treino ? '' : ' deste navegador'}</button></span></div>`;
  document.getElementById('btnAvisos').onclick = () => gavetaAvisos(obra.id);
  document.getElementById('salvaEmpresa').onclick = () => {
    const v = document.getElementById('cnpjEmpresa').value;
    const msg = document.getElementById('msgEmpresa');
    if (v.trim() && !cnpjValido(v)) { msg.innerHTML = '<span class="neg">CNPJ inválido.</span>'; return; }
    try { store.definirEmpresa({ cnpj: normalizarDocumento(v) }); msg.innerHTML = '<span class="ok-tag">✓ salvo</span>'; } catch (e) { msg.innerHTML = `<span class="neg">${esc(e.message)}</span>`; }
  };
  ligarVerbasInternas(alvo, obra.id);
  document.getElementById('baixaObra').onclick = () => baixarObra(store.obter(obra.id));
  document.getElementById('excluir').onclick = () => {
    if (!confirm(store.identidade() && !obra.treino ? `Excluir "${obra.nome}" para TODA a equipe? As compras e o avanço saem do sistema. O Excel não é afetado.` : `Excluir "${obra.nome}" deste navegador? As apropriações feitas aqui se perdem. O Excel não é afetado.`)) return;
    try { store.excluir(obra.id); ir('#/'); } catch (e) { alert(e.message); }
  };
}

function resumoEscopo(obra, base) {
  const fs = folhasDaMeta(obra);
  const regs = fs.map((f) => ({ f, e: escopoDoItem(obra, f.codigo) }));
  if (!regs.some((x) => x.e.entrada || x.e.status !== 'nao-contratado')) return `<div class="card peq mudo">Escopo de obra: nenhuma data de entrada ou status ainda. <a href="${base}/escopo">Preencher →</a></div>`;
  const contr = regs.filter((x) => x.e.status === 'contratado').length;
  const urg = regs.filter((x) => urgenciaDoEscopo(x.e) === 'urgente');
  return `<div class="card kpi-card ${urg.length ? 'alerta' : ''}" data-ir="${base}/escopo"><div class="r">Escopo de obra</div>
    <div class="v">${urg.length} urgente${urg.length === 1 ? '' : 's'}</div>
    <div class="d">${contr} de ${fs.length} itens contratados${urg.length ? ` · ${urg.slice(0, 3).map((x) => esc(x.f.descricao)).join(', ')}${urg.length > 3 ? '…' : ''}` : ''}</div></div>`;
}

// ----- Escopo de obra (engenharia): o que vai para cotação, sem valores (ata 14/12) -----
const COR_URGENCIA = { 'em-dia': 's-ok', 'no-radar': 's-perto', urgente: 's-estouro', 'sem-data': 's-semdata' };

function modEscopo(alvo, obra, base) {
  const hoje = new Date();
  const fs = folhasDaMeta(obra);
  const linhas = fs.map((f) => { const e = escopoDoItem(obra, f.codigo); return { f, e, u: urgenciaDoEscopo(e, hoje), dias: diasAte(e.entrada, hoje) }; });
  const n = (u) => linhas.filter((l) => l.u === u).length;
  const nContr = linhas.filter((l) => l.e.status === 'contratado').length;
  const filtro = estado.filtroEscopo || 'todos';
  const passa = (l) => filtro === 'todos' || (filtro === 'nao-contratado' ? l.e.status !== 'contratado' : l.u === filtro);
  const disciplinas = obra.itens.filter((i) => i.nivel === 1);
  const semInicio = !obra.cadastro?.dataInicio && (obra.cronograma || []).length;

  let corpo = '';
  for (const d of disciplinas) {
    const ls = linhas.filter((l) => (l.f.codigo === d.codigo || ehDescendente(l.f.codigo, d.codigo)) && passa(l));
    if (!ls.length) continue;
    corpo += `<tr class="disc sem-clique" data-nivel="1"><td><input type="checkbox" class="sel-disc" data-disc="${esc(d.codigo)}" aria-label="Selecionar ${esc(d.descricao)}"></td><td class="cod">${esc(d.codigo)}</td><td colspan="7">${esc(d.descricao)}</td></tr>`;
    for (const l of ls) {
      const origem = l.e.origemEntrada === 'cronograma' ? '<span class="mudo peq">do cronograma</span>'
        : l.e.origemEntrada === 'manual' && l.e.diaCronograma != null ? '<button class="btn-txt peq" data-volta="1" title="Apagar o ajuste e usar a data do cronograma">usar cronograma</button>'
        : !l.e.entrada && l.e.diaCronograma != null ? `<span class="mudo peq">dia ${l.e.diaCronograma}</span>` : '';
      corpo += `<tr data-nivel="2" data-cod="${esc(l.f.codigo)}" data-disc="${esc(d.codigo)}"><td><input type="checkbox" class="sel" ${selEscopo.has(l.f.codigo) ? 'checked' : ''} aria-label="Selecionar ${esc(l.f.codigo)}"></td><td class="cod">${esc(l.f.codigo)}</td><td class="desc">${esc(l.f.descricao)}</td>
        <td class="mudo nw">${l.f.quantidade != null ? `${l.f.quantidade.toLocaleString('pt-BR')} ${esc(l.f.unidade || '')}` : ''}</td>
        <td><input type="date" class="in-data" value="${esc(l.e.entrada || '')}" aria-label="Entrada de ${esc(l.f.codigo)}"> ${origem}</td>
        <td class="num mudo" data-v="${l.dias ?? ''}">${l.dias === null ? '' : l.dias < 0 ? `há ${-l.dias} d` : `${l.dias} d`}</td>
        <td><span class="pill ${COR_URGENCIA[l.u]}">${ROTULO_URGENCIA[l.u]}</span></td>
        <td><select class="in-status st-${cls(l.e.status)}" aria-label="Status de ${esc(l.f.codigo)}">${Object.entries(ROTULO_CONTRATACAO).map(([k, r]) => `<option value="${k}" ${l.e.status === k ? 'selected' : ''}>${r}</option>`).join('')}</select>
          ${l.e.automatico && l.e.status === 'em-andamento' ? '<div class="mudo peq" title="Marcado na primeira apropriação. Não comprova avanço físico nem contratação.">já tem compra apropriada</div>' : ''}</td>
        <td><input type="text" class="in-forn" list="dlFornEsc" value="${esc(l.e.fornecedor || '')}" placeholder="quem foi contratado" aria-label="Fornecedor de ${esc(l.f.codigo)}"></td></tr>`;
    }
  }

  alvo.innerHTML = `
    <p class="mudo">Quando cada item precisa entrar na obra e se já está contratado. A data de entrada vem do cronograma (início da obra + dia da disciplina) e pode ser ajustada à mão. Urgência: até ${REGRAS.escopoDiasUrgente} dias da entrada = urgente; até ${REGRAS.escopoDiasRadar} = no radar. Na primeira compra apropriada, item não contratado passa a "em andamento" (não comprova avanço nem contrato).</p>
    ${semInicio ? `<div class="sugere"><span>O cronograma foi importado, mas a obra ainda não tem <strong>data de início</strong>. Com ela, as datas de entrada se preenchem sozinhas.</span><a class="btn" href="${base}/cadastro">Informar início</a></div>` : ''}
    <div class="kpis">
      <div class="kpi"><div class="r">Contratados</div><div class="v">${nContr} de ${fs.length}</div><div class="d">itens</div></div>
      <div class="kpi ${n('urgente') ? 'alerta' : ''}"><div class="r">Urgentes</div><div class="v">${n('urgente')}</div><div class="d">entrada em até ${REGRAS.escopoDiasUrgente} dias, sem contrato</div></div>
      <div class="kpi"><div class="r">No radar</div><div class="v">${n('no-radar')}</div><div class="d">entrada em até ${REGRAS.escopoDiasRadar} dias</div></div>
      <div class="kpi"><div class="r">Em dia</div><div class="v">${n('em-dia')}</div><div class="d">contratados ou com folga</div></div>
      <div class="kpi"><div class="r">Sem data</div><div class="v">${n('sem-data')}</div><div class="d">sem data de entrada definida</div></div>
    </div>
    <div class="barra-ferr">
      ${seg('filtroEscopo', filtro, [['todos', 'Todos'], ['urgente', 'Urgentes'], ['no-radar', 'No radar'], ['nao-contratado', 'Não contratados'], ['sem-data', 'Sem data']])}
      <label class="peq mudo" style="margin-left:auto">Quem está atualizando <input type="text" id="quemEscopo" value="${esc(store.usuario())}" placeholder="Seu nome" style="width:160px"></label>
      <span id="msgEscopo" class="peq"></span>
    </div>
    <div class="lote" id="lote" style="${selEscopo.size ? '' : 'display:none'}">
      <strong id="nSel">${selEscopo.size} selecionado(s)</strong>
      <select id="loteStatus"><option value="">mudar status…</option>${Object.entries(ROTULO_CONTRATACAO).map(([k, r]) => `<option value="${k}">${r}</option>`).join('')}</select>
      <input type="text" id="loteForn" list="dlFornEsc" placeholder="fornecedor contratado (opcional)" style="width:220px">
      <button class="btn btn-pri" id="loteAplicar">Aplicar aos selecionados</button>
      <button class="btn-txt" id="loteLimpar">limpar seleção</button>
    </div>
    <datalist id="dlFornEsc">${fornecedoresGerais(store.listar(), store.fornecedores()).map((f) => `<option value="${esc(f.nome)}"></option>`).join('')}</datalist>
    <div class="tabela-wrap"><table class="tab-escopo" data-tabela="escopo">
      <thead><tr><th><input type="checkbox" id="selTodos" aria-label="Selecionar todos os visíveis"></th><th>Cód.</th><th>Item</th><th>Quant.</th><th>Entrada na obra</th><th class="num">Faltam</th><th>Urgência</th><th>Status</th><th>Fornecedor contratado</th></tr></thead>
      <tbody>${corpo || '<tr><td colspan="9" class="vazio">Nenhum item com esse filtro.</td></tr>'}</tbody>
    </table></div>`;

  ligarSeg(alvo, 'filtroEscopo', (v) => { estado.filtroEscopo = v; modEscopo(alvo, store.obter(obra.id), base); });
  const salvar = (tr, campos) => {
    const quem = document.getElementById('quemEscopo').value.trim();
    if (quem) { store.definirUsuario(quem); gravar(definirEscopo(store.obter(obra.id), tr.dataset.cod, campos, quem)); }
    modEscopo(alvo, store.obter(obra.id), base); // sem nome: redesenha desfazendo a mudança e avisa
    if (!quem) { document.getElementById('msgEscopo').innerHTML = '<span class="neg">Preencha quem está atualizando.</span>'; document.getElementById('quemEscopo').focus(); }
  };
  alvo.querySelectorAll('tr[data-cod]').forEach((tr) => {
    tr.querySelector('.in-data').addEventListener('change', (e) => salvar(tr, { entrada: e.target.value || '' }));
    tr.querySelector('.in-status').addEventListener('change', (e) => salvar(tr, { status: e.target.value }));
    tr.querySelector('[data-volta]')?.addEventListener('click', () => salvar(tr, { entrada: '' }));
    tr.querySelector('.in-forn').addEventListener('change', (e) => salvar(tr, { fornecedor: e.target.value }));
    tr.querySelector('.sel').addEventListener('change', (e) => { if (e.target.checked) selEscopo.add(tr.dataset.cod); else selEscopo.delete(tr.dataset.cod); atualizarLote(); });
  });
  // Seleção em lote (Pietro, 19/12: "checkbox e mudar tudo de uma vez").
  const atualizarLote = () => {
    document.getElementById('lote').style.display = selEscopo.size ? '' : 'none';
    document.getElementById('nSel').textContent = `${selEscopo.size} selecionado(s)`;
  };
  const marcar = (trs, on) => trs.forEach((tr) => { tr.querySelector('.sel').checked = on; if (on) selEscopo.add(tr.dataset.cod); else selEscopo.delete(tr.dataset.cod); });
  document.getElementById('selTodos').addEventListener('change', (e) => { marcar([...alvo.querySelectorAll('tr[data-cod]')], e.target.checked); alvo.querySelectorAll('.sel-disc').forEach((c) => { c.checked = e.target.checked; }); atualizarLote(); });
  alvo.querySelectorAll('.sel-disc').forEach((c) => c.addEventListener('change', () => { marcar([...alvo.querySelectorAll(`tr[data-cod][data-disc="${c.dataset.disc}"]`)], c.checked); atualizarLote(); }));
  document.getElementById('loteLimpar').onclick = () => { selEscopo.clear(); modEscopo(alvo, store.obter(obra.id), base); };
  document.getElementById('loteAplicar').onclick = () => {
    const quem = document.getElementById('quemEscopo').value.trim();
    const msg = document.getElementById('msgEscopo');
    const status = document.getElementById('loteStatus').value;
    const fornecedor = document.getElementById('loteForn').value.trim();
    if (!quem) { msg.innerHTML = '<span class="neg">Preencha quem está atualizando.</span>'; return; }
    if (!status && !fornecedor) { msg.innerHTML = '<span class="neg">Escolha o status ou o fornecedor.</span>'; return; }
    try {
      store.definirUsuario(quem);
      const campos = { ...(status ? { status } : {}), ...(fornecedor ? { fornecedor } : {}) };
      if (gravar(definirEscopoEmLote(store.obter(obra.id), [...selEscopo], campos, quem))) { selEscopo.clear(); modEscopo(alvo, store.obter(obra.id), base); }
    } catch (e) { msg.innerHTML = `<span class="neg">${esc(e.message)}</span>`; }
  };
}
const selEscopo = new Set();

// ----- Cadastro da obra (ata 14/12) -----
function modCadastro(alvo, obra) {
  const c = obra.cadastro;
  const clientes = store.clientes();
  let pavs = c.pavimentos.map((p) => ({ ...p }));
  alvo.innerHTML = `
    <div class="card form-cad">
      <div class="grade-campos">
        <div class="campo"><label for="cNome">Nome da obra</label><input type="text" id="cNome" value="${esc(obra.nome)}"></div>
        <div class="campo"><label for="cCliente">Cliente</label><select id="cCliente"><option value="">—</option>${clientes.map((x) => `<option value="${esc(x.id)}" ${x.id === c.clienteId ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select>
          <a class="peq" href="#/clientes">cadastrar cliente →</a></div>
        <div class="campo"><label for="cTipo">Tipo</label><select id="cTipo"><option value="">—</option>${Object.entries(TIPOS_OBRA).map(([k, r]) => `<option value="${k}" ${c.tipo === k ? 'selected' : ''}>${r}</option>`).join('')}</select>
          <input type="text" id="cTipoOutro" value="${esc(c.tipoOutro)}" placeholder="Qual?" style="margin-top:6px;${c.tipo === 'outro' ? '' : 'display:none'}"></div>
        <div class="campo"><label for="cMeta">Redução da meta (premissa)</label><div style="display:flex;gap:6px;align-items:center"><input type="text" id="cMeta" value="${esc(String(Math.round(obra.metaPct * 1000) / 10).replace('.', ','))}" inputmode="decimal" style="width:80px"> <span>% abaixo do custo</span></div>
          <span class="mudo peq">Meta = custo − redução. Mudar aqui recalcula metas, faixas e disponível.</span></div>
        <div class="campo"><label for="cInicio">Início da obra</label><input type="date" id="cInicio" value="${esc(c.dataInicio || '')}"><span class="mudo peq">dá as datas do cronograma e do escopo</span></div>
        <div class="campo"><label>Local</label>
          <div class="seg" id="cLocalTipo">${[['shopping', 'Shopping'], ['endereco', 'Endereço']].map(([k, r]) => `<button type="button" data-v="${k}" class="${c.localTipo === k ? 'on' : ''}">${r}</button>`).join('')}</div>
          <input type="text" id="cLocal" value="${esc(c.local || '')}" placeholder="${c.localTipo === 'shopping' ? 'Nome do shopping e loja/piso' : 'Rua, número, bairro'}" style="margin-top:6px">
          ${obra.endereco ? `<span class="mudo peq">Na planilha: ${esc(obra.endereco)}</span>` : ''}</div>
        <div class="campo"><label for="cCidade">Cidade / UF</label><div style="display:flex;gap:6px"><input type="text" id="cCidade" value="${esc(c.cidade)}" placeholder="Cidade"><input type="text" id="cUF" value="${esc(c.uf)}" maxlength="2" placeholder="UF" style="width:60px"></div></div>
      </div>
      <h3>Pavimentos</h3>
      <div id="pavs"></div>
      <button class="btn-txt" id="maisPav">+ pavimento</button>
      <div id="erroCad"></div>
      <div class="linha-acoes"><span class="mudo peq" id="okCad"></span><button class="btn btn-pri" id="salvaCad">Salvar cadastro</button></div>
    </div>`;
  let localTipo = c.localTipo;
  const elP = document.getElementById('pavs');
  const desenharPavs = () => {
    elP.innerHTML = pavs.length ? pavs.map((p, i) => `<div class="dest-lin"><input type="text" data-i="${i}" data-k="nome" value="${esc(p.nome)}" placeholder="Nome (ex.: Térreo, Mezanino)">
      <input type="text" data-i="${i}" data-k="area" value="${esc(p.area || '')}" placeholder="Área (m²)" inputmode="decimal"><button class="x" data-rm="${i}" title="Remover">×</button></div>`).join('')
      : '<p class="mudo peq">Nenhum pavimento informado.</p>';
    elP.querySelectorAll('input').forEach((inp) => inp.addEventListener('input', () => { pavs[Number(inp.dataset.i)][inp.dataset.k] = inp.value; }));
    elP.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { pavs.splice(Number(b.dataset.rm), 1); desenharPavs(); }));
    const total = pavs.reduce((a, p) => a + (Number(String(p.area).replace(',', '.')) || 0), 0);
    if (pavs.length) elP.insertAdjacentHTML('beforeend', `<p class="mudo peq">Área total: ${total.toLocaleString('pt-BR')} m²</p>`);
  };
  desenharPavs();
  document.getElementById('maisPav').onclick = () => { pavs.push({ nome: '', area: '' }); desenharPavs(); };
  document.getElementById('cTipo').onchange = (e) => { document.getElementById('cTipoOutro').style.display = e.target.value === 'outro' ? '' : 'none'; };
  ligarSeg(alvo, 'cLocalTipo', (v) => { localTipo = v; alvo.querySelectorAll('#cLocalTipo [data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === v)); });
  document.getElementById('salvaCad').onclick = () => {
    try {
      const metaTxt = document.getElementById('cMeta').value.trim().replace(',', '.');
      const metaPct = Number(metaTxt) / 100;
      if (!metaTxt || !Number.isFinite(metaPct)) throw new Error('Informe a redução da meta em %.');
      const nova = definirCadastro(store.obter(obra.id), {
        metaPct,
        nome: document.getElementById('cNome').value, clienteId: document.getElementById('cCliente').value || null,
        tipo: document.getElementById('cTipo').value, tipoOutro: document.getElementById('cTipoOutro').value,
        dataInicio: document.getElementById('cInicio').value || null, localTipo, local: document.getElementById('cLocal').value.trim(),
        cidade: document.getElementById('cCidade').value.trim(), uf: document.getElementById('cUF').value.trim(),
        pavimentos: pavs.filter((p) => String(p.nome).trim() || String(p.area).trim()).map((p) => ({ nome: p.nome, area: String(p.area).replace(',', '.') })),
      });
      if (gravar(nova)) { render(); document.getElementById('okCad') && (document.getElementById('okCad').textContent = '✓ Cadastro salvo'); }
    } catch (e) { document.getElementById('erroCad').innerHTML = `<div class="erros">${esc(e.message)}</div>`; }
  };
}

// ----- Módulos do roadmap -----
function modEmBreve(alvo, id) {
  const m = EM_BREVE[id];
  if (!m) { alvo.innerHTML = '<div class="vazio">Módulo não encontrado.</div>'; return; }
  alvo.innerHTML = `<div class="card embreve"><span class="fase grande">${esc(m.fase)}</span>
    <p><strong>${esc(m.texto)}</strong></p>
    <h3>O que vai ter aqui</h3><ul>${m.itens.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
    <p class="mudo peq"><strong>Depende de:</strong> ${esc(m.depende)}</p></div>`;
}

function abaMetas(alvo, obra, ps) {
  const busca = semAcento(estado.busca);
  const passaFiltro = (f) => {
    const p = ps.get(f.codigo);
    if (estado.filtro === 'desvio' && !['acima-meta', 'estouro'].includes(p.status)) return false;
    if (estado.filtro === 'estouro' && p.status !== 'estouro') return false;
    if (busca && !semAcento(`${f.codigo} ${f.descricao}`).includes(busca)) return false;
    return true;
  };
  const filtrando = estado.filtro !== 'todos' || !!busca;
  const disciplinas = obra.itens.filter((i) => i.nivel === 1);
  const fs = folhasDaMeta(obra);
  const contagem = { desvio: fs.filter((f) => ['acima-meta', 'estouro'].includes(ps.get(f.codigo).status)).length, estouro: fs.filter((f) => ps.get(f.codigo).status === 'estouro').length };

  const linhaValores = (p) => `<td class="num">${numero(p.meta)}</td><td class="num">${p.comprometido ? numero(p.comprometido) : '<span class="mudo">—</span>'}</td>
    <td class="num">${numero(p.realizado)}</td><td class="num ${p.saldo < 0 ? 'neg' : ''}">${numero(p.saldo)}</td><td class="num">${barra(p)}</td>`;

  let corpo = '';
  for (const d of disciplinas) {
    const membros = obra.itens.filter((i) => i.codigo === d.codigo || ehDescendente(i.codigo, d.codigo));
    const folhasD = membros.filter((i) => i.folha && !ehVerbaInterna(obra, i.codigo) && passaFiltro(i));
    if (filtrando && !folhasD.length) continue;
    const aberta = filtrando || estado.abertas.has(d.codigo);
    const p = ps.get(d.codigo);
    if (d.folha) { // disciplina sem subitens
      corpo += `<tr class="folha" data-nivel="1" data-item="${esc(d.codigo)}"><td class="cod">${esc(d.codigo)}</td><td class="desc"><strong>${esc(d.descricao)}</strong></td>${linhaValores(p)}<td>${pill(p.status)}</td></tr>`;
      continue;
    }
    corpo += `<tr class="disc ${aberta ? 'aberta' : ''}" data-nivel="1" data-disc="${esc(d.codigo)}"><td class="cod"><span class="seta">▸</span>${esc(d.codigo)}</td><td class="desc">${esc(d.descricao)}</td>${linhaValores(p)}<td>${pill(p.status)}</td></tr>`;
    if (!aberta) continue;
    for (const i of membros) {
      if (i.codigo === d.codigo) continue;
      if (i.folha && (ehVerbaInterna(obra, i.codigo) || !passaFiltro(i))) continue;
      if (!i.folha && filtrando && !folhasD.some((f) => ehDescendente(f.codigo, i.codigo))) continue;
      const pi = ps.get(i.codigo);
      const recuo = `style="padding-left:${(i.nivel - 1) * 18 + 10}px"`;
      corpo += i.folha
        ? `<tr class="folha" data-nivel="${i.nivel}" data-item="${esc(i.codigo)}"><td class="cod">${esc(i.codigo)}</td><td class="desc" ${recuo}>${esc(i.descricao)}</td>${linhaValores(pi)}<td>${pill(pi.status)}</td></tr>`
        : `<tr class="grupo" data-nivel="${i.nivel}"><td class="cod">${esc(i.codigo)}</td><td class="desc" ${recuo}>${esc(i.descricao)}</td>${linhaValores(pi)}<td></td></tr>`;
    }
  }

  alvo.innerHTML = `
    <div class="barra-ferr">
      <input type="search" id="busca" placeholder="Buscar código ou descrição" value="${esc(estado.busca)}" style="width:260px">
      ${seg('filtro', estado.filtro, [['todos', 'Todos'], ['desvio', `Meta estourada (${contagem.desvio})`], ['estouro', `Prejuízo (${contagem.estouro})`]])}
      <button class="btn-txt" id="abrirTudo">abrir tudo</button><button class="btn-txt" id="fecharTudo">fechar tudo</button>
      <button class="btn" id="btRecado" style="margin-left:auto">📲 Saldo para a obra</button>
    </div>
    ${LEGENDA_FAIXAS(REGRAS.pertoDoLimite, REGRAS.toleranciaMeta)}
    <div class="tabela-wrap"><table data-tabela="metas">
      <thead><tr><th>Cód.</th><th>Descrição</th><th class="num">Meta (R$)</th><th class="num">Comprometido</th><th class="num">Realizado</th><th class="num">Disponível</th><th class="num">Consumo da meta</th><th>Situação</th></tr></thead>
      <tbody>${corpo || '<tr><td colspan="8" class="vazio">Nenhum item com esse filtro.</td></tr>'}</tbody>
    </table></div>
    ${blocoVerbasInternas(obra, ps)}`;

  const rerender = () => abaMetas(alvo, obra, ps);
  ligarBusca('busca', (v) => { estado.busca = v; rerender(); });
  ligarSeg(alvo, 'filtro', (v) => { estado.filtro = v; rerender(); });
  document.getElementById('btRecado').onclick = () => gavetaRecado(obra.id, ctxGaveta);
  document.getElementById('abrirTudo').onclick = () => { disciplinas.forEach((d) => estado.abertas.add(d.codigo)); rerender(); };
  document.getElementById('fecharTudo').onclick = () => { estado.abertas.clear(); rerender(); };
  alvo.querySelectorAll('tr.disc').forEach((tr) => tr.addEventListener('click', () => {
    const c = tr.dataset.disc;
    if (estado.abertas.has(c)) estado.abertas.delete(c); else estado.abertas.add(c);
    rerender();
  }));
  alvo.querySelectorAll('tr.folha[data-item]').forEach((tr) => tr.addEventListener('click', () => gavetaItem(obra.id, tr.dataset.item)));
  ligarVerbasInternas(alvo, obra.id);
}

// Notas sem documento aplicadas em itens só de mão de obra (pagamento a terceiros).
function moSemDoc(obra) {
  const r = { n: 0, valor: 0 };
  for (const l of obra.lancamentos) {
    if (l.statusDocumento !== 'sem-documento' && l.statusDocumento !== 'provisorio') continue;
    for (const a of l.aplicacoes) {
      const it = itemPorCodigo(obra, a.codigo);
      if (it && it.custoMO > 0 && it.custoMat === 0) { r.n += 1; r.valor += a.valor; }
    }
  }
  return r;
}

// Itens vendidos sem BDI (venda = custo) são candidatos a verba interna; quem decide é o Pietro.
function ligarVerbasInternas(raiz, obraId) {
  raiz.querySelectorAll('[data-interna]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); alternarInterna(obraId, b.dataset.interna); }));
}

function blocoVerbasInternas(obra, ps) {
  const internas = folhas(obra).filter((f) => ehVerbaInterna(obra, f.codigo));
  const cand = candidatosVerbaInterna(obra);
  if (!internas.length && !cand.length) return '';
  return `<div class="internas">
    ${internas.length ? `<h3>Verbas internas <span class="mudo peq">fora da meta de compras · orçadas sem redução de meta</span></h3>
    <div class="tabela-wrap"><table>
      <thead><tr><th>Cód.</th><th>Descrição</th><th class="num">Orçado (R$)</th><th class="num">Usado (R$)</th><th class="num">Saldo</th><th></th></tr></thead>
      <tbody>${internas.map((f) => { const p = ps.get(f.codigo); return `<tr class="folha" data-item="${esc(f.codigo)}"><td class="cod">${esc(f.codigo)}</td><td class="desc">${esc(f.descricao)}</td>
        <td class="num">${numero(p.custo)}</td><td class="num">${numero(p.consumido)}</td><td class="num ${p.custo - p.consumido < 0 ? 'neg' : ''}">${numero(p.custo - p.consumido)}</td>
        <td><button class="btn-txt peq" data-interna="${esc(f.codigo)}">voltar para a meta de compras</button></td></tr>`; }).join('')}</tbody>
    </table></div>` : ''}
    ${cand.map((f) => `<div class="sugere"><span><strong>${esc(f.codigo)} ${esc(f.descricao)}</strong> (${brl(f.custo)}) é vendido sem BDI. Hoje gera ${brl(ps.get(f.codigo).meta)} de meta de compras.</span>
      <button class="btn" data-interna="${esc(f.codigo)}">Tratar como verba interna</button></div>`).join('')}
  </div>`;
}

// ----- Apropriações (ata 14/12): compras lançadas + fila "para apropriar" na mesma tela -----
function modApropriacoes(alvo, obra) {
  const n = pendentes(obra).length;
  alvo.innerHTML = `
    <p class="mudo">Em qual obra e item cada gasto foi aplicado. Os registros fiscais ficam em <a href="#/obra/${encodeURIComponent(obra.id)}/documentos">Documentos das notas</a>; uma nota pode ser rateada entre itens sem duplicar o gasto.</p>
    <div class="barra-ferr">${seg('abaAprop', estado.abaAprop, [['fila', `Para apropriar (${n})`], ['todas', `Todas as compras (${obra.lancamentos.length})`]])}
      ${n ? '<button class="btn" id="rapida" style="margin-left:auto" title="Para fechar obras antigas: cada nota vai inteira para o item mais provável">⚡ Apropriação rápida</button>' : ''}
      <button class="btn btn-pri" id="novaCompra" style="${n ? '' : 'margin-left:auto'}">+ Nova compra</button></div>
    <div id="sub"></div>`;
  const sub = document.getElementById('sub');
  (estado.abaAprop === 'todas' ? abaLancamentos : abaApropriar)(sub, obra);
  ligarSeg(alvo, 'abaAprop', (v) => { estado.abaAprop = v; modApropriacoes(alvo, obra); });
  document.getElementById('novaCompra').onclick = () => gavetaNovaCompra(obra.id);
  document.getElementById('rapida')?.addEventListener('click', () => gavetaRapida(obra.id));
}

// Apropriação rápida (Pietro, 19/12): "apropriar no que encaixa melhor" para fechar obras antigas,
// sem ir nota por nota. Mostra a sugestão de cada nota; quem aprova é a pessoa, em lote.
function gavetaRapida(obraId) {
  const obra = store.obter(obraId);
  const prev = previaRapida(obra);
  const com = prev.filter((x) => x.sugestao);
  const rot = (c) => { const i = itemPorCodigo(obra, c); return i ? `${i.codigo} — ${i.descricao}` : c; };
  const g = abrirGaveta(`
    <header><div><div class="mudo peq">${esc(obra.nome)}</div><h2>⚡ Apropriação rápida</h2>
      <div class="mudo peq">Cada nota vai inteira para o item que mais encaixa. Bom para fechar obras antigas. Dá para corrigir depois abrindo a nota.</div></div><button class="fechar" aria-label="Fechar">×</button></header>
    <div class="corpo">
      <p class="peq"><strong>${com.length}</strong> de ${prev.length} notas têm sugestão (${brl(com.reduce((a, x) => a + x.l.valor, 0))}). ${prev.length - com.length ? `${prev.length - com.length} ficam para apropriar à mão.` : ''}</p>
      <label class="peq"><input type="checkbox" id="rTodas" checked> marcar todas</label>
      <div class="tabela-wrap"><table>
        <thead><tr><th></th><th>Fornecedor</th><th class="num">Valor</th><th>Vai para</th><th>Por quê</th></tr></thead>
        <tbody>${com.map((x) => `<tr><td><input type="checkbox" class="r-sel" data-l="${esc(x.l.id)}" data-c="${esc(x.sugestao.codigo)}" checked></td><td>${esc(x.l.fornecedor || '—')}<div class="mudo peq">${esc(x.l.documento || 'sem doc.')}</div></td>
          <td class="num nw">${brl(x.l.valor)}</td><td>${esc(rot(x.sugestao.codigo))}</td><td class="mudo peq">${esc(x.sugestao.motivo)}</td></tr>`).join('') || '<tr><td colspan="5" class="vazio">Nenhuma nota com sugestão.</td></tr>'}</tbody>
      </table></div>
      <div class="campo"><label for="quem">Quem está apropriando</label><input type="text" id="quem" value="${esc(store.usuario())}" placeholder="Seu nome"></div>
      <div id="erroAprop"></div>
    </div>
    <div class="pe linha-acoes"><button class="btn" id="cancelaAp">Cancelar</button><button class="btn btn-pri" id="gravaAp">Apropriar as marcadas</button></div>`);
  g.querySelector('#cancelaAp').onclick = fecharGaveta;
  g.querySelector('#rTodas').onchange = (e) => g.querySelectorAll('.r-sel').forEach((c) => { c.checked = e.target.checked; });
  g.querySelector('#gravaAp').onclick = () => {
    const quem = g.querySelector('#quem').value.trim();
    const escolhas = [...g.querySelectorAll('.r-sel:checked')].map((c) => ({ lancamentoId: c.dataset.l, codigo: c.dataset.c }));
    if (!quem) { g.querySelector('#erroAprop').innerHTML = '<div class="erros">Informe quem está apropriando.</div>'; return; }
    if (!escolhas.length) { g.querySelector('#erroAprop').innerHTML = '<div class="erros">Marque ao menos uma nota.</div>'; return; }
    try {
      const r = apropriarRapido(store.obter(obraId), escolhas, quem);
      store.definirUsuario(quem);
      if (gravar(r.obra)) { fecharGaveta(); render(); }
    } catch (e) { g.querySelector('#erroAprop').innerHTML = `<div class="erros">${esc(e.message)}</div>`; }
  };
}

function abaApropriar(alvo, obra) {
  const pend = pendentes(obra);
  const feitas = obra.lancamentos.filter((l) => l.apropriadoPor);
  const porMotivo = {};
  for (const l of pend) (porMotivo[l.motivoPendencia || (l.origem === 'app' ? 'app' : 'sem-codigo')] ??= []).push(l);
  alvo.innerHTML = `
    <p class="mudo peq">Compras que ainda não chegam a item nenhum do orçamento. Para cada uma, escolha o item (ou divida entre itens). O sistema sugere; quem decide é você.</p>
    ${pend.length ? Object.entries(porMotivo).map(([m, ls]) => `
      <div class="card" style="padding:0">
        <div style="padding:14px 14px 4px"><h2>${esc(m === 'app' ? 'Lançadas no app sem item' : MOTIVOS[m] || m)} <span class="mudo peq">· ${ls.length} · ${brl(ls.reduce((a, l) => a + l.valor, 0))}</span></h2></div>
        <div class="tabela-wrap sem-borda"><table data-tabela="fila-${esc(m)}">
          <thead><tr><th>Fornecedor</th><th>Documento</th><th>Data</th><th class="num">Valor (R$)</th><th></th></tr></thead>
          <tbody>${ls.map((l) => `<tr><td><strong>${esc(l.fornecedor || 'sem fornecedor')}</strong>
            <div class="mudo peq">${l.origem === 'app' ? `lançada por ${esc(l.registradoPor || '—')}` : `planilha, linha ${l.linhaPlanilha ?? '—'}`}${l.codigoOriginal ? ` · código na planilha: <strong>${esc(l.codigoOriginal)}</strong>` : ''}${l.observacao ? ` · ${esc(l.observacao)}` : ''}</div></td>
            <td>${esc(l.documento) || '<span class="mudo">sem nº</span>'}</td>
            <td class="nw" data-v="${esc(dataDaCompra(l) || '')}">${dataCurta(dataDaCompra(l)) || '<span class="mudo">sem data</span>'}</td>
            <td class="num"><strong>${numero(l.valor)}</strong></td>
            <td class="num"><button class="btn btn-nav" data-lanc="${esc(l.id)}">Apropriar</button></td></tr>`).join('')}</tbody></table></div>
      </div>`).join('') : '<div class="card vazio">✓ Tudo apropriado. Todas as notas desta obra chegam a um item do orçamento.</div>'}
    ${feitas.length ? `<p class="mudo peq">${feitas.length} lançamento(s) já apropriados aqui. Aparecem no extrato de cada item com o nome de quem apropriou.</p>` : ''}`;
  alvo.querySelectorAll('[data-lanc]').forEach((b) => b.addEventListener('click', () => gavetaApropriar(obra.id, b.dataset.lanc)));
}

function abaLancamentos(alvo, obra) {
  const busca = semAcento(estado.buscaLanc);
  const ordem = [...obra.lancamentos.filter((l) => l.origem === 'app').reverse(), ...obra.lancamentos.filter((l) => l.origem !== 'app')]; // lançadas no app primeiro
  const ls = ordem.filter((l) => estado.filtroDoc === 'todos' || l.statusDocumento === estado.filtroDoc).filter((l) => !busca || semAcento(`${l.fornecedor} ${l.documento} ${l.codigoOriginal} ${l.aplicacoes.map((a) => a.codigo).join(' ')} ${l.observacao}`).includes(busca));
  alvo.innerHTML = `
    <div class="barra-ferr"><input type="search" id="buscaL" placeholder="Fornecedor, documento ou código" value="${esc(estado.buscaLanc)}" style="width:300px">
      ${seg('filtroDoc', estado.filtroDoc, [['todos', 'Todos'], ...Object.entries(ROTULO_DOC)])}
      <span class="mudo peq">${ls.length} de ${obra.lancamentos.length}</span></div>
    <div class="tabela-wrap"><table data-tabela="compras">
      <thead><tr><th>Data</th><th>Fornecedor</th><th>Documento</th><th>Situação</th><th class="num">Valor (R$)</th><th>Aplicação</th><th>Apropriado por</th></tr></thead>
      <tbody>${ls.map((l) => `<tr class="folha" data-lanc="${esc(l.id)}">
        <td class="nw" data-v="${esc(dataDaCompra(l) || '')}">${dataCurta(dataDaCompra(l)) || '<span class="mudo">sem data</span>'}<div class="mudo peq">${l.origem === 'app' ? esc(l.registradoPor || 'app') : `planilha, linha ${l.linhaPlanilha ?? '—'}`}</div></td><td>${esc(l.fornecedor)}</td><td>${esc(l.documento) || '<span class="mudo">—</span>'}</td>
        <td>${pill(l.statusDocumento, l.nota ? '✓ NF conciliada' : ROTULO_DOC[l.statusDocumento])}</td>
        <td class="num">${numero(l.valor)}</td>
        <td>${l.aplicacoes.length ? l.aplicacoes.map((a) => `${esc(a.codigo)}${l.aplicacoes.length > 1 ? ` <span class="mudo">(${numero(a.valor)})</span>` : ''}`).join(', ') : pill('acima-meta', 'para apropriar')}</td>
        <td class="mudo">${l.apropriadoPor ? `${esc(l.apropriadoPor)} · ${dataBR(l.apropriadoEm)}${l.apropriacaoRapida ? ' · ⚡ rápida' : ''}` : (l.aplicacoes.length ? 'planilha' : '')}</td></tr>`).join('') || '<tr><td colspan="7" class="vazio">Nenhuma compra com esse filtro.</td></tr>'}</tbody>
    </table></div>
    ${obra.excluidas?.length ? `<details class="peq" id="verExcluidas" style="margin-top:12px"><summary>Compras excluídas (${obra.excluidas.length})</summary><ul>${[...obra.excluidas].reverse().map((x) => `<li>${esc(x.compra.fornecedor || 'sem fornecedor')} · ${brl(x.compra.valor)}${x.compra.documento ? ` · ${esc(x.compra.documento)}` : ''}: ${esc(x.motivo)} <span class="mudo">(${esc(x.por)}, ${dataBR(x.em)})</span></li>`).join('')}</ul></details>` : ''}`;
  ligarBusca('buscaL', (v) => { estado.buscaLanc = v; abaLancamentos(alvo, obra); });
  alvo.querySelectorAll('tr[data-lanc]').forEach((tr) => tr.addEventListener('click', () => gavetaApropriar(obra.id, tr.dataset.lanc)));
  ligarSeg(alvo, 'filtroDoc', (v) => { estado.filtroDoc = v; abaLancamentos(alvo, obra); });
}

const origemLanc = (l) => (l.origem === 'app' ? `app · ${dataCurta(l.data)}${l.registradoPor ? ` · ${esc(l.registradoPor)}` : ''}` : `NOTAS linha ${l.linhaPlanilha ?? '—'}`);

// ---------- gavetas ----------
const ctxGaveta = { abrirGaveta: (h) => abrirGaveta(h), fecharGaveta: () => fecharGaveta(), gravar: (o) => gravar(o), render: () => render(), ir: (h) => ir(h) };

function abrirGaveta(html) {
  fecharGaveta();
  const veu = document.createElement('div'); veu.className = 'veu'; veu.id = 'veu';
  const g = document.createElement('aside'); g.className = 'gaveta'; g.id = 'gaveta'; g.setAttribute('role', 'dialog');
  g.innerHTML = html;
  document.body.append(veu, g);
  veu.onclick = fecharGaveta;
  g.querySelector('.fechar')?.addEventListener('click', fecharGaveta);
  document.addEventListener('keydown', escFecha);
  return g;
}
function escFecha(e) { if (e.key === 'Escape') fecharGaveta(); }
function fecharGaveta() {
  document.getElementById('veu')?.remove();
  document.getElementById('gaveta')?.remove();
  document.removeEventListener('keydown', escFecha);
}

function gavetaItem(obraId, codigo) {
  const obra = store.obter(obraId);
  const item = obra && itemPorCodigo(obra, codigo);
  if (!item) return;
  const p = posicoes(obra).get(codigo);
  const ext = extrato(obra, codigo);
  const g = abrirGaveta(`
    <header><div><div class="mudo peq">${esc(item.codigo)} · ${esc(item.unidade || '')}${item.quantidade != null ? ` · ${item.quantidade.toLocaleString('pt-BR')} ${esc(item.unidade || '')}` : ''}</div>
      <h2>${esc(item.descricao)}</h2><div style="margin-top:6px">${pill(p.status)}</div></div><button class="fechar" aria-label="Fechar">×</button></header>
    <div class="corpo">
      <div class="pos">
        <div><div class="r">Meta</div><div class="v">${brl(p.meta)}</div></div>
        <div><div class="r">Comprometido</div><div class="v">${brl(p.comprometido)}</div></div>
        <div><div class="r">Realizado</div><div class="v">${brl(p.realizado)}</div></div>
        <div><div class="r">Disponível</div><div class="v ${p.saldo < 0 ? 'neg' : ''}">${brl(p.saldo)}</div></div>
      </div>
      <dl class="dl">
        <dt>Custo cheio${vePrecoDeVenda(store.equipe()) ? ' (sem BDI)' : ''}</dt><dd>${brl(item.custo)} <span class="mudo">· M.O. ${brl(item.custoMO)} · material ${brl(item.custoMat)}</span></dd>
        <dt>Meta</dt><dd>custo −${pct(obra.metaPct)} = ${brl(p.meta)}</dd>
        ${vePrecoDeVenda(store.equipe()) ? `<dt>Preço de venda (com BDI)</dt><dd>${brl(item.venda)}</dd>` : ''}
        <dt>Sobra até o custo cheio</dt><dd class="${p.saldoCusto < 0 ? 'neg' : ''}">${brl(p.saldoCusto)}</dd>
        <dt>Linha no Excel</dt><dd>ORÇAMENTO, linha ${item.linha}</dd>
      </dl>
      <div class="linha-doc">${p.interna
        ? '<span><strong>Verba interna:</strong> fora da meta de compras, orçada sem redução.</span>'
        : '<span>Conta na meta de compras.</span>'}
        ${vePrecoDeVenda(store.equipe()) ? `<button class="btn-txt" id="togInterna">${p.interna ? 'voltar para a meta de compras' : 'tratar como verba interna'}</button>` : ''}</div>
      <div class="simula">
        <h3>Simular um pedido neste item <span class="provisorio">alerta acima da meta · trava acima do custo · regra a confirmar</span></h3>
        <div style="display:flex;gap:8px;align-items:center"><span>R$</span><input type="text" id="simValor" placeholder="0,00" inputmode="decimal" style="width:140px"><span class="mudo peq">não grava nada</span></div>
        <div class="res" id="simRes"></div>
      </div>
      <h3>Extrato (${ext.length})</h3>
      ${ext.length ? `<div class="tabela-wrap"><table><thead><tr><th>Fornecedor</th><th>Doc.</th><th class="num">Valor (R$)</th><th></th></tr></thead><tbody>
        ${ext.map((e) => `<tr><td>${esc(e.lancamento.fornecedor)}<div class="mudo peq">${origemLanc(e.lancamento)}${e.rateado ? ' · rateado' : ''}${e.lancamento.apropriadoPor ? ` · apropriado por ${esc(e.lancamento.apropriadoPor)}` : ''}</div></td>
          <td>${esc(e.lancamento.documento) || '<span class="mudo">—</span>'}<div>${pill(e.lancamento.statusDocumento, ROTULO_DOC[e.lancamento.statusDocumento])}</div></td><td class="num">${numero(e.valor)}</td>
          <td><button class="btn-txt peq" data-corrigir="${esc(e.lancamento.id)}">corrigir</button></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="mudo">Nenhum lançamento neste item ainda.</p>'}
    </div>`);

  const sv = g.querySelector('#simValor');
  sv.addEventListener('input', () => {
    const v = lerValorDigitado(sv.value);
    const res = g.querySelector('#simRes');
    if (!Number.isFinite(v) || v <= 0) { res.innerHTML = ''; return; }
    const cv = avaliarPedidoCV(p, v, nomesDosAvisos(obra));
    const ca = avaliarCompraCA(p, v, nomesDosAvisos(obra));
    const txtCV = {
      ok: `Cabe na meta (${ROTULO_STATUS[cv.faixa].toLowerCase()}). Segue para a fila normal de aprovação.`,
      alerta: `Passa da meta (${ROTULO_STATUS[cv.faixa].toLowerCase()}), sem passar do custo (${brl(cv.limiteTrava)}). Segue, e ${lista(cv.avisar)} ${cv.avisar.length > 1 ? 'são avisados' : 'é avisado'}.`,
      autorizacao: `Passa do custo cheio (${brl(cv.limiteTrava)}): prejuízo. Trava: só libera com autorização de ${cv.precisaAutorizacaoDe.join(' ou ')}.`,
    }[cv.nivel];
    res.innerHTML = `
      <div style="margin-bottom:6px"><strong>Pedido via Suprimentos (CV):</strong> ${pill(cv.nivel, { ok: 'Ok', alerta: 'Alerta', autorizacao: 'Precisa de autorização' }[cv.nivel])}</div>
      <div class="peq">${txtCV} Disponível: <span class="nw">${brl(cv.saldoAntes)}</span> → <strong class="nw ${cv.saldoDepois < 0 ? 'neg' : ''}">${brl(cv.saldoDepois)}</strong></div>
      <div class="peq mudo" style="margin-top:6px"><strong>Se for compra já feita (CA):</strong> entra sem travar${ca.avisar.length ? `, marcada como "${ROTULO_STATUS[ca.desvio].toLowerCase()}", e ${lista(ca.avisar)} ${ca.avisar.length > 1 ? 'são avisados' : 'é avisado'}.` : '.'}</div>`;
  });
  g.querySelectorAll('[data-corrigir]').forEach((b) => b.addEventListener('click', () => gavetaApropriar(obraId, b.dataset.corrigir)));
  if (g.querySelector('#togInterna')) g.querySelector('#togInterna').onclick = () => { alternarInterna(obraId, codigo); gavetaItem(obraId, codigo); };
}

function gavetaAvisos(obraId) {
  const obra = store.obter(obraId);
  const pessoas = obra.avisos.destinatarios.map((d) => ({ ...d }));
  const g = abrirGaveta(`
    <header><div><div class="mudo peq">${esc(obra.nome)}</div><h2>Quem recebe os avisos</h2>
      <div class="mudo peq">Quando um item passa da meta (pedido CV ou compra CA já feita).</div></div><button class="fechar" aria-label="Fechar">×</button></header>
    <div class="corpo">
      <p class="mudo peq">Começa com Marcelo e Mariana (os mais importantes no processo, segundo o Pietro), Pietro e Anderson. Preencha os e-mails da empresa${store.identidade() ? '' : '; eles ficam só neste navegador'}. Dá para incluir mais pessoas. <strong>Nesta fase os avisos ainda não são enviados</strong>: o envio por e-mail e WhatsApp entra com o servidor, na fase 2. A lista já fica pronta.</p>
      <div id="dests"></div>
      <button class="btn-txt" id="maisDest">+ incluir pessoa</button>
      <div id="erroDest"></div>
    </div>
    <div class="pe linha-acoes"><button class="btn" id="cancDest">Cancelar</button><button class="btn btn-pri" id="salvaDest">Salvar</button></div>`);
  const el = g.querySelector('#dests');
  const desenhar = () => {
    el.innerHTML = pessoas.map((d, i) => `<div class="dest-lin">
      <input type="text" data-i="${i}" data-k="nome" value="${esc(d.nome)}" placeholder="Nome">
      <input type="text" data-i="${i}" data-k="email" value="${esc(d.email)}" placeholder="email@empresa.com.br" inputmode="email">
      <button class="x" data-rm="${i}" title="Remover">×</button></div>`).join('');
    el.querySelectorAll('input').forEach((inp) => inp.addEventListener('input', () => { pessoas[Number(inp.dataset.i)][inp.dataset.k] = inp.value; }));
    el.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { pessoas.splice(Number(b.dataset.rm), 1); desenhar(); }));
  };
  desenhar();
  g.querySelector('#maisDest').onclick = () => { pessoas.push({ nome: '', email: '' }); desenhar(); el.querySelector(`[data-i="${pessoas.length - 1}"]`)?.focus(); };
  g.querySelector('#cancDest').onclick = fecharGaveta;
  g.querySelector('#salvaDest').onclick = () => {
    try {
      store.salvar(definirDestinatarios(store.obter(obraId), pessoas)); // erro de validação ou de gravação aparece abaixo
      render();
    } catch (e) {
      g.querySelector('#erroDest').innerHTML = `<div class="erros">${esc(e.message)}</div>`;
    }
  };
}

function gavetaApropriar(obraId, lancId) {
  const obra = store.obter(obraId);
  const l = obra?.lancamentos.find((x) => x.id === lancId);
  if (!l) return;
  const ps = posicoes(obra);
  const fs = folhas(obra);
  const rotulo = (f) => `${f.codigo} — ${f.descricao}`;
  const linhas = l.aplicacoes.length ? l.aplicacoes.map((a) => ({ codigo: a.codigo, valorTxt: numero(a.valor) })) : [{ codigo: '', valorTxt: numero(l.valor) }];

  const historico = sugerirPorHistorico(l.fornecedor, obra.lancamentos.filter((x) => x.id !== l.id))
    .filter((h) => itemPorCodigo(obra, h.codigo)?.folha);
  const sugestoes = [
    ...l.sugestoes || [],
    ...sugerirAplicacoes(l.fornecedor, obra.itens, 5).map((s) => s.item.codigo),
  ].filter((c, i, arr) => arr.indexOf(c) === i && itemPorCodigo(obra, c)?.folha && !historico.some((h) => h.codigo === c));

  const g = abrirGaveta(`
    <header><div><div class="mudo peq">${l.aplicacoes.length ? 'Corrigir apropriação' : 'Apropriar nota'}</div><h2>${esc(l.fornecedor || 'sem fornecedor')}</h2>
      <div class="mudo">${brl(l.valor)}${l.documento ? ` · doc. ${esc(l.documento)}` : ' · sem nº de documento'}</div></div><button class="fechar" aria-label="Fechar">×</button></header>
    <div class="corpo">
      <dl class="dl">
        <dt>Origem</dt><dd>${l.origem === 'app' ? `lançada no app em ${dataCurta(l.data)} por ${esc(l.registradoPor || '—')}${l.formaPagamento ? ` · ${esc(FORMAS_PAGAMENTO[l.formaPagamento])}` : ''}` : `aba NOTAS, linha ${l.linhaPlanilha ?? '—'}`}</dd>
        ${l.origem === 'app' ? '' : `<dt>Código na planilha</dt><dd>${l.codigoOriginal ? esc(l.codigoOriginal) : '<span class="mudo">vazio</span>'}${l.motivoPendencia ? ` <span class="mudo">· ${esc(MOTIVOS[l.motivoPendencia] || '')}</span>` : ''}</dd>`}
        ${l.observacao ? `<dt>Observação</dt><dd>${esc(l.observacao)}</dd>` : ''}
        ${l.documentoAlteradoPor ? `<dt>Documento conferido por</dt><dd>${esc(l.documentoAlteradoPor)} · ${dataBR(l.documentoAlteradoEm)}</dd>` : ''}
        ${l.apropriadoPor ? `<dt>Apropriado por</dt><dd>${esc(l.apropriadoPor)} · ${dataBR(l.apropriadoEm)}</dd>` : ''}
      </dl>
      <div class="linha-doc"><strong>Documento:</strong>
        <select id="selDoc">${Object.entries(ROTULO_DOC).map(([k, r]) => `<option value="${k}" ${l.statusDocumento === k ? 'selected' : ''}>${r} (${DICA_DOC[k]})</option>`).join('')}</select>
        <input type="text" id="numNF" value="${esc(l.documento || '')}" placeholder="Nº da NF" style="width:120px;${l.statusDocumento === 'nf' ? '' : 'display:none'}" aria-label="Número da NF">
        <button class="btn" id="salvaDoc">Salvar situação</button>
        ${l.statusDocumento === 'nf' ? '<button class="btn-txt peq" id="abreFin">abrir no financeiro →</button>' : ''}<span class="mudo peq" id="msgDoc">quem confere: ${esc(REGRAS.conferenteDocumentos)}</span></div>
      ${historico.length ? `<h3>Este fornecedor já foi lançado em</h3><div class="chips">${historico.map((h) => `<button class="chip" data-sug="${esc(h.codigo)}">${esc(rotulo(itemPorCodigo(obra, h.codigo)))} <span class="mudo">· ${h.n}×</span></button>`).join('')}</div>` : ''}
      ${sugestoes.length ? `<h3>${historico.length ? 'Outras sugestões' : 'Sugestões'}</h3><div class="chips">${sugestoes.slice(0, 10).map((c) => `<button class="chip" data-sug="${esc(c)}">${esc(rotulo(itemPorCodigo(obra, c)))}</button>`).join('')}</div>` : ''}
      <h3>Em qual item entra?</h3>
      <datalist id="dlItens">${fs.map((f) => `<option value="${esc(rotulo(f))}"></option>`).join('')}</datalist>
      <div id="linhas"></div>
      <button class="btn-txt" id="maisUma">+ dividir com outro item</button>
      <div id="fecha"></div>
      <div class="campo"><label for="quem">Quem está apropriando</label><input type="text" id="quem" value="${esc(store.usuario())}" placeholder="Seu nome"></div>
      <div id="erroAprop"></div>
      ${l.origem === 'app' ? `<details class="peq" id="excl"><summary>Lançou errado ou repetido?</summary><p class="mudo">A compra sai das contas da obra. Fica guardado quem excluiu, quando e por quê.</p>
        <div class="linha-doc"><input type="text" id="exclMotivo" maxlength="200" placeholder="Motivo: valor errado, lançada duas vezes…"><button class="btn" id="exclCompra">Excluir compra</button></div><span id="exclErro"></span></details>` : ''}
    </div>
    <div class="pe linha-acoes"><button class="btn" id="cancelaAp">Cancelar</button><button class="btn btn-pri" id="gravaAp">Gravar apropriação</button></div>`);

  const rateio = ligarRateio(g, obra, ps, () => l.valor, linhas, l.aplicacoes);
  const ler = rateio.ler;
  g.querySelector('#cancelaAp').onclick = fecharGaveta;
  g.querySelector('#selDoc').onchange = (e) => { g.querySelector('#numNF').style.display = e.target.value === 'nf' ? '' : 'none'; };
  g.querySelector('#abreFin')?.addEventListener('click', () => gavetaFinanceiro(obraId, l.id, ctxGaveta));
  g.querySelector('#exclCompra')?.addEventListener('click', () => {
    const quem = g.querySelector('#quem').value.trim();
    try {
      const nova = excluirCompra(store.obter(obraId), l.id, g.querySelector('#exclMotivo').value, quem);
      if (!confirm(`Excluir a compra de ${l.fornecedor || 'fornecedor não informado'}, ${brl(l.valor)}?`)) return;
      store.definirUsuario(quem);
      if (gravar(nova)) { fecharGaveta(); render(); }
    } catch (e) { g.querySelector('#exclErro').innerHTML = `<span class="neg">${esc(e.message)}</span>`; }
  });
  g.querySelector('#salvaDoc').onclick = () => {
    const quem = lerQuem(g.querySelector('#quem'), g.querySelector('#msgDoc'), 'Preencha "Quem está apropriando" abaixo.');
    let nova;
    try { nova = definirStatusDocumento(store.obter(obraId), l.id, g.querySelector('#selDoc').value, quem, g.querySelector('#numNF').value); } catch (e) { g.querySelector('#msgDoc').innerHTML = `<span class="neg">${esc(e.message)}</span>`; return; }
    if (!gravar(nova)) return;
    render();
    gavetaApropriar(obraId, l.id);
  };
  g.querySelector('#gravaAp').onclick = () => {
    const apl = ler();
    const quem = g.querySelector('#quem').value.trim();
    const erros = apl.some((x) => !Number.isFinite(x.valor)) ? ['Algum valor está inválido.'] : problemasDoRateio(obra, l.valor, apl);
    if (!quem) erros.push('Informe quem está apropriando.');
    if (erros.length) { g.querySelector('#erroAprop').innerHTML = `<div class="erros">${erros.map(esc).join('<br>')}</div>`; return; }
    store.definirUsuario(quem);
    if (gravar(apropriar(obra, l.id, apl, quem))) render(); // a obra lida ao abrir: se alguém mexeu nesta nota, o store avisa
  };
  rateio.desenhar();
}

// Linhas "item + valor" com conferência do total e impacto no disponível de cada item.
// Usada para apropriar uma nota e para lançar uma compra nova. totalDe() devolve o valor do documento.
function ligarRateio(g, obra, ps, totalDe, linhas, jaAplicado = []) {
  const elLinhas = g.querySelector('#linhas');
  const codigoDeRotulo = (s) => String(s || '').split(' — ')[0].trim();
  const rotulo = (f) => `${f.codigo} — ${f.descricao}`;
  const ler = () => linhas.map((x) => ({ codigo: x.codigo, valor: lerValorDigitado(x.valorTxt) }));
  const somaLida = () => ler().reduce((a, x) => a + (Number.isFinite(x.valor) ? x.valor : 0), 0);
  const atualizar = () => {
    const apl = ler();
    const total = totalDe();
    const falta = total - somaLida();
    g.querySelector('#fecha').innerHTML = !Number.isFinite(total) || total <= 0 ? ''
      : falta === 0 ? `<div class="fecha ok">✓ Fecha com o documento: ${brl(total)}</div>`
      : `<div class="fecha nok">${falta > 0 ? `Faltam ${brl(falta)}` : `Passou ${brl(-falta)}`} para fechar com o documento (${brl(total)}).</div>`;
    apl.forEach((x, i) => {
      const el = g.querySelector(`#imp${i}`);
      const p = ps.get(x.codigo);
      const it = itemPorCodigo(obra, x.codigo);
      if (!el) return;
      if (!x.codigo) { el.textContent = ''; return; }
      if (!it) { el.innerHTML = '<span class="neg">Código não existe nesta obra.</span>'; return; }
      if (!it.folha) { el.innerHTML = '<span class="neg">É um grupo: escolha um item dentro dele.</span>'; return; }
      const jaAqui = jaAplicado.filter((a) => a.codigo === x.codigo).reduce((a, b) => a + b.valor, 0);
      const depois = p.saldo + jaAqui - (Number.isFinite(x.valor) ? x.valor : 0);
      el.innerHTML = `Disponível em ${esc(x.codigo)}: <span class="nw">${brl(p.saldo)}</span> → <strong class="nw ${depois < 0 ? 'neg' : ''}">${brl(depois)}</strong>`;
    });
  };
  const desenhar = () => {
    elLinhas.innerHTML = linhas.map((x, i) => {
      const it = itemPorCodigo(obra, x.codigo);
      return `<div class="rateio-lin">
        <input type="text" list="dlItens" data-i="${i}" data-k="codigo" value="${esc(it ? rotulo(it) : x.codigo)}" placeholder="Código ou nome do serviço">
        <input type="text" class="num" data-i="${i}" data-k="valorTxt" value="${esc(x.valorTxt)}" inputmode="decimal">
        <button class="x" data-rm="${i}" title="Remover" ${linhas.length === 1 ? 'disabled' : ''}>×</button>
      </div><div class="impacto" id="imp${i}" style="margin:-4px 0 8px"></div>`;
    }).join('');
    elLinhas.querySelectorAll('input').forEach((inp) => inp.addEventListener('input', () => {
      const i = Number(inp.dataset.i);
      linhas[i][inp.dataset.k] = inp.dataset.k === 'codigo' ? codigoDeRotulo(inp.value) : inp.value;
      atualizar();
    }));
    elLinhas.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { linhas.splice(Number(b.dataset.rm), 1); desenhar(); }));
    atualizar();
  };
  g.querySelectorAll('[data-sug]').forEach((b) => b.addEventListener('click', () => {
    const vazia = linhas.find((x) => !x.codigo);
    if (vazia) vazia.codigo = b.dataset.sug;
    else linhas.push({ codigo: b.dataset.sug, valorTxt: numero(Math.max(0, (totalDe() || 0) - somaLida())) });
    desenhar();
  }));
  g.querySelector('#maisUma').onclick = () => { linhas.push({ codigo: '', valorTxt: numero(Math.max(0, (totalDe() || 0) - somaLida())) }); desenhar(); };
  return { ler, desenhar, atualizar };
}

// Compra cadastrada direto no app (ata 14/12): sem Excel nem WhatsApp, ligada à obra e ao item.
function gavetaNovaCompra(obraId) {
  const obra = store.obter(obraId);
  const ps = posicoes(obra);
  const fs = folhas(obra);
  const nomes = fornecedoresGerais(store.listar(), store.fornecedores()).map((f) => f.nome);
  const linhas = [{ codigo: '', valorTxt: '' }];
  const hoje = new Date().toISOString().slice(0, 10);
  const g = abrirGaveta(`
    <header><div><div class="mudo peq">${esc(obra.nome)}</div><h2>Nova compra</h2>
      <div class="mudo peq">Compra já feita (CA). Entra como realizado; pedido via Suprimentos (CV) chega nas próximas fases.</div></div><button class="fechar" aria-label="Fechar">×</button></header>
    <div class="corpo">
      <datalist id="dlForn">${nomes.map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist>
      <datalist id="dlItens">${fs.map((f) => `<option value="${esc(`${f.codigo} — ${f.descricao}`)}"></option>`).join('')}</datalist>
      <div class="grade-campos">
        <div class="campo"><label for="nFor">Fornecedor</label><input type="text" id="nFor" list="dlForn" placeholder="Nome do fornecedor"></div>
        <div class="campo"><label for="nValor">Valor (R$)</label><input type="text" id="nValor" inputmode="decimal" placeholder="0,00"></div>
        <div class="campo"><label for="nData">Data da compra</label><input type="date" id="nData" value="${hoje}"></div>
        <div class="campo"><label for="nForma">Pagamento</label><select id="nForma"><option value="">—</option>${Object.entries(FORMAS_PAGAMENTO).map(([k, r]) => `<option value="${k}">${r}</option>`).join('')}</select></div>
        <div class="campo"><label for="nDoc">Documento</label><input type="text" id="nDoc" placeholder="NF 1234, CF, FT, recibo… ou 0 se não tem nota"></div>
        <div class="campo"><label for="nSit">Situação do documento</label><select id="nSit">${Object.entries(ROTULO_DOC).map(([k, r]) => `<option value="${k}">${r}</option>`).join('')}</select></div>
      </div>
      <div class="campo"><label for="nObs">Observação</label><input type="text" id="nObs" placeholder="Opcional"></div>
      <h3>Em qual item entra? <span class="mudo peq">deixe vazio para apropriar depois</span></h3>
      <div id="linhas"></div>
      <button class="btn-txt" id="maisUma">+ dividir com outro item</button>
      <div id="fecha"></div>
      <div class="campo"><label for="quem">Quem está lançando</label><input type="text" id="quem" value="${esc(store.usuario())}" placeholder="Seu nome"></div>
      <div id="erroAprop"></div>
    </div>
    <div class="pe linha-acoes"><button class="btn" id="cancelaAp">Cancelar</button><button class="btn btn-pri" id="gravaAp">Lançar compra</button></div>`);
  const valor = () => lerValorDigitado(g.querySelector('#nValor').value);
  const rateio = ligarRateio(g, obra, ps, valor, linhas);
  const sit = g.querySelector('#nSit');
  sit.value = classificarDocumento('');
  g.querySelector('#nDoc').addEventListener('input', (e) => { sit.value = classificarDocumento(e.target.value); });
  g.querySelector('#nValor').addEventListener('input', () => {
    if (linhas.length === 1) { linhas[0].valorTxt = g.querySelector('#nValor').value; rateio.desenhar(); } else rateio.atualizar();
  });
  g.querySelector('#cancelaAp').onclick = fecharGaveta;
  g.querySelector('#gravaAp').onclick = () => {
    const v = valor();
    const apl = rateio.ler().filter((x) => x.codigo);
    const quem = g.querySelector('#quem').value.trim();
    const erros = [];
    if (!Number.isFinite(v) || v <= 0) erros.push('Informe o valor da compra.');
    else if (apl.some((x) => !Number.isFinite(x.valor))) erros.push('Algum valor do rateio está inválido.');
    else if (apl.length) erros.push(...problemasDoRateio(obra, v, apl));
    if (!quem) erros.push('Informe quem está lançando.');
    if (erros.length) { g.querySelector('#erroAprop').innerHTML = `<div class="erros">${erros.map(esc).join('<br>')}</div>`; return; }
    try {
      const nova = registrarCompra(store.obter(obraId), {
        fornecedor: g.querySelector('#nFor').value, valor: v, data: g.querySelector('#nData').value || undefined,
        formaPagamento: g.querySelector('#nForma').value, documento: g.querySelector('#nDoc').value, statusDocumento: sit.value,
        observacao: g.querySelector('#nObs').value, aplicacoes: apl,
      }, quem);
      store.definirUsuario(quem);
      if (gravar(nova)) { estado.abaAprop = apl.length ? 'todas' : 'fila'; render(); }
    } catch (e) { g.querySelector('#erroAprop').innerHTML = `<div class="erros">${esc(e.message)}</div>`; }
  };
  rateio.desenhar();
  g.querySelector('#nFor').focus();
}
