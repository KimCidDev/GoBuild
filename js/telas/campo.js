// A obra no celular: primeira tela da fase de fevereiro. Em desenvolvimento, fora do site publicado.
// Hoje lê a obra deste navegador; com o banco de dados, cada pessoa da obra vê a dela no próprio telefone.
import { visaoDaObra, textoDaCompra, ROTULO_CAMPO } from '../domain/campo.js';
import { FORMAS_PAGAMENTO } from '../domain/obra.js';
import { brl, lerValorDigitado } from '../domain/dinheiro.js';
import { semAcento } from '../domain/texto.js';
import { store } from '../store.js';
import { esc, cls, ligarBusca } from '../ui/html.js';

let busca = '';
export function viewCampo({ app, id, gaveta }) {
  const obra = store.obter(id);
  if (!obra) { app.innerHTML = '<div class="vazio">Obra não encontrada.</div>'; return; }
  const v = visaoDaObra(obra), b = semAcento(busca), todos = v.etapas.flatMap((e) => e.itens);
  const conta = (c) => todos.filter((i) => i.cor === c).length;
  const linha = (i) => `<button class="campo-item c-${cls(i.cor)}" data-item="${esc(i.codigo)}"><span class="campo-nome">${esc(i.descricao)}</span>
    <span class="campo-saldo">${i.cor === 'passou' ? `passou ${brl(-i.saldo)}` : brl(i.saldo)}</span><span class="campo-gasto">já gastou ${brl(i.gasto)}</span><span class="campo-cor">${ROTULO_CAMPO[i.cor]}</span></button>`;
  const etapas = v.etapas.map((e) => ({ ...e, itens: e.itens.filter((i) => !b || semAcento(`${i.descricao} ${e.descricao}`).includes(b)) })).filter((e) => e.itens.length);
  app.innerHTML = `<div class="campo-tela"><h1>${esc(v.nome)}</h1><p class="mudo">Quanto ainda pode gastar em cada item.</p>
    <div class="campo-resumo"><span class="c-passou">${conta('passou')} passaram</span><span class="c-acabando">${conta('acabando')} acabando</span><span class="c-livre">${conta('livre')} livres</span></div>
    <input type="search" id="buscaCampo" placeholder="O que vai comprar? Ex.: tinta" value="${esc(busca)}">
    ${etapas.map((e) => `<details ${b || e.itens.some((i) => i.cor === 'passou') ? 'open' : ''}><summary>${esc(e.descricao)} <span class="mudo peq">${e.itens.length}</span></summary>${e.itens.map(linha).join('')}</details>`).join('') || '<div class="vazio">Nada com esse nome. Fala com o escritório antes de comprar.</div>'}</div>`;
  ligarBusca('buscaCampo', (x) => { busca = x; viewCampo({ app, id, gaveta }); });
  app.querySelectorAll('[data-item]').forEach((bt) => bt.addEventListener('click', () => comprei(obra, todos.find((i) => i.codigo === bt.dataset.item), gaveta)));
}

function comprei(obra, item, gaveta) {
  const g = gaveta.abrirGaveta(`<header><div><div class="mudo peq">${ROTULO_CAMPO[item.cor]} · saldo ${brl(item.saldo)}</div><h2>${esc(item.descricao)}</h2></div><button class="fechar" aria-label="Fechar">×</button></header>
    <div class="corpo campo-form"><h3>Comprei para este item</h3>
      <label>Valor<input type="text" inputmode="decimal" id="cpValor" placeholder="0,00"></label><div id="cpAviso" class="peq"></div>
      <label>Onde comprou<input type="text" id="cpOnde"></label>
      <label>Pagou com<select id="cpForma"><option value="">escolha…</option>${Object.entries(FORMAS_PAGAMENTO).map(([k, r]) => `<option value="${k}">${esc(r)}</option>`).join('')}</select></label>
      <label class="lin"><input type="checkbox" id="cpNota"> Tenho a nota (mando a foto em seguida)</label>
      <button class="btn btn-pri" id="cpGera">Montar o aviso para a Ana</button><div id="cpRes"></div></div>`);
  const $ = (q) => g.querySelector(q);
  $('#cpValor').addEventListener('input', () => { const x = lerValorDigitado($('#cpValor').value); $('#cpAviso').innerHTML = Number.isFinite(x) && x > item.saldo ? `<span class="neg">Passa do saldo em ${brl(x - Math.max(item.saldo, 0))}. Fala com o escritório antes.</span>` : ''; });
  $('#cpGera').onclick = () => {
    try {
      const t = textoDaCompra(obra, { codigo: item.codigo, valor: lerValorDigitado($('#cpValor').value), fornecedor: $('#cpOnde').value, formaPagamento: $('#cpForma').value, temNota: $('#cpNota').checked });
      $('#cpRes').innerHTML = `<pre class="campo-aviso">${esc(t)}</pre><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(t)}">Abrir no WhatsApp</a>`;
    } catch (e) { $('#cpRes').innerHTML = `<div class="erros">${esc(e.message)}</div>`; }
  };
}
