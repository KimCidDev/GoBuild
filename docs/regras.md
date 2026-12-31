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

## Curva S (v0.8)

Pesquisa feita antes de implementar (blogs do Sienge e do Obra Prima, ajuda do Vobi, artigos de planejamento de obras). O que ficou definido:

- **Três linhas acumuladas, em %** (100% = meta da obra). Cada disciplina pesa o que vale na meta.
- **Previsto** = cronograma × peso, espalhado por igual nos dias marcados. No início da obra alguém **fixa a linha de base**; mudar o cronograma depois não mexe nela. Refixar é possível e conta a versão.
- **Executado** = % pronto informado por disciplina, uma vez por semana. Não é deduzido de compra: gasto não comprova avanço.
- **Gasto** = compras pela data da compra (ou da emissão da nota ligada). Verba interna fora. Compra antes do início entra no dia 0.
- **Leitura:** previsto × executado mostra **prazo**; executado × gasto mostra **custo**. Diferença de até 3 pontos conta como "no ritmo". Gasto à frente do executado não prova prejuízo: pode ser material comprado antes.
- Disciplina sem dias no cronograma e compra sem data **não são inventadas**: aparecem em aviso, com o peso ou o valor. A comparação de prazo usa só as disciplinas com dias.

## Notas fiscais (v0.8)

- A nota chega pelo CNPJ da empresa; a ligação com a obra é feita pela compra. A compra guarda o vínculo (`lancamento.nota`); a caixa de notas não duplica essa informação.
- **Nota nunca cria gasto em dobro.** Ligar não muda o realizado. Só vira compra nova quando a pessoa escolhe "Lançar como compra nova".
- Sugestão por número da nota, CNPJ, nome e valor. Linhas com o mesmo número e fornecedor são somadas (uma NF em três parcelas). "Par encontrado" exige valor igual, número ou CNPJ, e nenhum concorrente próximo. **Mesmo assim uma pessoa aprova.**
- CNPJ diferente do usado para conferir o boleto: a ligação é recusada até alguém conferir.
- Nota cancelada não pode ser ligada; se já estava, aparece alerta.
- Vencimentos da nota: preenchem o vencimento quando está vazio e aparecem em Contas a pagar.
- Só o resumo fica no navegador. Os XMLs originais ficam na pasta da empresa.

## Captador da SEFAZ (v0.8, em teste)

- NF-e: `NFeDistribuicaoDFe` (NT 2014.002), por NSU, com 1 hora de espera quando não há nota nova. NFS-e: Ambiente de Dados Nacional.
- **Busca automática (v0.8.3):** `Ligar busca automatica.cmd` cria uma tarefa no Agendador do Windows, a cada 2 horas, com o usuário conectado e sem senha guardada. Só liga depois de uma busca sem erro. A resposta final das notas nunca é enviada sozinha.
- **Leitura automática da pasta (v0.8.3):** o app guarda a permissão da pasta (File System Access, Chrome e Edge) e lê os XMLs novos ao abrir e a cada 10 minutos. Só leitura. A aprovação de cada nota continua com uma pessoa.
- Usa o certificado do repositório do Windows. Não pede, não lê e não guarda senha.
- Ciência da Operação desligada por padrão (`-DarCiencia`): é registro fiscal e depende do OK do financeiro e do contador.
- **Prazos** (Ajuste SINIEF 07/2005, cláusula 15ª-C, com a redação do Ajuste 14/2026, desde 1/6/2026): ciência em até 10 dias; resposta final em até 90 dias da autorização (eram 180). Quem registra a ciência fica obrigado à resposta final; sem resposta, a operação vale como confirmada. A resposta final (210200, 210220, 210240) é decidida nas Notas fiscais e vai num arquivo para o captador (`Enviar respostas.cmd`), que só envia com confirmação digitada. O comprovante volta na pasta e o sistema marca a nota como registrada.
- **Pasta por mês de emissão** (`XML/AAAA-MM`), tirada da chave da nota. Com a lista do mês (CSV), é o pacote do contador.
- Testado com simulador (`tests/apoio/simulador-sefaz.mjs`): certificado de cliente, lotes, 137/138/656, ciência com assinatura conferida por outra ferramenta. **Não testado na SEFAZ real.** O formato da NFS-e vem de documentação pública e precisa ser confirmado no primeiro uso.

## Cópia, treino e recado (v0.8)

- Cópia é um arquivo com os valores da empresa: não vai para o repositório nem para grupo. Ao trazer, tudo é validado e o sistema diz se é mais nova ou mais antiga que a obra dali.
- Enquanto não há servidor, **só um computador lança por vez**.
- Obra de treino é uma cópia separada. As notas têm um "modo treino" que não toca nas obras de verdade.
- O recado para a obra mostra gasto e saldo, nunca custo cheio, venda ou BDI.

## Planilha atualizada (v0.8.1)

A planilha de orçamento é a base. O sistema lê e **nunca escreve nela**.

- Trazer a planilha de novo **atualiza a mesma obra** em vez de criar outra. O sistema reconhece a obra pelo nome que está na planilha; dá para trocar na conferência.
- Os itens são ligados pela descrição dentro da disciplina, porque os códigos andam quando se insere uma linha. Mesmo código com nome parecido é tratado como nome corrigido; com nome diferente, é outro item.
- **Nenhuma compra é apagada nem muda de valor.** Se o item dela saiu do orçamento, a pessoa escolhe o item novo ou a compra volta para "Para apropriar". A troca só grava se a soma das compras fechar.
- Continuam: escopo, cronograma, avanço, previsto fixado, pagamentos, verbas internas e a % da meta da obra (a da planilha aparece ao lado).
- Aba NOTAS: só entram as notas que ainda não estão na obra. As que parecem já lançadas no sistema vêm desmarcadas. Nota que sumiu da planilha continua na obra, com aviso.
- Antes de trocar, o sistema baixa uma cópia da obra. A lista de versões fica em Avisos e regras.

## Quem vê o quê (v0.8.2)

Resumo de 14/12: visão ampla para Pietro, Anderson, Mariana e Marcelo; Ana e equipe com acesso limitado. Conversa de 19/12: a Ana é a ponte entre a obra e o escritório.

| Papel | Vê | "Para hoje" |
| --- | --- | --- |
| Diretoria | Tudo | Itens em prejuízo, meta estourada, itens importantes sem contrato, prazo e custo |
| Compras e obra | Painel, meta, curva ABC, medições, apropriações, previsto × realizado. **Sem preço de venda e sem BDI** | Compras sem item, saldo para mandar à obra, avanço da semana, cópia de segurança |
| Engenharia | Orçamento, cadastro, escopo, cronograma, meta, curva ABC, documentos, previsto × realizado | Itens A e B sem contrato, previsto da curva S, compras sem documento |
| Financeiro | Orçamento, documentos, notas fiscais, contas a pagar, previsto × realizado | Notas para ligar, contas vencidas e da semana, boletos |

**Não é bloqueio de acesso:** sem login, qualquer pessoa troca a visão no próprio computador. O bloqueio de verdade vem com o banco de dados.

## Curva ABC: o que falta contratar (v0.8.2)

- Classe pelo custo do item: A até 80%, B até 95%, C o resto.
- Cada item mostra a data de entrada, a contratação e o fornecedor, que vêm do Escopo.
- **Falta contratar:** itens A e B sem contrato e sem compra, do prazo mais próximo ao mais distante.
- **Compra errada (v0.8.4):** só a compra lançada no app pode ser excluída, com motivo e nome. Ela sai das contas e fica em "Compras excluídas". Compra da planilha é corrigida na planilha; compra liberada ou paga precisa ser desfeita antes em Contas a pagar.
