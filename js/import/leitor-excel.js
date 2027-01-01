// Leitor de Excel: SheetJS 0.20.3, da fonte oficial. Lê a planilha no próprio navegador; nada é enviado.
// Só é buscado quando alguém vai importar: o resto do sistema abre sem esperar por ele.
// A 0.18.5 (última no npm/jsDelivr) tem falhas conhecidas com arquivos maliciosos (CVE-2023-30533, CVE-2024-22363).
const ENDERECO = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
let pedido = null;

export function carregarLeitorExcel() {
  if (globalThis.XLSX) return Promise.resolve();
  pedido ??= new Promise((pronto, falhou) => {
    const s = document.createElement('script');
    s.src = ENDERECO;
    s.referrerPolicy = 'no-referrer';
    s.onload = () => pronto();
    s.onerror = () => { pedido = null; s.remove(); falhou(new Error('O leitor de Excel não carregou. Confira a internet e tente de novo.')); };
    document.head.append(s);
  });
  return pedido;
}
