// Conferência da planilha atualizada: mostra o que muda na obra antes de trocar o orçamento.
import { metaTotal, compararOrcamento, nadaMudou } from '../domain/versao-orcamento.js';
import { folhas } from '../domain/obra.js';
import { brl, numero } from '../domain/dinheiro.js';
import { store } from '../store.js';
import { esc, pct } from '../ui/html.js';

const seta = (a, b, f = brl) => (a === b ? f(a) : `${f(a)} → <strong>${f(b)}</strong>`);
const rot = (i) => `${i.codigo} — ${i.descricao}`;

// Desenha em `alvo` e devolve { falta(), ler() }: o que ainda falta escolher e as escolhas da pessoa.
export function telaComparacao(alvo, obra, proposta, aoMudar) {
  const c = compararOrcamento(obra, proposta);
  const novas = folhas(proposta);
  const comCompra = c.removidos.filter((r) => r.compras), semCompra = c.removidos.filter((r) => !r.compras);
  const linhas = [...c.valores].sort((a, b) => Math.abs(b.para.custo - b.de.custo) - Math.abs(a.para.custo - a.de.custo));
  const lista = (itens, f) => `<ul class="peq lista-itens">${itens.slice(0, 60).map((x) => `<li>${f(x)}</li>`).join('')}${itens.length > 60 ? `<li class="mudo">e mais ${itens.length - 60}</li>` : ''}</ul>`;
  alvo.innerHTML = `
    <div class="card"><h2>O que muda em ${esc(obra.nome)}</h2>
      ${nadaMudou(c) ? '<p><strong>Nada mudou.</strong> O orçamento desta planilha é igual ao que já está na obra.</p>' : ''}
      <div class="kpis abc">
        <div class="kpi"><div class="r">Custo</div><div class="v" style="font-size:16px;white-space:normal">${seta(...c.custo)}</div><div class="d">${c.custo[0] === c.custo[1] ? 'não mudou' : `${c.custo[1] > c.custo[0] ? '+' : '−'}${brl(Math.abs(c.custo[1] - c.custo[0]))}`}</div></div>
        <div class="kpi"><div class="r">Meta</div><div class="v" style="font-size:16px;white-space:normal" id="atMeta"></div><div class="d">custo menos <input type="number" id="atPct" min="0" max="90" step="1" value="${Math.round(obra.metaPct * 1000) / 10}" style="width:64px;padding:2px 6px"> %${Math.abs(proposta.metaPct - obra.metaPct) > 0.0005 ? ` · na planilha: ${pct(proposta.metaPct)}` : ''}</div></div>
        <div class="kpi"><div class="r">Itens</div><div class="v" style="font-size:16px">${seta(...c.n, String)}</div><div class="d">novos: ${c.novos.length} · saíram: ${c.removidos.length} · com valor ou quantidade diferente: ${c.valores.length}</div></div>
      </div>
      <p class="mudo peq">As ${obra.lancamentos.length} compras da obra ficam: nenhuma é apagada nem muda de valor. Escopo, cronograma, avanço e pagamentos também continuam. Antes de trocar, o sistema baixa uma cópia da obra como está hoje.</p>
    </div>
    ${comCompra.length ? `<div class="card alerta-card"><h2>Itens que saíram da planilha e já têm compra</h2><p class="peq">Para onde vão as compras de cada um?</p>
      ${comCompra.map((r) => `<div class="card cand"><div><strong>${esc(rot(r.item))}</strong><div class="mudo peq">${r.compras} ${r.compras === 1 ? 'compra' : 'compras'} · ${brl(r.gasto)}</div></div>
        <select data-destino="${esc(r.item.codigo)}" aria-label="Destino de ${esc(r.item.descricao)}"><option value="?">escolha…</option><option value="">voltar para a fila “Para apropriar”</option>${novas.map((n) => `<option value="${esc(n.codigo)}">${n.codigo === r.sugerido ? '★ ' : ''}${esc(rot(n))}</option>`).join('')}</select></div>`).join('')}</div>` : ''}
    ${linhas.length ? `<div class="card"><h2>Valores que mudaram (${linhas.length})</h2><div class="tabela-wrap" style="max-height:360px;overflow:auto"><table data-tabela="versao">
      <thead><tr><th>Cód.</th><th>Item</th><th class="num">Custo antes</th><th class="num">Custo novo</th><th class="num">Diferença</th><th class="num">Já gasto</th></tr></thead>
      <tbody>${linhas.map((v) => `<tr><td class="cod">${esc(v.para.codigo)}</td><td>${esc(v.para.descricao)}${v.de.quantidade !== v.para.quantidade ? `<div class="mudo peq">quantidade ${numeroQtd(v.de.quantidade)} → ${numeroQtd(v.para.quantidade)}</div>` : ''}</td><td class="num mudo">${numero(v.de.custo)}</td><td class="num">${numero(v.para.custo)}</td>
        <td class="num ${v.para.custo < v.de.custo ? 'neg' : ''}">${v.para.custo >= v.de.custo ? '+' : '−'}${numero(Math.abs(v.para.custo - v.de.custo))}</td><td class="num ${v.gasto > v.para.custo ? 'neg' : ''}">${numero(v.gasto)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${c.novos.length || semCompra.length || c.nomes.length || c.codigos.length ? `<div class="card grade-2">
      <div>${c.novos.length ? `<h3>Itens novos (${c.novos.length})</h3>${lista(c.novos, (i) => `${esc(rot(i))} <span class="mudo">· ${brl(i.custo)}</span>`)}` : ''}${semCompra.length ? `<h3>Saíram, sem compra (${semCompra.length})</h3>${lista(semCompra, (r) => esc(rot(r.item)))}` : ''}</div>
      <div>${c.nomes.length ? `<h3>Mesmo código, nome corrigido (${c.nomes.length})</h3><p class="mudo peq">Tratei como o mesmo item: as compras seguem com ele.</p>${lista(c.nomes, (p) => `${esc(p.para.codigo)}: ${esc(p.de.descricao)} → <strong>${esc(p.para.descricao)}</strong>`)}` : ''}${c.codigos.length ? `<h3>Mudaram de código (${c.codigos.length})</h3>${lista(c.codigos, (p) => `${esc(p.de.codigo)} → <strong>${esc(p.para.codigo)}</strong> ${esc(p.para.descricao)}`)}` : ''}</div></div>` : ''}
    ${c.notas.novas.length ? `<div class="card"><h2>Notas novas na aba NOTAS (${c.notas.novas.length})</h2><p class="mudo peq">Compras que estão na planilha e ainda não estão no sistema. As que já parecem lançadas vêm desmarcadas, para não contar duas vezes.</p>
      <div class="tabela-wrap" style="max-height:320px;overflow:auto"><table data-sem-ordem><tbody>${c.notas.novas.map(({ nota, repetida }) => `<tr><td><input type="checkbox" data-nota="${esc(nota.id)}" ${repetida ? '' : 'checked'} aria-label="Trazer ${esc(nota.fornecedor)}"></td><td>${esc(nota.fornecedor || 'sem fornecedor')}<div class="mudo peq">linha ${Number(nota.linhaPlanilha)}${nota.documento ? ` · ${esc(nota.documento)}` : ''}${repetida ? ` · <span class="neg">parece a compra já lançada de ${esc(repetida.fornecedor)}</span>` : ''}</div></td><td class="num">${brl(nota.valor)}</td><td class="peq">${nota.aplicacoes.length ? esc(nota.aplicacoes.map((a) => a.codigo).join(', ')) : 'para apropriar'}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    ${c.notas.sumiram.length ? `<div class="sugere"><span>${c.notas.sumiram.length} compra(s) que vieram da planilha antiga não estão na nova (${brl(c.notas.sumiram.reduce((s, l) => s + l.valor, 0))}). Elas continuam na obra: ${c.notas.sumiram.slice(0, 4).map((l) => esc(l.fornecedor)).join(', ')}${c.notas.sumiram.length > 4 ? '…' : ''}.</span></div>` : ''}
    <div class="card"><div class="campo" style="margin:0;max-width:320px"><label for="atQuem">Quem está atualizando</label><input type="text" id="atQuem" value="${esc(store.usuario())}" placeholder="Seu nome"></div></div>`;

  const pctAtual = () => Math.min(0.9, Math.max(0, Number(alvo.querySelector('#atPct').value) / 100));
  const meta = () => { alvo.querySelector('#atMeta').innerHTML = seta(metaTotal(obra.itens, obra.metaPct), metaTotal(proposta.itens, pctAtual())); };
  alvo.querySelector('#atPct').addEventListener('input', meta); meta();
  const selects = [...alvo.querySelectorAll('[data-destino]')];
  [...selects, alvo.querySelector('#atQuem')].forEach((x) => x.addEventListener('input', aoMudar));
  return {
    falta: () => (selects.some((s) => s.value === '?') ? 'Escolha para onde vão as compras dos itens que saíram.' : !alvo.querySelector('#atQuem').value.trim() ? 'Informe quem está atualizando.' : ''),
    ler: () => ({ quem: alvo.querySelector('#atQuem').value.trim(), opcoes: { metaPct: pctAtual(), destinos: Object.fromEntries(selects.map((s) => [s.dataset.destino, s.value])), notas: [...alvo.querySelectorAll('[data-nota]:checked')].map((x) => x.dataset.nota) } }),
  };
}
const numeroQtd = (n) => (n == null ? '—' : Number(n).toLocaleString('pt-BR'));
