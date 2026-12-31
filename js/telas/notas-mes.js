// Fechamento do mês com o contador e resposta final das notas à SEFAZ.
// A resposta é registro fiscal: aqui só se decide e se gera o arquivo; quem envia é o captador.
import { listaDoContador, mesesDasNotas, respostasProntas, arquivoDeRespostas, definirResposta, podeResponder, diasParaResponder, RESPOSTAS } from '../domain/notas.js';
import { store } from '../store.js';
import { esc, pill, dataCurta, baixarCSV, baixarArquivo } from '../ui/html.js';

const NOMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = (m) => `${NOMES[Number(m.slice(5)) - 1]} de ${m.slice(0, 4)}`;
let abertos = { mes: false, resposta: false };

export function blocoFechamento(comSit) {
  const caixa = comSit.map((x) => x.n), meses = mesesDasNotas(caixa);
  if (!meses.length) return '';
  const abertas = comSit.filter((x) => podeResponder(x.n, x.s) && !x.n.resposta);
  const ligadas = abertas.filter((x) => x.s === 'conciliada').length;
  const prontas = respostasProntas(caixa).length;
  const prazo = abertas.map((x) => diasParaResponder(x.n)).filter((d) => d !== null && d >= 0).sort((a, b) => a - b)[0];
  return `<div class="grade-2" style="margin-top:14px">
    <details class="card" data-det="mes" ${abertos.mes ? 'open' : ''}><summary><strong>Fechar o mês com o contador</strong></summary>
      <p class="peq">Baixe a lista das notas do mês e mande junto com a pasta <code>GoBuild-Notas\\XML\\ano-mês</code>, onde estão os arquivos originais.</p>
      <div class="linha-doc"><select id="mesCont" aria-label="Mês">${meses.map((m) => `<option value="${m}">${nomeMes(m)} (${caixa.filter((n) => n.emissao.startsWith(m)).length})</option>`).join('')}</select><button class="btn" id="baixaCont">⬇ Baixar a lista</button><span class="peq" id="msgCont"></span></div></details>
    <details class="card" data-det="resposta" ${abertos.resposta ? 'open' : ''}><summary><strong>Resposta final à SEFAZ</strong>${prontas ? ` ${pill('perto', `${prontas} para enviar`)}` : ''}</summary>
      <div class="sugere"><span><strong>Só use depois do OK do contador.</strong> É um registro fiscal em nome da Go!. Sem resposta em 90 dias, a compra vale como confirmada.</span></div>
      <p class="peq">${abertas.length ? `${abertas.length} nota(s) de produto sem resposta${prazo != null ? `; a mais antiga ainda no prazo tem ${prazo} dia(s)` : ''}.` : 'Nenhuma nota de produto sem resposta.'} Para contestar uma nota, abra a nota na lista.</p>
      <div class="linha-doc"><input type="text" id="quemResp" value="${esc(store.usuario())}" placeholder="Quem está respondendo" style="width:180px"><button class="btn" id="confLigadas" ${ligadas ? '' : 'disabled'}>${ligadas === 1 ? 'Confirmar a nota já ligada a uma compra' : `Confirmar as ${ligadas} já ligadas a uma compra`}</button></div>
      <div class="linha-doc"><button class="btn btn-pri" id="baixaResp" ${prontas ? '' : 'disabled'}>⬇ Baixar respostas (${prontas})</button><span class="peq mudo">Depois, no computador do certificado: dois cliques em “Enviar respostas”.</span></div><span class="peq" id="msgResp"></span></details></div>`;
}

export function ligarFechamento(comSit, vinculos, cnpj, redesenhar) {
  document.querySelectorAll('[data-det]').forEach((d) => d.addEventListener('toggle', () => { abertos = { ...abertos, [d.dataset.det]: d.open }; }));
  const caixa = store.notas();
  document.getElementById('baixaCont')?.addEventListener('click', () => {
    const mes = document.getElementById('mesCont').value, linhas = listaDoContador(caixa, vinculos, mes, cnpj);
    baixarCSV(`GoBuild_notas_${mes}.csv`, linhas);
    const falta = linhas.filter((l) => l[7] === 'Para conferir').length;
    document.getElementById('msgCont').innerHTML = falta ? `<span class="neg">${falta} ainda sem compra ligada.</span>` : '<span class="ok-tag">✓ todas conferidas</span>';
  });
  document.getElementById('confLigadas')?.addEventListener('click', () => {
    const msg = document.getElementById('msgResp');
    try {
      const quem = document.getElementById('quemResp').value.trim();
      store.gravarNotas(definirResposta(caixa, comSit.filter((x) => x.s === 'conciliada' && podeResponder(x.n, x.s) && !x.n.resposta).map((x) => x.n.chave), { tipo: '210200' }, quem));
      store.definirUsuario(quem); redesenhar();
    } catch (e) { msg.innerHTML = `<span class="neg">${esc(e.message)}</span>`; }
  });
  document.getElementById('baixaResp')?.addEventListener('click', () => baixarArquivo('respostas-notas.csv', arquivoDeRespostas(caixa), 'text/csv;charset=utf-8'));
}

// Na gaveta da nota: ver ou mudar a resposta de uma nota só.
export function respostaNaGaveta(n, situacao) {
  if (n.resposta?.registradaEm) return `<p class="peq">Resposta à SEFAZ: <strong>${esc(RESPOSTAS[n.resposta.tipo])}</strong>, registrada em ${dataCurta(n.resposta.registradaEm)}.</p>`;
  if (!podeResponder(n, situacao)) return '';
  const d = diasParaResponder(n);
  return `<details style="margin-top:14px" ${n.resposta ? 'open' : ''}><summary><strong>Resposta final à SEFAZ</strong> <span class="mudo peq">${d >= 0 ? `faltam ${d} dia(s)` : 'prazo de 90 dias vencido'}</span></summary>
    <p class="mudo peq">Registro fiscal: combine com o contador. Nada é enviado daqui; a resposta vai para o arquivo do captador.</p>
    <div class="linha-doc"><select id="nResp" aria-label="Resposta"><option value="">sem resposta</option>${Object.entries(RESPOSTAS).map(([k, r]) => `<option value="${k}" ${n.resposta?.tipo === k ? 'selected' : ''}>${r}</option>`).join('')}</select><button class="btn" id="nSalvaResp">Guardar</button></div>
    <input type="text" id="nJust" maxlength="255" value="${esc(n.resposta?.justificativa || '')}" placeholder="Motivo (obrigatório se a compra não aconteceu)" style="width:100%"></details>`;
}
export function ligarRespostaNaGaveta(g, n, fazer) {
  g.querySelector('#nSalvaResp')?.addEventListener('click', () => fazer((q) => store.gravarNotas(definirResposta(store.notas(), n.chave, { tipo: g.querySelector('#nResp').value, justificativa: g.querySelector('#nJust').value }, q))));
}
