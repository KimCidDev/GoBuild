// Divide a obra em registros pequenos (uma compra, um item do escopo, um avanço...) e monta de volta.
// É o que permite a Ana lançar uma compra enquanto a Mariana dá baixa em outra, na mesma obra.
export const idDe = (r) => `${r.tipo}/${r.chave}`;
export const limpar = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const objeto = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

// Igualdade de conteúdo: a ordem das chaves não importa (o banco reordena) e undefined = ausente.
export function igual(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => igual(x, b[i]));
  if (!objeto(a) || !objeto(b)) return false;
  const ka = Object.keys(a).filter((k) => a[k] !== undefined), kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => igual(a[k], b[k]));
}

const FORA = ['itens', 'lancamentos', 'escopo', 'avancos', 'planejamento', 'alteradaEm', 'alteradaPor', 'rev'];

// Preço de venda e BDI vão num registro à parte ("precos"): o banco não entrega esse registro para quem
// tem acesso limitado, então o valor nem chega ao computador da pessoa.
export const CAMPOS_VENDA = ['vendaMO', 'vendaMat', 'venda'];
export const semVenda = (i) => { const x = { ...i }; for (const c of CAMPOS_VENDA) delete x[c]; return x; };
const precosDe = (itens) => Object.fromEntries((itens || []).filter((i) => CAMPOS_VENDA.some((c) => i[c] !== undefined))
  .map((i) => [i.codigo, Object.fromEntries(CAMPOS_VENDA.filter((c) => i[c] !== undefined).map((c) => [c, i[c]]))]));

export function partirObra(o) {
  const id = o.id, r = [];
  const por = (tipo, chave, dados) => r.push({ tipo, chave, obra_id: id, dados });
  por('obra', id, Object.fromEntries(Object.entries(o).filter(([k, v]) => !FORA.includes(k) && v !== undefined)));
  por('itens', id, { itens: o.itens.map(semVenda) });
  const precos = precosDe(o.itens);
  if (Object.keys(precos).length) por('precos', id, { itens: precos });
  if (o.planejamento) por('planejamento', id, o.planejamento);
  for (const l of o.lancamentos || []) por('lancamento', `${id}/${l.id}`, l);
  for (const [cod, e] of Object.entries(o.escopo || {})) por('escopo', `${id}/${cod}`, e);
  for (const a of o.avancos || []) por('avanco', `${id}/${a.disciplina}|${a.data}`, a);
  return r;
}

// Ordem das compras: as da planilha pela linha; as do sistema por quando foram lançadas.
const ordemCompra = (a, b) => (a.origem === 'app') - (b.origem === 'app') || (a.linhaPlanilha ?? 0) - (b.linhaPlanilha ?? 0)
  || String(a.registradoEm || '').localeCompare(String(b.registradoEm || '')) || String(a.id).localeCompare(String(b.id));

export function montarObra(registros) {
  const um = (t) => registros.find((r) => r.tipo === t)?.dados;
  const cab = um('obra'), itens = um('itens');
  if (!cab || !itens) return null; // ainda chegando
  const resto = (r) => r.chave.slice(r.obra_id.length + 1);
  const varios = (t) => registros.filter((r) => r.tipo === t);
  const precos = um('precos')?.itens || {};
  const o = { ...cab, itens: itens.itens.map((i) => (Object.hasOwn(precos, i.codigo) ? { ...i, ...precos[i.codigo] } : i)), lancamentos: varios('lancamento').map((r) => r.dados).sort(ordemCompra), escopo: Object.fromEntries(varios('escopo').map((r) => [resto(r), r.dados])) };
  const av = varios('avanco').map((r) => r.dados).sort((a, b) => a.data.localeCompare(b.data));
  if (av.length) o.avancos = av;
  if (um('planejamento')) o.planejamento = um('planejamento');
  return o;
}

// Cadastros e notas são da empresa, não de uma obra.
export const GLOBAIS = { clientes: ['cliente', 'id'], fornecedores: ['fornecedor', 'id'], notas: ['nota', 'chave'] };
export const partirGlobal = (lista, qual) => lista.map((x) => ({ tipo: GLOBAIS[qual][0], chave: String(x[GLOBAIS[qual][1]]), obra_id: null, dados: x }));

// O que mudou entre duas versões: registros novos ou diferentes, e os que sumiram (excluir).
export function diferencas(antes, depois) {
  const a = new Map(antes.map((r) => [idDe(r), r])), d = new Map(depois.map((r) => [idDe(r), r]));
  const out = [];
  for (const [k, r] of d) if (!a.has(k) || !igual(a.get(k).dados, r.dados)) out.push({ ...r, antes: a.get(k)?.dados ?? null });
  for (const [k, r] of a) if (!d.has(k)) out.push({ ...r, antes: r.dados, dados: null });
  return out;
}

// ---------- juntar o trabalho de duas pessoas no mesmo registro ----------
// base = como estava; minha = o que fiz; delas = o que já está no servidor.
// Campo mudado só por um lado: vale a mudança. Mudado pelos dois: vale o que já está no servidor, com aviso.
const ATOMICOS = new Set(['linhaBase', 'origem', 'avisos', 'verbasInternas', 'pavimentos']);
const comId = (xs) => Array.isArray(xs) && xs.every((x) => objeto(x) && x.id !== undefined);

function juntarValor(base, minha, delas, caminho, conflitos) {
  if (igual(minha, base)) return delas;
  if (igual(delas, base) || igual(minha, delas)) return minha;
  if (!ATOMICOS.has(caminho[caminho.length - 1])) {
    if (objeto(minha) && objeto(delas) && objeto(base)) return juntarCampos(base, minha, delas, caminho, conflitos);
    if (comId(minha) && comId(delas) && comId(base)) return juntarLista(base, minha, delas, caminho, conflitos);
  }
  conflitos.push(caminho.join('.'));
  return delas;
}
function juntarCampos(base, minha, delas, caminho, conflitos) {
  const out = {};
  for (const k of new Set([...Object.keys(delas), ...Object.keys(minha)])) {
    const v = juntarValor(base[k], minha[k], delas[k], [...caminho, k], conflitos);
    if (v !== undefined) out[k] = v;
  }
  return out;
}
function juntarLista(base, minha, delas, caminho, conflitos) {
  const de = (xs) => new Map(xs.map((x) => [x.id, x]));
  const B = de(base), M = de(minha), D = de(delas);
  const ordemMudou = !igual(minha.map((x) => x.id), base.map((x) => x.id));
  const ids = [...new Set(ordemMudou ? [...M.keys(), ...D.keys()] : [...D.keys(), ...M.keys()])];
  return ids.map((id) => {
    if (!M.has(id)) return B.has(id) ? undefined : D.get(id);   // eu tirei | elas criaram
    if (!D.has(id)) return B.has(id) ? undefined : M.get(id);   // elas tiraram | eu criei
    return juntarValor(B.get(id) || {}, M.get(id), D.get(id), [...caminho, String(id)], conflitos);
  }).filter((x) => x !== undefined);
}

// Na compra, pagamento e apropriação são dois blocos: mexer em um não atrapalha o outro, mas dois
// acertos no bloco do pagamento ao mesmo tempo nunca se misturam (evita OK num boleto já trocado).
const APROPRIACAO = new Set(['aplicacoes', 'apropriadoPor', 'apropriadoEm', 'apropriacaoRapida', 'sugestoes', 'motivoPendencia']);

export function mesclar(tipo, base, minha, delas) {
  const conflitos = [];
  if (tipo !== 'lancamento') return { valor: juntarValor(base || {}, minha, delas, [], conflitos), conflitos };
  const parte = (o, dentro) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => APROPRIACAO.has(k) === dentro));
  const valor = {};
  for (const [dentro, nome] of [[true, 'apropriação'], [false, 'nota e pagamento']]) {
    const b = parte(base, dentro), m = parte(minha, dentro), d = parte(delas, dentro);
    if (igual(m, b)) Object.assign(valor, d);
    else if (igual(d, b) || igual(m, d)) Object.assign(valor, m);
    else { conflitos.push(nome); Object.assign(valor, d); }
  }
  return { valor, conflitos };
}

// Salvar a partir de uma leitura antiga (janela aberta há tempo, outra aba): refaz só o que mudou
// em cima da obra de agora, em vez de gravar a obra inteira por cima do trabalho dos outros.
export function reaplicar(base, minha, atual) {
  const m = new Map(partirObra(atual).map((r) => [idDe(r), r]));
  for (const d of diferencas(partirObra(base), partirObra(minha))) {
    const id = idDe(d), a = m.get(id);
    if (d.dados === null) { m.delete(id); continue; }
    if (!a) { if (d.antes) throw new Error('Isto foi excluído enquanto a janela estava aberta. Feche e abra de novo.'); m.set(id, d); continue; }
    const j = mesclar(d.tipo, d.antes || {}, d.dados, a.dados);
    if (j.conflitos.length) throw new Error('Outra pessoa mudou isto enquanto a janela estava aberta. Feche, abra de novo e confira antes de salvar.');
    m.set(id, { ...a, dados: j.valor });
  }
  return montarObra([...m.values()]);
}
