// Regras PROVISÓRIAS — cada uma está na lista de pendências para a reunião com o Pietro.
// Mudar aqui muda o sistema inteiro; nada disso está espalhado pelo código.

export const REGRAS = {
  // Percentual da meta: CONFIRMADO pelo Pietro em 11/12 que varia por obra e vem da planilha
  // (METAS X REALIZADO!E1). Este valor só é usado quando a planilha não informa.
  metaPctPadrao: 0.10,

  // Pendência: "avisar perto do limite". Consumo ≥ 90% da meta = aviso.
  pertoDoLimite: 0.90,

  // Trava do CV (Pietro, 11/12): o ideal é travar NA META. No começo do uso, uma tolerância
  // pequena acima da meta serve de "buffer de sinalização" antes de travar.
  //   até a meta                      → segue
  //   da meta até meta + tolerância   → segue, e a diretoria é avisada
  //   acima de meta + tolerância      → trava; precisa de autorização (Anderson ou Pietro)
  // A trava nunca fica acima do custo cheio. Tolerância 0 = trava exatamente na meta.
  // Compra CA nunca trava: registra, sinaliza o desvio e avisa a diretoria.
  // Tolerância de 5% aprovada pelo Pietro para o começo (12/12). Pendência: quando zerar.
  toleranciaTrava: 0.05,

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
