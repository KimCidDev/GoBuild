# Banco de dados: próxima fase

**Situação:** preparado e desligado. O código está na branch `servidor`, sem projeto criado e sem custo. O site publicado continua gravando só no navegador.

**Por que será preciso:** hoje cada navegador guarda os próprios dados. Só um computador pode lançar por vez, e a passagem entre pessoas é feita por cópia de segurança. Com o banco, cada pessoa entra com o próprio login e todos veem a mesma obra.

**O que não muda:** a planilha de orçamento continua sendo a base. O sistema lê a planilha e nunca escreve nela.

## Quando ligar

Ligar quando os três pontos estiverem certos:

1. A primeira obra rodou no sistema e a equipe aprovou o jeito de lançar.
2. A empresa autorizou guardar os dados em servidor e aprovou o custo mensal.
3. Mais de uma pessoa precisa lançar ao mesmo tempo.

A troca do sistema que busca as notas **não depende do banco**: o captador roda num computador da empresa.

## Como fica

```
Navegador de cada pessoa
  ├─ regras de negócio (js/domain): as mesmas de hoje
  ├─ cópia local: continua funcionando sem internet
  └─ fila de envio (js/nuvem)
        │  login + função gravar()
        ▼
Supabase (Postgres, São Paulo)
  ├─ membros     quem pode entrar, com papel
  ├─ registros   cada compra, item, avanço ou nota, com versão própria
  └─ historico   quem mudou, quando, antes e depois

Computador da empresa
  └─ captador da SEFAZ + certificado: nunca vão para o banco
```

| Parte | Decisão | Motivo |
| --- | --- | --- |
| Gravação | Um registro por compra, item ou avanço, e não a obra inteira | Duas pessoas trabalham na mesma obra sem uma apagar o que a outra fez |
| Conflito | Campos diferentes se juntam. No mesmo campo, vale o primeiro, e a outra pessoa é avisada | Nada se perde em silêncio |
| Escrita | Só pela função `gravar()`. As tabelas não aceitam escrita direta | Confere a pessoa, a versão e guarda o histórico |
| Leitura | Só quem está em `membros`, ativo e com e-mail confirmado (RLS) | Ter login não basta para ver os dados |
| Papéis | Diretoria, engenharia, suprimentos e financeiro | Hoje só a diretoria exclui obra. Faltam as ações do financeiro |
| Sem internet | Grava no computador e envia depois | A obra não para |
| Chaves | No app, só a chave pública. A chave secreta nunca entra no código | O repositório pode ser lido por outras pessoas |

## Passo a passo para ligar

1. Deixar o repositório **privado**, com outra forma de publicar o site.
2. Criar o projeto em São Paulo (`sa-east-1`), separado de outros clientes.
3. Aplicar `supabase/migrations` e rodar `supabase/testes/regras.sql`.
4. Desligar o cadastro aberto, criar os logins e a lista de membros.
5. Preencher `js/nuvem/config.js` e o endereço no `connect-src` do `index.html`.
6. Testar com a **obra de treino**, com duas pessoas lançando ao mesmo tempo.
7. Conferir o backup: restaurar uma cópia em um projeto de teste.
8. Levar a obra real: baixar a cópia no computador oficial, trazer para o banco e comparar os totais.
9. Publicar e manter a cópia do fim do dia durante as primeiras semanas.

O detalhe técnico dos passos 3 a 5 está em `supabase/LEIA-ME.md`, na branch `servidor`.

## O que já foi testado

- Regras de acesso, em um Postgres local com as mesmas regras do Supabase.
- Dois navegadores ao mesmo tempo: lançamento simultâneo, trabalho sem internet, sessão vencida e acesso encerrado.

**Falta testar no Supabase de verdade.**

## Decisões em aberto

- Quais ações só o financeiro pode fazer: Financeiro OK, baixa e liberar boleto com divergência.
- Quem administra os logins quando alguém entra ou sai da empresa.
- Se os arquivos (XML, foto da nota) também vão para o servidor ou ficam na pasta da empresa.
- Em nome de quem fica a conta e quem paga.

## Manter a branch viva

A cada versão publicada em `main`, juntar em `servidor` e rodar `npm test`. Assim a diferença não cresce e ligar o banco não vira um projeto novo.
