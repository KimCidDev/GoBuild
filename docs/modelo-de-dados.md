# Modelo de dados

## Contextos (DDD)

| Contexto | Dono de | Fora dele |
| --- | --- | --- |
| Orçamento | Itens, códigos, custo, venda, percentual da meta | Não sabe de compras |
| Suprimentos | Lançamentos CA/CV, apropriação, rateio, comprometido, realizado, saldo, trava | Não paga |
| Financeiro (externo) | NF, boleto, caixa, pagamento | Só é lido e conciliado |

Nenhum termo atravessa a fronteira sem tradução: "realizado" (compra registrada) não significa "pago".

## Aggregate: Obra

Itens e lançamentos só mudam através da obra. Invariantes garantidas no código (`js/domain/obra.js`):

1. O rateio de um lançamento fecha com o valor do documento antes de gravar.
2. Pedido aprovado compromete; compra registrada realiza; pagamento é outro contexto. A mesma compra nunca conta duas vezes.
3. Pedido CV acima do custo (limite de trava) só passa com autorização nomeada; acima da meta só alerta. CA nunca trava.
4. Código de item é único dentro da obra. Aplicação só em item folha, nunca em grupo.

## Três camadas de código

Os códigos e nomes do orçamento mudam de obra para obra, e cada orçamento de varejo traz itens novos. Por isso o modelo separa:

| Camada | O que é | Muda entre obras? | Uso |
| --- | --- | --- | --- |
| Código da obra | Código e nome como estão no orçamento importado | Sim | Apropriar compras; metas × realizado da obra |
| Classe padrão | Família estável: disciplina + material ou mão de obra + tipo | Não | Comparar obras; atualizar preços padrão |
| Produto da NF | Item como o fornecedor descreve, com NCM | Não | Histórico de preço por fornecedor |

Na importação, cada item recebe uma classe sugerida (disciplina, grupo material/mão de obra, semelhança de nome), confirmada por quem importa. Item sem correspondência vai para a classe da disciplina ou para "Omissos" e fica marcado como novo.

## Entidades

```
Obra            id, nome, metaPct, itens[], lancamentos[], verbasInternas[], avisos{destinatarios[]}, origem,
                escopo{codigo: {entrada, status, automatico}}, cronograma[{disciplina, diaInicio, diaFim}],
                cadastro{tipo, localTipo, local, cidade, uf, pavimentos[{nome, area}], dataInicio, clienteId}
Cliente         id, nome, documento (CNPJ/CPF), contato, telefone, email   // cadastro geral
Fornecedor      id, nome (razão social), nomeFantasia, chaves[], documento, categoria, contato, telefone, email (pedido de boleto)   // cadastro geral
ItemOrcamento   codigo (único na obra), descricao, nivel, folha, disciplina, natureza (material | mão de obra),
                classePadrao, unidade, quantidade, custoMO, custoMat, custo, vendaMO, vendaMat, venda
Lancamento      id, tipo (comprometido | realizado), origem (planilha | app), fornecedor, documento, statusDocumento,
                valor, data, formaPagamento, aplicacoes[], apropriadoPor, apropriadoEm, registradoPor, linhaPlanilha,
                cnpjEmitente, vencimento, cobranca{solicitadoEm, solicitadoPor, para}, boletos[], pagamento{estado, okPor, dataPagamento, baixaPor}
                nota{chave, numero, emissao, emitente, valor, parcelas[], conciliadaPor, conciliadaEm}
Nota            chave, modelo (nfe | nfce | nfse), numero, emissao, emitente, destinatario, valor, valorLiquido, itens[], parcelas[],
                completa, cancelada, devolucao, ignorada{motivo, por}   // caixa da empresa, só o resumo do XML
LinhaBase       prazo, linhas[{codigo, peso, dias[]}], fixadaPor, fixadaEm, versao   // obra.linhaBase
Avanco          disciplina, pct (0–100), data, por, em   // obra.avancos[]
Boleto          id, parcela, valor, vencimento, linhaDigitavel, cnpjBeneficiario, cnpjPagador, conferencia{resultado, itens[], confirmadoManual}
Aplicacao       codigo (item folha), valor        // rateio: várias por lançamento, soma = valor
ClassePadrao    id, disciplina, natureza, nome    // estável entre obras
ProdutoNF       ncm, descricao, fornecedor, preçoUnitario, data, lancamentoId   // fase 2
Usuario         nome, email, papel             // fase 2
```

Valores em centavos (inteiros).

## Situação do documento

Flag do lançamento; não muda comprometido nem realizado.

| Flag | Quando |
| --- | --- |
| `nf` | NF, cupom fiscal (CF) ou fatura de locação (FT) |
| `provisorio` | Orçamento, recibo, RPA, comprovante de Pix |
| `sem-documento` | A origem não informa documento |
| `codigo-zero` | Compra declarada sem nota fiscal; fora da fila de espera por nota |

`provisorio` e `sem-documento` formam a fila "aguardando nota".

Para mão de obra de terceiros, o documento válido será o contrato com medição aprovada (fase 3).

## Verba interna

Item que continua no orçamento mas fica fora da meta de compras (ex.: verba comercial vendida sem BDI). Meta = valor orçado cheio, sem redução. Na planilha padrão nova esses itens foram para a aba BDI; a regra fica como proteção para planilhas antigas.
