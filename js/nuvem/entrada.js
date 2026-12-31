// Tela de entrada, painel da conta e ligação da sincronização com o app.
import { NUVEM } from './config.js';
import { criarApi } from './api.js';
import { criarSincronia } from './sincronia.js';
import { semVenda } from './registros.js';
import { vePrecoDeVenda } from '../domain/hoje.js';
import { store } from '../store.js';
import { esc, dataBR } from '../ui/html.js';

const K_SESSAO = 'gobuild:nuvem:sessao', K_ESTADO = 'gobuild:nuvem:estado:v1', K_MEMBRO = 'gobuild:nuvem:membro';
const lerJ = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const gravarJ = (k, v) => { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); };
const PAPEL = { diretoria: 'Diretoria', engenharia: 'Engenharia', suprimentos: 'Suprimentos', financeiro: 'Financeiro' };

export const nuvemLigada = () => !!NUVEM.url;
let api, sinc, app, aoEntrar, aoFechar, aoMudar, ctxGaveta, relogio = null, avisos = [];

export function prepararNuvem(op) {
  ({ app, aoEntrar, aoFechar, aoMudar, ctxGaveta } = op);
  api = criarApi({ ...NUVEM, sessao: { ler: () => lerJ(K_SESSAO), gravar: (s) => gravarJ(K_SESSAO, s) } });
  sinc = criarSincronia({ api, local: store.local, estado: { ler: () => lerJ(K_ESTADO), gravar: (e) => gravarJ(K_ESTADO, e) }, aoMudar: () => aoMudar(), aoAvisar: avisar, conferirAcesso, aoSituacao: mostrarSituacao });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && store.identidade()) sinc.sincronizar({ conferir: true }); });
  window.addEventListener('online', () => store.identidade() && sinc.sincronizar());
  // Outra aba gravou: mostra aqui também.
  window.addEventListener('storage', (e) => { if (e.key === 'gobuild:obras:v1' && store.identidade()) aoMudar(); if (e.key === K_SESSAO && !e.newValue) location.reload(); });
  // Com login, "quem está fazendo" é a pessoa que entrou.
  new MutationObserver(() => {
    const p = store.identidade();
    if (p) document.querySelectorAll('#quem, #quemFin, #quemEscopo, #quemNota, #nQuem, #avQuem, #bnQuem, #atQuem').forEach((i) => { if (!i.readOnly) { i.value = p.nome; i.readOnly = true; i.title = 'É a pessoa que entrou no sistema'; } });
  }).observe(document.body, { childList: true, subtree: true });

  const membro = lerJ(K_MEMBRO);
  if (lerJ(K_SESSAO) && membro) { comecar(membro); return true; }   // já entrou antes: abre na hora, mesmo sem internet
  telaEntrada();
  return false;
}

async function conferirAcesso() {
  const m = await api.membro();
  const eu = store.identidade();
  if (m && eu && (m.nome !== eu.nome || m.papel !== eu.papel)) {
    gravarJ(K_MEMBRO, m); store.ligar(sinc, m);
    if (m.papel !== eu.papel) { esconderVenda(); sinc.lerDeNovo(); aoEntrar(); }
  }
  return !!m;
}

// Quem tem acesso limitado não guarda preço de venda das obras da equipe neste computador.
// Obra que só existe aqui não é tocada: apagar o preço dela seria perder o dado.
function esconderVenda() {
  if (vePrecoDeVenda(store.equipe())) return;
  const l = store.local.ler(), tem = (o) => !o.treino && sinc.compartilhada(o.id) && o.itens.some((i) => i.venda !== undefined);
  if (l.obras.some(tem)) store.local.gravar({ obras: l.obras.map((o) => (tem(o) ? { ...o, itens: o.itens.map(semVenda) } : o)) });
}

function comecar(membro) {
  store.ligar(sinc, membro);
  esconderVenda();
  mostrarSituacao(sinc.situacao());
  clearInterval(relogio);
  relogio = setInterval(() => { if (!document.hidden) sinc.sincronizar(); }, 15000);
  aoEntrar();
  sinc.sincronizar();
}

function telaEntrada(mensagem = '') {
  clearInterval(relogio); store.desligar(); aoFechar();
  document.getElementById('conta')?.remove();
  document.body.classList.add('fora');
  app.innerHTML = `<form class="card entrada" id="fEntrar" autocomplete="on"><img src="assets/logo-gobuild.png" alt="Go! Build"><h1>Entrar</h1>
    ${mensagem ? `<div class="sugere"><span>${esc(mensagem)}</span></div>` : ''}
    <div class="campo"><label for="eMail">E-mail</label><input type="email" id="eMail" name="email" autocomplete="username" required value="${esc(lerJ(K_SESSAO)?.email || '')}"></div>
    <div class="campo"><label for="eSenha">Senha</label><input type="password" id="eSenha" name="password" autocomplete="current-password" required></div>
    <div id="eErro"></div><button class="btn btn-pri" id="eBotao" type="submit">Entrar</button>
    <p class="mudo peq">Esqueceu a senha? Peça ao Kim para criar uma nova.</p></form>`;
  document.getElementById('fEntrar').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const b = document.getElementById('eBotao'), er = document.getElementById('eErro');
    b.disabled = true; er.innerHTML = '';
    try {
      await api.entrar(document.getElementById('eMail').value, document.getElementById('eSenha').value);
      const m = await api.membro();
      if (!m) { await api.sair(); throw new Error('Este e-mail ainda não está na equipe da Go!. Fale com o Kim.'); }
      const anterior = lerJ(K_MEMBRO);
      if (anterior && anterior.id !== m.id) limparCompartilhado();       // outra pessoa usou este computador
      if (!lerJ(K_ESTADO)) sinc.separarLocais();
      if (anterior?.id !== m.id) store.definirEquipe(m.papel);
      gravarJ(K_MEMBRO, m);
      document.body.classList.remove('fora');
      comecar(m);
    } catch (e) { b.disabled = false; er.innerHTML = `<div class="erros">${esc(e.message)}</div>`; }
  });
  document.getElementById(lerJ(K_SESSAO)?.email ? 'eSenha' : 'eMail').focus();
}

// Tira deste computador o que é da equipe. O que nunca foi compartilhado (e o treino) fica.
function limparCompartilhado() {
  const e = lerJ(K_ESTADO); if (!e) return;
  const so = new Set(e.soLocal || []), l = store.local.ler();
  store.local.gravar({ obras: l.obras.filter((o) => o.treino || so.has(`obra/${o.id}`)), clientes: l.clientes.filter((x) => so.has(`cliente/${x.id}`)), fornecedores: l.fornecedores.filter((x) => so.has(`fornecedor/${x.id}`)), notas: l.notas.filter((x) => so.has(`nota/${x.chave}`)), empresa: {} });
  gravarJ(K_ESTADO, null);
}

// ---------- situação no topo ----------
const TEXTO = { ok: '✓ Salvo para todos', enviando: 'Enviando…', 'sem-internet': 'Sem internet', erro: 'Com problema', 'sem-acesso': 'Sem acesso' };
function mostrarSituacao(s) {
  const p = store.identidade();
  if (!p) return;
  if (s.tipo === 'sem-acesso') { limparCompartilhado(); gravarJ(K_SESSAO, null); gravarJ(K_MEMBRO, null); telaEntrada('Teu acesso foi encerrado. Fale com o Kim.'); return; }
  if (s.tipo === 'erro' && /venceu/.test(s.mensagem || '')) { telaEntrada('Entre de novo para continuar. O que tu lançou está guardado neste computador.'); return; }
  let c = document.getElementById('conta');
  if (!c) { c = document.createElement('button'); c.id = 'conta'; document.querySelector('.topo nav').append(c); c.onclick = painelConta; }
  c.className = `conta c-${s.tipo}`;
  c.innerHTML = `<strong>${esc(p.nome)}</strong><span>${TEXTO[s.tipo]}${s.tipo !== 'ok' && s.pendentes ? ` · ${s.pendentes} para enviar` : ''}</span>`;
  document.getElementById('versaoTexto') && (document.getElementById('versaoTexto').textContent = 'Dados compartilhados com a equipe');
}

function avisar(texto) {
  avisos = [{ texto, em: new Date().toISOString() }, ...avisos].slice(0, 20);
  let cx = document.getElementById('avisosNuvem');
  if (!cx) { cx = document.createElement('div'); cx.id = 'avisosNuvem'; cx.setAttribute('role', 'status'); document.body.append(cx); }
  const d = document.createElement('div'); d.className = 'aviso-nuvem';
  d.innerHTML = `<span>${esc(texto)}</span><button aria-label="Fechar">×</button>`;
  d.querySelector('button').onclick = () => d.remove();
  cx.append(d);
}

function painelConta() {
  const p = store.identidade(), s = sinc.situacao();
  const so = new Set(sinc.soLocal());
  const locais = store.listar().filter((o) => !o.treino && so.has(`obra/${o.id}`));
  const g = ctxGaveta.abrirGaveta(`<header><div><div class="mudo peq">${esc(PAPEL[p.papel] || '')}</div><h2>${esc(p.nome)}</h2></div><button class="fechar" aria-label="Fechar">×</button></header>
    <div class="corpo">
      <p><strong>${TEXTO[s.tipo]}</strong>${s.em ? ` <span class="mudo peq">última conferência ${dataBR(s.em)}</span>` : ''}${s.pendentes ? `<br><span class="peq">${s.pendentes} mudança(s) guardada(s) aqui, para enviar</span>` : ''}${s.mensagem ? `<br><span class="neg peq">${esc(s.mensagem)}</span>` : ''}</p>
      <button class="btn" id="cAgora">Conferir agora</button>
      ${locais.length && !vePrecoDeVenda(store.equipe()) ? `<h3 style="margin-top:18px">Só neste computador</h3><p class="mudo peq">Há ${locais.length} obra(s) que a equipe ainda não vê. Peça para alguém da engenharia ou da diretoria entrar neste computador e compartilhar.</p>` : locais.length ? `<h3 style="margin-top:18px">Só neste computador</h3><p class="mudo peq">Estas obras já estavam aqui antes do login e a equipe não vê. Compartilhe as que valem. Clientes, fornecedores e notas deste computador vão junto.</p>
        ${locais.map((o) => `<label class="lin-obra"><span><input type="checkbox" data-comp="${esc(o.id)}"> ${esc(o.nome)}</span><span class="mudo peq">${o.lancamentos.length} compras</span></label>`).join('')}
        <button class="btn btn-pri" id="cComp" style="margin-top:8px">Compartilhar com a equipe</button>` : ''}
      ${avisos.length ? `<h3 style="margin-top:18px">Avisos de hoje</h3>${avisos.map((a) => `<p class="peq">${esc(a.texto)} <span class="mudo">${dataBR(a.em)}</span></p>`).join('')}` : ''}
      <h3 style="margin-top:18px">Trocar a senha</h3>
      <form id="cSenha"><input type="email" value="${esc(lerJ(K_SESSAO)?.email || '')}" autocomplete="username" hidden><div class="linha-doc"><input type="password" id="cNova" placeholder="Senha nova (10 ou mais caracteres)" autocomplete="new-password" minlength="10" required style="flex:1"><button class="btn" type="submit">Trocar</button></div></form>
      <div id="cMsg"></div>
    </div><div class="pe linha-acoes"><button class="btn btn-txt btn-perigo" id="cSair">Sair deste computador</button></div>`);
  const msg = (m, ok) => { g.querySelector('#cMsg').innerHTML = `<div class="${ok ? 'resumo-conf ok' : 'erros'}">${esc(m)}</div>`; };
  g.querySelector('#cAgora').onclick = async () => { await sinc.sincronizar(); if (document.contains(g)) painelConta(); };
  g.querySelector('#cComp')?.addEventListener('click', async () => {
    const ids = [...g.querySelectorAll('[data-comp]:checked')].map((c) => c.dataset.comp);
    if (!ids.length) { msg('Marque ao menos uma obra.'); return; }
    await sinc.compartilhar(ids); if (document.contains(g)) painelConta();
  });
  g.querySelector('#cSenha').addEventListener('submit', async (e) => { e.preventDefault(); try { await api.trocarSenha(g.querySelector('#cNova').value); g.querySelector('#cNova').value = ''; msg('Senha trocada.', true); } catch (er) { msg(er.message); } });
  g.querySelector('#cSair').onclick = async () => {
    await sinc.sincronizar();
    const n = sinc.pendentes();
    if (!confirm(n ? `${n} mudança(s) ainda não foram enviadas e vão se perder. Sair mesmo assim?` : 'Sair? As obras da equipe saem deste computador e voltam quando você entrar de novo.')) return;
    clearInterval(relogio); await api.sair(); limparCompartilhado(); gravarJ(K_MEMBRO, null); store.desligar(); location.hash = '#/'; location.reload();
  };
}
