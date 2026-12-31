# Go! Build · Gestão de obras

Sistema interno da Go! Build Engenharia: o orçamento aprovado em Excel vira, num upload, a obra com itens, metas e saldos. Durante a obra ele mostra **meta × comprometido × realizado × saldo** por item.

O Excel continua sendo a ferramenta de orçamento. O sistema só **importa** a planilha e nunca a substitui.

## Estrutura do app (v0.8.4)

**Capa geral:** Obras (painel geral: meta, realizado, comprometido, disponível e desvios por obra), Orçamentos (importar a planilha aprovada), Notas fiscais (XMLs da empresa toda, ligados às compras), Clientes e Fornecedores (cadastros gerais, sem duplicar por obra), Cópia e treino.

**Dentro da obra**, menu lateral com visão por equipe ("Ver como"):

- **Obra:** painel e orçamento (visão interna, com valores).
- **Engenharia:** escopo de obra (sem valores, para cotação; mudança em lote e fornecedor contratado) e cronograma "batalha naval" feito no sistema.
- **Suprimentos:** meta, curva ABC, medições (fase 3), apropriações (todas as compras + fila "para apropriar" + nova compra).
- **Financeiro:** documentos das notas, notas fiscais (XML), contas a pagar, banco e cartão (fase 2).
- **Relatórios:** curva S e previsto × realizado por disciplina.
- **Configurações:** cadastro da obra (tipo, local, cidade/UF, pavimentos, início, cliente), avisos, regras, verbas internas.

Telas internas mostram o cabeçalho com nº de itens, BDI de M.O., BDI de material e redução. Módulos de fases futuras abrem uma página com o que vai ter e do que dependem; nenhum dado é inventado.

## Fase 1 (esta versão)

- **Importação da planilha padrão.** Lê a aba ORÇAMENTO (cabeçalho achado pelo texto, códigos hierárquicos, M.O. × material, custo sem BDI, venda com BDI), o percentual da meta (METAS X REALIZADO) e as notas já lançadas (NOTAS).
- **Conferência antes de criar a obra.** Os totais importados são comparados com o rodapé do Excel e com cada disciplina. Pontos estranhos da planilha aparecem como avisos que não bloqueiam a importação: item sem BDI, valor digitado no lugar da fórmula, coluna trocada, nota sem valor.
- **Meta × realizado.** Árvore por disciplina com meta, comprometido, realizado, disponível e as cinco faixas (dentro da meta, perto, bateu meta, estourou a meta, prejuízo). Cada item tem extrato com o documento e quem apropriou.
- **Para apropriar.** Notas sem código, com código de grupo ou com código inexistente. Para cada uma, o sistema sugere itens a partir do histórico do próprio fornecedor e do texto. Quem apropria escolhe; o rateio entre itens precisa fechar com o documento.
- **Simulação de pedido.** Acima da meta, alerta e avisa a lista da obra; acima do custo, trava e só libera com o Anderson ou o Pietro (regra de 14/12, a confirmar). Compra já feita (CA) nunca trava.
- **Avisos (v0.2).** Lista por obra de quem é avisado ao passar da meta: Pietro e Anderson como padrão, mais e-mails da empresa. O envio real entra com o servidor (fase 2).
- **Situação do documento.** NF recebida; nota pendente (provisório ou sem documento), que forma a fila de espera por nota; ou código zero (compra sem nota, fora da fila). A situação não muda o realizado e pode ser corrigida por quem confere.
- **Escopo e cronograma (v0.4–v0.5).** Data de entrada de cada item a partir do cronograma da planilha e do início da obra, com ajuste manual; status de contratação; primeira compra apropriada marca "em andamento".
- **Compra direto no app (v0.5).** Sem Excel nem WhatsApp, ligada à obra e ao item, com rateio.
- **Boletos e pagamentos (v0.6).** Da NF recebida até a baixa, com Financeiro OK separado de pago e de apropriado, fila de boletos e conferência antifraude feita no navegador (linha digitável, valor, vencimento, duplicidade, CNPJ do beneficiário × emitente da NF).
- **Verbas internas (v0.2).** Um item como o 1.1.6 Comercial pode sair da meta de compras e aparecer à parte, sem mexer no orçamento. Itens vendidos sem BDI aparecem como sugestão; quem decide é o Pietro.

- **Ordenar por qualquer coluna (v0.8).** Em todas as tabelas: clique ordena, segundo clique inverte, terceiro volta. Disciplinas e itens não se misturam.
- **Notas fiscais por XML (v0.8).** Lê NF-e, resumo da SEFAZ, NFS-e nacional e NFS-e antiga; sugere a compra (número, CNPJ, nome, valor) e uma pessoa aprova. Uma nota lançada em várias linhas é somada. Cancelamento posterior vira alerta.
- **Captador da SEFAZ (v0.8, em teste).** Script para Windows que busca as notas com o certificado instalado no computador. Ver [captador/LEIA-ME.txt](captador/LEIA-ME.txt).
- **Curva S (v0.8).** Previsto (linha de base congelada) × executado (informado por disciplina) × gasto, em % da meta.
- **Saldo para a obra (v0.8).** Mensagem pronta para o WhatsApp com o que passou, o que está acabando e o que ainda pode comprar. Sem custo, venda ou BDI.
- **Planilha atualizada (v0.8.1).** Trazer a planilha de novo atualiza a mesma obra: mostra o que mudou e mantém as compras.
- **Notas sozinhas (v0.8.3).** O captador busca na SEFAZ a cada 2 horas e o app lê a pasta sem clique. Uma pessoa aprova a ligação com a compra.
- **Uma visão por pessoa (v0.8.2).** Cada papel tem o próprio menu e uma lista "Para hoje". Compras e obra não vê preço de venda nem BDI.
- **Curva ABC com contratação (v0.8.2).** Status e fornecedor por item, e o filtro do que falta contratar.
- **Fechamento com o contador e resposta final das notas (v0.8.2).** Lista do mês em CSV, pasta por mês de emissão e envio da resposta pelo captador, desligado até o OK do contador.
- **Cópia de segurança e obra de treino (v0.8).**

Fora desta fase: dados compartilhados entre computadores (servidor), WhatsApp automático, medições, contas a receber e caixa.

## Privacidade

Nesta fase **não há servidor**. O `.xlsx` é lido no próprio navegador (SheetJS 0.20.3, da CDN oficial) e a obra fica gravada só naquele navegador (`localStorage`). Nenhum dado de obra, cliente ou fornecedor fica neste repositório. O `.gitignore` bloqueia planilhas.

## Documentação técnica

- [Arquitetura](docs/arquitetura.md): princípios, fases, fluxo de uma compra, painéis, IA, segurança
- [Modelo de dados](docs/modelo-de-dados.md): contextos, invariantes, três camadas de código, entidades
- [Regras de negócio](docs/regras.md): meta, saldo, trava, avisos, apropriação, importação
- [Banco de dados: próxima fase](docs/banco-proxima-fase.md): preparado e desligado; quando e como ligar

## Estrutura

```
js/domain/     regras de negócio (sem interface): obra, saldo, rateio, sugestões, notas (XML), curva S, recado, cópia, regras provisórias (peças usadas por todas em comum.js)
js/import/     leitura do Excel e importador da planilha padrão
js/ui/html.js  peças de HTML com escape (toda saída de texto passa por esc)
js/ui/ordenar.js  ordenação de todas as tabelas · js/ui/curva.js  desenho da curva S
js/telas/      capa geral, cadastros, notas, contas a pagar, cronograma, relatório, cópia e treino
captador/      programa para Windows que busca as notas na SEFAZ (e o ZIP para baixar)
js/store.js    gravação no navegador (avisa se não conseguir gravar; guarda cópia se os dados corromperem)
js/app.js      telas
tests/         testes com os exemplos do Pietro e uma planilha sintética no mesmo layout
```

As regras provisórias (percentual da meta, faixas, trava do CV) ficam todas em `js/domain/regras.js`.

## Rodar

```
npm test                     # node --test, sem dependências
python3 -m http.server       # abrir http://localhost:8000
```

Glossário usado no código e nas telas: CA, CV, aplicação, apropriação, rateio, meta, comprometido, realizado, saldo, estouro.
