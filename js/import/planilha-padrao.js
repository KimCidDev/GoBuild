// Importador da planilha padrão da Go! Build.
// Entrada: "pasta" já lida (ver xlsx-adapter.js):
//   { nomeArquivo, abas: { [nome]: { grid: any[][], formulas: Set<"lin,col"> } } }
//   grid[lin][col] com índices a partir de 0; células com erro vêm como { erro: '#REF!' }.
// Saída: proposta de obra + conferência de totais + avisos. Nada é gravado aqui.
//
// Tolerância: acha cabeçalhos pelo texto, não por posição fixa; aceita linhas apagadas,
// códigos pulados (sem 10, sem 6.1) e o bloco de resumo abaixo dos itens.

import { paraCentavos } from '../domain/dinheiro.js';
import { REGRAS } from '../domain/regras.js';
import { sugerirAplicacoes } from '../domain/sugestoes.js';
import { TIPO, naturezaDoItem, lerStatusContratacao } from '../domain/obra.js';
import { norm } from '../domain/texto.js';

const ehErro = (v) => v && typeof v === 'object' && 'erro' in v;
const RE_CODIGO = /^\d+(\.\d+)*$/;

export function acharAba(pasta, ...candidatos) {
  const nomes = Object.keys(pasta.abas);
  for (const c of candidatos) {
    const achou = nomes.find((n) => norm(n) === norm(c)) || nomes.find((n) => norm(n).startsWith(norm(c)));
    if (achou) return { nome: achou, ...pasta.abas[achou] };
  }
  return null;
}

function celula(aba, l, c) {
  return aba.grid[l]?.[c] ?? null;
}

function lerCodigo(v, avisos, linha) {
  if (v === null || v === undefined || ehErro(v)) return null;
  if (typeof v === 'number') {
    if (Number.isInteger(v)) return String(v);
    avisos.push({ tipo: 'codigo-numerico', linha, texto: `Linha ${linha}: o código ${v} está como número; um zero final pode ter sumido (16.10 vira 16.1). Confira.` });
    return String(v);
  }
  const s = String(v).trim();
  return RE_CODIGO.test(s) ? s : null;
}

// ---------- ORÇAMENTO ----------

function acharCabecalhoOrcamento(aba) {
  for (let l = 0; l < Math.min(aba.grid.length, 40); l++) {
    const row = aba.grid[l] || [];
    for (let c = 0; c < row.length; c++) {
      if (norm(row[c]) === 'item' && norm(row[c + 1]).startsWith('descri')) return { l, cItem: c, cDesc: c + 1 };
    }
  }
  return null;
}

function mapearColunas(aba, cab) {
  const row = aba.grid[cab.l] || [];
  const col = { item: cab.cItem, desc: cab.cDesc };
  const mo = [], mat = [], tot = [];
  for (let c = cab.cDesc + 1; c < row.length; c++) {
    const t = norm(row[c]);
    if (t.startsWith('unid')) col.unid = c;
    else if (t.startsWith('quant')) col.quant = c;
    else if (t.startsWith('quebra')) col.quebra = c;
    else if (t.startsWith('valor m.o') || t === 'valor mo') mo.push(c);
    else if (t.startsWith('valor material')) mat.push(c);
    else if (t === 'total') tot.push(c);
  }
  // Ordem na planilha: [unitário, sem BDI, final] para M.O. e material; [sem BDI, final] para total.
  if (mo.length < 3 || mat.length < 3 || tot.length < 2) return null;
  [col.unitMO, col.custoMO, col.vendaMO] = mo;
  [col.unitMat, col.custoMat, col.vendaMat] = mat;
  [col.custo, col.venda] = tot;
  return col;
}

// Modelo novo: "OBRA: <nome>" no cabeçalho.
function acharNomeObra(aba, ateLinha) {
  for (let l = 0; l < ateLinha; l++) {
    for (const v of aba.grid[l] || []) {
      const t = String(v ?? '');
      if (/^obra\s*:/i.test(t.trim())) { const n = t.split(':').slice(1).join(':').trim(); if (n) return n; }
    }
  }
  return '';
}

function acharEndereco(aba, ateLinha) {
  for (let l = 0; l < ateLinha; l++) {
    for (const v of aba.grid[l] || []) {
      const t = String(v ?? '');
      if (norm(t).startsWith('endereco da obra')) return t.split(':').slice(1).join(':').trim();
    }
  }
  return '';
}

function acharRodape(aba, depoisDe) {
  for (let l = depoisDe; l < aba.grid.length; l++) {
    const row = aba.grid[l] || [];
    const cTotBDI = row.findIndex((v) => norm(v) === 'total bdi');
    if (cTotBDI < 0) continue;
    const cTot = row.findIndex((v) => norm(v) === 'total');
    const prox = aba.grid[l + 1] || [];
    const venda = prox[cTotBDI];
    const custo = cTot >= 0 ? prox[cTot] : null;
    if (typeof venda === 'number') {
      return { linha: l + 2, venda: paraCentavos(venda), custo: typeof custo === 'number' ? paraCentavos(custo) : null };
    }
  }
  return null;
}

export function importarOrcamento(aba) {
  const avisos = [], erros = [];
  const cab = acharCabecalhoOrcamento(aba);
  if (!cab) return { erros: ['Não achei o cabeçalho "Item | Descrição" na aba ORÇAMENTO.'], avisos, itens: [] };
  const col = mapearColunas(aba, cab);
  if (!col) return { erros: ['Achei o cabeçalho, mas não as colunas de valor (M.O., material e total, unitário / sem BDI / final).'], avisos, itens: [] };

  const brutos = [];
  let ultimaLinhaItem = cab.l;
  for (let l = cab.l + 1; l < aba.grid.length; l++) {
    const linha = l + 1;
    const codigo = lerCodigo(celula(aba, l, col.item), avisos, linha);
    if (!codigo) continue;
    ultimaLinhaItem = l;
    const pega = (c) => (c === undefined ? null : celula(aba, l, c));
    const campos = ['unitMO', 'unitMat', 'custoMO', 'custoMat', 'custo', 'vendaMO', 'vendaMat', 'venda'];
    const v = {};
    for (const k of campos) {
      const x = pega(col[k]);
      if (ehErro(x)) { erros.push(`Linha ${linha} (${codigo}): erro ${x.erro} na coluna de ${k}. Corrija no Excel e salve de novo.`); v[k] = 0; }
      else v[k] = typeof x === 'number' ? x : 0;
    }
    const temFormula = (k) => col[k] !== undefined && aba.formulas.has(`${l},${col[k]}`);
    brutos.push({
      codigo, linha,
      descricao: String(pega(col.desc) ?? '').trim(),
      unidade: pega(col.unid) == null ? null : String(pega(col.unid)).trim(),
      quantidade: typeof pega(col.quant) === 'number' ? pega(col.quant) : null,
      quebra: typeof pega(col.quebra) === 'number' ? pega(col.quebra) : null,
      unitMO: v.unitMO, unitMat: v.unitMat,
      custoMO: paraCentavos(v.custoMO), custoMat: paraCentavos(v.custoMat), custo: paraCentavos(v.custo),
      vendaMO: paraCentavos(v.vendaMO), vendaMat: paraCentavos(v.vendaMat), venda: paraCentavos(v.venda),
      digitado: ['custoMO', 'custoMat', 'vendaMO', 'vendaMat'].filter((k) => v[k] !== 0 && !temFormula(k)),
    });
  }

  // Hierarquia: folha = nenhum outro código começa com "codigo."
  let codigos = brutos.map((b) => b.codigo);
  let repetidos = codigos.filter((c, i) => codigos.indexOf(c) !== i);
  let renumeracao = null;
  if (repetidos.length) {
    // Modelo em reorganização: propõe uma numeração pela estrutura das linhas. Só vale com confirmação.
    const sug = proporNumeracao(brutos);
    renumeracao = { repetidos: [...new Set(repetidos)], ...sug };
    brutos.splice(0, brutos.length, ...sug.brutos);
    codigos = brutos.map((b) => b.codigo);
    repetidos = codigos.filter((c, i) => codigos.indexOf(c) !== i);
    if (repetidos.length) erros.push(`Códigos repetidos no orçamento: ${[...new Set(repetidos)].join(', ')}.`);
  }
  const itens = brutos.map((b) => {
    const folha = !codigos.some((c) => c.startsWith(b.codigo + '.'));
    const nivel = b.codigo.split('.').length;
    const base = { codigo: b.codigo, descricao: b.descricao, nivel, folha, linha: b.linha, disciplina: b.codigo.split('.')[0] };
    if (!folha) return { ...base, totalPlanilha: { custo: b.custo, venda: b.venda } };
    return { ...base, unidade: b.unidade, quantidade: b.quantidade, quebra: b.quebra, unitMO: b.unitMO, unitMat: b.unitMat,
      custoMO: b.custoMO, custoMat: b.custoMat, custo: b.custo, vendaMO: b.vendaMO, vendaMat: b.vendaMat, venda: b.venda, _digitado: b.digitado };
  });

  for (const it of itens) if (it.folha) it.natureza = naturezaDoItem(itens, it);

  // Avisos de conteúdo (não bloqueiam; vão para a conferência)
  const fs = itens.filter((i) => i.folha);
  const razoes = fs.filter((f) => f.custo > 0).map((f) => Math.round((f.venda / f.custo) * 100) / 100);
  const moda = razoes.sort((a, b) => razoes.filter((x) => x === b).length - razoes.filter((x) => x === a).length)[0];
  for (const f of fs) {
    const d = norm(f.descricao);
    if (f.custo === 0 && f.venda === 0) avisos.push({ tipo: 'item-zerado', codigo: f.codigo, texto: `${f.codigo} ${f.descricao}: item sem valor. Vira meta zero.` });
    if (f.custo !== f.custoMO + f.custoMat) avisos.push({ tipo: 'soma', codigo: f.codigo, texto: `${f.codigo}: total sem BDI (${f.custo / 100}) ≠ M.O. + material (${(f.custoMO + f.custoMat) / 100}).` });
    if (d.startsWith('material') && f.custoMO > 0 && f.custoMat === 0) avisos.push({ tipo: 'coluna-trocada', codigo: f.codigo, texto: `${f.codigo} "${f.descricao}": é material, mas o valor está na coluna de M.O. (muda o BDI aplicado).` });
    if ((d.startsWith('mao de obra') || d.startsWith('mao de')) && f.custoMat > 0 && f.custoMO === 0) avisos.push({ tipo: 'coluna-trocada', codigo: f.codigo, texto: `${f.codigo} "${f.descricao}": é mão de obra, mas o valor está na coluna de material.` });
    if (f.quebra && f.quebra !== 1 && f.custoMat === 0 && f.custoMO > 0) avisos.push({ tipo: 'quebra-ignorada', codigo: f.codigo, texto: `${f.codigo}: quebra de ${f.quebra} num item só de M.O.; a fórmula da planilha aplica quebra só no material, então ela não entrou no valor.` });
    if (f.custo > 0 && moda && f.venda / f.custo < 1.01) avisos.push({ tipo: 'sem-bdi', codigo: f.codigo, texto: `${f.codigo} ${f.descricao}: preço de venda igual ao custo (sem BDI). Nos outros itens a venda é ${String(moda).replace('.', ',')}× o custo. Confirme se deve gerar meta de compra.` });
    if (f._digitado.length) avisos.push({ tipo: 'valor-digitado', codigo: f.codigo, texto: `${f.codigo} ${f.descricao}: valor digitado à mão no lugar da fórmula (${f._digitado.map(rotuloColuna).join(', ')}).` });
    delete f._digitado;
  }

  // Muitos itens zerados = modelo em branco ou em montagem: um aviso só, em vez de dezenas.
  const zerados = avisos.filter((a) => a.tipo === 'item-zerado');
  if (zerados.length > 5) {
    for (let k = avisos.length - 1; k >= 0; k--) if (avisos[k].tipo === 'item-zerado') avisos.splice(k, 1);
    avisos.push({ tipo: 'item-zerado', texto: `${zerados.length} itens sem valor (${zerados.slice(0, 6).map((a) => a.codigo).join(', ')}…). Se é um modelo em branco, está tudo certo; numa obra real, esses itens ficam com meta zero.` });
  }

  // Conferência de totais
  const soma = fs.reduce((a, f) => ({ custo: a.custo + f.custo, venda: a.venda + f.venda }), { custo: 0, venda: 0 });
  const rodape = acharRodape(aba, ultimaLinhaItem + 1);
  if (!rodape) avisos.push({ tipo: 'sem-rodape', texto: 'Não achei a linha de totais (TOTAL BDI) abaixo dos itens. A conferência fica só por disciplina.' });
  const disciplinas = itens.filter((i) => i.nivel === 1).map((g) => {
    const filhos = fs.filter((f) => f.disciplina === g.codigo);
    const imp = filhos.reduce((a, f) => ({ custo: a.custo + f.custo, venda: a.venda + f.venda }), { custo: 0, venda: 0 });
    const temTotal = g.folha ? false : (g.totalPlanilha.custo !== 0 || g.totalPlanilha.venda !== 0 || imp.custo === 0);
    return {
      codigo: g.codigo, descricao: g.descricao, nItens: filhos.length,
      planilha: g.folha ? null : g.totalPlanilha, importado: imp,
      ok: !temTotal || (g.totalPlanilha.custo === imp.custo && g.totalPlanilha.venda === imp.venda),
    };
  });
  const conferencia = {
    rodape, soma, disciplinas,
    ok: (!rodape || (rodape.venda === soma.venda && (rodape.custo === null || rodape.custo === soma.custo))) && disciplinas.every((d) => d.ok),
  };
  for (const g of itens) if (!g.folha) delete g.totalPlanilha;

  return { itens, conferencia, avisos, erros, renumeracao, endereco: acharEndereco(aba, cab.l), nomeObra: acharNomeObra(aba, cab.l) };
}

// Numeração sugerida a partir da ordem das linhas:
//  - disciplina = código inteiro (mantido);
//  - grupo = linha sem unidade seguida de item com unidade, ou seguida de código mais profundo;
//  - item = o resto; linhas sem descrição e sem valor (modelo em branco) são ignoradas.
export function proporNumeracao(brutos) {
  const prof = (c) => c.split('.').length;
  const vazio = (b) => !b.descricao && !b.custo && !b.venda;
  const uteis = brutos.filter((b) => prof(b.codigo) === 1 || !vazio(b));
  const ignoradas = brutos.filter((b) => prof(b.codigo) > 1 && vazio(b)).map((b) => b.linha);
  const mapa = [];
  const novos = [];
  let disc = null, k = 0, grupo = null, i = 0;
  uteis.forEach((b, idx) => {
    const prox = uteis[idx + 1];
    let novo;
    if (prof(b.codigo) === 1) {
      disc = b.codigo; k = 0; grupo = null; novo = disc;
    } else {
      const ehGrupo = !b.unidade && prox && prof(prox.codigo) > 1 && (!!prox.unidade || prof(prox.codigo) > prof(b.codigo));
      if (ehGrupo) { grupo = `${disc}.${++k}`; i = 0; novo = grupo; }
      else if (grupo) novo = `${grupo}.${++i}`;
      else novo = `${disc}.${++k}`;
    }
    if (novo !== b.codigo) mapa.push({ linha: b.linha, de: b.codigo, para: novo, descricao: b.descricao });
    novos.push({ ...b, codigo: novo });
  });
  return { brutos: novos, mapa, ignoradas };
}

function rotuloColuna(k) {
  return { custoMO: 'M.O. sem BDI', custoMat: 'material sem BDI', vendaMO: 'M.O. final', vendaMat: 'material final' }[k] || k;
}

// ---------- METAS X REALIZADO: percentual da meta ----------

export function lerPercentualMeta(aba) {
  if (!aba) return null;
  for (let l = 0; l < Math.min(aba.grid.length, 8); l++) {
    const row = aba.grid[l] || [];
    for (let c = 1; c < row.length; c++) {
      if (norm(row[c]) === 'totais' && typeof row[c - 1] === 'number' && row[c - 1] >= 0 && row[c - 1] < 1) {
        return { pct: row[c - 1], onde: `${aba.nome}, linha ${l + 1}` };
      }
    }
  }
  return null;
}

// ---------- NOTAS: lançamentos já feitos (realizado legado) ----------

export function importarNotas(aba, itens) {
  const avisos = [];
  if (!aba) return { lancamentos: [], avisos: [{ tipo: 'sem-notas', texto: 'A planilha não tem aba NOTAS. A obra começa sem realizado.' }] };
  let cab = null;
  for (let l = 0; l < Math.min(aba.grid.length, 30) && !cab; l++) {
    const row = (aba.grid[l] || []).map(norm);
    if (row.some((t) => t.startsWith('razao social')) && row.some((t) => t.startsWith('codigo orc'))) {
      const idx = (f) => row.findIndex(f);
      cab = {
        l,
        fornecedor: idx((t) => t.startsWith('razao social')),
        nf: idx((t) => t === 'nf' || t.startsWith('nota')),
        valor: idx((t) => t === 'valor'),
        codigo: idx((t) => t.startsWith('codigo orc')),
        aplicado: idx((t) => t.startsWith('valor aplicado')),
        fd: idx((t) => t === 'fd'),
        obs: idx((t) => t.startsWith('observ')),
      };
    }
  }
  if (!cab || cab.valor < 0 || cab.codigo < 0) {
    return { lancamentos: [], avisos: [{ tipo: 'notas-sem-cabecalho', texto: 'Achei a aba NOTAS, mas não o cabeçalho (RAZÃO SOCIAL / VALOR / CÓDIGO ORÇAMENTO). As notas não foram importadas.' }] };
  }

  const porCodigo = new Map(itens.map((i) => [i.codigo, i]));
  const lancamentos = [];
  for (let l = cab.l + 1; l < aba.grid.length; l++) {
    const g = (c) => (c >= 0 ? aba.grid[l]?.[c] ?? null : null);
    const fornecedor = g(cab.fornecedor), valorBruto = g(cab.valor);
    if (fornecedor == null && valorBruto == null) continue;
    const linha = l + 1;
    if (typeof valorBruto !== 'number') {
      const obs = g(cab.obs) == null ? '' : String(g(cab.obs)).trim();
      avisos.push({
        tipo: 'nota-sem-valor',
        texto: `NOTAS linha ${linha} (${String(fornecedor ?? 'sem fornecedor').trim()}): coluna VALOR vazia, não entrou no realizado.${obs ? ` Observação: "${obs}"` : ''}`,
      });
      continue;
    }
    const valor = paraCentavos(valorBruto);
    const aplicadoBruto = g(cab.aplicado);
    const aplicado = typeof aplicadoBruto === 'number' ? paraCentavos(aplicadoBruto) : valor;
    const codigoOriginal = g(cab.codigo) == null || ehErro(g(cab.codigo)) ? null : String(g(cab.codigo)).trim();
    const item = codigoOriginal ? porCodigo.get(codigoOriginal) : null;

    let motivo = null;
    if (!codigoOriginal) motivo = 'sem-codigo';
    else if (!item) motivo = 'codigo-inexistente';
    else if (!item.folha) motivo = 'codigo-de-grupo';
    else if (aplicado !== valor) motivo = 'valor-aplicado-diferente';

    const nf = g(cab.nf);
    lancamentos.push({
      id: `notas-${linha}`,
      tipo: TIPO.REALIZADO,
      origem: 'planilha-notas',
      linhaPlanilha: linha,
      fornecedor: fornecedor == null ? '' : String(fornecedor).trim(),
      documento: nf == null ? '' : String(nf).trim(),
      valor,
      codigoOriginal,
      faturamentoDireto: g(cab.fd) == null ? null : String(g(cab.fd)).trim(),
      observacao: g(cab.obs) == null ? '' : String(g(cab.obs)).trim(),
      aplicacoes: motivo ? [] : [{ codigo: item.codigo, valor }],
      motivoPendencia: motivo,
      sugestoes: motivo && codigoOriginal ? sugerirAplicacoes(codigoOriginal, itens).map((s) => s.item.codigo) : [],
    });
  }
  return { lancamentos, avisos };
}

export const MOTIVOS = {
  'sem-codigo': 'Sem código de orçamento',
  'codigo-de-grupo': 'Código de grupo (precisa do item)',
  'codigo-inexistente': 'Código que não existe nesta obra',
  'valor-aplicado-diferente': 'Valor aplicado diferente do valor da nota',
  'orcamento-mudou': 'O item saiu do orçamento: escolha o novo item',
};

// ---------- STATUS CONTRATAÇÃO: escopo de obra ----------

export function importarEscopo(aba, itens) {
  const escopo = {};
  if (!aba) return { escopo, n: 0 };
  let cab = null;
  for (let l = 0; l < Math.min(aba.grid.length, 20) && !cab; l++) {
    const row = (aba.grid[l] || []).map(norm);
    const c = row.indexOf('codigo'), e = row.indexOf('entrada'), st = row.indexOf('status');
    if (c >= 0 && e >= 0 && st >= 0) cab = { l, c, e, st };
  }
  if (!cab) return { escopo, n: 0 };
  const folhas = new Set(itens.filter((i) => i.folha).map((i) => i.codigo));
  let n = 0;
  for (let l = cab.l + 1; l < aba.grid.length; l++) {
    const row = aba.grid[l] || [];
    const cod = row[cab.c] == null || ehErro(row[cab.c]) ? null : String(row[cab.c]).trim();
    if (!cod || !folhas.has(cod)) continue;
    const ent = row[cab.e];
    const entrada = typeof ent === 'string' && /^\d{4}-\d{2}-\d{2}/.test(ent) ? ent.slice(0, 10) : null;
    const status = lerStatusContratacao(row[cab.st]);
    if (!entrada && !status) continue;
    escopo[cod] = { entrada, status: status || 'nao-contratado', atualizadoPor: 'planilha', atualizadoEm: null };
    n += 1;
  }
  return { escopo, n };
}

// ---------- CRONOGRAMA: entrada de cada disciplina ----------
// A aba tem uma linha por disciplina (pelo nome) e colunas "DIA 1-4", "DIA 5-9"...; as barras são
// células pintadas. Guardamos o primeiro e o último dia marcados; a data vem do início da obra (cadastro).
export function importarCronograma(aba, itens) {
  const vazio = { cronograma: [], n: 0, semPar: [] };
  if (!aba) return vazio;
  const pintadas = aba.preenchidas || new Set();
  let cab = null;
  for (let l = 0; l < Math.min(aba.grid.length, 15) && !cab; l++) {
    const cols = [];
    (aba.grid[l] || []).forEach((v, c) => {
      const m = /dia\s*(\d+)\s*[-–a]\s*(\d+)/i.exec(String(v ?? '').replace(/\s+/g, ' '));
      if (m) cols.push({ c, de: Number(m[1]), ate: Number(m[2]) });
    });
    if (cols.length >= 3) cab = { l, cols };
  }
  if (!cab) return vazio;
  const cNome = Math.max(0, cab.cols[0].c - 1);
  const disciplinas = itens.filter((i) => i.nivel === 1);
  // Os nomes mudam entre o orçamento e o cronograma ("HIDRÁULICAS/GÁS" × "HIDROSSANITÁRIAS",
  // "COMUNICAÇÃO VISUAL E MÁRMORES" = duas disciplinas). 1ª passada: nome igual; 2ª: palavras em comum.
  const GENERICAS = new Set(['instalacoes', 'instalacao', 'servicos', 'servico', 'moveis', 'soltos', 'geral', 'gerais']);
  const palavras = (t) => norm(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !GENERICAS.has(w));
  const parecidas = (a, b) => a.slice(0, 4) === b.slice(0, 4);
  const linhas = [];
  for (let l = cab.l + 1; l < aba.grid.length; l++) {
    const nome = String(celula(aba, l, cNome) ?? '').trim();
    const marcadas = cab.cols.filter(({ c }) => pintadas.has(`${l},${c}`));
    if (nome && marcadas.length) linhas.push({ nome, de: Math.min(...marcadas.map((m) => m.de)), ate: Math.max(...marcadas.map((m) => m.ate)), achadas: [] });
  }
  const usadas = new Set();
  for (const ln of linhas) {
    const d = disciplinas.find((x) => !usadas.has(x.codigo) && norm(x.descricao) === norm(ln.nome));
    if (d) { ln.achadas.push(d); usadas.add(d.codigo); }
  }
  for (const ln of linhas.filter((x) => !x.achadas.length)) {
    const pl = palavras(ln.nome);
    for (const d of disciplinas) {
      if (usadas.has(d.codigo)) continue;
      if (palavras(d.descricao).some((w) => pl.some((p) => parecidas(w, p)))) { ln.achadas.push(d); usadas.add(d.codigo); }
    }
  }
  const cronograma = [], semPar = [];
  for (const ln of linhas) {
    if (!ln.achadas.length) { semPar.push(ln.nome); continue; }
    for (const d of ln.achadas) cronograma.push({ disciplina: d.codigo, nome: d.descricao, linhaCronograma: ln.nome, diaInicio: ln.de, diaFim: ln.ate });
  }
  cronograma.sort((a, b) => Number(a.disciplina) - Number(b.disciplina));
  return { cronograma, n: cronograma.length, semPar };
}

// ---------- tudo junto ----------

export function importarPlanilhaPadrao(pasta) {
  const abaOrc = acharAba(pasta, 'ORÇAMENTO', 'ORCAMENTO');
  if (!abaOrc) {
    return { erros: [`Não achei a aba ORÇAMENTO. Abas no arquivo: ${Object.keys(pasta.abas).join(', ')}.`], avisos: [] };
  }
  const orc = importarOrcamento(abaOrc);
  if (orc.erros.length && !orc.itens.length) return { erros: orc.erros, avisos: orc.avisos };

  const metaLida = lerPercentualMeta(acharAba(pasta, 'METAS X REALIZADO', 'METAS'));
  const avisos = [...orc.avisos];
  if (!metaLida) avisos.push({ tipo: 'meta-padrao', texto: `Não achei o percentual da meta na aba METAS X REALIZADO. Usei ${REGRAS.metaPctPadrao * 100}% (dá para mudar antes de confirmar).` });

  const notas = importarNotas(acharAba(pasta, 'NOTAS'), orc.itens);
  // Com numeração sugerida, os códigos da aba STATUS (que apontam para os códigos antigos) não valem.
  const escopo = orc.renumeracao ? { escopo: {}, n: 0 } : importarEscopo(acharAba(pasta, 'STATUS CONTRATAÇÃO', 'STATUS CONTRATACAO', 'ESCOPO'), orc.itens);
  avisos.push(...notas.avisos);
  const crono = importarCronograma(acharAba(pasta, 'CRONOGRAMA'), orc.itens);
  if (crono.semPar.length) avisos.push({ tipo: 'cronograma-sem-disciplina', texto: `Cronograma: ${crono.semPar.length} linha(s) sem disciplina com o mesmo nome no orçamento (${crono.semPar.slice(0, 4).join(', ')}${crono.semPar.length > 4 ? '…' : ''}). Essas não dão data de entrada.` });

  const pend = notas.lancamentos.filter((l) => l.motivoPendencia);
  const porMotivo = {};
  for (const l of pend) {
    porMotivo[l.motivoPendencia] ??= { n: 0, valor: 0 };
    porMotivo[l.motivoPendencia].n += 1;
    porMotivo[l.motivoPendencia].valor += l.valor;
  }
  const soma = (arr) => arr.reduce((a, l) => a + l.valor, 0);
  const semDocumento = notas.lancamentos.filter((l) => !l.documento);

  const nomeSugerido = orc.nomeObra || orc.endereco || String(pasta.nomeArquivo || 'Obra').replace(/\.[^.]+$/, '');
  return {
    erros: orc.erros,
    avisos,
    proposta: {
      nome: nomeSugerido,
      endereco: orc.endereco,
      metaPct: metaLida ? metaLida.pct : REGRAS.metaPctPadrao,
      metaPctOrigem: metaLida ? metaLida.onde : 'padrão do sistema',
      itens: orc.itens,
      lancamentos: notas.lancamentos,
      escopo: escopo.escopo,
      cronograma: crono.cronograma,
      origem: { arquivo: pasta.nomeArquivo || '', importadoEm: new Date().toISOString() },
    },
    conferencia: orc.conferencia,
    renumeracao: orc.renumeracao,
    escopo: { n: escopo.n },
    cronograma: { n: crono.n, semPar: crono.semPar },
    notas: {
      n: notas.lancamentos.length,
      total: soma(notas.lancamentos),
      apropriados: { n: notas.lancamentos.length - pend.length, valor: soma(notas.lancamentos) - soma(pend) },
      pendentes: { n: pend.length, valor: soma(pend), porMotivo },
      semDocumento: { n: semDocumento.length, valor: soma(semDocumento) },
    },
  };
}
