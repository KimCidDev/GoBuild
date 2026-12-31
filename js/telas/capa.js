// Capa geral (ata 14/12): antes de entrar numa obra — Obras, Orçamentos, Clientes e Fornecedores.
// Clientes e fornecedores são cadastros gerais, sem duplicar por obra.
import { totaisDaObra, folhas, posicoes, folhasDaMeta, TIPOS_OBRA } from '../domain/obra.js';
import { criarCliente, criarFornecedor, salvarNaLista, fornecedoresGerais } from '../domain/cadastros.js';
import { vinculosPorChave, situacaoDaNota } from '../domain/notas.js';
import { brl, numero } from '../domain/dinheiro.js';
import { semAcento } from '../domain/texto.js';
import { PAPEIS, vePrecoDeVenda } from '../domain/hoje.js';
import { store } from '../store.js';
import { esc, pct, dataBR, ligarBusca, fmtDoc } from '../ui/html.js';

let busca = { clientes: '', fornecedores: '' };
let editando = { clientes: null, fornecedores: null }; // id em edição, 'novo' ou null

const migalha = (titulo) => `<div class="mudo peq"><a href="#/">Início</a> › ${esc(titulo)}</div>`;

// Resumo gerencial de uma obra (sugestão da ata para o painel geral: meta, realizado,
// comprometido, saldo e principais desvios).
function resumoObra(o) {
  const t = totaisDaObra(o);
  const ps = posicoes(o);
  const fs = folhasDaMeta(o);
  const desvios = fs.filter((f) => ['acima-meta', 'estouro'].includes(ps.get(f.codigo).status)).length;
  const prejuizo = fs.filter((f) => ps.get(f.codigo).status === 'estouro').length;
  return { t, desvios, prejuizo };
}

function local(o) {
  const c = o.cadastro || {};
  const partes = [c.local, [c.cidade, c.uf].filter(Boolean).join('/')].filter(Boolean);
  return partes.join(' · ') || o.endereco || '';
}

function tabelaObras(obras) {
  const clientes = new Map(store.clientes().map((c) => [c.id, c.nome]));
  return `<div class="tabela-wrap"><table data-tabela="obras">
    <thead><tr><th>Obra</th><th class="num">Meta (R$)</th><th class="num">Realizado</th><th class="num">Comprometido</th><th class="num">Disponível</th><th class="num">Itens com desvio</th><th class="num">Para apropriar</th></tr></thead>
    <tbody>${obras.map((o) => {
      const { t, desvios, prejuizo } = resumoObra(o);
      const c = o.cadastro || {};
      return `<tr class="folha" data-ir="#/obra/${encodeURIComponent(o.id)}">
        <td><strong>${esc(o.nome)}</strong>${o.treino ? ' <span class="pill s-perto">treino</span>' : ''}<div class="mudo peq">${[c.tipo ? (c.tipo === 'outro' ? c.tipoOutro || 'Outro' : TIPOS_OBRA[c.tipo]) : '', clientes.get(c.clienteId), local(o)].filter(Boolean).map(esc).join(' · ') || 'cadastro da obra incompleto'}</div></td>
        <td class="num">${numero(t.meta)}</td><td class="num">${numero(t.realizado)}</td><td class="num">${t.comprometido ? numero(t.comprometido) : '<span class="mudo">—</span>'}</td>
        <td class="num ${t.saldo < 0 ? 'neg' : ''}">${numero(t.saldo)}</td>
        <td class="num">${desvios ? `<span class="${prejuizo ? 'neg' : ''}">${desvios}${prejuizo ? ` · ${prejuizo} em prejuízo` : ''}</span>` : '<span class="mudo">—</span>'}</td>
        <td class="num">${t.nPendentes ? `${t.nPendentes} · ${brl(t.pendente)}` : '<span class="mudo">—</span>'}</td></tr>`;
    }).join('')}</tbody></table></div>`;
}

function ligarLinhas(app, ir) {
  app.querySelectorAll('[data-ir]').forEach((el) => el.addEventListener('click', () => ir(el.dataset.ir)));
}

export function viewCapa({ app, ir }) {
  const obras = store.listar();
  const forn = fornecedoresGerais(obras, store.fornecedores());
  const vinc = vinculosPorChave(obras.filter((o) => !o.treino));
  const nNotas = store.notas().filter((n) => situacaoDaNota(n, vinc, store.empresa().cnpj || '') === 'conferir').length;
  const cartoes = [
    ['#/obras', 'Obras', `${obras.length} ${obras.length === 1 ? 'obra' : 'obras'}`, 'Escopo, cronograma, metas, curva ABC e apropriações de cada obra.'],
    ['#/orcamentos', 'Orçamentos', `${obras.length} importado${obras.length === 1 ? '' : 's'}`, 'O orçamento continua no Excel. Importe a planilha aprovada para criar a obra.'],
    ['#/notas', 'Notas fiscais', nNotas ? `${nNotas} para conferir` : `${store.notas().length} recebida${store.notas().length === 1 ? '' : 's'}`, 'Notas da SEFAZ e dos fornecedores (XML), ligadas às compras sem o Conta Azul.'],
    ['#/clientes', 'Clientes', `${store.clientes().length} cadastrado${store.clientes().length === 1 ? '' : 's'}`, 'Cadastro geral, usado por todas as obras.'],
    ['#/fornecedores', 'Fornecedores', `${forn.length} no total`, 'Cadastro geral + quem já aparece nas compras de todas as obras.'],
    ['#/copia', 'Cópia e treino', 'Guardar, levar e praticar', 'Cópia de segurança, passar a obra para outro computador e obra de treino.'],
  ];
  if (store.areaPresa() && !vePrecoDeVenda(store.equipe())) cartoes.splice(cartoes.findIndex((c) => c[0] === '#/orcamentos'), 1);
  app.innerHTML = `
    <div class="cab-capa"><h1>Início</h1>${store.areaPresa() ? `<span class="peq mudo">${esc(store.identidade().nome)} · ${esc(PAPEIS[store.equipe()].rotulo)}</span>` : `<label class="peq mudo">Quem está usando <select id="papelCapa">${Object.entries(PAPEIS).map(([k, p]) => `<option value="${k}" ${store.equipe() === k ? 'selected' : ''}>${esc(p.quem)} · ${esc(p.rotulo)}</option>`).join('')}</select></label>`}</div>
    <div class="capa">${cartoes.map(([h, t, n, d]) => `<a class="card capa-card" href="${h}"><div class="r">${t}</div><div class="v">${esc(n)}</div><div class="d">${esc(d)}</div></a>`).join('')}</div>
    ${obras.length ? `<h2 class="sec">Painel geral das obras <span class="provisorio">sugestão para validar</span></h2>
      <div class="card">${tabelaObras(obras)}</div>` : `<div class="card vazio">Nenhuma obra ainda. Comece em <a href="#/orcamentos">Orçamentos</a>, importando a planilha aprovada.</div>`}`;
  if (document.getElementById('papelCapa')) document.getElementById('papelCapa').onchange = (e) => store.definirEquipe(e.target.value);
  ligarLinhas(app, ir);
}

export function viewObras({ app, ir }) {
  const obras = store.listar();
  app.innerHTML = `${migalha('Obras')}<h1>Obras</h1>
    ${obras.length ? `<div class="card">${tabelaObras(obras)}</div>` : ''}
    <p class="mudo">Para criar uma obra, importe o orçamento aprovado em <a href="#/orcamentos">Orçamentos</a>. Tipo, local, pavimentos e início da obra ficam em <em>Configurações → Cadastro da obra</em>.</p>`;
  ligarLinhas(app, ir);
}

export function viewOrcamentos({ app, ir, importarArquivo, atualizando, cancelarAtualizar }) {
  const obras = store.listar();
  app.innerHTML = `${migalha('Orçamentos')}<h1>Orçamentos</h1>
    <p class="mudo">O orçamento continua sendo feito no Excel. A planilha é a base: o sistema confere os totais e cria a obra a partir dela, e nunca escreve no arquivo. Mudou o orçamento? Traga a planilha de novo e a mesma obra é atualizada.</p>
    ${obras.length ? `<div class="card"><div class="tabela-wrap"><table data-tabela="orcamentos">
      <thead><tr><th>Obra</th><th>Planilha</th><th class="num">Itens</th><th class="num">Custo (R$)</th>${vePrecoDeVenda(store.equipe()) ? '<th class="num">Venda (R$)</th>' : ''}<th class="num">Meta</th><th>Importada</th></tr></thead>
      <tbody>${obras.map((o) => {
        const fs = folhas(o);
        return `<tr class="folha" data-ir="#/obra/${encodeURIComponent(o.id)}/orcamento"><td><strong>${esc(o.nome)}</strong></td><td class="mudo">${esc(o.origem?.arquivo || '')}</td>
          <td class="num">${fs.length}</td><td class="num">${numero(fs.reduce((a, f) => a + f.custo, 0))}</td>${vePrecoDeVenda(store.equipe()) ? `<td class="num">${numero(fs.reduce((a, f) => a + f.venda, 0))}</td>` : ''}
          <td class="num">custo −${pct(o.metaPct)}</td><td class="mudo">${dataBR(o.criadaEm)}</td></tr>`;
      }).join('')}</tbody></table></div></div>` : ''}
    ${atualizando ? `<div class="sugere" style="margin-bottom:10px"><span>Escolha a planilha atualizada de <strong>${esc(atualizando)}</strong>. As compras da obra continuam.</span><button class="btn-txt peq" id="cancAt">é outra obra</button></div>` : ''}
    <label class="solta" id="solta">
      <strong>${atualizando ? 'Trazer a planilha atualizada' : 'Importar orçamento'}</strong>
      <span class="mudo">Arraste o arquivo .xlsx aqui ou clique para escolher</span>
      <input type="file" id="arquivo" accept=".xlsx,.xlsm,.xls" hidden>
    </label>
    <div class="privado">🔒 <span>${store.identidade() ? 'O arquivo Excel é lido aqui e não sai deste computador. O orçamento importado vai para o banco da Go!, só para a equipe.' : 'O arquivo é lido aqui mesmo, neste navegador. Nada é enviado para servidor nenhum nesta fase.'}</span></div>
    <div id="msg"></div>`;
  ligarLinhas(app, ir);
  document.getElementById('cancAt')?.addEventListener('click', cancelarAtualizar);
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

// ----- cadastros gerais (mesmo formulário para clientes e fornecedores) -----
const CAMPOS = {
  clientes: [['nome', 'Nome / razão social'], ['documento', 'CNPJ ou CPF'], ['contato', 'Contato'], ['telefone', 'Telefone'], ['email', 'E-mail'], ['observacao', 'Observação']],
  fornecedores: [['nome', 'Razão social'], ['nomeFantasia', 'Nome fantasia'], ['documento', 'CNPJ ou CPF'], ['categoria', 'Categoria (ex.: tintas, elétrica)'], ['contato', 'Contato'], ['telefone', 'Telefone'], ['email', 'E-mail para pedir boleto'], ['observacao', 'Observação']],
};

function formulario(tipo, reg) {
  return `<div class="card form-cad" id="formCad"><h2>${reg?.id ? 'Editar' : 'Novo'} ${tipo === 'clientes' ? 'cliente' : 'fornecedor'}</h2>
    <div class="grade-campos">${CAMPOS[tipo].map(([k, r]) => `<div class="campo"><label for="f-${k}">${r}</label><input type="text" id="f-${k}" value="${esc(reg?.[k] || '')}"></div>`).join('')}</div>
    <div id="erroCad"></div>
    <div class="linha-acoes"><button class="btn" id="cancCad">Cancelar</button><button class="btn btn-pri" id="salvaCad">Salvar</button></div></div>`;
}

function ligarFormulario(tipo, reg, redesenhar) {
  const form = document.getElementById('formCad');
  if (!form) return;
  document.getElementById('cancCad').onclick = () => { editando[tipo] = null; redesenhar(); };
  document.getElementById('salvaCad').onclick = () => {
    const dados = Object.fromEntries(CAMPOS[tipo].map(([k]) => [k, document.getElementById(`f-${k}`).value]));
    try {
      const novo = tipo === 'clientes' ? criarCliente(dados, reg?.id) : criarFornecedor(dados, reg?.id);
      if (tipo === 'clientes') store.gravarClientes(salvarNaLista(store.clientes(), novo));
      else store.gravarFornecedores(salvarNaLista(store.fornecedores(), novo));
      editando[tipo] = null; redesenhar();
    } catch (e) { document.getElementById('erroCad').innerHTML = `<div class="erros">${esc(e.message)}</div>`; }
  };
  form.querySelector('input')?.focus();
}

export function viewClientes(ctx) {
  const { app } = ctx;
  const todos = store.clientes();
  const obras = store.listar();
  const b = semAcento(busca.clientes);
  const lista = todos.filter((c) => !b || semAcento(`${c.nome} ${c.documento} ${c.contato}`).includes(b));
  const emEdicao = editando.clientes === 'novo' ? {} : todos.find((c) => c.id === editando.clientes);
  app.innerHTML = `${migalha('Clientes')}<h1>Clientes</h1>
    <p class="mudo">Cadastro geral: um cliente pode ter várias obras. A obra é ligada ao cliente em <em>Configurações → Cadastro da obra</em>.</p>
    ${emEdicao ? formulario('clientes', emEdicao) : ''}
    <div class="barra-ferr"><input type="search" id="buscaCli" placeholder="Buscar cliente" value="${esc(busca.clientes)}" style="width:260px">
      <button class="btn btn-pri" id="novoCad">+ Novo cliente</button></div>
    ${lista.length ? `<div class="tabela-wrap"><table data-tabela="clientes">
      <thead><tr><th>Cliente</th><th>CNPJ/CPF</th><th>Contato</th><th>Telefone</th><th>E-mail</th><th class="num">Obras</th><th></th></tr></thead>
      <tbody>${lista.map((c) => `<tr><td><strong>${esc(c.nome)}</strong></td><td class="mudo">${esc(fmtDoc(c.documento || ''))}</td><td>${esc(c.contato)}</td><td>${esc(c.telefone)}</td><td>${esc(c.email)}</td>
        <td class="num">${obras.filter((o) => o.cadastro?.clienteId === c.id).length || '<span class="mudo">—</span>'}</td>
        <td><button class="btn-txt peq" data-editar="${esc(c.id)}">editar</button></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="card vazio">Nenhum cliente cadastrado ainda.</div>'}`;
  const redesenhar = () => viewClientes(ctx);
  ligarFormulario('clientes', emEdicao, redesenhar);
  document.getElementById('novoCad').onclick = () => { editando.clientes = 'novo'; redesenhar(); };
  app.querySelectorAll('[data-editar]').forEach((bt) => bt.addEventListener('click', () => { editando.clientes = bt.dataset.editar; redesenhar(); }));
  ligarBusca('buscaCli', (v) => { busca.clientes = v; redesenhar(); });
}

export function viewFornecedores(ctx) {
  const { app } = ctx;
  const obras = store.listar();
  const cadastrados = store.fornecedores();
  const todos = fornecedoresGerais(obras, cadastrados);
  const b = semAcento(busca.fornecedores);
  const lista = todos.filter((f) => !b || semAcento(`${f.nome} ${f.cadastro?.nome || ''} ${f.cadastro?.nomeFantasia || ''} ${f.cadastro?.categoria || ''} ${f.cadastro?.documento || ''}`).includes(b));
  const emEdicao = editando.fornecedores === 'novo' ? {} : (cadastrados.find((c) => c.id === editando.fornecedores) || (editando.fornecedores?.startsWith('chave:') ? { nomeFantasia: todos.find((f) => `chave:${f.chave}` === editando.fornecedores)?.nome } : null));
  app.innerHTML = `${migalha('Fornecedores')}<h1>Fornecedores</h1>
    <p class="mudo">Cadastro geral + todos os nomes que aparecem nas compras das obras, juntados pelo nome. Com a leitura das NFs (próximas fases), entra aqui o histórico de preço por produto entre fornecedores e obras.</p>
    ${emEdicao ? formulario('fornecedores', emEdicao) : ''}
    <div class="barra-ferr"><input type="search" id="buscaFor" placeholder="Razão social, fantasia ou CNPJ" value="${esc(busca.fornecedores)}" style="width:260px">
      <span class="mudo peq">${cadastrados.length} cadastrados · ${todos.length} no total</span>
      <button class="btn btn-pri" id="novoCad" style="margin-left:auto">+ Novo fornecedor</button></div>
    <div class="tabela-wrap"><table data-tabela="fornecedores">
      <thead><tr><th>Fornecedor</th><th>Cadastro</th><th class="num">Obras</th><th class="num">Compras</th><th class="num">Total (R$)</th><th class="num">Sem NF (R$)</th><th></th></tr></thead>
      <tbody>${lista.map((f) => `<tr><td><strong>${esc(f.nome)}</strong>${f.cadastro?.nomeFantasia && f.cadastro.nome !== f.cadastro.nomeFantasia ? `<div class="peq">${esc(f.cadastro.nome)}${f.cadastro.documento ? ` · ${esc(fmtDoc(f.cadastro.documento))}` : ''}</div>` : ''}${f.obras.size ? `<div class="mudo peq">${[...f.obras.values()].slice(0, 3).map(esc).join(', ')}${f.obras.size > 3 ? '…' : ''}</div>` : ''}</td>
        <td>${f.cadastro ? `<span class="pill s-nf">cadastrado</span> <span class="mudo peq">${esc(f.cadastro.categoria || '')}</span>` : '<span class="mudo peq">só nas compras</span>'}</td>
        <td class="num">${f.obras.size || '<span class="mudo">—</span>'}</td><td class="num">${f.n || '<span class="mudo">—</span>'}</td><td class="num">${f.total ? numero(f.total) : '<span class="mudo">—</span>'}</td>
        <td class="num ${f.semNF ? 'neg' : 'mudo'}">${f.semNF ? numero(f.semNF) : '—'}</td>
        <td><button class="btn-txt peq" data-editar="${esc(f.cadastro ? f.cadastro.id : `chave:${f.chave}`)}">${f.cadastro ? 'editar' : 'cadastrar'}</button></td></tr>`).join('')}</tbody>
    </table></div>`;
  const redesenhar = () => viewFornecedores(ctx);
  ligarFormulario('fornecedores', emEdicao?.id ? emEdicao : emEdicao, redesenhar);
  document.getElementById('novoCad').onclick = () => { editando.fornecedores = 'novo'; redesenhar(); };
  app.querySelectorAll('[data-editar]').forEach((bt) => bt.addEventListener('click', () => { editando.fornecedores = bt.dataset.editar; redesenhar(); window.scrollTo(0, 0); }));
  ligarBusca('buscaFor', (v) => { busca.fornecedores = v; redesenhar(); });
}
