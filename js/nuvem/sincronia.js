// Sincronização: o app grava na hora neste navegador e manda para o servidor em seguida.
// Sem internet, as mudanças ficam guardadas aqui e vão quando voltar.
import { idDe, limpar, igual, partirObra, montarObra, partirGlobal, GLOBAIS, diferencas, mesclar } from './registros.js';

const LOTE = 200;
const vazio = () => ({ cursor: 0, versoes: {}, pendentes: {}, soLocal: [], espera: {} });
const rotulo = (r) => (r.tipo === 'lancamento' ? `a compra de ${r.dados?.fornecedor || 'um fornecedor'}` : r.tipo === 'planejamento' ? 'o cronograma' : r.tipo === 'escopo' ? `o escopo do item ${r.chave.split('/')[1]}`
  : r.tipo === 'obra' ? `o cadastro da obra ${r.dados?.nome || ''}` : r.tipo === 'nota' ? `a nota ${r.dados?.numero || ''}` : r.tipo === 'avanco' ? 'o avanço da obra' : ['itens', 'precos'].includes(r.tipo) ? 'o orçamento da obra' : `o cadastro de ${r.dados?.nome || r.tipo}`);

// local: { ler(): {obras, clientes, fornecedores, notas, empresa}, gravar(parcial) } — o que está neste navegador
// estado: { ler(), gravar(x) } — controle da sincronização
export function criarSincronia({ api, local, estado, conferirAcesso = null, relogio = () => Date.now(), aoMudar = () => {}, aoAvisar = () => {}, aoSituacao = () => {} }) {
  const ler = () => ({ ...vazio(), ...(estado.ler() || {}) });
  let rodando = null, repetir = false, conferido = 0, situacao = { tipo: 'ok', pendentes: 0 };
  const situar = (tipo, extra = {}) => { situacao = { tipo, pendentes: Object.keys(ler().pendentes).length, ...extra }; aoSituacao(situacao); };

  // ---------- mudança feita aqui ----------
  function anotar(mudancas) {
    if (!mudancas.length) return;
    const e = ler();
    for (const m of mudancas) {
      const id = idDe(m), p = e.pendentes[id];
      const base = p ? p.base : limpar(m.antes);
      if (m.dados === null && !p && !e.versoes[id]) continue;           // criado e apagado sem nunca ter subido
      e.pendentes[id] = { tipo: m.tipo, chave: m.chave, obra_id: m.obra_id, dados: limpar(m.dados), base, versao: e.versoes[id] || 0, n: (p?.n || 0) + 1 };
    }
    estado.gravar(e);
    situar('enviando');
    agendar();
  }
  const compartilhada = (o) => !!o && !o.treino && !ler().soLocal.includes(`obra/${o.id}`);
  function obraMudou(antes, depois) {
    if (depois ? !compartilhada(depois) : !compartilhada(antes)) return;
    if (!depois) { anotar([{ tipo: 'obra', chave: antes.id, obra_id: antes.id, antes: partirObra(antes)[0].dados, dados: null }]); return; }
    anotar(diferencas(antes ? partirObra(antes) : [], partirObra(depois)));
  }
  function globalMudou(qual, antes, depois) {
    const so = new Set(ler().soLocal);
    anotar(diferencas(partirGlobal(antes, qual), partirGlobal(depois, qual)).filter((r) => !so.has(idDe(r))));
  }
  function empresaMudou(antes, depois) { anotar(diferencas([{ tipo: 'empresa', chave: 'empresa', obra_id: null, dados: antes || {} }], [{ tipo: 'empresa', chave: 'empresa', obra_id: null, dados: depois }])); }

  // ---------- trazer para cá ----------
  // mudancas: Map id → { tipo, chave, obra_id, dados | null }
  function aplicarAqui(mudancas) {
    if (!mudancas.size) return;
    const l = local.ler(), novo = {};
    const porObra = new Map();
    for (const r of mudancas.values()) {
      if (r.obra_id) { if (!porObra.has(r.obra_id)) porObra.set(r.obra_id, []); porObra.get(r.obra_id).push(r); continue; }
      if (r.tipo === 'empresa') { if (r.dados) novo.empresa = r.dados; continue; }
      const [qual, [, campo]] = Object.entries(GLOBAIS).find(([, [t]]) => t === r.tipo);
      const lista = novo[qual] || l[qual];
      novo[qual] = r.dados ? (lista.some((x) => String(x[campo]) === r.chave) ? lista.map((x) => (String(x[campo]) === r.chave ? r.dados : x)) : [...lista, r.dados]) : lista.filter((x) => String(x[campo]) !== r.chave);
    }
    if (porObra.size) {
      const obras = new Map(l.obras.map((o) => [o.id, o]));
      const e = ler();
      for (const [id, rs] of porObra) {
        if (rs.some((r) => r.tipo === 'obra' && r.dados === null)) { obras.delete(id); delete e.espera[id]; continue; }
        const atual = obras.get(id);
        const m = new Map([...(atual ? partirObra(atual) : e.espera[id] || [])].map((r) => [idDe(r), r]));
        for (const r of rs) if (r.dados === null) m.delete(idDe(r)); else m.set(idDe(r), r);
        const o = montarObra([...m.values()]);
        if (o) { obras.set(id, { ...o, alteradaEm: new Date().toISOString(), alteradaPor: rs[rs.length - 1].nome || atual?.alteradaPor || '' }); delete e.espera[id]; } else e.espera[id] = [...m.values()];
      }
      estado.gravar(e);
      novo.obras = [...obras.values()];
    }
    local.gravar(novo);
  }

  async function trazer() {
    let mudou = false;
    for (;;) {
      const linhas = await api.puxar(ler().cursor, 500);
      if (!linhas.length) break;
      const e = ler(), aplicar = new Map(), avisos = [];
      for (const r of linhas) {
        const id = idDe(r), p = e.pendentes[id];
        e.cursor = Math.max(e.cursor, r.seq);
        if ((e.versoes[id] || 0) >= r.versao) continue;                 // eco do que eu mesmo mandei
        e.versoes[id] = r.versao;
        const delas = r.excluido ? null : r.dados;
        if (p) {
          if (delas === null) { delete e.pendentes[id]; avisos.push(`${r.alterado_nome} excluiu ${rotulo({ ...r, dados: r.dados })}. A tua mudança não entrou.`); }
          else if (p.dados === null) { p.base = delas; p.versao = r.versao; continue; }
          else {
            const j = mesclar(r.tipo, p.base, p.dados, delas);
            if (j.conflitos.length) avisos.push(`${r.alterado_nome} mudou ${rotulo(r)} ao mesmo tempo que você. Ficou a versão de ${r.alterado_nome}: confira ${j.conflitos.join(', ')}.`);
            if (igual(j.valor, delas)) delete e.pendentes[id]; else e.pendentes[id] = { ...p, dados: j.valor, base: delas, versao: r.versao, n: p.n + 1 };
            aplicar.set(id, { ...r, dados: j.valor, nome: r.alterado_nome }); mudou = true; continue;
          }
        }
        aplicar.set(id, { ...r, dados: delas, nome: r.alterado_nome }); mudou = true;
      }
      estado.gravar(e);
      aplicarAqui(aplicar);
      avisos.forEach(aoAvisar);
      if (linhas.length < 500) break;
    }
    if (mudou) aoMudar();
  }

  // ---------- mandar ----------
  async function mandar() {
    let lote = LOTE;
    for (let volta = 0; volta < 2000; volta++) {
      const fila = Object.entries(ler().pendentes).slice(0, lote);
      if (!fila.length) return;
      const enviados = new Map(fila);
      let resposta;
      try {
        resposta = await api.gravar(fila.map(([, p]) => ({ tipo: p.tipo, chave: p.chave, obra_id: p.obra_id, versao: p.versao, ...(p.dados === null ? { excluir: true } : { dados: p.dados }) })));
        lote = LOTE;
      } catch (err) {
        if (!err.invalido) throw err;
        if (fila.length > 1) { lote = 1; continue; }                     // acha qual registro o servidor recusou
        const x = ler(); delete x.pendentes[fila[0][0]]; estado.gravar(x);
        aoAvisar(`O servidor não aceitou ${rotulo(fila[0][1])}: ${err.message} A mudança ficou só neste computador.`);
        continue;
      }
      const e = ler(), aplicar = new Map(), avisos = [];
      for (const r of resposta) {
        const id = idDe(r), foi = enviados.get(id), agora = e.pendentes[id];
        if (r.ok) {
          e.versoes[id] = r.versao;
          if (agora && agora.n !== foi.n) { agora.base = foi.dados; agora.versao = r.versao; } else delete e.pendentes[id];
        } else if (r.obraExcluida) { delete e.pendentes[id]; avisos.push('Esta obra foi excluída pela diretoria. A mudança não entrou.'); }
        else if (r.negado) { delete e.pendentes[id]; e.versoes[id] = r.atual.versao; avisos.push(r.negado); e.cursor = 0; e.versoes = {}; }
        else if (!r.atual) { if (agora) agora.versao = 0; }
        else if (r.atual.excluido) { delete e.pendentes[id]; e.versoes[id] = r.atual.versao; aplicar.set(id, { ...foi, dados: null }); avisos.push(`${r.atual.nome} excluiu ${rotulo(foi)}. A tua mudança não entrou.`); }
        else {
          const minha = agora || foi;
          e.versoes[id] = r.atual.versao;
          if (minha.dados === null) { e.pendentes[id] = { ...minha, base: r.atual.dados, versao: r.atual.versao }; continue; }
          const j = mesclar(r.tipo, minha.base, minha.dados, r.atual.dados);
          if (j.conflitos.length) avisos.push(`${r.atual.nome} mudou ${rotulo(foi)} ao mesmo tempo que você. Ficou a versão de ${r.atual.nome}: confira ${j.conflitos.join(', ')}.`);
          if (igual(j.valor, r.atual.dados)) delete e.pendentes[id]; else e.pendentes[id] = { ...minha, dados: j.valor, base: r.atual.dados, versao: r.atual.versao, n: minha.n + 1 };
          aplicar.set(id, { ...foi, dados: j.valor, nome: r.atual.nome });
        }
      }
      estado.gravar(e);
      if (aplicar.size) { aplicarAqui(aplicar); aoMudar(); }
      avisos.forEach(aoAvisar);
    }
  }

  // Um ciclo por vez: manda, depois traz.
  // Quem perdeu o acesso não recebe erro ao ler (as regras do banco só escondem as linhas): por isso a
  // conferência de tempos em tempos.
  function sincronizar({ conferir = false } = {}) {
    if (conferir) conferido = 0;
    if (rodando) { repetir = true; return rodando; }
    rodando = (async () => {
      try {
        if (conferirAcesso && relogio() - conferido > 60000) {
          if (!(await conferirAcesso())) throw Object.assign(new Error('Sem acesso.'), { semAcesso: true });
          conferido = relogio();
        }
        do { repetir = false; if (Object.keys(ler().pendentes).length) situar('enviando'); await mandar(); await trazer(); } while (repetir);
        situar('ok', { em: new Date().toISOString() });
      } catch (err) {
        situar(err.semAcesso ? 'sem-acesso' : err.semInternet ? 'sem-internet' : 'erro', { mensagem: err.message });
      } finally { rodando = null; }
    })();
    return rodando;
  }
  // A pessoa mudou de área: o que ela pode ver mudou. Lê tudo de novo; o que falta enviar continua na fila.
  function lerDeNovo() { const e = ler(); e.cursor = 0; e.versoes = {}; estado.gravar(e); }
  let espera = null;
  function agendar() { clearTimeout(espera); espera = setTimeout(sincronizar, 400); }

  // Primeiro login num computador que já tinha obras: elas ficam só aqui até alguém decidir compartilhar.
  function separarLocais() {
    const l = local.ler(), e = ler();
    const conhecido = (id) => e.versoes[id] || e.pendentes[id];
    e.soLocal = [...l.obras.map((o) => `obra/${o.id}`), ...Object.keys(GLOBAIS).flatMap((q) => partirGlobal(l[q], q).map(idDe))].filter((id) => !conhecido(id));
    estado.gravar(e);
  }
  function compartilhar(obraIds) {
    const l = local.ler(), e = ler();
    const vai = new Set(obraIds.map((i) => `obra/${i}`));
    const globais = Object.keys(GLOBAIS).flatMap((q) => partirGlobal(l[q], q)).filter((r) => e.soLocal.includes(idDe(r)));
    e.soLocal = e.soLocal.filter((id) => id.startsWith('obra/') && !vai.has(id));
    estado.gravar(e);
    for (const o of l.obras.filter((x) => obraIds.includes(x.id))) obraMudou(null, o);
    anotar(globais.map((r) => ({ ...r, antes: null })));
    if (l.empresa?.cnpj && !e.versoes['empresa/empresa']) empresaMudou(null, l.empresa);
    return sincronizar();
  }

  const compartilhadaPorId = (id) => { const e = ler(); return !e.soLocal.includes(`obra/${id}`) && !!(e.versoes[`obra/${id}`] || e.pendentes[`obra/${id}`]); };

  return { compartilhada: compartilhadaPorId, obraMudou, globalMudou, empresaMudou, sincronizar, lerDeNovo, separarLocais, compartilhar, situacao: () => situacao, soLocal: () => ler().soLocal, pendentes: () => Object.keys(ler().pendentes).length };
}
