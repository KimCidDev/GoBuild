// Cronograma "batalha naval" (Pietro, 19/12): uma linha por tarefa, um quadradinho por dia (ou semana);
// clique ou arraste para pintar. Começa com as disciplinas do orçamento e as barras da planilha; a data
// de entrada de cada item no Escopo sai daqui. Feito à mão por enquanto ("depois ele aprende").
import {
  planejamentoDe, definirPrazo, marcarDias, adicionarTarefa, editarTarefa, removerTarefa, moverTarefa,
  ordenarPorInicio, tarefasDaSemana, semanaDoDia, RESPONSAVEL,
} from '../domain/planejamento.js';
import { definirCadastro, somarDias } from '../domain/obra.js';
import { store } from '../store.js';
import { esc, seg, ligarSeg } from '../ui/html.js';

let visao = 'diaria';   // 'diaria' | 'semanal'
let semanaFoco = 0;     // 0 = todas; N = só as tarefas da semana N
let soltarAtual = null; // um único ouvinte de mouseup para a página inteira
let ouvindoMouseup = false;
const DIA_SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function modCronogramaBN(alvo, obra, base, ctx) {
  const { gravar } = ctx;
  const plan = planejamentoDe(obra);
  const inicio = obra.cadastro?.dataInicio || null;
  const prazo = plan.prazoDias;
  const nSemanas = Math.ceil(prazo / 7);
  const hojeIso = new Date().toISOString().slice(0, 10);
  const diaHoje = inicio ? Math.round((Date.parse(hojeIso) - Date.parse(inicio)) / 86400000) + 1 : null;

  // Colunas: dias (ou semanas) visíveis.
  let colunas;
  if (visao === 'semanal') colunas = Array.from({ length: nSemanas }, (_, i) => ({ semana: i + 1, dias: Array.from({ length: 7 }, (_, k) => i * 7 + k + 1).filter((d) => d <= prazo) }));
  else {
    const de = semanaFoco ? (semanaFoco - 1) * 7 + 1 : 1;
    const ate = semanaFoco ? Math.min(prazo, semanaFoco * 7) : prazo;
    colunas = Array.from({ length: ate - de + 1 }, (_, k) => ({ dia: de + k, dias: [de + k] }));
  }
  const tarefas = semanaFoco ? tarefasDaSemana(plan, semanaFoco) : plan.tarefas;

  const cab = colunas.map((c) => {
    if (c.semana) {
      const rot = inicio ? ddmm(somarDias(inicio, (c.semana - 1) * 7)) : `S${c.semana}`;
      return `<th class="dia semana-ini" title="Semana ${c.semana}">S${c.semana}<br><span class="mudo">${inicio ? rot : ''}</span></th>`;
    }
    const iso = inicio ? somarDias(inicio, c.dia - 1) : null;
    const dow = iso ? new Date(`${iso}T12:00:00Z`).getUTCDay() : null;
    return `<th class="dia ${(c.dia - 1) % 7 === 0 ? 'semana-ini' : ''} ${c.dia === diaHoje ? 'hoje' : ''}" title="Dia ${c.dia}${iso ? ` · ${ddmm(iso)}` : ''}">${iso ? `${DIA_SEMANA[dow]}<br>${iso.slice(8, 10)}` : c.dia}</th>`;
  }).join('');

  const linhas = tarefas.map((t) => {
    const pint = new Set(t.dias);
    const resumo = t.dias.length ? `dia ${t.dias[0]}${t.dias.length > 1 ? `–${t.dias.at(-1)}` : ''} · ${t.dias.length} d${inicio ? ` · ${ddmm(somarDias(inicio, t.dias[0] - 1))}` : ''}` : 'sem dias marcados';
    const celulas = colunas.map((c) => {
      const on = c.dias.some((d) => pint.has(d));
      let fds = false;
      if (!c.semana && inicio) { const dow = new Date(`${somarDias(inicio, c.dia - 1)}T12:00:00Z`).getUTCDay(); fds = dow === 0 || dow === 6; }
      return `<td class="q ${on ? 'on' : ''} ${fds ? 'fds' : ''} ${c.semana || (c.dia - 1) % 7 === 0 ? 'semana-ini' : ''}" data-dias="${c.dias.join(',')}"></td>`;
    }).join('');
    return `<tr data-t="${esc(t.id)}" class="${t.responsavel === 'cliente' ? 'cliente' : ''}" draggable="false">
      <td class="bn-nome"><div class="linha-t"><span class="alca" title="Arraste para reordenar" draggable="true">⠿</span>
        <input class="nm" value="${esc(t.nome)}" aria-label="Nome da tarefa">
        <button class="resp ${t.responsavel}" data-resp title="Quem fornece: clique para trocar">${RESPONSAVEL[t.responsavel]}</button>
        <button class="x" data-rm title="Remover tarefa">×</button></div>
        <div class="mudo peq">${t.disciplina ? `disciplina ${esc(t.disciplina)} · ` : ''}${resumo}</div></td>${celulas}</tr>`;
  }).join('');

  alvo.innerHTML = `
    <p class="mudo">Pinte os quadradinhos dos dias de cada tarefa (clique ou arraste). Laranja = fornecimento Go!; roxo = cliente (o que não é contratação nossa, mas precisa caber no cronograma). Arraste ⠿ para ordenar. A data de entrada de cada item no <a href="${base}/escopo">Escopo</a> sai daqui.
      ${plan.origem === 'planilha' ? '<strong>Começou com as barras da aba CRONOGRAMA da planilha.</strong>' : ''}</p>
    <div class="barra-ferr" style="flex-wrap:wrap">
      <label class="peq">Início da obra <input type="date" id="bnInicio" value="${esc(inicio || '')}"></label>
      <label class="peq">Prazo <input type="number" id="bnPrazo" value="${prazo}" min="1" max="730" style="width:70px"> dias</label>
      ${seg('bnVisao', visao, [['diaria', 'Diária'], ['semanal', 'Semanal']])}
      <label class="peq">Tarefas da semana <select id="bnSemana"><option value="0">todas</option>${Array.from({ length: nSemanas }, (_, i) => `<option value="${i + 1}" ${semanaFoco === i + 1 ? 'selected' : ''}>semana ${i + 1}${diaHoje && semanaDoDia(diaHoje) === i + 1 ? ' (esta)' : ''}</option>`).join('')}</select></label>
      <button class="btn-txt" id="bnOrdenar">ordenar por início</button>
      <label class="peq mudo" style="margin-left:auto">Quem está mexendo <input type="text" id="bnQuem" value="${esc(store.usuario())}" placeholder="Seu nome" style="width:140px"></label>
    </div>
    <div id="bnMsg" class="peq"></div>
    <div class="bn-wrap"><table class="bn ${visao}" data-sem-ordem>
      <thead><tr><th class="bn-nome">Tarefa</th>${cab}</tr></thead>
      <tbody>${linhas || `<tr><td class="bn-nome mudo">Nenhuma tarefa${semanaFoco ? ' nesta semana' : ''}.</td></tr>`}</tbody>
    </table></div>
    <div class="linha-doc" style="margin-top:10px">
      <input type="text" id="bnNova" placeholder="Nova tarefa (ex.: Mobiliário do cliente)" style="width:280px">
      <select id="bnNovaResp">${Object.entries(RESPONSAVEL).map(([k, r]) => `<option value="${k}">${r}</option>`).join('')}</select>
      <button class="btn" id="bnAdd">+ Adicionar tarefa</button>
    </div>
    <div class="bn-leg peq mudo"><span><i style="background:#E84621"></i>Go!</span><span><i style="background:#6b5bd2"></i>Cliente</span><span>Dias de fim de semana ficam acinzentados${inicio ? '' : ' (informe o início para ver as datas)'}.</span></div>`;

  const redesenhar = () => modCronogramaBN(alvo, store.obter(obra.id), base, ctx);
  const msg = (t) => { document.getElementById('bnMsg').innerHTML = t ? `<span class="neg">${esc(t)}</span>` : ''; };
  const quem = () => {
    const q = document.getElementById('bnQuem').value.trim();
    if (!q) { msg('Preencha quem está mexendo.'); document.getElementById('bnQuem').focus(); return null; }
    store.definirUsuario(q); return q;
  };
  const aplicar = (fn) => { const q = quem(); if (!q) return; try { if (gravar(fn(store.obter(obra.id), q))) redesenhar(); } catch (e) { msg(e.message); } };

  ligarSeg(alvo, 'bnVisao', (v) => { visao = v; if (v === 'semanal') semanaFoco = 0; redesenhar(); });
  document.getElementById('bnSemana').onchange = (e) => { semanaFoco = Number(e.target.value); if (semanaFoco) visao = 'diaria'; redesenhar(); };
  document.getElementById('bnPrazo').onchange = (e) => aplicar((o, q) => definirPrazo(o, e.target.value, q));
  document.getElementById('bnInicio').onchange = (e) => aplicar((o) => definirCadastro(o, { dataInicio: e.target.value || null }));
  document.getElementById('bnOrdenar').onclick = () => aplicar((o, q) => ordenarPorInicio(o, q));
  document.getElementById('bnAdd').onclick = () => aplicar((o, q) => adicionarTarefa(o, { nome: document.getElementById('bnNova').value, responsavel: document.getElementById('bnNovaResp').value }, q));

  alvo.querySelectorAll('tr[data-t]').forEach((tr) => {
    const id = tr.dataset.t;
    tr.querySelector('.nm').addEventListener('change', (e) => aplicar((o, q) => editarTarefa(o, id, { nome: e.target.value }, q)));
    tr.querySelector('[data-resp]').addEventListener('click', () => aplicar((o, q) => editarTarefa(o, id, { responsavel: planejamentoDe(o).tarefas.find((t) => t.id === id).responsavel === 'go' ? 'cliente' : 'go' }, q)));
    tr.querySelector('[data-rm]').addEventListener('click', () => { if (confirm('Remover esta tarefa do cronograma?')) aplicar((o, q) => removerTarefa(o, id, q)); });
  });

  // Pintar: aperta num quadradinho e arrasta pela linha; ao soltar, grava tudo de uma vez.
  let pintando = null;
  const tbody = alvo.querySelector('table.bn tbody');
  tbody.addEventListener('mousedown', (e) => {
    const td = e.target.closest('td.q'); if (!td) return;
    e.preventDefault();
    pintando = { tr: td.parentElement, valor: !td.classList.contains('on'), dias: new Set() };
    td.classList.toggle('on', pintando.valor);
    td.dataset.dias.split(',').forEach((d) => pintando.dias.add(Number(d)));
  });
  tbody.addEventListener('mouseover', (e) => {
    if (!pintando) return;
    const td = e.target.closest('td.q');
    if (!td || td.parentElement !== pintando.tr) return;
    td.classList.toggle('on', pintando.valor);
    td.dataset.dias.split(',').forEach((d) => pintando.dias.add(Number(d)));
  });
  const soltar = () => {
    if (!pintando) return;
    const p = pintando; pintando = null;
    aplicar((o, q) => marcarDias(o, p.tr.dataset.t, [...p.dias], p.valor, q));
  };
  soltarAtual = soltar;
  if (!ouvindoMouseup) { document.addEventListener('mouseup', () => soltarAtual?.()); ouvindoMouseup = true; }
  // Toque (celular/tablet): um toque por quadradinho.
  tbody.addEventListener('touchend', (e) => {
    const td = e.target.closest('td.q'); if (!td) return;
    e.preventDefault();
    aplicar((o, q) => marcarDias(o, td.parentElement.dataset.t, td.dataset.dias.split(',').map(Number), !td.classList.contains('on'), q));
  });

  // Arrastar e soltar a linha pela alça ⠿.
  let arrastada = null;
  alvo.querySelectorAll('.alca').forEach((h) => {
    h.addEventListener('dragstart', (e) => { arrastada = h.closest('tr'); arrastada.classList.add('arrastando'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', arrastada.dataset.t); });
    h.addEventListener('dragend', () => { arrastada?.classList.remove('arrastando'); alvo.querySelectorAll('.alvo-drop').forEach((x) => x.classList.remove('alvo-drop')); });
  });
  alvo.querySelectorAll('tr[data-t]').forEach((tr) => {
    tr.addEventListener('dragover', (e) => { if (!arrastada) return; e.preventDefault(); alvo.querySelectorAll('.alvo-drop').forEach((x) => x.classList.remove('alvo-drop')); tr.classList.add('alvo-drop'); });
    tr.addEventListener('drop', (e) => {
      e.preventDefault();
      if (!arrastada || arrastada === tr) return;
      const ids = planejamentoDe(store.obter(obra.id)).tarefas.map((t) => t.id);
      const destino = ids.indexOf(tr.dataset.t);
      const id = arrastada.dataset.t; arrastada = null;
      aplicar((o, q) => moverTarefa(o, id, destino, q));
    });
  });
}
