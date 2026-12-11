// Regras PROVISÓRIAS — cada uma está na lista de pendências para a reunião com o Pietro.
// Mudar aqui muda o sistema inteiro; nada disso está espalhado pelo código.

export const REGRAS = {
  // Pendência: percentual da meta. A planilha padrão traz o valor em METAS X REALIZADO!E1
  // (20% na obra recebida). Este é só o padrão quando a planilha não informa.
  metaPctPadrao: 0.10,

  // Pendência: "avisar perto do limite". Consumo ≥ 90% da meta = aviso.
  pertoDoLimite: 0.90,

  // Pendência: contra o que a trava do CV compara.
  // Provisório (decidido com o Kim em 11/12): dois limites.
  //   passar da META         → alerta, o pedido segue
  //   passar do CUSTO CHEIO  → precisa de autorização (Anderson ou Pietro)
  // Compra CA nunca trava: só registra e sinaliza o desvio.
  limiteAlerta: 'meta',
  limiteAutorizacao: 'custo',

  autorizadores: ['Anderson', 'Pietro'],
};
