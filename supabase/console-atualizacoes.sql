-- Console de Atendimento — Patch Notes / Atualizações
-- Execute uma vez no SQL Editor do Supabase.
-- Não armazene dados de pacientes, informações clínicas ou credenciais nesta tabela.

create table if not exists public.console_atualizacoes (
  id uuid primary key default gen_random_uuid(),
  versao text not null,
  titulo text not null,
  descricao text not null,
  categoria text not null default 'melhoria'
    check (categoria in ('recurso', 'melhoria', 'correcao', 'aviso')),
  publicado boolean not null default false,
  arquivado boolean not null default false,
  publicado_em timestamptz,
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint console_atualizacoes_versao_check
    check (char_length(btrim(versao)) between 1 and 32),
  constraint console_atualizacoes_titulo_check
    check (char_length(btrim(titulo)) between 1 and 100),
  constraint console_atualizacoes_descricao_check
    check (char_length(btrim(descricao)) between 1 and 600),
  constraint console_atualizacoes_publicacao_check
    check (not publicado or publicado_em is not null),
  constraint console_atualizacoes_arquivo_check
    check (not (publicado and arquivado))
);

create index if not exists console_atualizacoes_publicadas_idx
  on public.console_atualizacoes (publicado_em desc)
  where publicado = true and arquivado = false;

create index if not exists console_atualizacoes_criadas_idx
  on public.console_atualizacoes (criado_em desc);

create or replace function public.console_atualizacoes_tocar_atualizado_em()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em = pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists console_atualizacoes_atualizado_em
  on public.console_atualizacoes;

create trigger console_atualizacoes_atualizado_em
before update on public.console_atualizacoes
for each row execute function public.console_atualizacoes_tocar_atualizado_em();

alter table public.console_atualizacoes enable row level security;

-- A tela de login pode ler somente notas publicadas e não arquivadas.
drop policy if exists "console atualizacoes leitura publicadas"
  on public.console_atualizacoes;
create policy "console atualizacoes leitura publicadas"
on public.console_atualizacoes
for select
to anon, authenticated
using (publicado = true and arquivado = false);

-- Administradores ativos podem consultar também rascunhos e itens arquivados.
drop policy if exists "console atualizacoes admin leitura"
  on public.console_atualizacoes;
create policy "console atualizacoes admin leitura"
on public.console_atualizacoes
for select
to authenticated
using (
  exists (
    select 1
    from public.console_membros m
    where m.user_id = (select auth.uid())
      and m.ativo = true
      and m.papel = 'admin'
  )
);

drop policy if exists "console atualizacoes admin inserir"
  on public.console_atualizacoes;
create policy "console atualizacoes admin inserir"
on public.console_atualizacoes
for insert
to authenticated
with check (
  exists (
    select 1
    from public.console_membros m
    where m.user_id = (select auth.uid())
      and m.ativo = true
      and m.papel = 'admin'
  )
  and criado_por = (select auth.uid())
);

drop policy if exists "console atualizacoes admin atualizar"
  on public.console_atualizacoes;
create policy "console atualizacoes admin atualizar"
on public.console_atualizacoes
for update
to authenticated
using (
  exists (
    select 1
    from public.console_membros m
    where m.user_id = (select auth.uid())
      and m.ativo = true
      and m.papel = 'admin'
  )
)
with check (
  exists (
    select 1
    from public.console_membros m
    where m.user_id = (select auth.uid())
      and m.ativo = true
      and m.papel = 'admin'
  )
);

drop policy if exists "console atualizacoes admin excluir"
  on public.console_atualizacoes;
create policy "console atualizacoes admin excluir"
on public.console_atualizacoes
for delete
to authenticated
using (
  exists (
    select 1
    from public.console_membros m
    where m.user_id = (select auth.uid())
      and m.ativo = true
      and m.papel = 'admin'
  )
);

grant select on public.console_atualizacoes to anon, authenticated;
grant insert, update, delete on public.console_atualizacoes to authenticated;

comment on table public.console_atualizacoes is
  'Patch notes do Console de Atendimento. A leitura pública é restrita a registros publicados e não arquivados.';

-- Histórico inicial baseado em alterações registradas no GitHub em 10/11/2026.
-- Os itens são inseridos apenas se ainda não existirem; executar novamente não duplica o seed.
insert into public.console_atualizacoes
  (versao, titulo, descricao, categoria, publicado, arquivado, publicado_em)
select
  'Histórico',
  seed.titulo,
  seed.descricao,
  seed.categoria,
  true,
  false,
  '2026-11-10 15:00:00+00'::timestamptz
from (values
  (
    'Imagens de referência nas respostas',
    'As respostas podem incluir imagens ilustrativas para facilitar a compreensão das orientações.',
    'recurso'
  ),
  (
    'Visualização ampliada de imagens',
    'Imagens de referência podem ser abertas em uma visualização ampliada dentro do console.',
    'melhoria'
  ),
  (
    'Ajustes na apresentação dos cards',
    'Correções de quebras de texto e sobreposição no cabeçalho dos cards.',
    'correcao'
  )
) as seed(titulo, descricao, categoria)
where not exists (
  select 1
  from public.console_atualizacoes existing
  where existing.versao = 'Histórico'
    and existing.titulo = seed.titulo
);
