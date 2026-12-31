# Arquitetura

Visão técnica do sistema de gestão de obras. Sem dados de cliente: valores e exemplos aqui são ilustrativos.

## Princípios

1. **O orçamento continua no Excel.** O sistema importa a planilha padrão; nunca a substitui.
2. **Registrar uma vez, na origem.** A compra é lançada na obra, no momento em que acontece. Todo o resto (NF, pagamento, conciliação) se liga a esse lançamento, sem redigitar.
3. **Não engessar.** Compra já feita (CA) nunca trava. Pedido (CV) só trava acima de um limite, e a autorização é nomeada.
4. **O código calcula, a IA explica.** Saldos, desvios e preços saem de código determinístico. A IA conversa, sugere e redige; não grava, não aprova e não inventa número.
5. **O financeiro externo continua sendo o financeiro.** O sistema lê e concilia; não paga.

## Fases

| Fase | O que entra | Onde roda |
| --- | --- | --- |
| 1 (atual) | Importação da planilha, conferência de totais, metas × realizado, apropriação de notas, flags de documento, avisos configuráveis, verbas internas | Página estática (GitHub Pages); dados só no navegador |
| 1.8 (v0.8) | Notas por XML com aprovação, captador da SEFAZ (Windows, em teste), curva S, recado de saldo para a obra, cópia de segurança e obra de treino | Igual, mais um script num computador da empresa |
| 1.x | Importador para o modelo novo de planilha (material e mão de obra em grupos), classe padrão por item, três abas de painel | Igual |
| 2a | Servidor, banco de dados, login e papéis; envio real de avisos. **Preparado e desligado:** ver [banco-proxima-fase.md](banco-proxima-fase.md) | Servidor |
| 2b | Conciliação automática com o financeiro (planilha no Drive ou API do sistema financeiro) | Servidor |
| 2c | Captura de compras pelo WhatsApp (API oficial), leitura de NF por IA, recebimento na obra | Servidor |
| 3 | Contratos e medição de mão de obra, previsto × executado no cronograma, relatórios com IA, estoque | Servidor |

## Fluxo de uma compra (fase 2)

```
Responsável na obra manda foto da NF ou do orçamento (WhatsApp)
  → IA lê fornecedor, itens, valores e sugere a aplicação (código da obra + histórico do fornecedor)
  → pessoa confirma; o rateio precisa fechar com o documento
  → motor de regras confere o disponível (alerta acima da meta, trava acima do custo)
      CA: grava como realizado, sinaliza desvio, avisa a lista da obra
      CV: entra na fila de aprovação; trava só acima do limite
  → recebimento na obra (foto / "chegou")
  → NF capturada pelo financeiro externo casa com o lançamento
  → pagamento casa com o lançamento
  → painéis (suprimentos, financeiro, engenharia) atualizados
```

O que não casa automaticamente vira pendência para o orçamentista conferir.

## Três painéis, um modelo de dados

| Painel | Pergunta | Principais visões |
| --- | --- | --- |
| Suprimentos | O que está pedido, parado ou sem aplicação? | Fila CV com tempo de espera, compras do dia, notas para apropriar, recebimentos pendentes, preço fora do histórico |
| Financeiro | O que vence, falta documento ou não casa? | Notas por situação do documento, vencimentos, conciliação lançamento × NF × pagamento |
| Engenharia | A obra está dentro da meta? | Metas × comprometido × realizado por disciplina (material e mão de obra), medições, cronograma |

## IA para relatórios

```
dados (orçamento, lançamentos, NFs)
  → motor de cálculo (código)
  → consultas somente leitura (posição da obra, extrato do item, desvios, preço do fornecedor)
  → IA chama as consultas (tool use) e redige, citando cada lançamento
```

A IA recebe só os dados da pergunta, nunca o banco inteiro, e cada relatório fica guardado com as consultas que o geraram. Um número citado pela IA que não veio de uma consulta é rejeitado.

## Segurança (requisitos para a fase 2)

- Repositório privado; segredos (chaves de WhatsApp, IA, ERP) fora do código.
- Login com papéis; cada um vê e faz só o que precisa.
- Trilha de auditoria: quem lançou, apropriou, autorizou e quando.
- API de IA com contrato que não usa os dados para treino.
- Backup do banco; a obra não pode parar se o servidor cair.
- Fase 1 (feito na v0.4.2):
  - leitor de Excel atualizado para SheetJS 0.20.3 (a 0.18.5 tinha falhas conhecidas ao ler arquivos maliciosos);
  - Content-Security-Policy na página: só roda script do próprio site e da CDN do SheetJS, e a página não consegue enviar dados para fora (`connect-src 'none'`);
  - todo texto vindo da planilha passa por `esc()` antes de ir para a tela (testado com nomes contendo HTML);
  - CSV exportado protegido contra injeção de fórmula;
  - falha de gravação no navegador aparece para a pessoa; dados corrompidos ganham cópia antes de qualquer gravação.
- Fase 1, pendente: copiar o SheetJS para dentro do repositório (hoje vem da CDN oficial, sem SRI).
- Fase 1, limite conhecido: os dados ficam sem criptografia no navegador. Não usar em computador compartilhado; "Excluir obra" apaga deste navegador.
