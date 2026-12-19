// Cronograma da obra feito no sistema (Pietro, 19/12): "gere um cronograma GANTT baseado nos itens
// de obra"; "batalha naval: melhor cronograma que tem, qualquer um entende". Começa manual e, com
// várias obras, pode aprender (fase futura).
//
// Modelo: prazo em dias corridos (dia 1 = início da obra, no cadastro) e uma lista ordenada de
// tarefas. Cada tarefa tem os dias marcados (os quadradinhos pintados), quem fornece (Go! ou
// cliente: tem coisa que não é contratação nossa e precisa caber no cronograma) e, se for de uma
// disciplina do orçamento, o código dela — é daí que sai a data de entrada no escopo.

const novoId = () => `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
export const RESPONSAVEL = { go: 'Go!', cliente: 'Cliente' };

// Primeira versão: uma tarefa por disciplina do orçamento, com as barras que vieram da aba
// CRONOGRAMA da planilha (se houver). Não grava nada até alguém mexer.
export function planejamentoInicial(obra) {
  const crono = obra.cronograma || [];
  const prazo = Math.max(30, ...crono.map((c) => c.diaFim || 0));
  const disciplinas = obra.itens.filter((i) => i.nivel === 1);
  const tarefas = disciplinas.map((d) => {
    const c = crono.find((x) => x.disciplina === d.codigo);
    const dias = c ? Array.from({ length: c.diaFim - c.diaInicio + 1 }, (_, k) => c.diaInicio + k) : [];
    return { id: `d-${d.codigo}`, nome: d.descricao, disciplina: d.codigo, responsavel: 'go', dias };
  });
  return { prazoDias: prazo, tarefas, origem: crono.length ? 'planilha' : 'vazio' };
}

export function planejamentoDe(obra) {
  return obra.planejamento || planejamentoInicial(obra);
}

const comPlan = (obra, fn, quem) => {
  const p = planejamentoDe(obra);
  const novo = fn({ ...p, tarefas: p.tarefas.map((t) => ({ ...t, dias: [...t.dias] })) });
  return { ...obra, planejamento: { ...novo, origem: novo.origem === 'vazio' || novo.origem === 'planilha' ? 'editado' : novo.origem, atualizadoPor: String(quem || '').trim() || null, atualizadoEm: new Date().toISOString() } };
};
const achar = (p, id) => { const t = p.tarefas.find((x) => x.id === id); if (!t) throw new Error('Tarefa não encontrada.'); return t; };

export function definirPrazo(obra, dias, quem) {
  const n = Math.round(Number(dias));
  if (!Number.isFinite(n) || n < 1 || n > 730) throw new Error('Prazo entre 1 e 730 dias.');
  return comPlan(obra, (p) => ({ ...p, prazoDias: n, tarefas: p.tarefas.map((t) => ({ ...t, dias: t.dias.filter((d) => d <= n) })) }), quem);
}

// Clique num quadradinho: pinta ou apaga. Na visão semanal, pinta/apaga a semana inteira.
export function marcarDias(obra, tarefaId, dias, pintar, quem) {
  return comPlan(obra, (p) => {
    const t = achar(p, tarefaId);
    const s = new Set(t.dias);
    for (const d of dias) if (d >= 1 && d <= p.prazoDias) (pintar ? s.add(d) : s.delete(d));
    t.dias = [...s].sort((a, b) => a - b);
    return p;
  }, quem);
}

export function adicionarTarefa(obra, { nome, responsavel = 'go', disciplina = null }, quem) {
  const n = String(nome || '').trim();
  if (!n) throw new Error('Dê um nome para a tarefa.');
  if (!RESPONSAVEL[responsavel]) throw new Error('Responsável inválido.');
  return comPlan(obra, (p) => ({ ...p, tarefas: [...p.tarefas, { id: novoId(), nome: n, disciplina, responsavel, dias: [] }] }), quem);
}

export function editarTarefa(obra, tarefaId, campos, quem) {
  if (campos.responsavel && !RESPONSAVEL[campos.responsavel]) throw new Error('Responsável inválido.');
  if (campos.nome !== undefined && !String(campos.nome).trim()) throw new Error('A tarefa precisa de nome.');
  return comPlan(obra, (p) => { Object.assign(achar(p, tarefaId), campos.nome !== undefined ? { ...campos, nome: String(campos.nome).trim() } : campos); return p; }, quem);
}

export function removerTarefa(obra, tarefaId, quem) {
  return comPlan(obra, (p) => ({ ...p, tarefas: p.tarefas.filter((t) => t.id !== tarefaId) }), quem);
}

// Arrastar e soltar: leva a tarefa para a posição de destino.
export function moverTarefa(obra, tarefaId, paraIndice, quem) {
  return comPlan(obra, (p) => {
    const i = p.tarefas.findIndex((t) => t.id === tarefaId);
    if (i < 0) throw new Error('Tarefa não encontrada.');
    const [t] = p.tarefas.splice(i, 1);
    p.tarefas.splice(Math.max(0, Math.min(paraIndice, p.tarefas.length)), 0, t);
    return p;
  }, quem);
}

// Ordem automática: pela primeira data marcada (tarefas sem dia vão para o fim).
export function ordenarPorInicio(obra, quem) {
  return comPlan(obra, (p) => ({ ...p, tarefas: [...p.tarefas].sort((a, b) => (a.dias[0] ?? 1e9) - (b.dias[0] ?? 1e9)) }), quem);
}

// Primeiro dia da tarefa ligada à disciplina do item (para a data de entrada do escopo).
export function diaDeEntrada(obra, codigoItem) {
  const disc = String(codigoItem).split('.')[0];
  const ts = planejamentoDe(obra).tarefas.filter((t) => t.disciplina === disc && t.dias.length);
  return ts.length ? Math.min(...ts.map((t) => t.dias[0])) : null;
}

export const semanaDoDia = (d) => Math.ceil(d / 7);
export function tarefasDaSemana(plan, semana) {
  const de = (semana - 1) * 7 + 1, ate = semana * 7;
  return plan.tarefas.filter((t) => t.dias.some((d) => d >= de && d <= ate));
}
