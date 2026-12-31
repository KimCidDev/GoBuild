// Desenho da Curva S em SVG, sem biblioteca. Três séries no mesmo eixo de %:
// previsto (referência, cinza tracejado), executado (azul, com pontos) e gasto (laranja).
import { esc, pct, dataCurta } from './html.js';
import { brl } from '../domain/dinheiro.js';

const COR = { previsto: '#6a6d80', executado: '#1d4fa8', gasto: '#e84621' };
const NOME = { previsto: 'Previsto', executado: 'Executado', gasto: 'Gasto' };
const pct0 = (x) => `${Math.round(x * 100)}%`;

// % executado num dia qualquer: linha reta entre duas informações; nada depois da última.
export function executadoEm(executado, dia) {
  const depois = executado.findIndex((e) => e.dia >= dia);
  if (depois < 0) return null;
  const b = executado[depois], a = executado[depois - 1];
  return b.dia === dia || !a ? (b.dia === dia ? b.pct : null) : a.pct + (b.pct - a.pct) * ((dia - a.dia) / (b.dia - a.dia));
}

export function desenharCurva(alvo, c) {
  const W = Math.max(320, Math.round(alvo.clientWidth || 900)), estreito = W < 560;
  const H = estreito ? 260 : 340, m = { t: 14, r: estreito ? 14 : 104, b: 30, l: 44 };
  const ult = c.pontos.length - 1;
  const maior = Math.max(1, ...c.pontos.map((p) => p.gasto || 0));
  const topo = Math.ceil(maior * 4) / 4;
  const x = (d) => m.l + (d / ult) * (W - m.l - m.r);
  const y = (v) => H - m.b - (v / topo) * (H - m.t - m.b);
  const caminho = (ps) => ps.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join('');
  const prev = c.pontos.map((p) => [p.dia, p.previsto]);
  const gasto = c.pontos.filter((p) => p.gasto != null).map((p) => [p.dia, p.gasto]);
  const exec = c.executado.map((e) => [e.dia, e.pct]);

  const passos = []; for (let v = 0; v <= topo + 1e-9; v += topo > 2 ? 0.5 : 0.25) passos.push(v);
  const cada = Math.max(7, Math.ceil(ult / (estreito ? 4 : 9) / 7) * 7);
  const marcas = []; for (let d = 1; d <= ult; d += cada) marcas.push(d);
  const rot = (d) => (c.inicio ? dataCurta(c.pontos[d].data).slice(0, 5) : `dia ${d}`);
  const hojeDentro = c.diaHoje != null && c.diaHoje >= 0 && c.diaHoje <= ult;

  // rótulos no fim de cada linha, afastados para não encavalar
  const fins = [['previsto', prev], ['executado', exec], ['gasto', gasto]].filter(([, ps]) => ps.length > (0))
    .map(([k, ps]) => ({ k, px: x(ps[ps.length - 1][0]), py: y(ps[ps.length - 1][1]), v: ps[ps.length - 1][1] })).sort((a, b) => a.py - b.py);
  for (let i = 1; i < fins.length; i++) fins[i].ly = Math.max(fins[i].py, (fins[i - 1].ly ?? fins[i - 1].py) + 15);

  alvo.innerHTML = `
    <div class="cs-leg peq">${['previsto', ...(exec.length ? ['executado'] : []), ...(gasto.length ? ['gasto'] : [])].map((k) => `<span><svg width="22" height="8" aria-hidden="true"><line x1="0" y1="4" x2="22" y2="4" stroke="${COR[k]}" stroke-width="2.5" ${k === 'previsto' ? 'stroke-dasharray="5 4"' : ''}/></svg>${NOME[k]}</span>`).join('')}</div>
    <div class="cs-area" tabindex="0" role="img" aria-label="Curva S: previsto, executado e gasto acumulados. Os números estão na tabela abaixo do gráfico.">
      <svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block">
        ${passos.map((v) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 1 ? '#c3c6d1' : '#eceef3'}"/><text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end" class="cs-eixo">${pct0(v)}</text>`).join('')}
        ${marcas.map((d) => `<text x="${x(d)}" y="${H - 10}" text-anchor="middle" class="cs-eixo">${rot(d)}</text>`).join('')}
        ${hojeDentro ? `<line x1="${x(c.diaHoje)}" x2="${x(c.diaHoje)}" y1="${m.t}" y2="${H - m.b}" stroke="#1b1c2b" stroke-width="1" stroke-dasharray="2 3"/><text x="${x(c.diaHoje) + (c.diaHoje > ult * 0.9 ? -5 : 5)}" y="${m.t + 10}" text-anchor="${c.diaHoje > ult * 0.9 ? 'end' : 'start'}" class="cs-eixo cs-hoje">hoje</text>` : ''}
        <path d="${caminho(prev)}" fill="none" stroke="${COR.previsto}" stroke-width="2" stroke-dasharray="5 4"/>
        ${gasto.length ? `<path d="${caminho(gasto)}" fill="none" stroke="${COR.gasto}" stroke-width="2.5" stroke-linejoin="round"/>` : ''}
        ${exec.length ? `<path d="${caminho(exec)}" fill="none" stroke="${COR.executado}" stroke-width="2.5" stroke-linejoin="round"/>${exec.slice(1).map((e) => `<circle cx="${x(e[0])}" cy="${y(e[1])}" r="4.5" fill="${COR.executado}" stroke="#fff" stroke-width="2"/>`).join('')}` : ''}
        ${estreito ? '' : fins.map((f) => `<text x="${f.px + 8}" y="${(f.ly ?? f.py) + 4}" class="cs-fim">${NOME[f.k]} <tspan font-weight="700">${pct0(f.v)}</tspan></text>`).join('')}
        <line class="cs-mira" y1="${m.t}" y2="${H - m.b}" stroke="#1e1f41" stroke-width="1" visibility="hidden"/>
      </svg><div class="cs-dica peq" hidden></div></div>`;

  const area = alvo.querySelector('.cs-area'), dica = alvo.querySelector('.cs-dica'), mira = alvo.querySelector('.cs-mira');
  let atual = hojeDentro ? c.diaHoje : 0;
  const mostrar = (d) => {
    atual = Math.max(0, Math.min(ult, d));
    const p = c.pontos[atual], e = executadoEm(c.executado, atual), escala = area.clientWidth / W, px = x(atual) * escala;
    mira.setAttribute('x1', x(atual)); mira.setAttribute('x2', x(atual)); mira.setAttribute('visibility', 'visible');
    const lin = (k, v, extra = '') => (v == null ? '' : `<div><i style="background:${COR[k]}"></i><strong>${pct(Math.round(v * 1000) / 1000)}</strong> ${NOME[k].toLowerCase()}${extra}</div>`);
    dica.innerHTML = `<div class="mudo">${atual === 0 ? 'antes do início' : `dia ${atual}${p.data ? ` · ${dataCurta(p.data)}` : ''}`}</div>${lin('previsto', p.previsto)}${lin('executado', e)}${lin('gasto', p.gasto, p.gastoValor != null ? ` · ${esc(brl(p.gastoValor))}` : '')}`;
    dica.hidden = false;
    const larg = dica.offsetWidth;
    dica.style.left = `${Math.max(0, Math.min(area.clientWidth - larg, px + 12 + larg > area.clientWidth ? px - larg - 12 : px + 12))}px`;
  };
  const esconder = () => { dica.hidden = true; mira.setAttribute('visibility', 'hidden'); };
  area.addEventListener('pointermove', (ev) => { const r = area.getBoundingClientRect(); mostrar(Math.round((((ev.clientX - r.left) / r.width) * W - m.l) / (W - m.l - m.r) * ult)); });
  area.addEventListener('pointerleave', esconder);
  area.addEventListener('blur', esconder);
  area.addEventListener('keydown', (ev) => { const s = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (s) { ev.preventDefault(); mostrar(atual + s); } });
}

// Os mesmos números em tabela, uma linha por semana.
export function tabelaDaCurva(c) {
  const dias = []; for (let d = 7; d < c.pontos.length - 1; d += 7) dias.push(d);
  dias.push(c.pontos.length - 1);
  const cel = (v) => (v == null ? '<span class="mudo">—</span>' : pct(Math.round(v * 1000) / 1000));
  return `<div class="tabela-wrap"><table data-sem-ordem><thead><tr><th>Até</th><th class="num">Previsto</th><th class="num">Executado</th><th class="num">Gasto</th><th class="num">Gasto (R$)</th></tr></thead><tbody>
    ${dias.map((d) => { const p = c.pontos[d]; return `<tr><td class="nw">${p.data ? dataCurta(p.data) : `dia ${d}`} <span class="mudo peq">dia ${d}</span></td><td class="num">${cel(p.previsto)}</td><td class="num">${cel(executadoEm(c.executado, d))}</td><td class="num">${cel(p.gasto)}</td><td class="num">${p.gastoValor == null ? '<span class="mudo">—</span>' : brl(p.gastoValor)}</td></tr>`; }).join('')}
  </tbody></table></div>`;
}
