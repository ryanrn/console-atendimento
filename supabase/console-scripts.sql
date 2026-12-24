-- Console de Atendimento — biblioteca interna de userscripts Tampermonkey.
-- Os arquivos permanecem em bucket privado e NUNCA são executados pelo Console.
-- Membros ativos podem listar/baixar scripts publicados; administradores ativos gerenciam.

create table if not exists public.console_scripts (
  id uuid primary key default gen_random_uuid(),
  distribution_token uuid not null default gen_random_uuid(),
  titulo text not null,
  descricao text not null,
  versao text not null,
  sistemas text not null default '',
  navegadores text[] not null default array['Chrome','Edge']::text[],
  tags text[] not null default array[]::text[],
  observacoes text not null default '',
  arquivo_nome text not null,
  storage_path text not null unique,
  tamanho_bytes integer not null,
  publicado boolean not null default false,
  arquivado boolean not null default false,
  criado_por uuid not null default auth.uid() references auth.users(id) on delete restrict,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint console_scripts_titulo_check
    check (char_length(btrim(titulo)) between 1 and 100),
  constraint console_scripts_descricao_check
    check (char_length(btrim(descricao)) between 1 and 600),
  constraint console_scripts_versao_check
    check (char_length(btrim(versao)) between 1 and 32),
  constraint console_scripts_arquivo_check
    check (arquivo_nome ~* '[.]user[.]js$'),
  constraint console_scripts_path_check
    check (storage_path like 'scripts/%'),
  constraint console_scripts_tamanho_check
    check (tamanho_bytes between 1 and 262144),
  constraint console_scripts_publicacao_check
    check (not publicado or not arquivado),
  constraint console_scripts_navegadores_check
    check (cardinality(navegadores) between 1 and 2)
);

create unique index if not exists console_scripts_distribution_token_uidx
  on public.console_scripts (distribution_token);

create index if not exists console_scripts_publicados_idx
  on public.console_scripts (atualizado_em desc)
  where publicado = true and arquivado = false;

create index if not exists console_scripts_criados_idx
  on public.console_scripts (criado_em desc);

create or replace function public.console_scripts_tocar_atualizado_em()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em = pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists console_scripts_atualizado_em on public.console_scripts;
create trigger console_scripts_atualizado_em
before update on public.console_scripts
for each row execute function public.console_scripts_tocar_atualizado_em();

alter table public.console_scripts enable row level security;

revoke all privileges on table public.console_scripts from anon, authenticated;
grant select, insert, update, delete on table public.console_scripts to authenticated;

drop policy if exists "console scripts membros leem publicados" on public.console_scripts;
create policy "console scripts membros leem publicados"
on public.console_scripts
for select
to authenticated
using (
  publicado = true and arquivado = false
  and console_private.is_member()
);

drop policy if exists "console scripts admins leem todos" on public.console_scripts;
create policy "console scripts admins leem todos"
on public.console_scripts
for select
to authenticated
using (console_private.is_admin());

drop policy if exists "console scripts admins inserem" on public.console_scripts;
create policy "console scripts admins inserem"
on public.console_scripts
for insert
to authenticated
with check (
  console_private.is_admin()
  and criado_por = (select auth.uid())
);

drop policy if exists "console scripts admins atualizam" on public.console_scripts;
create policy "console scripts admins atualizam"
on public.console_scripts
for update
to authenticated
using (console_private.is_admin())
with check (console_private.is_admin());

drop policy if exists "console scripts admins excluem" on public.console_scripts;
create policy "console scripts admins excluem"
on public.console_scripts
for delete
to authenticated
using (console_private.is_admin());

-- Bucket privado: 256 KiB por arquivo e apenas formatos JavaScript/texto.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'console-scripts',
  'console-scripts',
  false,
  262144,
  array['text/javascript','application/javascript','application/x-javascript','text/plain']::text[]
)
on conflict (id) do update set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "console scripts storage membros baixam" on storage.objects;
drop policy if exists "console scripts storage membros baixam publicados" on storage.objects;
drop policy if exists "console scripts storage admins leem todos" on storage.objects;

create policy "console scripts storage membros baixam publicados"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'console-scripts'
  and console_private.is_member()
  and exists (
    select 1
    from public.console_scripts s
    where s.storage_path = storage.objects.name
      and s.publicado = true
      and s.arquivado = false
  )
);

create policy "console scripts storage admins leem todos"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'console-scripts'
  and console_private.is_admin()
);

drop policy if exists "console scripts storage admins enviam" on storage.objects;
create policy "console scripts storage admins enviam"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'console-scripts'
  and console_private.is_admin()
);

drop policy if exists "console scripts storage admins atualizam" on storage.objects;
create policy "console scripts storage admins atualizam"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'console-scripts'
  and console_private.is_admin()
)
with check (
  bucket_id = 'console-scripts'
  and console_private.is_admin()
);

drop policy if exists "console scripts storage admins excluem" on storage.objects;
create policy "console scripts storage admins excluem"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'console-scripts'
  and console_private.is_admin()
);

comment on table public.console_scripts is
  'Biblioteca de scripts Tampermonkey. O Console armazena e distribui arquivos como download; nunca executa userscripts.';
comment on column public.console_scripts.storage_path is
  'Caminho do arquivo no bucket privado console-scripts.';
comment on column public.console_scripts.distribution_token is
  'Token aleatório individual usado na URL de instalação/atualização do Tampermonkey; o endpoint só entrega scripts publicados e não arquivados.';
comment on column public.console_scripts.navegadores is
  'Navegadores testados e suportados pelo script, por exemplo Chrome e Edge.';
