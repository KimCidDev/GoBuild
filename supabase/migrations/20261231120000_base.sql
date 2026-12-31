-- Go! Build: dados compartilhados com login.
-- Cada pedaço da obra (uma compra, um item do escopo, um avanço...) é um registro com versão própria.
-- Assim duas pessoas trabalham na mesma obra ao mesmo tempo sem uma apagar o que a outra fez.
-- Ninguém escreve direto nas tabelas: só pela função gravar(), que confere quem é, a versão e guarda o histórico.

create schema if not exists privado;
revoke all on schema privado from public;

create table public.membros (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(btrim(email)) and email like '%_@_%'),
  nome text not null check (length(btrim(nome)) between 1 and 80),
  papel text not null check (papel in ('diretoria', 'engenharia', 'suprimentos', 'financeiro')),
  ativo boolean not null default true,
  user_id uuid unique references auth.users (id) on delete set null,
  criado_em timestamptz not null default now()
);

create sequence public.registros_seq;

create table public.registros (
  tipo text not null check (tipo in ('obra', 'itens', 'precos', 'lancamento', 'escopo', 'avanco', 'planejamento', 'cliente', 'fornecedor', 'nota', 'empresa')),
  chave text not null check (length(chave) between 1 and 200),
  obra_id text check (obra_id is null or length(obra_id) between 1 and 120),
  dados jsonb not null check (jsonb_typeof(dados) = 'object'),
  versao integer not null default 1,
  seq bigint not null unique,
  excluido boolean not null default false,
  alterado_por uuid not null,
  alterado_nome text not null,
  alterado_em timestamptz not null default now(),
  primary key (tipo, chave),
  -- o que é de uma obra leva o código da obra; o que é da empresa, não
  check ((tipo in ('cliente', 'fornecedor', 'nota', 'empresa')) = (obra_id is null))
);
create index registros_obra on public.registros (obra_id) where obra_id is not null;

create table public.historico (
  id bigint generated always as identity primary key,
  tipo text not null,
  chave text not null,
  obra_id text,
  versao integer not null,
  acao text not null check (acao in ('criou', 'mudou', 'excluiu')),
  antes jsonb,
  depois jsonb,
  por uuid not null,
  nome text not null,
  em timestamptz not null default now()
);
create index historico_registro on public.historico (tipo, chave, id desc);

-- ---------- quem é a pessoa ----------
-- Só vale quem está na lista de membros, ativo, com o e-mail confirmado no login.
create function privado.membro() returns public.membros
language sql stable security definer set search_path = ''
as $$ select m from public.membros m where m.user_id = (select auth.uid()) and m.ativo $$;
revoke all on function privado.membro() from public;

create function privado.e_membro() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.membros m where m.user_id = (select auth.uid()) and m.ativo) $$;
create function privado.e_diretoria() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.membros m where m.user_id = (select auth.uid()) and m.ativo and m.papel = 'diretoria') $$;
-- Preço de venda e BDI: fora do alcance de quem tem acesso limitado (resumo de 14/12).
create function privado.ve_precos() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.membros m where m.user_id = (select auth.uid()) and m.ativo and m.papel <> 'suprimentos') $$;
revoke all on function privado.e_membro(), privado.e_diretoria(), privado.ve_precos() from public;
grant usage on schema privado to authenticated;
grant execute on function privado.e_membro(), privado.e_diretoria(), privado.ve_precos() to authenticated;

-- ---------- leitura: só membros; escrita direta: ninguém ----------
alter table public.membros enable row level security;
alter table public.registros enable row level security;
alter table public.historico enable row level security;
revoke all on public.membros, public.registros, public.historico from anon, authenticated;
revoke all on sequence public.registros_seq from anon, authenticated;
grant select on public.registros to authenticated;
grant select (id, nome, papel, ativo) on public.membros to authenticated;   -- e-mail não aparece para os colegas
grant select on public.historico to authenticated;
create policy registros_membros_leem on public.registros for select to authenticated
  using ((select privado.e_membro()) and (tipo <> 'precos' or (select privado.ve_precos())));
create policy membros_leem on public.membros for select to authenticated using ((select privado.e_membro()));
create policy historico_diretoria_le on public.historico for select to authenticated using ((select privado.e_diretoria()));

-- ---------- entrar: liga o login à pessoa cadastrada ----------
create function public.entrar() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare u uuid := auth.uid(); e text; m public.membros;
begin
  if u is null then raise exception 'Faça login.' using errcode = '28000'; end if;
  select lower(email) into e from auth.users where id = u and email_confirmed_at is not null;
  if e is not null then
    update public.membros set user_id = u where email = e and ativo and user_id is null;
  end if;
  select * into m from public.membros where user_id = u and ativo;
  if m.id is null then return null; end if;
  return jsonb_build_object('id', m.id, 'nome', m.nome, 'papel', m.papel);
end $$;
revoke all on function public.entrar() from public, anon;
grant execute on function public.entrar() to authenticated;

-- ---------- gravar ----------
-- mudancas: [{tipo, chave, obra_id, versao, dados, excluir}], onde versao é a última que a pessoa viu (0 = novo).
-- Se alguém mudou o registro nesse meio-tempo, ele NÃO é gravado e a versão atual volta para o app juntar.
create function public.gravar(mudancas jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  m public.membros; x jsonb; r public.registros; saida jsonb := '[]'::jsonb;
  v_tipo text; v_chave text; v_obra text; v_versao integer; v_dados jsonb; v_excluir boolean; v_seq bigint;
begin
  m := privado.membro();
  if m.id is null then raise exception 'Sem acesso.' using errcode = '42501'; end if;
  if jsonb_typeof(mudancas) is distinct from 'array' then raise exception 'Formato inválido.' using errcode = '22023'; end if;
  if jsonb_array_length(mudancas) > 1000 then raise exception 'Mudanças demais de uma vez.' using errcode = '22023'; end if;
  -- uma gravação por vez: quem busca novidades por seq nunca pula uma
  perform pg_advisory_xact_lock(7204101);

  for x in select value from jsonb_array_elements(mudancas) loop
    v_tipo := x ->> 'tipo'; v_chave := x ->> 'chave'; v_obra := x ->> 'obra_id';
    v_versao := coalesce((x ->> 'versao')::integer, 0); v_dados := x -> 'dados'; v_excluir := coalesce((x ->> 'excluir')::boolean, false);
    if v_obra is not null and v_chave <> v_obra and left(v_chave, length(v_obra) + 1) <> v_obra || '/' then raise exception 'Chave não pertence à obra.' using errcode = '22023'; end if;
    if v_tipo in ('itens', 'precos') and m.papel = 'suprimentos' then raise exception 'O orçamento só é mudado pela engenharia, pelo financeiro ou pela diretoria.' using errcode = '22023'; end if;
    if v_tipo = 'itens' and jsonb_path_exists(v_dados, '$.itens[*] ? (exists(@.venda) || exists(@.vendaMO) || exists(@.vendaMat))') then
      raise exception 'Preço de venda vai no registro de preços.' using errcode = '22023'; end if;
    if octet_length(v_dados::text) > 2000000 then raise exception 'Registro grande demais.' using errcode = '22023'; end if;
    if v_tipo = 'lancamento' and not v_excluir and not coalesce(jsonb_typeof(v_dados -> 'valor') = 'number' and (v_dados ->> 'valor')::numeric % 1 = 0, false) then
      raise exception 'Compra com valor inválido.' using errcode = '22023'; end if;

    select * into r from public.registros where tipo = v_tipo and chave = v_chave;
    if found and r.obra_id is distinct from v_obra then raise exception 'Registro de outra obra.' using errcode = '22023'; end if;
    -- compra ou escopo chegando para uma obra que a diretoria já excluiu
    if v_obra is not null and v_tipo <> 'obra' and exists (select 1 from public.registros o where o.tipo = 'obra' and o.chave = v_obra and o.excluido) then
      saida := saida || jsonb_build_object('tipo', v_tipo, 'chave', v_chave, 'ok', false, 'obraExcluida', true); continue;
    end if;
    if coalesce(r.versao, 0) <> v_versao then
      saida := saida || jsonb_build_object('tipo', v_tipo, 'chave', v_chave, 'ok', false,
        'atual', case when r.versao is null then null else jsonb_build_object('dados', r.dados, 'versao', r.versao, 'excluido', r.excluido, 'nome', r.alterado_nome) end);
      continue;
    end if;
    if v_excluir and v_tipo = 'obra' and m.papel <> 'diretoria' then
      saida := saida || jsonb_build_object('tipo', v_tipo, 'chave', v_chave, 'ok', false, 'negado', 'Só a diretoria exclui uma obra.',
        'atual', jsonb_build_object('dados', r.dados, 'versao', r.versao, 'excluido', r.excluido, 'nome', r.alterado_nome)); continue;
    end if;

    v_seq := nextval('public.registros_seq');
    if r.versao is null then
      if v_excluir then saida := saida || jsonb_build_object('tipo', v_tipo, 'chave', v_chave, 'ok', true, 'versao', 0); continue; end if;
      insert into public.registros (tipo, chave, obra_id, dados, versao, seq, alterado_por, alterado_nome)
        values (v_tipo, v_chave, v_obra, v_dados, 1, v_seq, m.id, m.nome);
      insert into public.historico (tipo, chave, obra_id, versao, acao, antes, depois, por, nome)
        values (v_tipo, v_chave, v_obra, 1, 'criou', null, case when v_tipo in ('itens', 'precos') then null else v_dados end, m.id, m.nome);
    else
      update public.registros set dados = case when v_excluir then dados else v_dados end, versao = versao + 1, seq = v_seq,
        excluido = v_excluir, alterado_por = m.id, alterado_nome = m.nome, alterado_em = now()
        where tipo = v_tipo and chave = v_chave;
      insert into public.historico (tipo, chave, obra_id, versao, acao, antes, depois, por, nome)
        values (v_tipo, v_chave, v_obra, r.versao + 1, case when v_excluir then 'excluiu' else 'mudou' end, r.dados, case when v_excluir then null else v_dados end, m.id, m.nome);
    end if;
    saida := saida || jsonb_build_object('tipo', v_tipo, 'chave', v_chave, 'ok', true, 'versao', v_versao + 1, 'seq', v_seq);
  end loop;
  return saida;
end $$;
revoke all on function public.gravar(jsonb) from public, anon;
grant execute on function public.gravar(jsonb) to authenticated;
