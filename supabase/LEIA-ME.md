# Banco da Go! Build

Dados compartilhados com login. O app continua funcionando sem banco enquanto `js/nuvem/config.js` estiver vazio.

## Como funciona

- Cada pedaço da obra é um registro com versão própria (`registros`): uma compra, um item do escopo, um avanço. Duas pessoas trabalham na mesma obra ao mesmo tempo.
- Ninguém escreve direto nas tabelas. A função `gravar()` confere quem é, compara a versão e guarda o antes e o depois em `historico`.
- Só entra quem está em `membros`, ativo e com o e-mail do login confirmado. Criar um login não basta.
- Só a diretoria exclui obra e vê o histórico pelo banco.
- Mudança em campos diferentes do mesmo registro se junta sozinha. No mesmo campo, vale a que chegou primeiro e a outra pessoa é avisada.

## Ligar num projeto novo do Supabase

1. Aplicar `migrations/` em ordem.
2. Em Authentication, desligar a criação de contas por conta própria (*Allow new users to sign up*).
3. Para cada pessoa: *Add user* com e-mail e senha provisória, já confirmado, e uma linha em `membros` (e-mail em minúsculas, nome, papel). Os e-mails nunca entram neste repositório.
4. Preencher `js/nuvem/config.js` (URL e chave *publishable*) e trocar `connect-src 'none'` pela mesma URL em `index.html`. O teste `configuração` confere os dois.
5. Cada pessoa entra, abre o próprio nome no topo e troca a senha.

Tirar o acesso: `update membros set ativo = false where email = '...'`. Em até um minuto o sistema fecha e apaga os dados da equipe daquele computador.

## Testes

- `testes/regras.sql`: regras de acesso, num Postgres local preparado com `testes/ambiente-local.sql`.
- `tests/nuvem.test.js`: junção de mudanças, trabalho sem internet e conflitos (`npm test`).
