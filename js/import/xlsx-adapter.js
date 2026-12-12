// Lê o .xlsx no navegador com SheetJS 0.20.3 (carregado da CDN oficial em index.html como window.XLSX).
// O arquivo nunca sai do computador de quem está usando.

export function lerPasta(arrayBuffer, nomeArquivo) {
  const XLSX = globalThis.XLSX;
  if (!XLSX) throw new Error('O leitor de Excel não carregou. Confira a internet e recarregue a página.');
  let wb;
  try {
    wb = XLSX.read(arrayBuffer, { type: 'array', cellFormula: true, cellDates: true });
  } catch (e) {
    if (/password|encrypt|cfb/i.test(String(e?.message))) {
      throw new Error('Este arquivo está protegido por senha. Salve uma cópia sem senha (Arquivo → Informações → Proteger pasta de trabalho) e importe a cópia.');
    }
    throw new Error(`Não consegui ler o arquivo como Excel: ${e?.message || e}`);
  }
  const abas = {};
  for (const nome of wb.SheetNames) {
    const ws = wb.Sheets[nome];
    const grid = [];
    const formulas = new Set();
    if (ws['!ref']) {
      const r = XLSX.utils.decode_range(ws['!ref']);
      for (let l = 0; l <= r.e.r; l++) {
        const linha = [];
        for (let c = 0; c <= r.e.c; c++) {
          const cell = ws[XLSX.utils.encode_cell({ r: l, c })];
          if (!cell) { linha.push(null); continue; }
          if (cell.f) formulas.add(`${l},${c}`);
          if (cell.t === 'e') linha.push({ erro: cell.w || '#ERRO' });
          else if (cell.v instanceof Date) linha.push(cell.v.toISOString());
          else linha.push(cell.v ?? null);
        }
        grid.push(linha);
      }
    }
    abas[nome] = { grid, formulas };
  }
  return { nomeArquivo, abas };
}

// Para testes e para a página de verificação: pasta serializada em JSON (formulas como array).
export function pastaDeJSON(obj) {
  const abas = {};
  for (const [nome, a] of Object.entries(obj.abas)) abas[nome] = { grid: a.grid, formulas: new Set(a.formulas) };
  return { nomeArquivo: obj.nomeArquivo, abas };
}
