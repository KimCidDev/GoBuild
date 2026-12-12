import { lerPasta, pastaDeJSON } from './import/xlsx-adapter.js';
import { importarPlanilhaPadrao, MOTIVOS } from './import/planilha-padrao.js';
import {
  criarObra, posicoes, totaisDaObra, pendentes, extrato, apropriar, problemasDoRateio,
  avaliarPedidoCV, avaliarCompraCA, itemPorCodigo, folhas, metaDoItem, ehDescendente,
  ROTULO_DOC, DICA_DOC, definirStatusDocumento, ROTULO_NATUREZA, curvaABC, urgenciaDoEscopo, diasAte, definirEscopo, ROTULO_URGENCIA, ROTULO_CONTRATACAO, sugerirVerbasInternas, alternarVerbaInterna, ehVerbaInterna, definirDestinatarios, nomesDosAvisos,
} from './domain/obra.js';
import { sugerirAplicacoes, sugerirPorHistorico, chaveFornecedor } from './domain/sugestoes.js';
import { brl, numero, lerValorDigitado } from './domain/dinheiro.js';
import { store } from './store.js';
import { REGRAS } from './domain/regras.js';

const VERSAO = 'v0.4.1 · fase 1';
const app = document.getElementById('app');
document.getElementById('versao').textContent = VERSAO;

let rotaAnterior = '';
const estado = {
  importacao: null,          // resultado do importador aguardando conferência
  abertas: new Set(),        // disciplinas abertas na tabela
  filtro: 'todos',
  busca: '',
  buscaLanc: '',
  filtroDoc: 'todos',
  abcAgrupar: 'item',        // 'item' | 'disciplina'
  abcValor: 'total',         // 'total' (custo) | 'material' (valor final de material, como a aba ABC)
};

// ---------- utilidades ----------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lista = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);
const pct = (x) => `${(x * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const dataBR = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const ir = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

const ROTULO_STATUS = {
  ok: 'Dentro da meta', perto: 'Perto da meta', 'acima-meta': 'Atenção', estouro: 'Prejuízo',
};
const pill = (status, texto) => `<span class="pill s-${status}">${esc(texto ?? ROTULO_STATUS[status] ?? status)}</span>`;

function barra(p) {
  const escala = Math.max(p.custo, p.consumido, 1);
  const w = Math.min(100, (p.consumido / escala) * 100);
  const m = Math.min(100, (p.meta / escala) * 100);
  return `<div class="barra" title="Consumido ${brl(p.consumido)} · meta ${brl(p.meta)} · custo ${brl(p.custo)}"><i class="s-${p.status}" style="width:${w}%"></i><b style="left:calc(${m}% - 1px)"></b></div>`;
}

// ---------- rotas ----------

window.addEventListener('hashchange', render);
// Primeiro desenho só depois que o módulo inteiro carregou (menus e constantes definidos mais abaixo).
queueMicrotask(render);

function render() {
  fecharGaveta();
  const rota = location.hash.split('/').slice(0, 4).join('/');
  if (rota !== rotaAnterior) { window.scrollTo(0, 0); rotaAnterior = rota; }
  const partes = location.hash.replace(/^#\/?/, '').split('/');
  if (partes[0] === 'conferencia') return estado.importacao ? viewConferencia() : ir('#/');
  if (partes[0] === 'obra' && partes[1]) return viewObra(decodeURIComponent(partes[1]), partes[2] || 'visao');
  return viewInicio();
}

// ---------- início ----------

function viewInicio() {
  const obras = store.listar();
  app.innerHTML = `
    <h1>Obras</h1>
    <p class="mudo">Suba o orçamento aprovado (a planilha padrão em Excel). O sistema monta a obra com itens, metas e saldos. As notas já lançadas na aba NOTAS entram como realizado.</p>
    ${obras.length ? `<div class="card"><div class="tabela-wrap"><table>
      <thead><tr><th>Obra</th><th class="num">Itens</th><th class="num">Meta (R$)</th><th class="num">Realizado (R$)</th><th class="num">Saldo (R$)</th><th class="num">Para apropriar</th><th></th></tr></thead>
      <tbody>${obras.map((o) => {
        const t = totaisDaObra(o);
        return `<tr class="folha" data-ir="#/obra/${encodeURIComponent(o.id)}">
          <td><strong>${esc(o.nome)}</strong><div class="mudo peq">${esc(o.origem?.arquivo || '')} · importada ${dataBR(o.criadaEm)}</div></td>
          <td class="num">${folhas(o).length}</td>
          <td class="num">${numero(t.meta)}</td>
          <td class="num">${numero(t.realizado)}</td>
          <td class="num ${t.saldo < 0 ? 'neg' : ''}">${numero(t.saldo)}</td>
          <td class="num">${t.nPendentes ? `${t.nPendentes} · ${brl(t.pendente)}` : '—'}</td>
          <td class="num"><a href="#/obra/${encodeURIComponent(o.id)}">abrir →</a></td></tr>`;
      }).join('')}</tbody></table></div></div>` : ''}
    <label class="solta" id="solta">
      <strong>${obras.length ? 'Importar outra obra' : 'Importar orçamento aprovado'}</strong>
      <span class="mudo">Arraste o arquivo .xlsx aqui ou clique para escolher</span>
      <input type="file" id="arquivo" accept=".xlsx,.xlsm,.xls" hidden>
    </label>
    <div class="privado">🔒 <span>O arquivo é lido aqui mesmo, neste navegador. Nada é enviado para servidor nenhum nesta fase.</span></div>
    <div id="msg"></div>`;

  app.querySelectorAll('[data-ir]').forEach((tr) => tr.addEventListener('click', () => ir(tr.dataset.ir)));
  const solta = document.getElementById('solta');
  const input = document.getElementById('arquivo');
  input.addEventListener('change', () => input.files[0] && importarArquivo(input.files[0]));
  solta.addEventListener('dragover', (e) => { e.preventDefault(); solta.classList.add('arrastando'); });
  solta.addEventListener('dragleave', () => solta.classList.remove('arrastando'));
  solta.addEventListener('drop', (e) => {
    e.preventDefault(); solta.classList.remove('arrastando');
    if (e.dataTransfer.files[0]) importarArquivo(e.dataTransfer.files[0]);
  });
}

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
    document.getElementById('voltar').onclick = () => { estado.importacao = null; ir('#/'); };
    return;
  }
  const { proposta: p, conferencia: c, notas: n } = r;
  const linhaTotal = (rot, excel, imp) => `<tr><td>${rot}</td><td class="num">${excel == null ? '—' : brl(excel)}</td><td class="num">${brl(imp)}</td>
    <td>${excel == null ? '<span class="mudo">sem total na planilha</span>' : excel === imp ? '<span class="ok-tag">✓ bate</span>' : `<span class="nok-tag">✗ diferença de ${brl(imp - excel)}</span>`}</td></tr>`;
  const bloqueado = r.erros.length > 0;
  const avisosAgrupados = {};
  for (const a of r.avisos) (avisosAgrupados[a.tipo] ??= []).push(a);

  app.innerHTML = `
    <h1>Conferir importação</h1>
    <p class="mudo">${esc(p.origem.arquivo)} · confira os totais contra o Excel antes de criar a obra.</p>
    <div class="resumo-conf ${c.ok ? 'ok' : 'nok'}">${c.ok
      ? `✓ Os totais batem com o Excel: ${folhas({ itens: p.itens }).length} itens em ${c.disciplinas.length} disciplinas.`
      : '✗ Algum total não bate com o Excel. Veja abaixo antes de confirmar.'}</div>
    ${bloqueado ? `<div class="erros"><strong>Precisa corrigir no Excel antes:</strong><br>${r.erros.map(esc).join('<br>')}</div>` : ''}

    <div class="grade-2">
      <div class="card">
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
        <h3 style="margin-top:16px">Notas já lançadas (aba NOTAS)</h3>
        <dl class="dl">
          <dt>Lançamentos</dt><dd>${n.n} · ${brl(n.total)}</dd>
          <dt>Com item do orçamento</dt><dd>${n.apropriados.n} · ${brl(n.apropriados.valor)} → entram como realizado</dd>
          <dt>Para apropriar</dt><dd><strong>${n.pendentes.n} · ${brl(n.pendentes.valor)}</strong> → não chegam a item nenhum hoje</dd>
          ${Object.entries(n.pendentes.porMotivo).map(([m, v]) => `<dt class="peq">· ${esc(MOTIVOS[m] || m)}</dt><dd class="peq">${v.n} · ${brl(v.valor)}</dd>`).join('')}
          <dt>Sem número de documento</dt><dd>${n.semDocumento.n} · ${brl(n.semDocumento.valor)}</dd>
          <dt>Escopo (aba STATUS)</dt><dd>${r.escopo?.n ? `${r.escopo.n} itens com data ou status` : 'vazio: dá para preencher no app'}</dd>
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
    ${sugerirVerbasInternas(p.itens).length ? `<div class="card"><h2>Verbas internas</h2>
      <p>Vão aparecer <strong>fora da meta de compras</strong>, à parte, por serem vendidas sem BDI: ${sugerirVerbasInternas(p.itens).map((c) => { const i = p.itens.find((x) => x.codigo === c); return `<strong>${esc(c)} ${esc(i.descricao)}</strong> (${brl(i.custo)})`; }).join(', ')}. Dá para trazer de volta para a meta de compras depois, com um clique.</p></div>` : ''}
    ${r.avisos.length ? `<div class="card"><h2>Pontos para olhar na planilha (${r.avisos.length})</h2>
      <p class="mudo peq">Não impedem a importação. Estão aqui porque mudam meta, saldo ou BDI e merecem uma olhada do Pietro.</p>
      <ul class="avisos">${Object.entries(avisosAgrupados).map(([t, as]) => as.map((a) =>
        `<li><span class="tag">${esc(TITULO_AVISO[t] || t)}</span>${esc(a.texto)}</li>`).join('')).join('')}</ul></div>` : ''}

    <div class="card linha-acoes">
      ${!c.ok && !bloqueado ? '<label class="peq"><input type="checkbox" id="assumo"> Entendi a diferença e quero criar a obra mesmo assim</label>' : ''}
      <button class="btn" id="cancelar">Cancelar</button>
      <button class="btn btn-pri" id="confirmar" ${bloqueado || !c.ok ? 'disabled' : ''}>Confirmar e criar a obra</button>
    </div>`;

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
    document.getElementById('confirmar').disabled = bloqueado || (!c.ok && !assumo?.checked) || (!!r.renumeracao && !aceitaRenum?.checked);
  };
  assumo?.addEventListener('change', atualizaBotao);
  aceitaRenum?.addEventListener('change', atualizaBotao);
  atualizaBotao();
  document.getElementById('baixaRenum')?.addEventListener('click', () => {
    const linhas = [['linha', 'codigo_antigo', 'codigo_novo', 'descricao'], ...r.renumeracao.mapa.map((m) => [m.linha, m.de, m.para, m.descricao])];
    const csv = '\ufeff' + linhas.map((l) => l.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `numeracao-sugerida-${(p.nome || 'obra').replace(/[^\w-]+/g, '-')}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  document.getElementById('cancelar').onclick = () => { estado.importacao = null; ir('#/'); };
  document.getElementById('confirmar').onclick = () => {
    const nome = document.getElementById('nome').value.trim() || p.nome;
    const metaPct = Math.min(0.9, Math.max(0, Number(inputPct.value) / 100));
    const slug = semAcento(nome).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'obra';
    const obra = criarObra({ ...p, id: `${slug}-${Date.now().toString(36)}`, nome, metaPct, origem: { ...p.origem, conferenciaOk: c.ok, numeracaoSugerida: !!r.renumeracao } });
    if (!store.salvar(obra)) alert('Não consegui gravar no navegador (armazenamento bloqueado ou cheio). A obra fica só nesta aba.');
    estado.importacao = null;
    estado.abertas = new Set();
    ir(`#/obra/${encodeURIComponent(obra.id)}`);
  };
}

// ---------- obra ----------

// ---------- obra: estrutura de app por módulos ----------

const EQUIPES = {
  diretoria: 'Diretoria (tudo)',
  suprimentos: 'Suprimentos',
  financeiro: 'Financeiro',
  engenharia: 'Engenharia',
};
const MODULOS = [
  { grupo: 'Visão geral', equipes: ['diretoria', 'suprimentos', 'financeiro', 'engenharia'], itens: [
    { id: 'visao', rotulo: 'Painel' },
  ] },
  { grupo: 'Planejamento', equipes: ['diretoria', 'engenharia', 'suprimentos'], itens: [
    { id: 'orcamento', rotulo: 'Orçamento' },
    { id: 'abc', rotulo: 'Curva ABC' },
    { id: 'cronograma', rotulo: 'Cronograma', fase: '1.x' },
  ] },
  { grupo: 'Engenharia', equipes: ['diretoria', 'engenharia'], itens: [
    { id: 'escopo', rotulo: 'Escopo de obra' },
    { id: 'metas', rotulo: 'Previsto × realizado' },
    { id: 'medicoes', rotulo: 'Medições', fase: '3' },
    { id: 'diario', rotulo: 'Diário de obra', fase: 'opcional' },
  ] },
  { grupo: 'Suprimentos', equipes: ['diretoria', 'suprimentos'], itens: [
    { id: 'pedidos', rotulo: 'Pedidos e recebimento', fase: '2' },
    { id: 'lancamentos', rotulo: 'Compras lançadas' },
    { id: 'apropriar', rotulo: 'Para apropriar', contador: true },
    { id: 'fornecedores', rotulo: 'Fornecedores' },
    { id: 'estoque', rotulo: 'Estoque', fase: 'a definir' },
  ] },
  { grupo: 'Financeiro', equipes: ['diretoria', 'financeiro'], itens: [
    { id: 'documentos', rotulo: 'Documentos das notas' },
    { id: 'conciliacao', rotulo: 'Conciliação', fase: '2' },
    { id: 'vencimentos', rotulo: 'Vencimentos e caixinha', fase: '2' },
  ] },
  { grupo: 'Configurações', equipes: ['diretoria'], itens: [
    { id: 'config', rotulo: 'Avisos e regras' },
  ] },
];

const EM_BREVE = {
  cronograma: { fase: 'Fase 1.x', texto: 'Previsto × executado no tempo, a partir da aba CRONOGRAMA da planilha.', itens: ['Ler o cronograma da proposta junto com o orçamento', 'Marcar o avanço de cada etapa (percentual executado)', 'Cruzar o avanço físico com o gasto: etapa 50% executada e 90% gasta acende alerta'], depende: 'Confirmar se a aba CRONOGRAMA é atualizada durante a obra.' },
  medicoes: { fase: 'Fase 3', texto: 'Contratos de mão de obra de terceiros com parcelas por medição.', itens: ['Contrato com escopo puxado dos itens de mão de obra do orçamento', 'A equipe pede a liberação da parcela; o Anderson aprova', 'A medição aprovada vira o documento válido do pagamento (hoje é recibo ou nada)'], depende: 'Servidor, login e o modelo de contrato da Go!.' },
  diario: { fase: 'Opcional', texto: 'Registro do dia na obra: fotos, texto livre, clima.', itens: ['Só foto e texto, sem formulário', 'Nunca obrigatório: registro com cara de fiscalização a obra contorna (lição do BK)'], depende: 'Decisão do Pietro se vale a pena.' },
  pedidos: { fase: 'Fase 2', texto: 'Pedidos CV e recebimento de material, lançados pelo responsável na obra.', itens: ['Pedido pelo WhatsApp, com a IA lendo a foto do orçamento', 'Fila de aprovação com o tempo de espera; trava só acima de meta + tolerância', 'Recebimento: foto ou "chegou" confirma o material no canteiro', 'O pedido aprovado aparece aqui como comprometido'], depende: 'Servidor e número de WhatsApp da Go! na API oficial da Meta.' },
  estoque: { fase: 'A definir', texto: 'Controle de material que sobra de uma obra e vai para outra.', itens: ['Entrada pelo recebimento na obra', 'Transferência entre obras com o custo indo junto'], depende: 'O Pietro definir se é estoque de verdade ou só registro do que entrou.' },
  conciliacao: { fase: 'Fase 2', texto: 'Casar lançamento da obra, NF e pagamento num registro só.', itens: ['Ler a planilha financeira do Google Drive ou o Conta Azul pela API', 'Casamento automático por valor, número da NF e fornecedor', 'O que não casa vira pendência para o Marcelo', 'Substitui a coluna "ESTÁ NA PLANILHA DE METAS?" feita à mão'], depende: 'Servidor e autorização de acesso ao financeiro.' },
  vencimentos: { fase: 'Fase 2', texto: 'Boletos, caixinha e cartão de emergência registrados na compra CA.', itens: ['Vencimento do boleto vindo do lançamento', 'Saldo da caixinha com aviso perto do limite', 'Cartão de emergência com autorização acima do limite'], depende: 'Limites de caixinha e cartão definidos pelo Pietro.' },
};

function lerEquipe() {
  try { return localStorage.getItem('gobuild:equipe') || 'diretoria'; } catch { return 'diretoria'; }
}
function gravarEquipe(e) {
  try { localStorage.setItem('gobuild:equipe', e); } catch { /* ignora */ }
}
function moduloVisivel(id, equipe) {
  return MODULOS.some((g) => g.equipes.includes(equipe) && g.itens.some((i) => i.id === id));
}

function viewObra(id, modulo) {
  const obra = store.obter(id);
  if (!obra) { app.innerHTML = '<div class="vazio">Obra não encontrada neste navegador. <a href="#/">Voltar</a></div>'; return; }
  const equipe = lerEquipe();
  if (!moduloVisivel(modulo, equipe)) modulo = 'visao';
  const ps = posicoes(obra);
  const t = totaisDaObra(obra);
  const base = `#/obra/${encodeURIComponent(obra.id)}`;
  const atual = MODULOS.flatMap((g) => g.itens).find((i) => i.id === modulo);

  app.innerHTML = `
    <div class="shell">
      <aside class="menu">
        <div class="menu-obra"><div class="peq mudo">Obra</div><strong>${esc(obra.nome)}</strong></div>
        <label class="menu-equipe peq">Ver como
          <select id="selEquipe">${Object.entries(EQUIPES).map(([k, r]) => `<option value="${k}" ${k === equipe ? 'selected' : ''}>${r}</option>`).join('')}</select>
        </label>
        ${MODULOS.filter((g) => g.equipes.includes(equipe)).map((g) => `
          <div class="menu-grupo">${esc(g.grupo)}</div>
          ${g.itens.map((i) => `<a href="${base}/${i.id}" class="menu-item ${i.id === modulo ? 'ativo' : ''} ${i.fase ? 'futuro' : ''}">
            <span>${esc(i.rotulo)}</span>
            ${i.contador && t.nPendentes ? `<span class="cont">${t.nPendentes}</span>` : ''}
            ${i.fase ? `<span class="fase">${esc(/^\d/.test(i.fase) ? `fase ${i.fase}` : i.fase)}</span>` : ''}</a>`).join('')}`).join('')}
        <a href="#/" class="menu-item menu-voltar">← Todas as obras</a>
      </aside>
      <section class="conteudo">
        <div class="cab-modulo"><div class="mudo peq">${esc(obra.nome)} · meta = custo −${pct(obra.metaPct)}</div><h1>${esc(atual?.rotulo || 'Painel')}</h1></div>
        <div id="modulo"></div>
      </section>
    </div>`;

  document.getElementById('selEquipe').onchange = (e) => { gravarEquipe(e.target.value); render(); };
  const alvo = document.getElementById('modulo');
  const mods = {
    visao: () => modVisao(alvo, obra, ps, t, equipe, base),
    orcamento: () => modOrcamento(alvo, obra, ps),
    abc: () => modABC(alvo, obra, ps),
    escopo: () => modEscopo(alvo, obra),
    metas: () => abaMetas(alvo, obra, ps),
    lancamentos: () => abaLancamentos(alvo, obra),
    apropriar: () => abaApropriar(alvo, obra, ps),
    fornecedores: () => modFornecedores(alvo, obra, base),
    documentos: () => modDocumentos(alvo, obra, t),
    config: () => modConfig(alvo, obra),
  };
  (mods[modulo] || (() => modEmBreve(alvo, modulo)))();
}

function faixaDocumentos(obra, t) {
  const zero = t.porDocumento.provisorio.valor + t.porDocumento['sem-documento'].valor;
  const nZero = t.porDocumento.provisorio.n + t.porDocumento['sem-documento'].n;
  return `<div class="docs"><span class="r">Documento das notas</span><span class="zero" title="Compras ainda sem NF">Código zero (ainda sem NF): <strong>${nZero}</strong> · ${brl(zero)}</span>
    ${['nf', 'provisorio', 'sem-documento'].map((k) => `<button data-doc="${k}" title="${esc(DICA_DOC[k])}"><span class="dot ${k}"></span>${ROTULO_DOC[k]}: <strong>${t.porDocumento[k].n}</strong> · ${brl(t.porDocumento[k].valor)}</button>`).join('')}
    <span class="mudo peq">Quem confere: ${esc(REGRAS.conferenteDocumentos)}${moSemDoc(obra).n ? ` · ${brl(moSemDoc(obra).valor)} sem documento estão em itens de mão de obra: ali o documento válido será o contrato com medição (fase 3)` : ''}</span>
  </div>`;
}
function ligarFaixaDocumentos(raiz, base) {
  raiz.querySelectorAll('[data-doc]').forEach((b) => b.addEventListener('click', () => { estado.filtroDoc = b.dataset.doc; estado.buscaLanc = ''; ir(`${base}/documentos`); }));
}

// ----- Painel (visão geral por equipe) -----
function modVisao(alvo, obra, ps, t, equipe, base) {
  const fs = folhas(obra).filter((f) => !ehVerbaInterna(obra, f.codigo));
  const disciplinas = obra.itens.filter((i) => i.nivel === 1 && !i.folha);
  const piores = disciplinas.map((d) => ({ d, p: ps.get(d.codigo) })).filter((x) => x.p.saldo < 0).sort((a, b) => a.p.saldo - b.p.saldo).slice(0, 5);
  const cont = { estouro: 0, 'acima-meta': 0, perto: 0, ok: 0 };
  for (const f of fs) cont[ps.get(f.codigo).status] += 1;
  const forn = agruparFornecedores(obra).slice(0, 5);
  const pend = pendentes(obra);
  const comSugestao = pend.filter((l) => (l.sugestoes || []).length || sugerirPorHistorico(l.fornecedor, obra.lancamentos.filter((x) => x.id !== l.id)).length).length;
  const ver = (e) => equipe === 'diretoria' || equipe === e;

  alvo.innerHTML = `
    ${ver('engenharia') ? `<h2 class="sec">Engenharia</h2>
    <div class="kpis">
      <div class="kpi"><div class="r">Meta de compras</div><div class="v">${brl(t.meta)}</div><div class="d">custo cheio ${brl(t.custo)}${t.internas.n ? ' · verbas internas à parte' : ''}</div></div>
      <div class="kpi"><div class="r">Comprometido</div><div class="v">${brl(t.comprometido)}</div><div class="d">pedidos CV aprovados (fase 2)</div></div>
      <div class="kpi"><div class="r">Realizado</div><div class="v">${brl(t.realizado)}</div><div class="d">${obra.lancamentos.length - t.nPendentes} lançamentos com item</div></div>
      <div class="kpi"><div class="r">Saldo</div><div class="v ${t.saldo < 0 ? 'neg' : ''}">${brl(t.saldo)}</div><div class="d">meta − realizado − comprometido</div></div>
      <div class="kpi"><div class="r">Itens</div><div class="v">${fs.length}</div><div class="d"><span class="neg">${cont.estouro} em prejuízo</span> · ${cont['acima-meta']} em atenção · ${cont.perto} perto da meta</div></div>
    </div>
    ${resumoEscopo(obra, base)}
    ${piores.length ? `<div class="card"><h3>Disciplinas com saldo negativo</h3><div class="tabela-wrap"><table><tbody>
      ${piores.map((x) => `<tr class="folha" data-ir="${base}/metas"><td class="cod">${esc(x.d.codigo)}</td><td>${esc(x.d.descricao)}</td><td>${barra(x.p)}</td><td class="num neg">${brl(x.p.saldo)}</td><td>${pill(x.p.status)}</td></tr>`).join('')}
    </tbody></table></div></div>` : ''}` : ''}

    ${ver('suprimentos') ? `<h2 class="sec">Suprimentos</h2>
    <div class="grade-2">
      <div class="card kpi-card ${pend.length ? 'alerta' : ''}" data-ir="${base}/apropriar"><div class="r">Para apropriar</div><div class="v">${brl(t.pendente)}</div>
        <div class="d">${pend.length} notas sem item do orçamento · ${comSugestao} já com sugestão do sistema</div></div>
      <div class="card"><h3>Maiores fornecedores da obra</h3><div class="tabela-wrap"><table><tbody>
        ${forn.map((f) => `<tr><td>${esc(f.nome)}</td><td class="num mudo">${f.n} ${f.n === 1 ? 'nota' : 'notas'}</td><td class="num">${brl(f.total)}</td></tr>`).join('')}
      </tbody></table></div><a class="peq" href="${base}/fornecedores">ver todos →</a></div>
    </div>` : ''}

    ${ver('financeiro') ? `<h2 class="sec">Financeiro</h2>${faixaDocumentos(obra, t)}` : ''}
    <p class="mudo peq">Tempo real: hoje os dados vêm da importação da planilha. Com o servidor (fase 2), este painel passa a se atualizar sozinho com as compras lançadas na obra e as NFs do financeiro.</p>`;
  alvo.querySelectorAll('[data-ir]').forEach((el) => el.addEventListener('click', () => ir(el.dataset.ir)));
  ligarFaixaDocumentos(alvo, base);
}

// ----- Orçamento (leitura) -----
function modOrcamento(alvo, obra, ps) {
  const busca = semAcento(estado.buscaOrc || '');
  const linhas = obra.itens.filter((i) => !busca || semAcento(`${i.codigo} ${i.descricao}`).includes(busca));
  alvo.innerHTML = `
    <p class="mudo">O orçamento como veio do Excel, só para consulta. Para mudar, altere a planilha e importe de novo.</p>
    <div class="barra-ferr"><input type="search" id="buscaOrc" placeholder="Buscar código ou descrição" value="${esc(estado.buscaOrc || '')}" style="width:280px">
      <span class="mudo peq">${folhas(obra).length} itens · custo ${brl(folhas(obra).reduce((a, i) => a + i.custo, 0))} · venda ${brl(folhas(obra).reduce((a, i) => a + i.venda, 0))}</span></div>
    <div class="tabela-wrap"><table>
      <thead><tr><th>Cód.</th><th>Descrição</th><th>Natureza</th><th class="num">Quant.</th><th class="num">M.O. (R$)</th><th class="num">Material (R$)</th><th class="num">Custo</th><th class="num">Meta</th><th class="num">Venda</th></tr></thead>
      <tbody>${linhas.map((i) => {
        const p = ps.get(i.codigo);
        const recuo = `style="padding-left:${(i.nivel - 1) * 18 + 10}px"`;
        if (!i.folha) return `<tr class="${i.nivel === 1 ? 'disc' : 'grupo'} sem-clique"><td class="cod">${esc(i.codigo)}</td><td class="desc" ${recuo}>${esc(i.descricao)}</td><td></td><td></td><td></td><td></td><td class="num">${numero(p.custo)}</td><td class="num">${numero(p.meta)}</td><td class="num">${numero(p.venda)}</td></tr>`;
        return `<tr class="folha" data-item="${esc(i.codigo)}"><td class="cod">${esc(i.codigo)}</td><td class="desc" ${recuo}>${esc(i.descricao)}${ehVerbaInterna(obra, i.codigo) ? ' <span class="pill s-perto">verba interna</span>' : ''}</td>
          <td>${i.natureza ? `<span class="nat nat-${i.natureza}">${ROTULO_NATUREZA[i.natureza]}</span>` : ''}</td>
          <td class="num mudo">${i.quantidade != null ? `${i.quantidade.toLocaleString('pt-BR')} ${esc(i.unidade || '')}` : ''}</td>
          <td class="num">${numero(i.custoMO)}</td><td class="num">${numero(i.custoMat)}</td><td class="num">${numero(i.custo)}</td><td class="num">${numero(p.meta)}</td><td class="num">${numero(i.venda)}</td></tr>`;
      }).join('')}</tbody></table></div>`;
  const b = document.getElementById('buscaOrc');
  b.addEventListener('input', () => { estado.buscaOrc = b.value; modOrcamento(alvo, obra, ps); const nb = document.getElementById('buscaOrc'); nb.focus(); nb.setSelectionRange(nb.value.length, nb.value.length); });
  alvo.querySelectorAll('tr.folha[data-item]').forEach((tr) => tr.addEventListener('click', () => gavetaItem(obra.id, tr.dataset.item)));
}

// ----- Curva ABC -----
function modABC(alvo, obra, ps) {
  const ag = estado.abcAgrupar, va = estado.abcValor;
  const linhas = curvaABC(obra, { agrupar: ag, valor: va });
  const resumo = { A: { n: 0, v: 0 }, B: { n: 0, v: 0 }, C: { n: 0, v: 0 } };
  for (const l of linhas) { resumo[l.classe].n += 1; resumo[l.classe].v += l.valor; }
  const cor = { A: 's-acima-meta', B: 's-perto', C: 's-ok' };
  const nome = ag === 'disciplina' ? ['disciplina', 'disciplinas'] : ['item', 'itens'];
  const rotVal = va === 'material' ? 'Material (valor final, R$)' : 'Custo (R$)';
  const comoPlanilha = ag === 'disciplina' && va === 'material';
  const seg = (id, atual, ops) => `<div class="seg" id="${id}">${ops.map(([k, r]) => `<button data-v="${k}" class="${atual === k ? 'on' : ''}">${r}</button>`).join('')}</div>`;
  alvo.innerHTML = `
    <p class="mudo">Ordena do maior para o menor valor e soma o acumulado: até 80% é classe A (${ag === 'disciplina' ? 'poucas disciplinas' : 'poucos itens'} que concentram o dinheiro, onde negociar rende mais), até 95% é B e o resto é C. Mesma regra da aba ABC da planilha, com a ordenação feita sozinha.</p>
    <div class="barra-ferr">
      ${seg('abcAgrupar', ag, [['item', 'Por item'], ['disciplina', 'Por disciplina']])}
      ${seg('abcValor', va, [['total', 'Custo total'], ['material', 'Só material']])}
      ${comoPlanilha ? '<span class="mudo peq">= mesma visão da aba ABC da planilha</span>' : `<button class="link" id="abcPlanilha">ver como na aba ABC da planilha</button>`}
    </div>
    <div class="kpis abc">${['A', 'B', 'C'].map((c) => `<div class="kpi"><div class="r">Classe ${c}</div><div class="v">${resumo[c].n} ${resumo[c].n === 1 ? nome[0] : nome[1]}</div><div class="d">${brl(resumo[c].v)}</div></div>`).join('')}</div>
    <div class="tabela-wrap"><table>
      <thead><tr><th>Classe</th><th>Cód.</th><th>Descrição</th>${ag === 'item' ? '<th>Natureza</th>' : ''}<th class="num">${rotVal}</th><th class="num">% da obra</th><th class="num">% acumulado</th><th class="num">Realizado</th><th>Situação</th></tr></thead>
      <tbody>${linhas.map((l) => { const p = ps.get(l.item.codigo); return `<tr class="${ag === 'item' ? 'folha' : 'grupo'}" data-item="${esc(l.item.codigo)}">
        <td><span class="pill ${cor[l.classe]}">${l.classe}</span></td><td class="cod">${esc(l.item.codigo)}</td><td class="desc">${esc(l.item.descricao)}</td>
        ${ag === 'item' ? `<td>${l.item.natureza ? `<span class="nat nat-${l.item.natureza}">${ROTULO_NATUREZA[l.item.natureza]}</span>` : ''}</td>` : ''}
        <td class="num">${numero(l.valor)}</td><td class="num">${pct(l.pct)}</td><td class="num mudo">${pct(l.pctAcum)}</td><td class="num">${p ? numero(p.realizado) : ''}</td><td>${p ? pill(p.status) : ''}</td></tr>`; }).join('')}</tbody>
    </table></div>`;
  const ligar = (id, chave) => alvo.querySelectorAll(`#${id} [data-v]`).forEach((b) => b.addEventListener('click', () => { estado[chave] = b.dataset.v; modABC(alvo, obra, ps); }));
  ligar('abcAgrupar', 'abcAgrupar'); ligar('abcValor', 'abcValor');
  alvo.querySelector('#abcPlanilha')?.addEventListener('click', () => { estado.abcAgrupar = 'disciplina'; estado.abcValor = 'material'; modABC(alvo, obra, ps); });
  alvo.querySelectorAll('tr.folha[data-item]').forEach((tr) => tr.addEventListener('click', () => gavetaItem(obra.id, tr.dataset.item)));
}

// ----- Fornecedores -----
function agruparFornecedores(obra) {
  const m = new Map();
  for (const l of obra.lancamentos) {
    const k = chaveFornecedor(l.fornecedor) || '(sem fornecedor)';
    const f = m.get(k) || { chave: k, nomes: new Map(), n: 0, total: 0, semDoc: 0, itens: new Map() };
    f.n += 1; f.total += l.valor;
    if (l.statusDocumento !== 'nf') f.semDoc += l.valor;
    f.nomes.set(l.fornecedor, (f.nomes.get(l.fornecedor) || 0) + 1);
    for (const a of l.aplicacoes) f.itens.set(a.codigo, (f.itens.get(a.codigo) || 0) + a.valor);
    m.set(k, f);
  }
  return [...m.values()].map((f) => ({
    ...f,
    nome: [...f.nomes.entries()].sort((a, b) => b[1] - a[1])[0][0].replace(/\s+\d+-\d+\s*$/, ''),
    principais: [...f.itens.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c]) => c),
  })).sort((a, b) => b.total - a.total);
}

function modFornecedores(alvo, obra, base) {
  const busca = semAcento(estado.buscaForn || '');
  const todos = agruparFornecedores(obra);
  const total = todos.reduce((a, f) => a + f.total, 0) || 1;
  const fs = todos.filter((f) => !busca || semAcento(f.nome).includes(busca));
  alvo.innerHTML = `
    <p class="mudo">Quem forneceu para esta obra, quanto e para quais itens. Com a leitura das NFs (fase 2), aqui entra o histórico de preço por produto.</p>
    <div class="barra-ferr"><input type="search" id="buscaForn" placeholder="Buscar fornecedor" value="${esc(estado.buscaForn || '')}" style="width:260px"><span class="mudo peq">${todos.length} fornecedores</span></div>
    <div class="tabela-wrap"><table>
      <thead><tr><th>Fornecedor</th><th class="num">Notas</th><th class="num">Total (R$)</th><th class="num">% da obra</th><th class="num">Sem NF (R$)</th><th>Itens principais</th></tr></thead>
      <tbody>${fs.map((f) => `<tr class="folha" data-forn="${esc(f.chave)}"><td>${esc(f.nome)}</td><td class="num">${f.n}</td><td class="num">${numero(f.total)}</td><td class="num mudo">${pct(f.total / total)}</td>
        <td class="num ${f.semDoc ? 'neg' : 'mudo'}">${f.semDoc ? numero(f.semDoc) : '—'}</td><td class="mudo">${f.principais.map(esc).join(', ') || 'sem item'}</td></tr>`).join('')}</tbody>
    </table></div>`;
  const b = document.getElementById('buscaForn');
  b.addEventListener('input', () => { estado.buscaForn = b.value; modFornecedores(alvo, obra, base); const nb = document.getElementById('buscaForn'); nb.focus(); nb.setSelectionRange(nb.value.length, nb.value.length); });
  alvo.querySelectorAll('tr[data-forn]').forEach((tr) => tr.addEventListener('click', () => { estado.buscaLanc = tr.dataset.forn; estado.filtroDoc = 'todos'; ir(`${base}/lancamentos`); }));
}

// ----- Documentos (financeiro) -----
function modDocumentos(alvo, obra, t) {
  alvo.innerHTML = `${faixaDocumentos(obra, t)}<div id="listaDoc"></div>`;
  alvo.querySelectorAll('[data-doc]').forEach((b) => b.addEventListener('click', () => { estado.filtroDoc = b.dataset.doc; abaLancamentos(document.getElementById('listaDoc'), obra); }));
  abaLancamentos(document.getElementById('listaDoc'), obra);
}

// ----- Configurações -----
function modConfig(alvo, obra) {
  const ps = posicoes(obra);
  alvo.innerHTML = `
    <div class="grade-2">
      <div class="card"><h2>Avisos</h2><p>Quem é avisado quando um item passa da meta: <strong>${esc(lista(nomesDosAvisos(obra)))}</strong>.</p>
        <p class="mudo peq">Os e-mails ficam só neste navegador. O envio de verdade começa com o servidor (fase 2).</p><button class="btn" id="btnAvisos">Editar lista</button></div>
      <div class="card"><h2>Regras desta obra</h2><dl class="dl">
        <dt>Meta</dt><dd>custo −${pct(obra.metaPct)} (da planilha)</dd>
        <dt>Trava do pedido CV</dt><dd>meta + ${pct(REGRAS.toleranciaTrava)} de tolerância</dd>
        <dt>Perto da meta</dt><dd>a partir de ${pct(REGRAS.pertoDoLimite)} da meta</dd>
        <dt>Autorizam acima da trava</dt><dd>${esc(lista(REGRAS.autorizadores))}</dd>
        <dt>Confere documentos</dt><dd>${esc(REGRAS.conferenteDocumentos)}</dd></dl>
        <p class="mudo peq">Mudanças de regra são feitas com o Kim, em <code>js/domain/regras.js</code>.</p></div>
    </div>
    ${blocoVerbasInternas(obra, ps) || '<div class="card mudo">Nenhum item marcado como verba interna.</div>'}
    <div class="card linha-acoes" style="justify-content:space-between"><span class="mudo peq">Origem: ${esc(obra.origem?.arquivo || '')}, importada ${dataBR(obra.criadaEm)}</span>
      <button class="btn btn-txt btn-perigo" id="excluir">Excluir obra deste navegador</button></div>`;
  document.getElementById('btnAvisos').onclick = () => gavetaAvisos(obra.id);
  alvo.querySelectorAll('[data-interna]').forEach((b) => b.addEventListener('click', () => { store.salvar(alternarVerbaInterna(store.obter(obra.id), b.dataset.interna)); render(); }));
  document.getElementById('excluir').onclick = () => {
    if (confirm(`Excluir "${obra.nome}" deste navegador? As apropriações feitas aqui se perdem. O Excel não é afetado.`)) { store.excluir(obra.id); ir('#/'); }
  };
}

function resumoEscopo(obra, base) {
  const fs = folhas(obra).filter((f) => !ehVerbaInterna(obra, f.codigo));
  const regs = fs.map((f) => ({ f, r: obra.escopo?.[f.codigo] }));
  if (!regs.some((x) => x.r)) return `<div class="card peq mudo">Escopo de obra: nenhuma data de entrada ou status ainda. <a href="${base}/escopo">Preencher →</a></div>`;
  const total = fs.reduce((a, f) => a + f.custo, 0) || 1;
  const contr = regs.filter((x) => x.r?.status === 'contratado').reduce((a, x) => a + x.f.custo, 0);
  const urg = regs.filter((x) => urgenciaDoEscopo(x.r || {}) === 'urgente');
  return `<div class="card kpi-card ${urg.length ? 'alerta' : ''}" data-ir="${base}/escopo"><div class="r">Escopo de obra</div>
    <div class="v">${urg.length} urgente${urg.length === 1 ? '' : 's'}</div>
    <div class="d">${pct(contr / total)} do valor contratado${urg.length ? ` · ${urg.slice(0, 3).map((x) => esc(x.f.descricao)).join(', ')}${urg.length > 3 ? '…' : ''}` : ''}</div></div>`;
}

// ----- Escopo de obra (engenharia): contratação por item -----
const COR_URGENCIA = { 'em-dia': 's-ok', 'no-radar': 's-perto', urgente: 's-estouro', 'sem-data': 's-semdata' };
const dataCurta = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

function modEscopo(alvo, obra) {
  const hoje = new Date();
  const fs = folhas(obra).filter((f) => !ehVerbaInterna(obra, f.codigo));
  const reg = (c) => obra.escopo?.[c] || { entrada: null, status: 'nao-contratado' };
  const linhas = fs.map((f) => ({ f, r: reg(f.codigo), u: urgenciaDoEscopo(reg(f.codigo), hoje), dias: diasAte(reg(f.codigo).entrada, hoje) }));
  const total = fs.reduce((a, f) => a + f.custo, 0) || 1;
  const contratado = linhas.filter((l) => l.r.status === 'contratado').reduce((a, l) => a + l.f.custo, 0);
  const n = (u) => linhas.filter((l) => l.u === u).length;
  const filtro = estado.filtroEscopo || 'todos';
  const passa = (l) => filtro === 'todos' || (filtro === 'nao-contratado' ? l.r.status !== 'contratado' : l.u === filtro);
  const disciplinas = obra.itens.filter((i) => i.nivel === 1);

  let corpo = '';
  for (const d of disciplinas) {
    const ls = linhas.filter((l) => (l.f.codigo === d.codigo || ehDescendente(l.f.codigo, d.codigo)) && passa(l));
    if (!ls.length) continue;
    const soma = ls.reduce((a, l) => a + l.f.custo, 0);
    corpo += `<tr class="disc sem-clique"><td class="cod">${esc(d.codigo)}</td><td colspan="2">${esc(d.descricao)}</td><td class="num">${numero(soma)}</td><td colspan="4"></td></tr>`;
    for (const l of ls) {
      corpo += `<tr data-cod="${esc(l.f.codigo)}"><td class="cod">${esc(l.f.codigo)}</td><td class="desc">${esc(l.f.descricao)}</td>
        <td>${l.f.natureza ? `<span class="nat nat-${l.f.natureza}">${ROTULO_NATUREZA[l.f.natureza]}</span>` : ''}</td>
        <td class="num">${numero(l.f.custo)}</td>
        <td><input type="date" class="in-data" value="${esc(l.r.entrada || '')}" aria-label="Entrada de ${esc(l.f.codigo)}"></td>
        <td class="num mudo">${l.dias === null ? '' : l.dias < 0 ? `há ${-l.dias} d` : `${l.dias} d`}</td>
        <td><span class="pill ${COR_URGENCIA[l.u]}">${ROTULO_URGENCIA[l.u]}</span></td>
        <td><select class="in-status st-${l.r.status}" aria-label="Status de ${esc(l.f.codigo)}">${Object.entries(ROTULO_CONTRATACAO).map(([k, r]) => `<option value="${k}" ${l.r.status === k ? 'selected' : ''}>${r}</option>`).join('')}</select></td></tr>`;
    }
  }

  alvo.innerHTML = `
    <p class="mudo">Quando cada item precisa entrar na obra e se já está contratado. A urgência segue a regra da planilha: até ${REGRAS.escopoDiasUrgente} dias da entrada = urgente; até ${REGRAS.escopoDiasRadar} dias = no radar.</p>
    <div class="kpis">
      <div class="kpi"><div class="r">Contratado</div><div class="v">${pct(contratado / total)}</div><div class="d">${brl(contratado)} de ${brl(total)}</div></div>
      <div class="kpi ${n('urgente') ? 'alerta' : ''}"><div class="r">Urgentes</div><div class="v">${n('urgente')}</div><div class="d">entrada em até ${REGRAS.escopoDiasUrgente} dias, sem contrato</div></div>
      <div class="kpi"><div class="r">No radar</div><div class="v">${n('no-radar')}</div><div class="d">entrada em até ${REGRAS.escopoDiasRadar} dias</div></div>
      <div class="kpi"><div class="r">Em dia</div><div class="v">${n('em-dia')}</div><div class="d">contratados ou com folga</div></div>
      <div class="kpi"><div class="r">Sem data</div><div class="v">${n('sem-data')}</div><div class="d">sem data de entrada definida</div></div>
    </div>
    <div class="barra-ferr">
      <div class="seg" id="filtroEscopo">${[['todos', 'Todos'], ['urgente', 'Urgentes'], ['no-radar', 'No radar'], ['nao-contratado', 'Não contratados'], ['sem-data', 'Sem data']].map(([k, r]) => `<button data-f="${k}" class="${filtro === k ? 'on' : ''}">${r}</button>`).join('')}</div>
      <label class="peq mudo" style="margin-left:auto">Quem está atualizando <input type="text" id="quemEscopo" value="${esc(store.usuario())}" placeholder="Seu nome" style="width:160px"></label>
      <span id="msgEscopo" class="peq"></span>
    </div>
    <div class="tabela-wrap"><table class="tab-escopo">
      <thead><tr><th>Cód.</th><th>Item</th><th>Natureza</th><th class="num">Valor (R$)</th><th>Entrada</th><th class="num">Faltam</th><th>Urgência</th><th>Status</th></tr></thead>
      <tbody>${corpo || '<tr><td colspan="8" class="vazio">Nenhum item com esse filtro.</td></tr>'}</tbody>
    </table></div>`;

  alvo.querySelectorAll('#filtroEscopo button').forEach((b) => b.addEventListener('click', () => { estado.filtroEscopo = b.dataset.f; modEscopo(alvo, store.obter(obra.id)); }));
  const salvar = (tr, campos) => {
    const quem = document.getElementById('quemEscopo').value.trim();
    if (!quem) { document.getElementById('msgEscopo').innerHTML = '<span class="neg">Preencha quem está atualizando.</span>'; modEscopo(alvo, store.obter(obra.id)); return; }
    store.definirUsuario(quem);
    store.salvar(definirEscopo(store.obter(obra.id), tr.dataset.cod, campos, quem));
    modEscopo(alvo, store.obter(obra.id));
  };
  alvo.querySelectorAll('tr[data-cod]').forEach((tr) => {
    tr.querySelector('.in-data').addEventListener('change', (e) => salvar(tr, { entrada: e.target.value || '' }));
    tr.querySelector('.in-status').addEventListener('change', (e) => salvar(tr, { status: e.target.value }));
  });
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
  const fs = folhas(obra).filter((f) => !ehVerbaInterna(obra, f.codigo));
  const contagem = { desvio: fs.filter((f) => ['acima-meta', 'estouro'].includes(ps.get(f.codigo).status)).length, estouro: fs.filter((f) => ps.get(f.codigo).status === 'estouro').length };

  const linhaValores = (p) => `<td class="num">${numero(p.meta)}</td><td class="num">${p.comprometido ? numero(p.comprometido) : '<span class="mudo">—</span>'}</td>
    <td class="num">${numero(p.realizado)}</td><td class="num ${p.saldo < 0 ? 'neg' : ''}">${numero(p.saldo)}</td><td>${barra(p)}</td>`;

  let corpo = '';
  for (const d of disciplinas) {
    const membros = obra.itens.filter((i) => i.codigo === d.codigo || ehDescendente(i.codigo, d.codigo));
    const folhasD = membros.filter((i) => i.folha && !ehVerbaInterna(obra, i.codigo) && passaFiltro(i));
    if (filtrando && !folhasD.length) continue;
    const aberta = filtrando || estado.abertas.has(d.codigo);
    const p = ps.get(d.codigo);
    if (d.folha) { // disciplina sem subitens
      corpo += `<tr class="folha" data-item="${esc(d.codigo)}"><td class="cod">${esc(d.codigo)}</td><td class="desc"><strong>${esc(d.descricao)}</strong></td>${linhaValores(p)}<td>${pill(p.status)}</td></tr>`;
      continue;
    }
    corpo += `<tr class="disc ${aberta ? 'aberta' : ''}" data-disc="${esc(d.codigo)}"><td class="cod"><span class="seta">▸</span>${esc(d.codigo)}</td><td class="desc">${esc(d.descricao)}</td>${linhaValores(p)}<td>${pill(p.status)}</td></tr>`;
    if (!aberta) continue;
    for (const i of membros) {
      if (i.codigo === d.codigo) continue;
      if (i.folha && (ehVerbaInterna(obra, i.codigo) || !passaFiltro(i))) continue;
      if (!i.folha && filtrando && !folhasD.some((f) => ehDescendente(f.codigo, i.codigo))) continue;
      const pi = ps.get(i.codigo);
      const recuo = `style="padding-left:${(i.nivel - 1) * 18 + 10}px"`;
      corpo += i.folha
        ? `<tr class="folha" data-item="${esc(i.codigo)}"><td class="cod">${esc(i.codigo)}</td><td class="desc" ${recuo}>${esc(i.descricao)}</td>${linhaValores(pi)}<td>${pill(pi.status)}</td></tr>`
        : `<tr class="grupo"><td class="cod">${esc(i.codigo)}</td><td class="desc" ${recuo}>${esc(i.descricao)}</td>${linhaValores(pi)}<td></td></tr>`;
    }
  }

  alvo.innerHTML = `
    <div class="barra-ferr">
      <input type="search" id="busca" placeholder="Buscar código ou descrição" value="${esc(estado.busca)}" style="width:260px">
      <div class="seg" id="filtro">
        <button data-f="todos" class="${estado.filtro === 'todos' ? 'on' : ''}">Todos</button>
        <button data-f="desvio" class="${estado.filtro === 'desvio' ? 'on' : ''}">Atenção (${contagem.desvio})</button>
        <button data-f="estouro" class="${estado.filtro === 'estouro' ? 'on' : ''}">Prejuízo (${contagem.estouro})</button>
      </div>
      <button class="btn-txt" id="abrirTudo">abrir tudo</button><button class="btn-txt" id="fecharTudo">fechar tudo</button>
      <span class="mudo peq" style="margin-left:auto">Barra: preenchido = consumido · traço = meta · fim = custo cheio</span>
    </div>
    <div class="tabela-wrap"><table>
      <thead><tr><th>Cód.</th><th>Descrição</th><th class="num">Meta (R$)</th><th class="num">Comprometido</th><th class="num">Realizado</th><th class="num">Saldo</th><th>Consumo</th><th>Situação</th></tr></thead>
      <tbody>${corpo || '<tr><td colspan="8" class="vazio">Nenhum item com esse filtro.</td></tr>'}</tbody>
    </table></div>
    ${blocoVerbasInternas(obra, ps)}`;

  const rerender = () => abaMetas(alvo, obra, ps);
  const b = document.getElementById('busca');
  b.addEventListener('input', () => { estado.busca = b.value; rerender(); const nb = document.getElementById('busca'); nb.focus(); nb.setSelectionRange(nb.value.length, nb.value.length); });
  document.querySelectorAll('#filtro button').forEach((bt) => bt.addEventListener('click', () => { estado.filtro = bt.dataset.f; rerender(); }));
  document.getElementById('abrirTudo').onclick = () => { disciplinas.forEach((d) => estado.abertas.add(d.codigo)); rerender(); };
  document.getElementById('fecharTudo').onclick = () => { estado.abertas.clear(); rerender(); };
  alvo.querySelectorAll('tr.disc').forEach((tr) => tr.addEventListener('click', () => {
    const c = tr.dataset.disc;
    if (estado.abertas.has(c)) estado.abertas.delete(c); else estado.abertas.add(c);
    rerender();
  }));
  alvo.querySelectorAll('tr.folha[data-item]').forEach((tr) => tr.addEventListener('click', () => gavetaItem(obra.id, tr.dataset.item)));
  alvo.querySelectorAll('[data-interna]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    store.salvar(alternarVerbaInterna(store.obter(obra.id), b.dataset.interna));
    render();
  }));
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
function candidatosVerbaInterna(obra) {
  return folhas(obra).filter((f) => f.custo > 0 && f.venda <= Math.round(f.custo * 1.01) && !ehVerbaInterna(obra, f.codigo));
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

function abaApropriar(alvo, obra) {
  const pend = pendentes(obra);
  const feitas = obra.lancamentos.filter((l) => l.apropriadoPor);
  const porMotivo = {};
  for (const l of pend) (porMotivo[l.motivoPendencia || 'sem-codigo'] ??= []).push(l);
  alvo.innerHTML = `
    <p class="mudo">Notas que hoje não chegam a item nenhum do orçamento. Para cada uma, escolha o item (ou divida entre itens). O sistema sugere; quem decide é você.</p>
    ${pend.length ? Object.entries(porMotivo).map(([m, ls]) => `
      <div class="card" style="padding:0">
        <div style="padding:14px 14px 4px"><h2>${esc(MOTIVOS[m] || m)} <span class="mudo peq">· ${ls.length} · ${brl(ls.reduce((a, l) => a + l.valor, 0))}</span></h2></div>
        ${ls.map((l) => `<div class="cartao-pend">
          <div><div class="f">${esc(l.fornecedor || 'sem fornecedor')}</div>
          <div class="mudo peq">${l.documento ? `doc. ${esc(l.documento)} · ` : 'sem nº de documento · '}NOTAS linha ${l.linhaPlanilha}${l.codigoOriginal ? ` · código na planilha: <strong>${esc(l.codigoOriginal)}</strong>` : ''}${l.observacao ? ` · ${esc(l.observacao)}` : ''}</div></div>
          <div style="display:flex;gap:12px;align-items:center"><span class="num"><strong>${brl(l.valor)}</strong></span><button class="btn btn-nav" data-lanc="${esc(l.id)}">Apropriar</button></div>
        </div>`).join('')}
      </div>`).join('') : '<div class="card vazio">✓ Tudo apropriado. Todas as notas desta obra chegam a um item do orçamento.</div>'}
    ${feitas.length ? `<p class="mudo peq">${feitas.length} lançamento(s) já apropriados aqui. Aparecem no extrato de cada item com o nome de quem apropriou.</p>` : ''}`;
  alvo.querySelectorAll('[data-lanc]').forEach((b) => b.addEventListener('click', () => gavetaApropriar(obra.id, b.dataset.lanc)));
}

function abaLancamentos(alvo, obra) {
  const busca = semAcento(estado.buscaLanc);
  const ls = obra.lancamentos.filter((l) => estado.filtroDoc === 'todos' || l.statusDocumento === estado.filtroDoc).filter((l) => !busca || semAcento(`${l.fornecedor} ${l.documento} ${l.codigoOriginal} ${l.aplicacoes.map((a) => a.codigo).join(' ')} ${l.observacao}`).includes(busca));
  alvo.innerHTML = `
    <div class="barra-ferr"><input type="search" id="buscaL" placeholder="Fornecedor, documento ou código" value="${esc(estado.buscaLanc)}" style="width:300px">
      <div class="seg" id="filtroDoc">${[['todos', 'Todos'], ['nf', 'NF recebida'], ['provisorio', 'Código zero · provisório'], ['sem-documento', 'Código zero · sem documento']].map(([k, r]) => `<button data-fd="${k}" class="${estado.filtroDoc === k ? 'on' : ''}">${r}</button>`).join('')}</div>
      <span class="mudo peq">${ls.length} de ${obra.lancamentos.length} · todos vindos da aba NOTAS (linha indicada)</span></div>
    <div class="tabela-wrap"><table>
      <thead><tr><th class="num">Linha</th><th>Fornecedor</th><th>Documento</th><th>Situação</th><th class="num">Valor (R$)</th><th>Aplicação</th><th>Apropriado por</th></tr></thead>
      <tbody>${ls.map((l) => `<tr class="folha" data-lanc="${esc(l.id)}">
        <td class="num mudo">${l.linhaPlanilha ?? ''}</td><td>${esc(l.fornecedor)}</td><td>${esc(l.documento) || '<span class="mudo">—</span>'}</td>
        <td>${pill(l.statusDocumento, ROTULO_DOC[l.statusDocumento])}</td>
        <td class="num">${numero(l.valor)}</td>
        <td>${l.aplicacoes.length ? l.aplicacoes.map((a) => `${esc(a.codigo)}${l.aplicacoes.length > 1 ? ` <span class="mudo">(${numero(a.valor)})</span>` : ''}`).join(', ') : pill('acima-meta', 'para apropriar')}</td>
        <td class="mudo">${l.apropriadoPor ? `${esc(l.apropriadoPor)} · ${dataBR(l.apropriadoEm)}` : (l.aplicacoes.length ? 'planilha' : '')}</td></tr>`).join('')}</tbody>
    </table></div>`;
  const b = document.getElementById('buscaL');
  b.addEventListener('input', () => { estado.buscaLanc = b.value; abaLancamentos(alvo, obra); const nb = document.getElementById('buscaL'); nb.focus(); nb.setSelectionRange(nb.value.length, nb.value.length); });
  alvo.querySelectorAll('tr[data-lanc]').forEach((tr) => tr.addEventListener('click', () => gavetaApropriar(obra.id, tr.dataset.lanc)));
  alvo.querySelectorAll('[data-fd]').forEach((b) => b.addEventListener('click', () => { estado.filtroDoc = b.dataset.fd; abaLancamentos(alvo, obra); }));
}

// ---------- gavetas ----------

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
  const item = itemPorCodigo(obra, codigo);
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
        <div><div class="r">Saldo</div><div class="v ${p.saldo < 0 ? 'neg' : ''}">${brl(p.saldo)}</div></div>
      </div>
      <dl class="dl">
        <dt>Custo cheio (sem BDI)</dt><dd>${brl(item.custo)} <span class="mudo">· M.O. ${brl(item.custoMO)} · material ${brl(item.custoMat)}</span></dd>
        <dt>Meta</dt><dd>custo −${pct(obra.metaPct)} = ${brl(p.meta)}</dd>
        <dt>Preço de venda (com BDI)</dt><dd>${brl(item.venda)}</dd>
        <dt>Sobra até o custo cheio</dt><dd class="${p.saldoCusto < 0 ? 'neg' : ''}">${brl(p.saldoCusto)}</dd>
        <dt>Linha no Excel</dt><dd>ORÇAMENTO, linha ${item.linha}</dd>
      </dl>
      <div class="linha-doc">${p.interna
        ? '<span><strong>Verba interna:</strong> fora da meta de compras, orçada sem redução.</span>'
        : '<span>Conta na meta de compras.</span>'}
        <button class="btn-txt" id="togInterna">${p.interna ? 'voltar para a meta de compras' : 'tratar como verba interna'}</button></div>
      <div class="simula">
        <h3>Simular um pedido neste item <span class="provisorio">trava na meta + ${pct(REGRAS.toleranciaTrava)} · tolerância provisória</span></h3>
        <div style="display:flex;gap:8px;align-items:center"><span>R$</span><input type="text" id="simValor" placeholder="0,00" inputmode="decimal" style="width:140px"><span class="mudo peq">não grava nada</span></div>
        <div class="res" id="simRes"></div>
      </div>
      <h3>Extrato (${ext.length})</h3>
      ${ext.length ? `<div class="tabela-wrap"><table><thead><tr><th>Fornecedor</th><th>Doc.</th><th class="num">Valor (R$)</th><th></th></tr></thead><tbody>
        ${ext.map((e) => `<tr><td>${esc(e.lancamento.fornecedor)}<div class="mudo peq">${e.lancamento.linhaPlanilha ? `NOTAS linha ${e.lancamento.linhaPlanilha}` : ''}${e.rateado ? ' · rateado' : ''}${e.lancamento.apropriadoPor ? ` · apropriado por ${esc(e.lancamento.apropriadoPor)}` : ''}</div></td>
          <td>${esc(e.lancamento.documento) || '<span class="mudo">—</span>'}<div>${pill(e.lancamento.statusDocumento, ROTULO_DOC[e.lancamento.statusDocumento])}</div></td><td class="num">${numero(e.valor)}</td>
          <td><button class="btn-txt peq" data-corrigir="${esc(e.lancamento.id)}">corrigir</button></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="mudo">Nenhum lançamento neste item ainda.</p>'}
    </div>`);

  const sv = g.querySelector('#simValor');
  sv.addEventListener('input', () => {
    const v = lerValorDigitado(sv.value);
    const res = g.querySelector('#simRes');
    if (!Number.isFinite(v) || v <= 0) { res.innerHTML = ''; return; }
    const cv = avaliarPedidoCV(p, v, REGRAS.toleranciaTrava, nomesDosAvisos(obra));
    const ca = avaliarCompraCA(p, v, nomesDosAvisos(obra));
    const txtCV = {
      ok: 'Cabe na meta. Segue para a fila normal de aprovação.',
      alerta: `Passa da meta, mas fica dentro da tolerância (trava em ${brl(cv.limiteTrava)}). Segue, e ${lista(cv.avisar)} ${cv.avisar.length > 1 ? 'são avisados' : 'é avisado'}.`,
      autorizacao: `Passa de ${brl(cv.limiteTrava)} (meta + tolerância de ${pct(REGRAS.toleranciaTrava)}). Trava: só libera com autorização de ${cv.precisaAutorizacaoDe.join(' ou ')}.`,
    }[cv.nivel];
    res.innerHTML = `
      <div style="margin-bottom:6px"><strong>Pedido via Suprimentos (CV):</strong> ${pill(cv.nivel, { ok: 'Ok', alerta: 'Alerta', autorizacao: 'Precisa de autorização' }[cv.nivel])}</div>
      <div class="peq">${txtCV} Saldo: <span class="nw">${brl(cv.saldoAntes)}</span> → <strong class="nw ${cv.saldoDepois < 0 ? 'neg' : ''}">${brl(cv.saldoDepois)}</strong></div>
      <div class="peq mudo" style="margin-top:6px"><strong>Se for compra já feita (CA):</strong> entra sem travar${ca.avisar.length ? `, marcada como "${ROTULO_STATUS[ca.desvio].toLowerCase()}", e ${lista(ca.avisar)} ${ca.avisar.length > 1 ? 'são avisados' : 'é avisado'}.` : '.'}</div>`;
  });
  g.querySelectorAll('[data-corrigir]').forEach((b) => b.addEventListener('click', () => gavetaApropriar(obraId, b.dataset.corrigir)));
  g.querySelector('#togInterna').onclick = () => {
    store.salvar(alternarVerbaInterna(store.obter(obraId), codigo));
    render();
    gavetaItem(obraId, codigo);
  };
}

function gavetaAvisos(obraId) {
  const obra = store.obter(obraId);
  let lista = obra.avisos.destinatarios.map((d) => ({ ...d }));
  const g = abrirGaveta(`
    <header><div><div class="mudo peq">${esc(obra.nome)}</div><h2>Quem recebe os avisos</h2>
      <div class="mudo peq">Quando um item passa da meta (pedido CV ou compra CA já feita).</div></div><button class="fechar" aria-label="Fechar">×</button></header>
    <div class="corpo">
      <p class="mudo peq">Começa com Marcelo e Mariana (os mais importantes no processo, segundo o Pietro), Pietro e Anderson. Preencha os e-mails da empresa; eles ficam só neste navegador. Dá para incluir mais pessoas. <strong>Nesta fase os avisos ainda não são enviados</strong>: o envio por e-mail e WhatsApp entra com o servidor, na fase 2. A lista já fica pronta.</p>
      <div id="dests"></div>
      <button class="btn-txt" id="maisDest">+ incluir pessoa</button>
      <div id="erroDest"></div>
    </div>
    <div class="pe linha-acoes"><button class="btn" id="cancDest">Cancelar</button><button class="btn btn-pri" id="salvaDest">Salvar</button></div>`);
  const el = g.querySelector('#dests');
  const desenhar = () => {
    el.innerHTML = lista.map((d, i) => `<div class="dest-lin">
      <input type="text" data-i="${i}" data-k="nome" value="${esc(d.nome)}" placeholder="Nome">
      <input type="text" data-i="${i}" data-k="email" value="${esc(d.email)}" placeholder="email@empresa.com.br" inputmode="email">
      <button class="x" data-rm="${i}" title="Remover">×</button></div>`).join('');
    el.querySelectorAll('input').forEach((inp) => inp.addEventListener('input', () => { lista[Number(inp.dataset.i)][inp.dataset.k] = inp.value; }));
    el.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { lista.splice(Number(b.dataset.rm), 1); desenhar(); }));
  };
  desenhar();
  g.querySelector('#maisDest').onclick = () => { lista.push({ nome: '', email: '' }); desenhar(); el.querySelector(`[data-i="${lista.length - 1}"]`)?.focus(); };
  g.querySelector('#cancDest').onclick = fecharGaveta;
  g.querySelector('#salvaDest').onclick = () => {
    try {
      store.salvar(definirDestinatarios(store.obter(obraId), lista));
      render();
    } catch (e) {
      g.querySelector('#erroDest').innerHTML = `<div class="erros">${esc(e.message)}</div>`;
    }
  };
}

function gavetaApropriar(obraId, lancId) {
  const obra = store.obter(obraId);
  const l = obra.lancamentos.find((x) => x.id === lancId);
  const ps = posicoes(obra);
  const fs = folhas(obra);
  const rotulo = (f) => `${f.codigo} — ${f.descricao}`;
  const codigoDeRotulo = (s) => String(s || '').split(' — ')[0].trim();
  let linhas = l.aplicacoes.length ? l.aplicacoes.map((a) => ({ codigo: a.codigo, valorTxt: numero(a.valor) })) : [{ codigo: '', valorTxt: numero(l.valor) }];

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
        <dt>Origem</dt><dd>aba NOTAS, linha ${l.linhaPlanilha ?? '—'}</dd>
        <dt>Código na planilha</dt><dd>${l.codigoOriginal ? esc(l.codigoOriginal) : '<span class="mudo">vazio</span>'}${l.motivoPendencia ? ` <span class="mudo">· ${esc(MOTIVOS[l.motivoPendencia] || '')}</span>` : ''}</dd>
        ${l.observacao ? `<dt>Observação</dt><dd>${esc(l.observacao)}</dd>` : ''}
        ${l.documentoAlteradoPor ? `<dt>Documento conferido por</dt><dd>${esc(l.documentoAlteradoPor)} · ${dataBR(l.documentoAlteradoEm)}</dd>` : ''}
        ${l.apropriadoPor ? `<dt>Apropriado por</dt><dd>${esc(l.apropriadoPor)} · ${dataBR(l.apropriadoEm)}</dd>` : ''}
      </dl>
      <div class="linha-doc"><strong>Documento:</strong>
        <select id="selDoc">${Object.entries(ROTULO_DOC).map(([k, r]) => `<option value="${k}" ${l.statusDocumento === k ? 'selected' : ''}>${r} (${DICA_DOC[k]})</option>`).join('')}</select>
        <button class="btn" id="salvaDoc">Salvar situação</button><span class="mudo peq" id="msgDoc">quem confere: ${esc(REGRAS.conferenteDocumentos)}</span></div>
      ${historico.length ? `<h3>Este fornecedor já foi lançado em</h3><div class="chips">${historico.map((h) => `<button class="chip" data-sug="${esc(h.codigo)}">${esc(rotulo(itemPorCodigo(obra, h.codigo)))} <span class="mudo">· ${h.n}×</span></button>`).join('')}</div>` : ''}
      ${sugestoes.length ? `<h3>${historico.length ? 'Outras sugestões' : 'Sugestões'}</h3><div class="chips">${sugestoes.slice(0, 10).map((c) => `<button class="chip" data-sug="${esc(c)}">${esc(rotulo(itemPorCodigo(obra, c)))}</button>`).join('')}</div>` : ''}
      <h3>Em qual item entra?</h3>
      <datalist id="dlItens">${fs.map((f) => `<option value="${esc(rotulo(f))}"></option>`).join('')}</datalist>
      <div id="linhas"></div>
      <button class="btn-txt" id="maisUma">+ dividir com outro item</button>
      <div id="fecha"></div>
      <div class="campo"><label for="quem">Quem está apropriando</label><input type="text" id="quem" value="${esc(store.usuario())}" placeholder="Seu nome"></div>
      <div id="erroAprop"></div>
    </div>
    <div class="pe linha-acoes"><button class="btn" id="cancelaAp">Cancelar</button><button class="btn btn-pri" id="gravaAp">Gravar apropriação</button></div>`);

  const elLinhas = g.querySelector('#linhas');
  const ler = () => linhas.map((x) => ({ codigo: x.codigo, valor: lerValorDigitado(x.valorTxt) }));

  const desenharLinhas = () => {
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
    elLinhas.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { linhas.splice(Number(b.dataset.rm), 1); desenharLinhas(); }));
    atualizar();
  };

  const atualizar = () => {
    const apl = ler();
    const soma = apl.reduce((a, x) => a + (Number.isFinite(x.valor) ? x.valor : 0), 0);
    const falta = l.valor - soma;
    g.querySelector('#fecha').innerHTML = falta === 0
      ? `<div class="fecha ok">✓ Fecha com o documento: ${brl(l.valor)}</div>`
      : `<div class="fecha nok">${falta > 0 ? `Faltam ${brl(falta)}` : `Passou ${brl(-falta)}`} para fechar com o documento (${brl(l.valor)}).</div>`;
    apl.forEach((x, i) => {
      const el = g.querySelector(`#imp${i}`);
      const p = ps.get(x.codigo);
      const it = itemPorCodigo(obra, x.codigo);
      if (!el) return;
      if (!x.codigo) { el.textContent = ''; return; }
      if (!it) { el.innerHTML = '<span class="neg">Código não existe nesta obra.</span>'; return; }
      if (!it.folha) { el.innerHTML = '<span class="neg">É um grupo: escolha um item dentro dele.</span>'; return; }
      const jaAqui = l.aplicacoes.filter((a) => a.codigo === x.codigo).reduce((a, b) => a + b.valor, 0);
      const depois = p.saldo + jaAqui - (Number.isFinite(x.valor) ? x.valor : 0);
      el.innerHTML = `Saldo de ${esc(x.codigo)}: <span class="nw">${brl(p.saldo)}</span> → <strong class="nw ${depois < 0 ? 'neg' : ''}">${brl(depois)}</strong>`;
    });
  };

  g.querySelectorAll('[data-sug]').forEach((b) => b.addEventListener('click', () => {
    const vazia = linhas.find((x) => !x.codigo);
    if (vazia) vazia.codigo = b.dataset.sug;
    else {
      const soma = ler().reduce((a, x) => a + (Number.isFinite(x.valor) ? x.valor : 0), 0);
      linhas.push({ codigo: b.dataset.sug, valorTxt: numero(Math.max(0, l.valor - soma)) });
    }
    desenharLinhas();
  }));
  g.querySelector('#maisUma').onclick = () => {
    const soma = ler().reduce((a, x) => a + (Number.isFinite(x.valor) ? x.valor : 0), 0);
    linhas.push({ codigo: '', valorTxt: numero(Math.max(0, l.valor - soma)) });
    desenharLinhas();
  };
  g.querySelector('#cancelaAp').onclick = fecharGaveta;
  g.querySelector('#salvaDoc').onclick = () => {
    const quem = g.querySelector('#quem').value.trim();
    if (!quem) { g.querySelector('#msgDoc').innerHTML = '<span class="neg">Preencha "Quem está apropriando" abaixo.</span>'; return; }
    store.definirUsuario(quem);
    store.salvar(definirStatusDocumento(store.obter(obraId), l.id, g.querySelector('#selDoc').value, quem));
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
    const nova = apropriar(obra, l.id, apl, quem);
    store.salvar(nova);
    render();
  };
  desenharLinhas();
}
