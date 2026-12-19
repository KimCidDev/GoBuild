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
| Meta estourada | mais de 5% acima da meta, até o custo | laranja |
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

## Financeiro: da NF à baixa (ata com a Mariana, 14/12)

- **NF recebida exige o número da nota.** Se já veio com número (planilha, SEFAZ), aproveita.
- **Financeiro OK** = NF recebida com número + forma de pagamento + vencimento lançado (no boleto: todas as parcelas com "Dados conferidos" e soma igual ao valor da compra). Não é pago nem apropriado.
- **Baixa** = data efetiva do pagamento (não pode ser futura). Só depois do Financeiro OK.
- **Não apropriada** não bloqueia o financeiro.
- **Fila de boletos:** a solicitar → solicitado → recebido → em conferência / dados conferidos. "Solicitar boleto" abre um e-mail para o contato cadastrado, para a Mariana revisar e enviar; o sistema registra quem pediu e quando.
- **Conferência do boleto (no navegador):**
  - linha digitável com os quatro dígitos verificadores;
  - valor e vencimento lidos da própria linha (fator de vencimento com o recomeço de 22/02/2025);
  - duplicidade em todas as obras;
  - CNPJ do beneficiário = CNPJ do emitente da NF (é o dado decisivo; a UF do banco sozinha não prova fraude);
  - pagador = CNPJ da Go!.
- **Divergência nunca libera sozinha.** Só sai com confirmação registrada (quem, quando e por qual contato conhecido do fornecedor). Linha inválida ou duplicada não aceita confirmação.
- "Dados conferidos" **não autoriza pagamento**.
- CPF e CNPJ validados com dígito verificador, incluindo o CNPJ alfanumérico (julho de 2026).
- **Fase 2:** vínculo NF da SEFAZ × pedido com aprovação da Mariana, acompanhamento do e-mail, consulta oficial de CNPJ e DDA do banco.

## Ajustes do Pietro (19/12, v0.7)

- **Consumo em % da meta** no lugar da barra: 100% = meta; o custo cheio fica em 100/(1 − redução)% (ex.: 111% com redução de 10%); acima do custo é prejuízo. Legenda das faixas em ordem na tela de Meta.
- **Documento:** "Código zero (sem nota)" e "Aguardando documento fiscal". Nota sem documento na planilha entra como **código zero** por enquanto (o Pietro revisa depois); obras já gravadas são convertidas na abertura, menos as que alguém já conferiu.
- **Premissas editáveis** no Cadastro da obra: % de redução da meta (recalcula metas, faixas e disponível) e nome.
- **Escopo:** seleção por checkbox (item, disciplina inteira ou tudo) e mudança em lote do status e do fornecedor contratado; coluna "Fornecedor contratado".
- **Cronograma "batalha naval"** feito no sistema: uma linha por tarefa (começa com as disciplinas e as barras da planilha), um quadradinho por dia; clique ou arraste para pintar; visão diária ou semanal; tarefas da semana; prazo e início da obra; tarefa Go! ou Cliente; arrastar ⠿ para ordenar; adicionar e remover tarefas. A entrada do item no escopo = início + primeiro dia da tarefa da disciplina.
- **Apropriação rápida** (para fechar obras antigas): cada nota pendente vai inteira para o item mais provável (histórico do fornecedor > código da planilha > descrição parecida), com prévia, seleção e nome de quem aprovou; fica marcada "⚡ rápida" e pode ser corrigida abrindo a nota.
- **Contas a pagar** (antes "Boletos e pagamentos"), com os 4 passos explicados na própria tela.
