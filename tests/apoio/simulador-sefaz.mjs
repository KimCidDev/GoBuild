// SEFAZ e ADN de mentira, para testar o captador sem certificado nem nota de verdade.
// Exige certificado de cliente, confere o pedido, entrega em lotes e bloqueia quem insiste (656).
import https from 'node:https';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { nfe, resNFe, cancelamento, nfse, chaveNFe, GO } from './xml-exemplo.js';

const [, , dir, porta = '9443'] = process.argv;
const z = (x) => gzipSync(Buffer.from(x)).toString('base64');
const nfes = [];
for (let i = 1; i <= 60; i++) nfes.push({ schema: 'procNFe_v4.00.xsd', xml: nfe({ numero: 1000 + i, valor: 10000 + i, parcelas: [{ numero: '001', vencimento: '2027-01-20', valor: 10000 + i }] }) });
for (let i = 1; i <= 25; i++) nfes.push({ schema: 'resNFe_v1.01.xsd', xml: resNFe({ numero: 2000 + i, valor: 5000 }) });
nfes.push({ schema: 'procEventoNFe_v1.00.xsd', xml: cancelamento({ numero: 1001 }) });
const servicos = [1, 2, 3].map((i) => ({ NSU: i, ChaveAcesso: `42091022${GO}${i}`, TipoDocumento: 'NFSE', ArquivoXml: z(nfse({ numero: 70 + i })), DataHoraGeracao: '2026-12-29T10:00:00' }));
let esgotou = false; const recebidos = { consultas: [], eventos: [], semCertificado: 0 };

https.createServer({ key: readFileSync(`${dir}/srv.key`), cert: readFileSync(`${dir}/srv.crt`), ca: readFileSync(`${dir}/ca.crt`), requestCert: true, rejectUnauthorized: true }, (req, res) => {
  let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => {
    const soap = (x) => { res.setHeader('content-type', 'application/soap+xml'); res.end(`<?xml version="1.0"?><soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body>${x}</soap:Body></soap:Envelope>`); };
    const ret = (cStat, m, ult, max, docs = '') => soap(`<nfeDistDFeInteresseResponse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe"><nfeDistDFeInteresseResult><retDistDFeInt versao="1.01" xmlns="http://www.portalfiscal.inf.br/nfe"><tpAmb>1</tpAmb><cStat>${cStat}</cStat><xMotivo>${m}</xMotivo><ultNSU>${String(ult).padStart(15, '0')}</ultNSU><maxNSU>${String(max).padStart(15, '0')}</maxNSU>${docs}</retDistDFeInt></nfeDistDFeInteresseResult></nfeDistDFeInteresseResponse>`);
    if (req.url === '/_estado') { res.end(JSON.stringify(recebidos)); return; }
    if (req.url === '/_libera') { esgotou = false; const n = recebidos.eventos.length; for (const c of recebidos.chaves || []) nfes.push({ schema: 'procNFe_v4.00.xsd', xml: nfe({ numero: Number(c.slice(25, 34)), valor: 5000 }) }); recebidos.chaves = []; res.end(String(n)); return; }
    if (req.url.startsWith('/NFeDistribuicaoDFe/')) {
      const m = b.match(/<distDFeInt xmlns="http:\/\/www\.portalfiscal\.inf\.br\/nfe" versao="1\.01"><tpAmb>1<\/tpAmb><cUFAutor>42<\/cUFAutor><CNPJ>(\w{14})<\/CNPJ><distNSU><ultNSU>(\d{15})<\/ultNSU><\/distNSU><\/distDFeInt>/);
      if (!m || !/action="[^"]+nfeDistDFeInteresse"/.test(req.headers['content-type'] || '')) return ret('215', 'Falha no schema', 0, 0);
      if (m[1] !== GO) return ret('593', 'CNPJ difere do certificado', 0, 0);
      if (esgotou) return ret('656', 'Consumo indevido', nfes.length, nfes.length);
      const de = Number(m[2]); recebidos.consultas.push(de);
      const lote = nfes.slice(de, de + 50);
      if (!lote.length) { esgotou = true; return ret('137', 'Nenhum documento localizado', nfes.length, nfes.length); }
      if (de + lote.length >= nfes.length) esgotou = true;
      return ret('138', 'Documento localizado', de + lote.length, nfes.length, `<loteDistDFeInt>${lote.map((d, i) => `<docZip NSU="${String(de + i + 1).padStart(15, '0')}" schema="${d.schema}">${z(d.xml)}</docZip>`).join('')}</loteDistDFeInt>`);
    }
    if (req.url.startsWith('/NFeRecepcaoEvento4/')) {
      recebidos.eventos.push(b); recebidos.chaves = [...(recebidos.chaves || []), ...[...b.matchAll(/<chNFe>(\w{44})</g)].map((x) => x[1])];
      const chs = [...b.matchAll(/<chNFe>(\w{44})</g)].map((x) => x[1]);
      return soap(`<nfeResultMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4"><retEnvEvento versao="1.00" xmlns="http://www.portalfiscal.inf.br/nfe"><cStat>128</cStat><xMotivo>Lote processado</xMotivo>${chs.map((c) => `<retEvento versao="1.00"><infEvento><cStat>${c === chaveNFe(2001) ? '596' : '135'}</cStat><xMotivo>${c === chaveNFe(2001) ? 'Evento fora do prazo' : 'Evento registrado'}</xMotivo><chNFe>${c}</chNFe></infEvento></retEvento>`).join('')}</retEnvEvento></nfeResultMsg>`);
    }
    const g = req.url.match(/^\/contribuintes\/DFe\/(\d+)\?cnpjConsulta=(\w{14})/);
    if (g) {
      const lote = servicos.filter((s) => s.NSU > Number(g[1])).slice(0, 2);
      res.setHeader('content-type', 'application/json');
      if (!lote.length) { res.statusCode = 404; res.end(JSON.stringify({ StatusProcessamento: 'NENHUM_DOCUMENTO_LOCALIZADO', LoteDFe: [], Erros: [{ Codigo: 'E2220', Descricao: 'Nenhum documento localizado' }] })); return; }
      res.end(JSON.stringify({ StatusProcessamento: 'DOCUMENTOS_LOCALIZADOS', LoteDFe: lote })); return;
    }
    res.statusCode = 404; res.end();
  });
}).listen(Number(porta), () => console.log('pronto'));
