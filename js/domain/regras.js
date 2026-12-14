// Regras PROVISÓRIAS — cada uma está na lista de pendências para a reunião com o Pietro.
// Mudar aqui muda o sistema inteiro; nada disso está espalhado pelo código.

export const REGRAS = {
  // Percentual da meta: CONFIRMADO pelo Pietro em 11/12 que varia por obra e vem da planilha
  // (METAS X REALIZADO!E1). Este valor só é usado quando a planilha não informa.
  metaPctPadrao: 0.10,

  // Faixas de meta e custo (ata de 14/12):
  //   abaixo de 80% da meta                → Dentro da meta (azul)
  //   de 80% até a meta                     → Perto da meta (amarelo)
  //   até 5% acima da meta, sem passar custo → Bateu meta (azul)
  //   mais de 5% acima da meta, até o custo  → Estourou a meta (laranja)
  //   acima do custo                        → Prejuízo (vermelho; prevalece sobre as outras)
  pertoDoLimite: 0.80,
  toleranciaMeta: 0.05,

  // Trava (resumo consolidado de 14/12): acima da meta o sistema ALERTA; acima do CUSTO a compra
  // nova (CV) trava e precisa de autorização. Em 11-12/12 o Pietro tinha falado em travar na meta + 5%;
  // o documento de 14/12 mudou para o custo. Pendência: confirmar na revisão de 17/12 e como liberar exceções.
  // Compra CA (já feita) nunca trava: registra, sinaliza o desvio e avisa a diretoria.

  autorizadores: ['Anderson', 'Pietro'],
  // Escopo de obra (aba STATUS CONTRATAÇÃO): dias até a data de entrada do item na obra.
  // Fórmula da planilha: ≤ 7 dias = URGENTE; ≤ 14 = NO RADAR; senão EM DIA.
  escopoDiasUrgente: 7,
  escopoDiasRadar: 14,
  // Quem confere a situação do documento das notas (Kim, 12/12).
  conferenteDocumentos: 'Marcelo',
  // Quem é avisado quando um item passa da meta (CV ou CA). Pietro (12/12): o mais importante é
  // avisar Marcelo e Mariana; Anderson também, com menos peso no processo deles. Mais gente pode
  // entrar por e-mail da empresa, por obra. Os e-mails NÃO ficam aqui (repositório público):
  // são cadastrados na tela (🔔) e ficam só no navegador. O envio real é da fase 2.
  destinatariosPadrao: [{ nome: 'Marcelo', email: '' }, { nome: 'Mariana', email: '' }, { nome: 'Pietro', email: '' }, { nome: 'Anderson', email: '' }],
};
