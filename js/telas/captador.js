// Passo a passo para buscar as notas na SEFAZ sem o Conta Azul.
export function viewCaptador({ app }) {
  app.innerHTML = `<div class="mudo peq"><a href="#/">Início</a> › <a href="#/notas">Notas fiscais</a> › Buscar na SEFAZ</div><h1>Buscar as notas direto na SEFAZ</h1>
    <p class="mudo">Um programa pequeno roda num computador da Go!, usa o certificado digital que já está no Windows e salva os XMLs numa pasta. É o que o Conta Azul faz hoje, sem mensalidade.</p>
    <div class="sugere"><span>⏳ <strong>Em teste.</strong> Funcionou com uma SEFAZ simulada. Falta rodar uma vez com o certificado da Go!. Até lá, não cancele o Conta Azul.</span></div>
    <div class="grade-2" style="margin-top:14px">
      <div class="card"><h2>Passo a passo</h2>
        <div class="passo"><b>1</b><div><strong>Certificado no Windows</strong><p class="peq">O e-CNPJ da Go! precisa estar instalado nesse computador. Se for um arquivo .pfx, dois cliques e siga o assistente: a senha é digitada só ali. Nunca mande o certificado nem a senha por mensagem.</p></div></div>
        <div class="passo"><b>2</b><div><strong>Baixar e extrair</strong><p class="peq"><a class="btn" href="captador/GoBuild-captador.zip" download>⬇ Baixar o captador (ZIP)</a></p><p class="peq">Extraia numa pasta, por exemplo Documentos\\GoBuild-captador.</p></div></div>
        <div class="passo"><b>3</b><div><strong>Dois cliques em “Ligar busca automatica”</strong><p class="peq">Na primeira vez ele pergunta o CNPJ e já faz uma busca. Se der certo, passa a buscar sozinho <strong>a cada 2 horas</strong>, enquanto o computador estiver ligado e com o mesmo usuário conectado. Prefere buscar à mão? Use “Captar notas”, com pelo menos 1 hora entre uma busca e outra.</p></div></div>
        <div class="passo"><b>4</b><div><strong>Ligar a pasta no sistema</strong><p class="peq">Em <a href="#/notas">Notas fiscais</a>, clique em “Ligar a pasta das notas” e escolha <code>Documentos\\GoBuild-Notas\\XML</code>. Depois disso as notas novas entram sozinhas, sempre que o sistema estiver aberto no Chrome ou no Edge. Nota repetida não entra duas vezes.</p></div></div>
        <p class="peq"><strong>O que continua com uma pessoa:</strong> aprovar a ligação de cada nota com a compra.</p>
      </div>
      <div><div class="card"><h2>Resumo ou nota completa?</h2>
        <p class="peq">Das notas de produto, a SEFAZ entrega primeiro só um <strong>resumo</strong>: fornecedor, valor, data e chave. Já dá para achar a compra. Os itens e os vencimentos só vêm depois da <strong>Ciência da Operação</strong>, um registro de que a empresa sabe que a nota existe.</p>
        <p class="peq">A Ciência não confirma a compra, mas é um registro fiscal. Por isso vem <strong>desligada</strong>: ligar é decisão da Mariana com o contador.</p>
        <p class="peq">Quem registra a Ciência fica obrigado a dar a <strong>resposta final em até 90 dias</strong> da autorização da nota (eram 180 até maio de 2026): confirmar, desconhecer ou informar que a operação não aconteceu. A resposta é escolhida em <a href="#/notas">Notas fiscais</a> e enviada pelo “Enviar respostas”, só com o OK do contador. Uma nota estranha precisa ser contestada nesse prazo: depois dele, vale como confirmada.</p></div>
      <div class="card"><h2>Antes de sair do Conta Azul</h2>
        <ul class="peq" style="padding-left:18px;margin:0"><li>Baixar os XMLs antigos: a SEFAZ só entrega os últimos 90 dias.</li><li>Não deixar os dois buscando juntos: dividem o mesmo limite e a SEFAZ bloqueia por 1 hora.</li><li>Confirmar com o contador o que ele recebe de lá hoje.</li><li>Comparar as notas dos últimos 90 dias nos dois lados, com a busca do Conta Azul pausada por menos de 10 dias.</li><li>Fechar um mês com o contador pelo novo caminho antes de cancelar.</li></ul></div></div>
    </div>`;
}
