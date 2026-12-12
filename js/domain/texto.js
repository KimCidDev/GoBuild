// Normalização de texto usada em buscas, comparações e leitura de planilha.
export const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const norm = (s) => semAcento(s).replace(/\s+/g, ' ').trim();
