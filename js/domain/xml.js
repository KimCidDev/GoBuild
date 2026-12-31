// Leitor de XML pequeno para notas fiscais (NF-e e NFS-e). Não usa DTD nem entidade externa:
// arquivo com DOCTYPE é recusado. Ignora prefixo de namespace (ns2:Numero vira Numero).
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const texto = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] === '#') { const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''; }
  return ENT[e.toLowerCase()] ?? m;
});
const local = (n) => n.slice(n.indexOf(':') + 1);

export function lerXML(fonte) {
  const s = String(fonte ?? '').replace(/^\ufeff/, '').trim();
  if (!s.startsWith('<')) throw new Error('Não é um arquivo XML.');
  if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw new Error('XML com DOCTYPE não é aceito.');
  const raiz = { nome: '#raiz', atributos: {}, filhos: [], texto: '' };
  const pilha = [raiz];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m, fim = 0;
  while ((m = re.exec(s))) {
    if (m.index !== fim) throw new Error('XML malformado.');
    fim = re.lastIndex;
    const topo = pilha[pilha.length - 1];
    if (m[1] !== undefined) topo.texto += m[1];
    else if (m[2] !== undefined) {
      if (pilha.length < 2 || topo.nome !== local(m[2])) throw new Error('XML malformado.');
      pilha.pop();
    } else if (m[3] !== undefined) {
      const atributos = {};
      for (const a of (m[4] || '').matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) atributos[local(a[1])] = texto(a[2] ?? a[3]);
      const no = { nome: local(m[3]), atributos, filhos: [], texto: '' };
      topo.filhos.push(no);
      if (!m[5]) { pilha.push(no); if (pilha.length > 60) throw new Error('XML profundo demais.'); }
    } else if (m[6] !== undefined) topo.texto += texto(m[6]);
  }
  if (fim !== s.length || pilha.length !== 1 || !raiz.filhos.length) throw new Error('XML malformado.');
  return raiz;
}

// Caminhos: filho direto por nome; 'a/b/c' desce; buscar() procura em qualquer nível.
export const filho = (no, caminho) => caminho.split('/').reduce((n, k) => n?.filhos.find((f) => f.nome === k), no);
export const filhos = (no, nome) => (no?.filhos || []).filter((f) => f.nome === nome);
export const val = (no, caminho) => (filho(no, caminho)?.texto || '').trim();
export function buscar(no, nome) {
  if (!no) return undefined;
  for (const f of no.filhos) { if (f.nome === nome) return f; const r = buscar(f, nome); if (r) return r; }
  return undefined;
}
