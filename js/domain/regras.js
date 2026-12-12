// Regras PROVISÓRIAS — cada uma está na lista de pendências para a reunião com o Pietro.
// Mudar aqui muda o sistema inteiro; nada disso está espalhado pelo código.

export const REGRAS = {
  // Percentual da meta: CONFIRMADO pelo Pietro em 11/12 que varia por obra e vem da planilha
  // (METAS X REALIZADO!E1). Este valor só é usado quando a planilha não informa.
  metaPctPadrao: 0.10,

  // Pendência: "avisar perto do limite". Consumo ≥ 90% da meta = aviso.
  pertoDoLimite: 0.90,

  // Trava do CV: dois limites. CONFIRMADO pelo Pietro em 11/12:
  //   passar da META         → o pedido segue, mas a diretoria é avisada ("alerta para todos")
  //   passar do CUSTO CHEIO  → trava; precisa de autorização (Anderson ou Pietro)
  // Compra CA nunca trava: registra, sinaliza o desvio e também avisa a diretoria.
  limiteAlerta: 'meta',
  limiteAutorizacao: 'custo',

  autorizadores: ['Anderson', 'Pietro'],
  // Quem é avisado quando um item passa da meta (CV ou CA). Pendência: só diretoria ou também a equipe?
  avisarAoPassarMeta: ['Anderson', 'Pietro'],
};
