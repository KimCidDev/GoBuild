# Go! Build · Gestão de obras

Sistema interno da Go! Build Engenharia: o orçamento aprovado em Excel vira, num upload, a obra com itens, metas e saldos. Durante a obra ele mostra **meta × comprometido × realizado × saldo** por item.

O Excel continua sendo a ferramenta de orçamento. O sistema só **importa** a planilha e nunca a substitui.

## Estrutura do app (v0.3)

Menu lateral por módulos, inspirado nos sistemas de gestão de obras do mercado, com visão por equipe ("Ver como": diretoria, suprimentos, financeiro, engenharia):

- **Visão geral:** painel com os blocos de cada equipe.
- **Planejamento:** orçamento (consulta), curva ABC, cronograma (próxima fase).
- **Engenharia:** previsto × realizado, medições (fase 3), diário de obra (opcional).
- **Suprimentos:** pedidos e recebimento (fase 2), compras lançadas, para apropriar, fornecedores, estoque (a definir).
- **Financeiro:** documentos das notas, conciliação (fase 2), vencimentos e caixinha (fase 2).
- **Configurações:** avisos, regras da obra, verbas internas.

Módulos de fases futuras abrem uma página com o que vai ter e do que dependem; nenhum dado é inventado.

## Fase 1 (esta versão)

- **Importação da planilha padrão.** Lê a aba ORÇAMENTO (cabeçalho achado pelo texto, códigos hierárquicos, M.O. × material, custo sem BDI, venda com BDI), o percentual da meta (METAS X REALIZADO) e as notas já lançadas (NOTAS).
- **Conferência antes de criar a obra.** Os totais importados são comparados com o rodapé do Excel e com cada disciplina. Pontos estranhos da planilha aparecem como avisos que não bloqueiam a importação: item sem BDI, valor digitado no lugar da fórmula, coluna trocada, nota sem valor.
- **Metas × realizado.** Árvore por disciplina com meta, comprometido, realizado, saldo e situação (dentro da meta, perto, acima da meta, acima do custo). Cada item tem extrato com o documento e quem apropriou.
- **Para apropriar.** Notas sem código, com código de grupo ou com código inexistente. Para cada uma, o sistema sugere itens a partir do histórico do próprio fornecedor e do texto. Quem apropria escolhe; o rateio entre itens precisa fechar com o documento.
- **Simulação de pedido.** Regra aprovada pelo Pietro: trava na meta mais uma tolerância (5% no começo). Entre a meta e a trava, o pedido segue e quem está na lista de avisos é avisado. Acima disso, só com o Anderson ou o Pietro. Compra já feita (CA) nunca trava.
- **Avisos (v0.2).** Lista por obra de quem é avisado ao passar da meta: Pietro e Anderson como padrão, mais e-mails da empresa. O envio real entra com o servidor (fase 2).
- **Situação do documento (v0.2).** Cada nota tem uma flag: NF recebida, documento provisório (orçamento, cupom, fatura, recibo, Pix) ou sem documento. A flag não muda o realizado e pode ser corrigida por quem confere.
- **Verbas internas (v0.2).** Um item como o 1.1.6 Comercial pode sair da meta de compras e aparecer à parte, sem mexer no orçamento. Itens vendidos sem BDI aparecem como sugestão; quem decide é o Pietro.

Fora desta fase: WhatsApp (fase 2), financeiro, contas a pagar e caixa.

## Privacidade

Nesta fase **não há servidor**. O `.xlsx` é lido no próprio navegador (SheetJS 0.20.3, da CDN oficial) e a obra fica gravada só naquele navegador (`localStorage`). Nenhum dado de obra, cliente ou fornecedor fica neste repositório. O `.gitignore` bloqueia planilhas.

## Documentação técnica

- [Arquitetura](docs/arquitetura.md): princípios, fases, fluxo de uma compra, painéis, IA, segurança
- [Modelo de dados](docs/modelo-de-dados.md): contextos, invariantes, três camadas de código, entidades
- [Regras de negócio](docs/regras.md): meta, saldo, trava, avisos, apropriação, importação

## Estrutura

```
js/domain/     regras de negócio (sem interface): obra, saldo, rateio, sugestões, texto, regras provisórias
js/import/     leitura do Excel e importador da planilha padrão
js/ui/html.js  peças de HTML com escape (toda saída de texto passa por esc)
js/store.js    gravação no navegador (avisa se não conseguir gravar; guarda cópia se os dados corromperem)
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
