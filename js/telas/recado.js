// Saldo para a obra: a Ana escolhe o que mostrar, copia e manda no WhatsApp.
import { textoDoRecado } from '../domain/recado.js';
import { store } from '../store.js';
import { esc, seg, ligarSeg } from '../ui/html.js';

export function gavetaRecado(obraId, ctx, filtro = 'alertas') {
  const obra = store.obter(obraId);
  const ds = obra.itens.filter((i) => i.nivel === 1);
  const porDisciplina = !['alertas', 'todos'].includes(filtro);
  const g = ctx.abrirGaveta(`
    <header><div><div class="mudo peq">${esc(obra.nome)}</div><h2>📲 Saldo para a obra</h2>
      <div class="mudo peq">Mensagem pronta para o WhatsApp. Mostra só quanto foi gasto e quanto ainda dá para gastar: nada de custo, venda ou BDI.</div></div><button class="fechar" aria-label="Fechar">×</button></header>
    <div class="corpo">
      <div class="barra-ferr">${seg('recFiltro', porDisciplina ? 'disc' : filtro, [['alertas', 'Só alertas'], ['disc', 'Uma disciplina'], ['todos', 'Tudo']])}
        ${porDisciplina ? `<select id="recDisc">${ds.map((d) => `<option value="${esc(d.codigo)}" ${d.codigo === filtro ? 'selected' : ''}>${esc(d.codigo)} ${esc(d.descricao)}</option>`).join('')}</select>` : ''}</div>
      <textarea id="recTexto" rows="18" class="recado" aria-label="Mensagem">${esc(textoDoRecado(obra, filtro))}</textarea>
      <p class="mudo peq">Dá para mudar o texto antes de enviar.</p>
    </div>
    <div class="pe linha-acoes"><span class="ok-tag" id="recOk"></span><button class="btn" id="recCopia">Copiar</button><a class="btn btn-pri" id="recZap" target="_blank" rel="noopener">Abrir no WhatsApp</a></div>`);
  const texto = g.querySelector('#recTexto');
  const abrir = (f) => gavetaRecado(obraId, ctx, f);
  ligarSeg(g, 'recFiltro', (v) => abrir(v === 'disc' ? ds[0].codigo : v));
  g.querySelector('#recDisc')?.addEventListener('change', (e) => abrir(e.target.value));
  g.querySelector('#recCopia').onclick = async () => {
    try { await navigator.clipboard.writeText(texto.value); } catch { texto.select(); document.execCommand('copy'); }
    g.querySelector('#recOk').textContent = '✓ Copiado';
  };
  const zap = g.querySelector('#recZap');
  const link = () => { zap.href = `https://wa.me/?text=${encodeURIComponent(texto.value)}`; };
  texto.addEventListener('input', link); link();
}
