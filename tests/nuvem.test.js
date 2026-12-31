import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { criarObra, registrarCompra, apropriar, definirEscopo, definirCadastro, posicoes } from '../js/domain/obra.js';
import { definirDadosPagamento } from '../js/domain/financeiro.js';
import { marcarDias } from '../js/domain/planejamento.js';
import { registrarAvanco } from '../js/domain/curva-s.js';
import { partirObra, montarObra, diferencas, mesclar, igual, reaplicar, limpar } from '../js/nuvem/registros.js';
import { criarSincronia } from '../js/nuvem/sincronia.js';
import { criarApi } from '../js/nuvem/api.js';
import { NUVEM } from '../js/nuvem/config.js';

const itens = [{ codigo: '1', descricao: 'PINTURA', folha: false, nivel: 1 }, { codigo: '1.1', descricao: 'Tinta', folha: true, nivel: 2, custo: 100000, venda: 150000 }, { codigo: '1.2', descricao: 'Rolo', folha: true, nivel: 2, custo: 50000, venda: 70000 }];
const nova = () => limpar({ ...criarObra({ id: 'o1', nome: 'Obra', itens, cronograma: [{ disciplina: '1', diaInicio: 1, diaFim: 2 }], lancamentos: [{ id: 'p2', tipo: 'realizado', origem: 'planilha', linhaPlanilha: 2, fornecedor: 'B', documento: '1', valor: 20, aplicacoes: [] }, { id: 'p10', tipo: 'realizado', origem: 'planilha', linhaPlanilha: 10, fornecedor: 'C', documento: '2', valor: 30, aplicacoes: [] }] }) });
const compra = (o, valor, quem = 'Ana') => registrarCompra(o, { fornecedor: `F${valor}`, valor }, quem);

test('partir e montar devolve a mesma obra, na mesma ordem', () => {
  let o = compra(definirEscopo(nova(), '1.1', { status: 'contratado' }, 'Marcelo'), 500);
  o = registrarAvanco(marcarDias(o, 'd-1', [3], true, 'Marcelo'), { data: '2026-12-01', valores: { 1: 50 } }, 'Ana');
  const volta = montarObra(partirObra(limpar(o)).sort(() => Math.random() - 0.5));
  assert.ok(igual(volta, limpar(o))); assert.deepEqual(volta.lancamentos.map((l) => l.valor), [20, 30, 500]);
});

test('só o que mudou é enviado', () => {
  const o = nova(), d = diferencas(partirObra(o), partirObra(limpar(compra(o, 500))));
  assert.deepEqual(d.map((r) => r.tipo), ['lancamento']); assert.equal(d[0].antes, null);
});

test('juntar: apropriação e pagamento da mesma compra não se atrapalham', () => {
  const b = nova(), l = b.lancamentos[0], de = (o) => limpar(o.lancamentos[0]);
  const ana = de(apropriar(b, 'p2', [{ codigo: '1.1', valor: 20 }], 'Ana')), mari = de(definirDadosPagamento(b, 'p2', { formaPagamento: 'pix', vencimento: '2027-01-10' }, 'Mariana'));
  const j = mesclar('lancamento', l, ana, mari);
  assert.deepEqual(j.conflitos, []); assert.equal(j.valor.aplicacoes.length, 1); assert.equal(j.valor.formaPagamento, 'pix');
  const outra = de(definirDadosPagamento(b, 'p2', { formaPagamento: 'boleto' }, 'Ana'));
  const k = mesclar('lancamento', l, outra, mari);
  assert.deepEqual(k.conflitos, ['nota e pagamento']); assert.equal(k.valor.formaPagamento, 'pix', 'vale o que já está no servidor, sem misturar');
});

test('juntar: cronograma por tarefa', () => {
  const b = limpar(marcarDias(nova(), 'd-1', [1], true, 'x').planejamento); b.tarefas.push({ id: 't2', nome: 'B', dias: [1] });
  const a = structuredClone(b), c = structuredClone(b); a.tarefas[0].dias = [5]; c.tarefas[1].dias = [9]; c.tarefas.push({ id: 't3', nome: 'C', dias: [] });
  const j = mesclar('planejamento', b, a, c);
  assert.deepEqual(j.valor.tarefas.map((t) => t.dias), [[5], [9], []]); assert.deepEqual(j.conflitos, []);
});

test('salvar de uma janela antiga não desfaz o trabalho dos outros', () => {
  const lida = nova(), atual = limpar(compra(lida, 700, 'Mariana'));
  const r = reaplicar(lida, limpar(apropriar(lida, 'p2', [{ codigo: '1.1', valor: 20 }], 'Ana')), atual);
  assert.equal(r.lancamentos.length, 3); assert.equal(r.lancamentos[0].aplicacoes.length, 1);
  const mexida = limpar(apropriar(lida, 'p2', [{ codigo: '1.2', valor: 20 }], 'Marcelo'));
  assert.throws(() => reaplicar(lida, limpar(apropriar(lida, 'p2', [{ codigo: '1.1', valor: 20 }], 'Ana')), mexida), /Outra pessoa/);
});

// ---------- servidor de mentira com as mesmas regras de versão do banco ----------
function servidor() {
  const m = new Map(); let seq = 0;
  return {
    m, fora: false, recusar: null, chamadas: 0,
    api(nome, papel = 'suprimentos') {
      const s = this;
      return {
        async puxar(desde, limite) { if (s.fora) throw Object.assign(new Error('x'), { semInternet: true }); return structuredClone([...m.values()].filter((r) => r.seq > desde).sort((a, b) => a.seq - b.seq).slice(0, limite)); },
        async gravar(ms) {
          s.chamadas += 1;
          if (s.fora) throw Object.assign(new Error('x'), { semInternet: true });
          if (s.recusar && ms.some(s.recusar)) throw Object.assign(new Error('Compra com valor inválido.'), { invalido: true });
          return ms.map((x) => {
            const id = `${x.tipo}/${x.chave}`, r = m.get(id), k = { tipo: x.tipo, chave: x.chave };
            const atual = r && { dados: structuredClone(r.dados), versao: r.versao, excluido: r.excluido, nome: r.alterado_nome };
            if ((r?.versao || 0) !== x.versao) return { ...k, ok: false, atual: atual || null };
            if (x.excluir && x.tipo === 'obra' && papel !== 'diretoria') return { ...k, ok: false, negado: 'Só a diretoria exclui uma obra.', atual };
            if (!r && x.excluir) return { ...k, ok: true, versao: 0 };
            m.set(id, { ...k, obra_id: x.obra_id, dados: x.excluir ? r.dados : structuredClone(x.dados), versao: x.versao + 1, seq: ++seq, excluido: !!x.excluir, alterado_nome: nome });
            return { ...k, ok: true, versao: x.versao + 1, seq };
          });
        },
      };
    },
  };
}
function pessoa(srv, nome, papel) {
  const dados = { obras: [], clientes: [], fornecedores: [], notas: [], empresa: {} }; let est = null;
  const avisos = [];
  const s = criarSincronia({ api: srv.api(nome, papel), local: { ler: () => structuredClone(dados), gravar: (x) => Object.assign(dados, structuredClone(x)) }, estado: { ler: () => (est ? structuredClone(est) : null), gravar: (x) => { est = structuredClone(x); } }, aoAvisar: (a) => avisos.push(a) });
  return { nome, s, dados, avisos, obra: () => dados.obras.find((o) => o.id === 'o1'),
    muda(fn) { const a = this.obra() || null, d = limpar(fn(a)); dados.obras = [...dados.obras.filter((o) => o.id !== d.id), d]; s.obraMudou(a, d); },
    exclui() { const a = this.obra(); dados.obras = []; s.obraMudou(a, null); } };
}
const mesma = (a, b) => assert.deepEqual(diferencas(partirObra(a.obra()), partirObra(b.obra())), []);
const valores = (p) => p.obra().lancamentos.map((l) => l.valor);

test('Ana e Mariana lançam ao mesmo tempo e as duas veem tudo', async () => {
  const srv = servidor(), ana = pessoa(srv, 'Ana'), mari = pessoa(srv, 'Mariana');
  ana.muda(() => nova()); await ana.s.sincronizar(); await mari.s.sincronizar();
  assert.deepEqual(valores(mari), [20, 30]);
  ana.muda((o) => compra(o, 500)); mari.muda((o) => compra(o, 700, 'Mariana'));
  ana.muda((o) => apropriar(o, 'p2', [{ codigo: '1.1', valor: 20 }], 'Ana')); mari.muda((o) => definirDadosPagamento(o, 'p2', { formaPagamento: 'pix' }, 'Mariana'));
  await Promise.all([ana.s.sincronizar(), mari.s.sincronizar()]); await ana.s.sincronizar(); await mari.s.sincronizar();
  mesma(ana, mari);
  assert.deepEqual([...valores(ana)].sort((a, b) => a - b), [20, 30, 500, 700]);
  const l = ana.obra().lancamentos.find((x) => x.id === 'p2'); assert.equal(l.formaPagamento, 'pix'); assert.equal(l.aplicacoes.length, 1);
  assert.deepEqual([...ana.avisos, ...mari.avisos], []);
});

test('sem internet: guarda aqui e manda quando volta; conflito de verdade avisa', async () => {
  const srv = servidor(), ana = pessoa(srv, 'Ana'), mari = pessoa(srv, 'Mariana');
  ana.muda(() => nova()); await ana.s.sincronizar(); await mari.s.sincronizar();
  srv.fora = true; ana.muda((o) => compra(o, 900)); ana.muda((o) => apropriar(o, 'p10', [{ codigo: '1.1', valor: 30 }], 'Ana')); await ana.s.sincronizar();
  assert.equal(ana.s.situacao().tipo, 'sem-internet'); assert.equal(ana.s.pendentes(), 3, 'compra, apropriação e escopo em andamento');
  srv.fora = false; mari.muda((o) => apropriar(o, 'p10', [{ codigo: '1.2', valor: 30 }], 'Mariana')); await mari.s.sincronizar();
  await ana.s.sincronizar(); await mari.s.sincronizar();
  assert.equal(ana.s.pendentes(), 0); assert.ok(valores(mari).includes(900));
  assert.equal(ana.obra().lancamentos.find((l) => l.id === 'p10').aplicacoes[0].codigo, '1.2');
  assert.equal(ana.avisos.length, 1); assert.match(ana.avisos[0], /Mariana mudou a compra de C ao mesmo tempo/);
  mesma(ana, mari);
});

test('mudança feita durante o envio não se perde', async () => {
  const srv = servidor(), ana = pessoa(srv, 'Ana'), mari = pessoa(srv, 'Mariana');
  ana.muda(() => nova()); await ana.s.sincronizar();
  ana.muda((o) => definirCadastro(o, { ...o.cadastro, nome: 'Nome 1', metaPct: 0.1 }));
  const p = ana.s.sincronizar(); ana.muda((o) => definirCadastro(o, { ...o.cadastro, nome: 'Nome 2', metaPct: 0.1 })); await p; await ana.s.sincronizar(); await mari.s.sincronizar();
  assert.equal(mari.obra().nome, 'Nome 2');
});

test('excluir obra: só a diretoria; para os outros ela volta', async () => {
  const srv = servidor(), ana = pessoa(srv, 'Ana'), pietro = pessoa(srv, 'Pietro', 'diretoria');
  ana.muda(() => nova()); await ana.s.sincronizar(); await pietro.s.sincronizar();
  ana.exclui(); await ana.s.sincronizar();
  assert.ok(ana.obra(), 'voltou'); assert.equal(ana.obra().lancamentos.length, 2); assert.match(ana.avisos[0], /diretoria/);
  pietro.exclui(); await pietro.s.sincronizar(); await ana.s.sincronizar();
  assert.equal(ana.obra(), undefined);
});

test('um registro recusado não trava os outros', async () => {
  const srv = servidor(), ana = pessoa(srv, 'Ana'), mari = pessoa(srv, 'Mariana');
  ana.muda(() => nova()); await ana.s.sincronizar();
  srv.recusar = (x) => x.dados?.valor === 666; ana.muda((o) => compra(o, 666)); ana.muda((o) => compra(o, 777)); await ana.s.sincronizar(); await mari.s.sincronizar();
  assert.deepEqual(valores(mari), [20, 30, 777]); assert.match(ana.avisos[0], /não aceitou a compra de F666/); assert.equal(ana.s.pendentes(), 0);
});

test('obras que já estavam no computador e obra de treino só sobem se a pessoa mandar', async () => {
  const srv = servidor(), ana = pessoa(srv, 'Ana');
  ana.dados.obras = [nova()]; ana.dados.fornecedores = [{ id: 'f1', nome: 'X' }]; ana.s.separarLocais();
  ana.muda((o) => compra(o, 1)); await ana.s.sincronizar(); assert.equal(srv.m.size, 0);
  ana.s.obraMudou(null, { ...nova(), id: 't1', treino: true }); await ana.s.sincronizar(); assert.equal(srv.m.size, 0);
  await ana.s.compartilhar(['o1']); const mari = pessoa(srv, 'Mariana'); await mari.s.sincronizar();
  assert.deepEqual(valores(mari), [20, 30, 1]); assert.equal(mari.dados.fornecedores[0].nome, 'X');
});

test('quem perde o acesso é barrado mesmo sem ter nada para enviar', async () => {
  let acesso = true, agora = 0;
  const s = criarSincronia({ api: servidor().api('Ana'), local: { ler: () => ({ obras: [], clientes: [], fornecedores: [], notas: [] }), gravar() {} }, estado: { ler: () => null, gravar() {} }, conferirAcesso: async () => acesso, relogio: () => agora });
  agora = 1e6; await s.sincronizar(); assert.equal(s.situacao().tipo, 'ok');
  acesso = false; await s.sincronizar(); assert.equal(s.situacao().tipo, 'ok', 'não confere a cada volta');
  agora += 61000; await s.sincronizar(); assert.equal(s.situacao().tipo, 'sem-acesso');
});

test('api: renova a entrada vencida uma vez só e traduz erros', async () => {
  let sess = { access: 'velho', refresh: 'r1', vence: 0 }; const pedidos = [];
  const buscar = async (u, o) => { pedidos.push(u.replace('https://x', '').split('?')[0]); const ok = (j) => ({ ok: true, status: 200, text: async () => JSON.stringify(j) });
    if (u.includes('refresh_token')) return ok({ access_token: 'novo', refresh_token: 'r2', expires_in: 3600 });
    if (o.headers.authorization !== 'Bearer novo') return { ok: false, status: 401, text: async () => '{}' };
    return ok([]); };
  const api = criarApi({ url: 'https://x', chave: 'k', sessao: { ler: () => sess, gravar: (s) => { sess = s; } }, buscar });
  await Promise.all([api.puxar(0, 1), api.puxar(0, 1)]);
  assert.equal(pedidos.filter((p) => p.includes('token')).length, 1); assert.equal(sess.refresh, 'r2');
  const cai = criarApi({ url: 'https://x', chave: 'k', sessao: { ler: () => sess, gravar() {} }, buscar: async () => { throw new TypeError('rede'); } });
  await assert.rejects(cai.puxar(0, 1), (e) => e.semInternet === true);
});

test('configuração: endereço liberado na página e nunca a chave secreta', () => {
  const pagina = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const con = pagina.match(/content="default-src[^"]*connect-src ([^;"]+)/)[1].trim();
  assert.equal(con, NUVEM.url || "'none'");
  assert.doesNotMatch(NUVEM.chave, /secret|service_role/i);
  if (NUVEM.chave.startsWith('eyJ')) assert.equal(JSON.parse(Buffer.from(NUVEM.chave.split('.')[1], 'base64url')).role, 'anon');
});

test('preço de venda viaja separado: sem ele a obra funciona e nada é apagado para os outros', () => {
  const o = nova(), rs = partirObra(o);
  assert.doesNotMatch(JSON.stringify(rs.filter((r) => r.tipo !== 'precos')), /venda/);
  assert.equal(rs.filter((r) => r.tipo === 'precos').length, 1);
  assert.deepEqual(montarObra(rs).itens, o.itens);                              // quem pode ver recebe tudo
  const daAna = montarObra(rs.filter((r) => r.tipo !== 'precos'));               // o banco não entrega "precos"
  assert.doesNotMatch(JSON.stringify(daAna), /venda/);
  const pA = posicoes(daAna), pO = posicoes(o);
  for (const i of o.itens) assert.equal(pA.get(i.codigo).saldo, pO.get(i.codigo).saldo);
  const depois = compra(daAna, 500), d = diferencas(partirObra(daAna), partirObra(limpar(depois)));
  assert.deepEqual([...new Set(d.map((x) => x.tipo))].filter((x) => ['itens', 'precos', 'obra'].includes(x)), []); // lançar compra não mexe no orçamento
});
