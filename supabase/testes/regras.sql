-- Testes das regras de acesso. Qualquer falha interrompe.
\set ON_ERROR_STOP on
insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-00000000000a', 'ana@exemplo.com', now()), ('00000000-0000-0000-0000-00000000000b', 'Mariana@exemplo.com', now()),
 ('00000000-0000-0000-0000-00000000000c', 'pietro@exemplo.com', now()), ('00000000-0000-0000-0000-00000000000d', 'estranho@exemplo.com', now()),
 ('00000000-0000-0000-0000-00000000000e', 'saiu@exemplo.com', now()), ('00000000-0000-0000-0000-00000000000f', 'marcelo@exemplo.com', null);
insert into public.membros (email, nome, papel, ativo) values ('ana@exemplo.com', 'Ana', 'suprimentos', true), ('mariana@exemplo.com', 'Mariana', 'financeiro', true),
 ('pietro@exemplo.com', 'Pietro', 'diretoria', true), ('saiu@exemplo.com', 'Saiu', 'diretoria', false), ('marcelo@exemplo.com', 'Marcelo', 'engenharia', true);

create function public.t_como(l text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000' || l)::text, false) $$;
create function public.t_ok(c boolean, nome text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FALHOU: %', nome; end if; raise notice 'ok  %', nome; end $$;
create function public.t_erro(cmd text, nome text) returns void language plpgsql as $$ begin begin execute cmd; exception when others then raise notice 'ok  % (%)', nome, sqlerrm; return; end; raise exception 'FALHOU: % passou', nome; end $$;
grant execute on function public.t_como(text), public.t_ok(boolean, text), public.t_erro(text, text) to anon, authenticated;

set role anon; select set_config('request.jwt.claims', '', false);
select t_erro('select * from public.registros', 'sem login não lê registros');
select t_erro('select * from public.membros', 'sem login não lê membros');
select t_erro('select public.gravar(''[]'')', 'sem login não grava');
select t_erro('select public.entrar()', 'sem login não entra');
set role authenticated;
select t_como('a'); select t_ok((public.entrar() ->> 'nome') = 'Ana', 'Ana entra');
select t_como('b'); select t_ok((public.entrar() ->> 'papel') = 'financeiro', 'e-mail com maiúscula entra');
select t_como('c'); select t_ok((public.entrar() ->> 'papel') = 'diretoria', 'Pietro entra');
select t_como('d'); select t_ok(public.entrar() is null, 'estranho com login não é membro');
select t_erro('select public.gravar(''[]'')', 'estranho não grava');
select t_como('e'); select t_ok(public.entrar() is null, 'membro desativado não entra');
select t_como('f'); select t_ok(public.entrar() is null, 'e-mail não confirmado não entra');

select t_como('a');
select t_ok((public.gravar('[{"tipo":"obra","chave":"o1","obra_id":"o1","versao":0,"dados":{"nome":"Obra 1"}},{"tipo":"lancamento","chave":"o1/a","obra_id":"o1","versao":0,"dados":{"valor":100}}]') -> 1 ->> 'versao') = '1', 'Ana cria obra e compra');
select t_ok((select count(*) from public.registros) = 2, 'Ana lê o que gravou');
select t_ok((select alterado_nome from public.registros where chave = 'o1/a') = 'Ana', 'o nome vem do login');
select t_erro('insert into public.registros (tipo,chave,obra_id,dados,seq,alterado_por,alterado_nome) values (''obra'',''x'',''x'',''{}'',999,gen_random_uuid(),''Pietro'')', 'não insere direto na tabela');
select t_erro('update public.registros set dados = ''{}''', 'não altera direto a tabela');
select t_erro('delete from public.registros', 'não apaga direto da tabela');
select t_erro('update public.membros set papel = ''diretoria''', 'não muda o próprio papel');
select t_erro('select email from public.membros', 'não lê o e-mail dos colegas');
select t_ok((select count(*) from public.membros) = 5, 'lê nome e papel dos colegas');
select t_ok((select count(*) from public.historico) = 0, 'Ana não vê o histórico');
select t_erro('select privado.membro()', 'função interna não é exposta');
select t_erro($$select public.gravar('[{"tipo":"lancamento","chave":"o1/z","obra_id":"o1","versao":0,"dados":{"valor":10.5}}]')$$, 'valor quebrado é recusado');
select t_erro($$select public.gravar('[{"tipo":"lancamento","chave":"o2/z","obra_id":"o1","versao":0,"dados":{"valor":10}}]')$$, 'chave de outra obra é recusada');
select t_erro($$select public.gravar('[{"tipo":"membros","chave":"o1","versao":0,"dados":{}}]')$$, 'tipo desconhecido é recusado');
select t_ok((public.gravar('[{"tipo":"obra","chave":"o1","obra_id":"o1","versao":1,"excluir":true}]') -> 0 ->> 'negado') is not null, 'Ana não exclui obra');

-- preço de venda e BDI: a Ana (acesso limitado) não recebe nem grava
select t_erro($$select public.gravar('[{"tipo":"precos","chave":"o1","obra_id":"o1","versao":0,"dados":{"itens":{"1.1":{"venda":155}}}}]')$$, 'Ana não grava preço de venda');
select t_erro($$select public.gravar('[{"tipo":"itens","chave":"o1","obra_id":"o1","versao":0,"dados":{"itens":[{"codigo":"1.1","custo":100}]}}]')$$, 'Ana não muda o orçamento');
select t_como('c');
select t_erro($$select public.gravar('[{"tipo":"itens","chave":"o1","obra_id":"o1","versao":0,"dados":{"itens":[{"codigo":"1.1","custo":100,"venda":155}]}}]')$$, 'preço de venda junto com o item é recusado');
select t_ok((public.gravar('[{"tipo":"precos","chave":"o9","obra_id":"o9","versao":0,"dados":{"itens":{"1.1":{"venda":155}}}}]') -> 0 ->> 'ok')::boolean, 'Pietro grava preço de venda');
select t_ok((select count(*) from public.registros where tipo = 'precos') = 1, 'Pietro lê preço de venda');
select t_como('b'); select t_ok((select count(*) from public.registros where tipo = 'precos') = 1, 'Mariana lê preço de venda');
select t_como('a'); select t_ok((select count(*) from public.registros where tipo = 'precos') = 0, 'Ana não lê preço de venda');
select t_ok((select count(*) from public.registros where dados::text like '%venda%') = 0, 'nenhum registro que a Ana lê fala em venda');

select t_como('b');
select t_ok((public.gravar('[{"tipo":"lancamento","chave":"o1/a","obra_id":"o1","versao":1,"dados":{"valor":100,"pago":true}}]') -> 0 ->> 'ok')::boolean, 'Mariana muda a compra');
select t_como('a');
select t_ok(public.gravar('[{"tipo":"lancamento","chave":"o1/a","obra_id":"o1","versao":1,"dados":{"valor":100,"x":1}}]') -> 0 -> 'atual' -> 'dados' ->> 'pago' = 'true', 'versão velha volta com a atual, sem gravar');
select t_ok((select dados ? 'x' from public.registros where chave = 'o1/a') is false, 'nada foi sobrescrito');
select t_como('c');
select t_ok((select count(*) from public.historico) = 4, 'Pietro vê o histórico');
select t_ok((public.gravar('[{"tipo":"obra","chave":"o1","obra_id":"o1","versao":1,"excluir":true}]') -> 0 ->> 'ok')::boolean, 'Pietro exclui a obra');
select t_como('a');
select t_ok((public.gravar('[{"tipo":"lancamento","chave":"o1/n","obra_id":"o1","versao":0,"dados":{"valor":5}}]') -> 0 ->> 'obraExcluida')::boolean, 'compra em obra excluída é avisada');
reset role;
select t_ok((select count(*) from public.historico where antes ->> 'nome' = 'Obra 1') = 1, 'o conteúdo excluído continua no histórico');
