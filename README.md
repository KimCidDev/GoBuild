# Go! Build · Gestão de obras

Sistema interno da Go! Build Engenharia: o orçamento aprovado em Excel vira, num upload, a obra com itens, metas e saldos. Durante a obra ele mostra **meta × comprometido × realizado × saldo** por item.

O Excel continua sendo a ferramenta de orçamento. O sistema só **importa** a planilha e nunca a substitui.

## Fase 1 (esta versão)

- **Importação da planilha padrão.** Lê a aba ORÇAMENTO (cabeçalho achado pelo texto, códigos hierárquicos, M.O. × material, custo sem BDI, venda com BDI), o percentual da meta (METAS X REALIZADO) e as notas já lançadas (NOTAS).
- **Conferência antes de criar a obra.** Os totais importados são comparados com o rodapé do Excel e com cada disciplina. Pontos estranhos da planilha aparecem como avisos que não bloqueiam a importação: item sem BDI, valor digitado no lugar da fórmula, coluna trocada, nota sem valor.
- **Metas × realizado.** Árvore por disciplina com meta, comprometido, realizado, saldo e situação (dentro da meta, perto, acima da meta, acima do custo). Cada item tem extrato com o documento e quem apropriou.
- **Para apropriar.** Notas sem código, com código de grupo ou com código inexistente. Para cada uma, o sistema sugere itens a partir do histórico do próprio fornecedor e do texto. Quem apropria escolhe; o rateio entre itens precisa fechar com o documento.
- **Simulação de pedido (regra provisória).** Acima da meta, o pedido segue com alerta. Acima do custo cheio, precisa de autorização do Anderson ou do Pietro. Compra já feita (CA) nunca trava.

Fora desta fase: WhatsApp (fase 2), financeiro, contas a pagar e caixa.

## Privacidade

Nesta fase **não há servidor**. O `.xlsx` é lido no próprio navegador (SheetJS via CDN) e a obra fica gravada só naquele navegador (`localStorage`). Nenhum dado de obra, cliente ou fornecedor fica neste repositório. O `.gitignore` bloqueia planilhas.

## Estrutura

```
js/domain/     regras de negócio (sem interface): obra, saldo, rateio, sugestões, regras provisórias
js/import/     leitura do Excel e importador da planilha padrão
js/app.js      telas
tests/         testes com os exemplos do Pietro e uma planilha sintética no mesmo layout
```

As regras provisórias (percentual da meta, "perto do limite", os dois limites do CV) ficam todas em `js/domain/regras.js`.

## Rodar

```
npm test                     # node --test, sem dependências
python3 -m http.server       # abrir http://localhost:8000
```

Glossário usado no código e nas telas: CA, CV, aplicação, apropriação, rateio, meta, comprometido, realizado, saldo, estouro.
