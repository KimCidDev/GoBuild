// Observador da pasta das notas: depois de ligada uma vez, o app lê sozinho os XMLs novos que o captador
// salvou. Só leitura. Usa a permissão de pastas do Chrome e do Edge; nos outros, fica a leitura manual.
const BANCO = 'gobuild-pasta', LOJA = 'pasta', INTERVALO = 10 * 60 * 1000;
export const podeLigarPasta = () => typeof window.showDirectoryPicker === 'function' && 'indexedDB' in window;

function abrir() {
  return new Promise((ok, no) => {
    const r = indexedDB.open(BANCO, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(LOJA);
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
}
async function guardar(chave, valor) {
  const b = await abrir();
  try { await new Promise((ok, no) => { const t = b.transaction(LOJA, 'readwrite'); if (valor === undefined) t.objectStore(LOJA).delete(chave); else t.objectStore(LOJA).put(valor, chave); t.oncomplete = ok; t.onerror = () => no(t.error); }); } finally { b.close(); }
}
async function pegar(chave) {
  const b = await abrir();
  try { return await new Promise((ok, no) => { const r = b.transaction(LOJA).objectStore(LOJA).get(chave); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); } finally { b.close(); }
}

let situacao = { tipo: 'desligada' }, receber = null, avisar = () => {}, relogio = null, lendo = null;
export const situacaoDaPasta = () => situacao;
const situar = (s) => { situacao = s; avisar(); };

// Percorre a pasta e as subpastas (uma por mês) e devolve só os XMLs mais novos que a última leitura.
async function arquivosNovos(dir, desde, prof = 0) {
  const out = [];
  for await (const e of dir.values()) {
    if (e.kind === 'directory') { if (prof < 4) out.push(...await arquivosNovos(e, desde, prof + 1)); continue; }
    if (!/\.xml$/i.test(e.name)) continue;
    const f = await e.getFile();
    if (f.lastModified > desde && f.lastModified < Date.now() - 5000) out.push(f); // o que acabou de ser gravado fica para a próxima leitura
  }
  return out;
}

export function lerPasta() {
  lendo ||= (async () => {
    try {
      const dir = await pegar('dir');
      if (!dir) { situar({ tipo: 'desligada' }); return; }
      if ((await dir.queryPermission({ mode: 'read' })) !== 'granted') { situar({ tipo: 'pedir', nome: dir.name }); return; }
      const desde = (await pegar('ate')) || 0;
      const fs = await arquivosNovos(dir, desde);
      let novas = 0;
      if (fs.length) { novas = await receber(fs); await guardar('ate', Math.max(...fs.map((f) => f.lastModified))); }
      situar({ tipo: 'ligada', nome: dir.name, em: new Date().toISOString(), novas });
    } catch (e) {
      situar({ tipo: 'erro', mensagem: e?.name === 'NotFoundError' ? 'A pasta das notas não foi encontrada. Ela mudou de lugar?' : e?.message || 'Não consegui ler a pasta.' });
    } finally { lendo = null; }
  })();
  return lendo;
}

// Precisa vir de um clique: é o navegador que mostra a escolha da pasta e pede a permissão.
export async function ligarPasta() {
  let dir;
  try { dir = await window.showDirectoryPicker({ id: 'gobuild-notas', mode: 'read', startIn: 'documents' }); } catch (e) { if (e?.name === 'AbortError') return; throw e; }
  await guardar('dir', dir); await guardar('ate', 0);
  await lerPasta();
}
export async function continuarPasta() {
  const dir = await pegar('dir');
  if (dir && (await dir.requestPermission({ mode: 'read' })) === 'granted') await lerPasta();
}
export async function desligarPasta() { await guardar('dir', undefined); await guardar('ate', undefined); situar({ tipo: 'desligada' }); }

// aoReceber(arquivos) → quantas notas novas entraram.
export function observarPasta(aoReceber, aoMudar) {
  receber = aoReceber; avisar = aoMudar;
  if (!podeLigarPasta()) return;
  lerPasta();
  clearInterval(relogio);
  relogio = setInterval(lerPasta, INTERVALO);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && situacao.tipo === 'ligada' && Date.now() - Date.parse(situacao.em) > 60000) lerPasta(); });
}
