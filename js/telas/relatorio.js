// Previsto × realizado: a Curva S da obra e a tabela por disciplina.
import { curvaS, lerCurva, fixarLinhaBase, registrarAvanco, avancoAtual, previstoDaDisciplina, pesosDaObra } from '../domain/curva-s.js';
import { brl, numero } from '../domain/dinheiro.js';
import { store } from '../store.js';
import { esc, pct, pill, barra, dataBR, dataCurta } from '../ui/html.js';
import { desenharCurva, tabelaDaCurva } from '../ui/curva.js';

const p1 = (x) => pct(Math.round(x * 1000) / 1000);
const hojeISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

export function modRelatorio(alvo, obra, ps, t, base, ctx) {
  const c = curvaS(obra);
  const temPlano = c.fimPrevisto > 0;
  const leitura = lerCurva(c);
  const disciplinas = obra.itens.filter((i) => i.nivel === 1).map((d) => ({ d, p: ps.get(d.codigo) })).filter((x) => x.p && x.p.custo > 0);
  const comp = t.comprometido > 0; // pedidos aprovados só existem com o servidor
  const linhaDe = (cod) => c.base.linhas.find((l) => l.codigo === cod);

  const avisos = [
    !c.inicio ? `A obra não tem <strong>data de início</strong>. Sem ela, as compras não entram na curva. <a href="${base}/cadastro">Informar →</a>` : '',
    c.semDias.length && temPlano ? `${c.semDias.length} disciplina(s) sem dias no cronograma, que valem ${p1(c.pesoSemDias)} da meta: ${c.semDias.slice(0, 4).map((d) => esc(d.descricao)).join(', ')}${c.semDias.length > 4 ? '…' : ''}. O previsto não chega a 100%. <a href="${base}/cronograma">Marcar no cronograma →</a>` : '',
    c.inicio && c.semData.n ? `${c.semData.n} compra(s) sem data (${brl(c.semData.valor)}) não entram na curva do gasto. As notas que vieram da planilha não têm data; as lançadas no sistema têm.` : '',
    obra.linhaBase?.orcamentoMudou ? 'O orçamento mudou depois de fixar o previsto, então o peso de cada disciplina no previsto é o antigo. Se a mudança foi grande, fixe de novo.' : '',
    c.mudouDepois ? `O cronograma mudou depois de fixado: o fim passou do dia ${c.fimPrevisto} para o dia ${c.mudouDepois}. A curva continua comparando com o combinado no início.` : '',
  ].filter(Boolean);

  alvo.innerHTML = `
    <div class="card">
      <div class="cs-cab"><h2>Curva S</h2>
        <div class="linha-acoes"><button class="btn btn-pri" id="btAvanco">Atualizar avanço da obra</button></div></div>
      <p class="mudo peq">Quanto da obra deveria estar pronto (<strong>previsto</strong>), quanto está pronto (<strong>executado</strong>) e quanto da meta já foi gasto (<strong>gasto</strong>). Cada disciplina pesa o que vale na meta.</p>
      ${temPlano ? `${leitura.length ? `<div class="cs-leitura">${leitura.map((l) => `<div class="cs-frase ${l.tom}"><strong>${esc(l.titulo)}</strong> ${esc(l.texto)}</div>`).join('')}</div>` : ''}
        <div id="curva"></div>
        <details class="peq cs-det"><summary>Ver os números por semana</summary>${tabelaDaCurva(c)}</details>`
        : `<div class="vazio">O cronograma desta obra ainda não tem dias marcados. <a href="${base}/cronograma">Marcar os dias →</a></div>`}
      ${avisos.length ? `<ul class="cs-avisos peq">${avisos.map((a) => `<li>${a}</li>`).join('')}</ul>` : ''}
      ${temPlano ? `<div class="linha-doc" style="margin:12px 0 0">${c.base.fixada
        ? `<span class="peq">📌 Previsto fixado por ${esc(c.base.fixadaPor)} em ${dataBR(c.base.fixadaEm)}${c.base.versao > 1 ? ` (${c.base.versao}ª versão)` : ''}. Mudar o cronograma não mexe nesta linha.</span><button class="btn-txt peq" id="btBase">fixar de novo com o cronograma atual</button>`
        : '<span class="peq">O previsto ainda acompanha o cronograma. No começo da obra, fixe o previsto: é com ele que a obra vai ser comparada até o fim.</span><button class="btn" id="btBase">📌 Fixar previsto</button>'}<span class="peq" id="msgBase"></span></div>` : ''}
    </div>

    <h2 class="sec">Por disciplina</h2>
    <div class="tabela-wrap"><table data-tabela="relatorio">
      <thead><tr><th>Cód.</th><th>Disciplina</th><th class="num">Custo (R$)</th><th class="num">Meta (R$)</th><th class="num">Realizado</th>${comp ? '<th class="num">Comprometido</th>' : ''}<th class="num">Disponível</th><th class="num" title="Quanto deveria estar pronto hoje, pelo cronograma">Previsto hoje</th><th class="num">Executado</th><th class="num">Consumo da meta</th><th>Situação</th></tr></thead>
      <tbody>${disciplinas.map(({ d, p }) => {
        const prev = c.diaHoje == null ? null : previstoDaDisciplina(linhaDe(d.codigo), c.diaHoje);
        const av = avancoAtual(obra, d.codigo);
        return `<tr class="folha" data-ir="${base}/metas"><td class="cod">${esc(d.codigo)}</td><td>${esc(d.descricao)}</td>
        <td class="num">${numero(p.custo)}</td><td class="num">${numero(p.meta)}</td><td class="num">${numero(p.realizado)}</td>${comp ? `<td class="num">${numero(p.comprometido)}</td>` : ''}
        <td class="num ${p.saldo < 0 ? 'neg' : ''}">${numero(p.saldo)}</td>
        <td class="num mudo">${prev == null ? '—' : pct(Math.round(prev * 100) / 100)}</td><td class="num ${av && prev != null && av.pct / 100 < prev - 0.03 ? 'neg' : ''}">${av ? `${av.pct}%` : '<span class="mudo">—</span>'}</td>
        <td class="num">${barra(p)}</td><td>${pill(p.status)}</td></tr>`;
      }).join('')}
        <tr class="disc sem-clique" data-fixa><td></td><td>Total da obra</td><td class="num">${numero(t.custo)}</td><td class="num">${numero(t.meta)}</td><td class="num">${numero(t.realizado)}</td>${comp ? `<td class="num">${numero(t.comprometido)}</td>` : ''}
          <td class="num ${t.saldo < 0 ? 'neg' : ''}">${numero(t.saldo)}</td><td class="num">${c.hoje ? p1(c.hoje.previsto) : '—'}</td><td class="num">${c.hoje?.executado != null ? p1(c.hoje.executado) : '—'}</td><td class="num">${t.meta ? pct((t.realizado + t.comprometido) / t.meta) : '—'}</td><td></td></tr></tbody>
    </table></div>
    <p class="mudo peq">Meta e custo do orçamento contra o realizado. Verbas internas ficam fora.</p>`;

  if (temPlano) desenharCurva(document.getElementById('curva'), c);
  alvo.querySelectorAll('[data-ir]').forEach((el) => el.addEventListener('click', () => ctx.ir(el.dataset.ir)));
  document.getElementById('btAvanco').onclick = () => gavetaAvanco(obra.id, ctx);
  document.getElementById('btBase')?.addEventListener('click', () => {
    const quem = store.usuario() || prompt('Quem está fixando o previsto?') || '';
    if (obra.linhaBase && !confirm('Fixar de novo troca a linha de comparação. A curva passa a comparar com o cronograma de agora. Continuar?')) return;
    try { const nova = fixarLinhaBase(store.obter(obra.id), quem); store.definirUsuario(quem.trim()); if (ctx.gravar(nova)) ctx.render(); } catch (e) { document.getElementById('msgBase').innerHTML = `<span class="neg">${esc(e.message)}</span>`; }
  });
}

// Avanço físico: uma pergunta por disciplina. A Ana preenche depois de falar com a obra.
function gavetaAvanco(obraId, ctx) {
  const obra = store.obter(obraId);
  const c = curvaS(obra);
  const ds = pesosDaObra(obra).disciplinas;
  const prev = (cod) => (c.diaHoje == null ? null : previstoDaDisciplina(c.base.linhas.find((l) => l.codigo === cod), c.diaHoje));
  const g = ctx.abrirGaveta(`
    <header><div><div class="mudo peq">${esc(obra.nome)}</div><h2>Quanto está pronto?</h2>
      <div class="mudo peq">Pergunte à obra uma vez por semana. Não precisa ser exato: 0, 25, 50, 75 ou 100% já resolve.</div></div><button class="fechar" aria-label="Fechar">×</button></header>
    <div class="corpo">
      <div class="campo"><label for="avData">Situação em</label><input type="date" id="avData" value="${hojeISO()}" max="${hojeISO()}" style="width:170px"></div>
      ${ds.map((d) => { const a = avancoAtual(obra, d.codigo); const pv = prev(d.codigo); return `<div class="av-lin" data-d="${esc(d.codigo)}">
        <div><strong>${esc(d.descricao)}</strong><div class="mudo peq">vale ${p1(d.peso)} da obra${pv != null ? ` · previsto até hoje ${Math.round(pv * 100)}%` : ''}${a ? ` · último ${a.pct}% em ${dataCurta(a.data)}, por ${esc(a.por)}` : ''}</div></div>
        <div class="av-bot">${[0, 25, 50, 75, 100].map((v) => `<button type="button" class="chip" data-p="${v}">${v}</button>`).join('')}<input type="text" inputmode="numeric" class="num" value="${a ? a.pct : ''}" data-antes="${a ? a.pct : ''}" placeholder="—" aria-label="Avanço de ${esc(d.descricao)} em %"> %</div></div>`; }).join('')}
      <div class="campo" style="margin-top:12px"><label for="avQuem">Quem está atualizando</label><input type="text" id="avQuem" value="${esc(store.usuario())}" placeholder="Seu nome"></div>
      <div id="avErro"></div>
    </div>
    <div class="pe linha-acoes"><button class="btn" id="avCanc">Cancelar</button><button class="btn btn-pri" id="avSalva">Salvar avanço</button></div>`);
  g.querySelectorAll('.av-lin').forEach((l) => l.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { l.querySelector('input').value = b.dataset.p; })));
  g.querySelector('#avCanc').onclick = ctx.fecharGaveta;
  g.querySelector('#avSalva').onclick = () => {
    try {
      const valores = {};
      g.querySelectorAll('.av-lin').forEach((l) => { const i = l.querySelector('input'); const v = i.value.trim().replace('%', '').replace(',', '.'); if (v !== '' && v !== i.dataset.antes) valores[l.dataset.d] = Number(v); });
      const quem = g.querySelector('#avQuem').value;
      const nova = registrarAvanco(store.obter(obraId), { data: g.querySelector('#avData').value, valores }, quem);
      store.definirUsuario(quem.trim());
      if (ctx.gravar(nova)) ctx.render();
    } catch (e) { g.querySelector('#avErro').innerHTML = `<div class="erros">${esc(e.message)}</div>`; }
  };
}
