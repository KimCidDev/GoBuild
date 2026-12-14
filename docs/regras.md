# Regras de negócio

Todas as regras ajustáveis ficam em `js/domain/regras.js`. Exemplos com números ilustrativos.

## Meta, saldo e situação

- **Meta** = custo do item (sem BDI) × (1 − percentual da obra). O percentual vem da própria planilha (aba de metas) e pode variar por obra.
- **Disponível (saldo)** = meta − realizado − comprometido.
- **Faixas** (ata de 14/12; consumido = realizado + comprometido):

| Faixa | Regra | Cor |
| --- | --- | --- |
| Dentro da meta | abaixo de 80% da meta | azul |
| Perto da meta | de 80% até a meta | amarelo |
| Bateu meta | até 5% acima da meta, sem passar do custo | azul |
| Estourou a meta | mais de 5% acima da meta, até o custo | laranja |
| Prejuízo | acima do custo (prevalece sobre as outras) | vermelho |

Exemplo: item com custo 350 e meta a −20% = 280. Nota de 300 rateada com 100 neste item → realizado 100, saldo 180.

## Comprometido → realizado, sem contar duas vezes

Meta 5.000, realizado 2.000, comprometido 1.500 → saldo 1.500. Quando os pedidos viram compra, o realizado sobe para 3.500, o comprometido zera e o saldo continua 1.500. Pagamento não move o saldo.

## Trava do pedido (CV)

Regra do resumo consolidado de 14/12: acima da meta o sistema **alerta**; acima do **custo** o pedido trava. (Em 11-12/12 a regra era travar na meta + 5%; confirmar na revisão de 17/12, junto com a liberação de exceções.)

| Pedido (item com meta 280, custo 350) | Resultado |
| --- | --- |
| Até 280 | Segue |
| 281 a 350 | Segue e avisa a lista da obra |
| Acima de 350 | Trava até autorização nomeada |

Compra já feita (CA): nunca trava; fica marcada com o desvio e avisa a lista da obra.

## Avisos

Lista de destinatários por obra (nome + e-mail da empresa), configurável na tela. Os e-mails ficam só no navegador na fase 1 e não entram no repositório. Envio real na fase 2.

## Documento das notas

- **NF recebida:** NF, cupom fiscal (CF) ou fatura de locação (FT).
- **Nota pendente:** documento provisório (recibo, RPA, Pix, orçamento) ou nenhum documento informado. É a fila de espera por nota.
- **Código zero:** compra declarada sem nota fiscal. Não entra na fila de espera por nota (ata 14/12). Documento "0", "código zero" ou "sem nota" é lido como código zero.
- A situação não muda o realizado. Quem confere: Marcelo.

## Escopo de obra

- Visão para cotação: sem valores, BDI nem redução.
- **Entrada na obra** = início da obra (cadastro) + primeiro dia da disciplina no cronograma − 1. Ajuste manual prevalece; apagar a data volta ao cronograma.
- Urgência: até 7 dias da entrada sem contrato = urgente; até 14 = no radar.
- Na primeira compra apropriada (realizado), item "não contratado" vira "em andamento". Não comprova avanço físico nem contratação.

## Apropriação

- Sugestões, nesta ordem: código digitado (grupo → itens dentro; ponto faltando; subir na hierarquia), histórico do fornecedor na mesma obra, semelhança de texto.
- Sugerir nunca é apropriar: a pessoa confirma.
- O rateio só grava quando a soma fecha com o documento.
- Quem apropria e quando ficam registrados.
- Compra pode ser cadastrada direto no app (fornecedor, valor, data, pagamento, documento, item com rateio). Sem item, vai para "Para apropriar".

## Importação

- Cabeçalho e colunas encontrados pelo texto, não pela posição.
- Totais conferidos contra o rodapé e contra cada disciplina antes de criar a obra.
- Erros que bloqueiam: aba de orçamento ausente, células com erro (#REF!) em valores, **códigos repetidos**.
- Cronograma: barras pintadas da aba CRONOGRAMA, casadas com as disciplinas pelo nome (igual ou palavras em comum). Linhas sem disciplina correspondente viram aviso.
- Avisos que não bloqueiam: item sem BDI, valor digitado no lugar da fórmula, coluna de material/mão de obra trocada, nota sem valor numérico.
