// Peças pequenas usadas por todas as regras: quando, quem, identificador e formato.
export const agora = () => new Date().toISOString();
// Dia no horário de quem usa (o toISOString direto dá o dia em UTC).
export const diaLocal = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
export const novoId = (prefixo, letras = 4) => `${prefixo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 2 + letras)}`;
export const ehData = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
export const ehEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

// Nada é gravado sem saber quem fez. Devolve o nome limpo.
export function exigirQuem(quem, mensagem = 'Informe quem está fazendo.') {
  const q = String(quem ?? '').trim();
  if (!q) throw new Error(mensagem);
  return q;
}
