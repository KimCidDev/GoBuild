// Valores em centavos (inteiros) para não acumular erro de ponto flutuante.

export function paraCentavos(valor) {
  if (valor === null || valor === undefined || valor === '') return 0;
  const n = typeof valor === 'number' ? valor : Number(String(valor).replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n * 100);
}

const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtNum = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function brl(centavos) {
  return fmtBRL.format((centavos || 0) / 100);
}

export function numero(centavos) {
  return fmtNum.format((centavos || 0) / 100);
}

// "1.234,56" ou "1234.56" ou "1234,5" → centavos
export function lerValorDigitado(texto) {
  const t = String(texto ?? '').trim().replace(/^R\$\s*/, '');
  if (t === '') return NaN;
  const normalizado = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  const n = Number(normalizado);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}
