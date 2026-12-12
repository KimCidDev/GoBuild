# Regras de negócio

Todas as regras ajustáveis ficam em `js/domain/regras.js`. Exemplos com números ilustrativos.

## Meta, saldo e situação

- **Meta** = custo do item (sem BDI) × (1 − percentual da obra). O percentual vem da própria planilha (aba de metas) e pode variar por obra.
- **Saldo** = meta − realizado − comprometido.
- **Situação:** dentro da meta (< 90% consumido) · perto da meta (90–100%) · acima da meta (passou da meta, não do custo) · acima do custo.

Exemplo: item com custo 350 e meta a −20% = 280. Nota de 300 rateada com 100 neste item → realizado 100, saldo 180.

## Comprometido → realizado, sem contar duas vezes

Meta 5.000, realizado 2.000, comprometido 1.500 → saldo 1.500. Quando os pedidos viram compra, o realizado sobe para 3.500, o comprometido zera e o saldo continua 1.500. Pagamento não move o saldo.

## Trava do pedido (CV)

Limite de trava = mín(custo, meta × (1 + tolerância)). Tolerância inicial: 5%; a meta é travar exatamente na meta (tolerância 0).

| Pedido (item com meta 280, custo 350, tolerância 5%) | Resultado |
| --- | --- |
| Até 280 | Segue |
| 281 a 294 | Segue e avisa a lista da obra |
| Acima de 294 | Trava até autorização nomeada |

Compra já feita (CA): nunca trava; fica marcada com o desvio e avisa a lista da obra.

## Avisos

Lista de destinatários por obra (nome + e-mail da empresa), configurável na tela. Os e-mails ficam só no navegador na fase 1 e não entram no repositório. Envio real na fase 2.

## Apropriação

- Sugestões, nesta ordem: código digitado (grupo → itens dentro; ponto faltando; subir na hierarquia), histórico do fornecedor na mesma obra, semelhança de texto.
- Sugerir nunca é apropriar: a pessoa confirma.
- O rateio só grava quando a soma fecha com o documento.
- Quem apropria e quando ficam registrados.

## Importação

- Cabeçalho e colunas encontrados pelo texto, não pela posição.
- Totais conferidos contra o rodapé e contra cada disciplina antes de criar a obra.
- Erros que bloqueiam: aba de orçamento ausente, células com erro (#REF!) em valores, **códigos repetidos**.
- Avisos que não bloqueiam: item sem BDI, valor digitado no lugar da fórmula, coluna de material/mão de obra trocada, nota sem valor numérico.
