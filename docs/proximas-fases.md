# Próximas fases

**Situação:** em desenvolvimento na branch `proximas-fases`. Nada daqui está no site publicado: só `main` é publicada.

A ordem segue o que foi definido em 19/12: primeiro a comunicação entre obra e escritório, depois a automação dos suprimentos. O escritório não é a prioridade depois deste ciclo.

| Ordem | Fase | O que entra | Do que depende |
| --- | --- | --- | --- |
| 1 | Teste (janeiro) | Uma obra real, com lançamento pelo escritório | Planilha aprovada e treinamento |
| 2 | Obra no celular (fevereiro) | Saldo por item, aviso de compra e medições pelo telefone | Banco de dados com login |
| 3 | Suprimentos | Lista de compra × orçamento do vendedor, pedido e ordem de compra | Exemplos reais de lista e de orçamento |
| 4 | Financeiro | Contas a receber, fluxo de caixa, banco e cartão | Fase 2 e modelo das medições |
| 5 | Automação | WhatsApp com IA: a IA lança, uma pessoa aprova | Três meses de uso e número oficial da empresa |

## Obra no celular

**Começado:**
- `js/domain/campo.js`: o que a obra vê. Gasto e saldo por item, nunca custo, venda, BDI ou redução (há teste para isso).
- `js/telas/campo.js`: tela de telefone com busca, cores por saldo e aviso quando a compra passa do limite.
- Aviso de compra padronizado: a obra escolhe o item e manda no WhatsApp; o escritório cola no sistema sem redigitar. O texto já é lido de volta.

**Falta:**
- a tela em que o escritório cola o aviso e confirma a compra;
- medição pelo celular: percentual pronto por etapa, com foto, e aprovação;
- login por pessoa e por obra (banco de dados), para o telefone ver os dados certos.

## Conferência do orçamento do vendedor

**Começado:**
- `js/domain/cotacao.js`: compara a lista pedida com a devolvida. Aponta quantidade ou unidade diferente, item que faltou, item a mais e linha em que quantidade × preço não dá o total. Medida diferente (2,5 mm × 4 mm) nunca é tratada como o mesmo produto.

**Falta:**
- testar com listas e orçamentos reais;
- ler o orçamento em Excel e em PDF;
- a tela de conferência, em que uma pessoa decide cada diferença.

## Regras que valem para todas as fases

- A planilha de orçamento é a base. O sistema lê e não escreve nela.
- O processo de compras da empresa continua: o sistema se encaixa nele.
- A IA sugere. Compra, pagamento e nota só valem com a aprovação de uma pessoa.
- Uma fase só entra em produção depois de testada na obra de treino e aprovada.
