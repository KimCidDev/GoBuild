// Cópia de segurança, passagem de obra entre computadores e obra de treino (enquanto não há servidor).
import { montarCopia, lerCopia, compararCopia, juntarLista, obraDeTreino } from '../domain/copia.js';
import { store } from '../store.js';
import { esc, dataBR, baixarArquivo } from '../ui/html.js';

const nomeArq = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '-').slice(0, 50) || 'obra';
const carimbo = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16).replace('T', '_').replace(':', 'h'); };

export function baixarObra(obra) {
  const cli = store.clientes().filter((c) => c.id === obra.cadastro?.clienteId);
  baixarArquivo(`GoBuild_${nomeArq(obra.nome)}_${carimbo()}.json`, JSON.stringify(montarCopia({ obras: [obra], clientes: cli, fornecedores: store.fornecedores() }, store.usuario())), 'application/json');
  store.marcarCopia([obra.id]);
}

const SITUACAO = {
  nova: ['Não existe aqui', 's-ok'], igual: ['Igual à daqui', 's-semdata'],
  'mais-nova': ['Mais nova que a daqui', 's-ok'], 'mais-antiga': ['MAIS ANTIGA que a daqui', 's-estouro'],
};

export function viewCopia({ app, ir }) {
  const obras = store.listar(), equipe = !!store.identidade();
  app.innerHTML = `<div class="mudo peq"><a href="#/">Início</a> › Cópia e treino</div><h1>Cópia de segurança e treino</h1>
    <p class="mudo">${equipe ? 'Os dados da equipe ficam no banco da Go! e aparecem para todos. A cópia é uma garantia a mais: baixe uma por semana.' : 'Nesta fase os dados ficam só neste navegador. Baixe uma cópia no fim do dia: ela também leva a obra para outro computador.'}</p>
    <div class="grade-2">
      <div class="card"><h2>Guardar uma cópia</h2>
        <button class="btn btn-pri" id="baixaTudo" ${obras.length ? '' : 'disabled'}>⬇ Baixar cópia de tudo</button>
        <p class="mudo peq">Obras, clientes, fornecedores e notas. O arquivo tem os valores da empresa: guarde na pasta da Go!, não mande em grupo.</p>
        ${obras.length ? `<h3>Só uma obra</h3>${obras.map((o) => `<div class="lin-obra"><span>${esc(o.nome)}<span class="mudo peq"> · ${o.alteradaEm ? `mudou em ${dataBR(o.alteradaEm)}${o.alteradaPor ? ` por ${esc(o.alteradaPor)}` : ''}` : 'sem mudanças'}</span></span><button class="btn-txt peq" data-baixa="${esc(o.id)}">baixar</button></div>`).join('')}` : ''}</div>
      <div class="card"><h2>Trazer uma cópia</h2>
        <label class="solta solta-menor"><strong>Escolher o arquivo da cópia</strong><span class="mudo">GoBuild_….json</span><input type="file" id="arqCopia" accept=".json,application/json" hidden></label>
        <div id="msgCopia"></div>
        <p class="mudo peq">${equipe ? 'Obra que já é da equipe não é substituída por uma cópia.' : '<strong>Regra de ouro:</strong> só um computador lança por vez. Se dois lançarem na mesma obra, uma cópia apaga o que a outra fez.'}</p></div>
    </div>
    <div class="card"><h2>Obra de treino</h2>
      <p class="mudo">Uma cópia separada, só neste computador, para praticar sem medo. Aparece com TREINO no nome e pode ser excluída depois em Avisos e regras.</p>
      ${obras.filter((o) => !o.treino).length ? `<div class="linha-doc"><select id="trObra">${obras.filter((o) => !o.treino).map((o) => `<option value="${esc(o.id)}">${esc(o.nome)}</option>`).join('')}</select>
        <button class="btn" id="trCom">Criar com as compras</button><button class="btn" id="trSem">Criar em branco (obra começando)</button><span class="peq" id="trMsg"></span></div>` : '<p class="mudo peq">Importe uma obra primeiro.</p>'}</div>`;

  document.getElementById('baixaTudo').onclick = () => { baixarArquivo(`GoBuild_tudo_${carimbo()}.json`, JSON.stringify(montarCopia({ obras: store.listar(), clientes: store.clientes(), fornecedores: store.fornecedores(), notas: store.notas() }, store.usuario())), 'application/json'); store.marcarCopia(store.listar().map((o) => o.id)); };
  app.querySelectorAll('[data-baixa]').forEach((b) => b.addEventListener('click', () => baixarObra(store.obter(b.dataset.baixa))));

  const msg = document.getElementById('msgCopia');
  document.getElementById('arqCopia').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const c = lerCopia(await f.text());
      const cmp = compararCopia(c, store.listar());
      msg.innerHTML = `<div class="card peq"><p>Cópia feita em ${dataBR(c.feitaEm)}${c.feitaPor ? ` por <strong>${esc(c.feitaPor)}</strong>` : ''}.</p>
        ${cmp.map((x, i) => `<label class="lin-obra"><span><input type="checkbox" data-traz="${i}" ${['nova', 'mais-nova'].includes(x.situacao) ? 'checked' : ''}> ${esc(x.obra.nome)}</span><span class="pill ${SITUACAO[x.situacao][1]}">${SITUACAO[x.situacao][0]}</span></label>
          ${x.aqui && x.situacao !== 'igual' ? `<div class="mudo">aqui: ${dataBR(x.aqui.alteradaEm || x.aqui.criadaEm)}, ${x.aqui.lancamentos.length} compras · na cópia: ${dataBR(x.obra.alteradaEm || x.obra.criadaEm)}, ${x.obra.lancamentos.length} compras</div>` : ''}`).join('')}
        <p class="mudo">Trazer uma obra que já existe aqui <strong>substitui</strong> a daqui. Clientes, fornecedores e notas são somados, sem apagar nada.</p>
        <button class="btn btn-pri" id="confTraz">Trazer as marcadas</button></div>`;
      document.getElementById('confTraz').onclick = () => {
        const sel = cmp.filter((_, i) => msg.querySelector(`[data-traz="${i}"]`).checked);
        if (sel.some((x) => x.situacao === 'mais-antiga') && !confirm('Você marcou uma obra MAIS ANTIGA que a daqui. O que foi lançado aqui depois dela se perde. Continuar?')) return;
        try {
          store.restaurar(sel.map((x) => x.obra));
          store.gravarClientes(juntarLista(store.clientes(), c.clientes));
          store.gravarFornecedores(juntarLista(store.fornecedores(), c.fornecedores));
          store.gravarNotas(juntarLista(store.notas(), c.notas, 'chave'));
          viewCopia({ app, ir });
          document.getElementById('msgCopia').innerHTML = `<div class="resumo-conf ok">✓ ${sel.length} obra(s) trazida(s). <a href="#/obras">Ver obras →</a></div>`;
        } catch (err) { msg.innerHTML = `<div class="erros">${esc(err.message)}</div>`; }
      };
    } catch (err) { msg.innerHTML = `<div class="erros">${esc(err.message)}</div>`; }
  };

  const criar = (emBranco) => {
    try { const t = obraDeTreino(store.obter(document.getElementById('trObra').value), { emBranco }); store.salvar(t); ir(`#/obra/${encodeURIComponent(t.id)}/visao`); } catch (e) { document.getElementById('trMsg').innerHTML = `<span class="neg">${esc(e.message)}</span>`; }
  };
  document.getElementById('trCom')?.addEventListener('click', () => criar(false));
  document.getElementById('trSem')?.addEventListener('click', () => criar(true));
}
