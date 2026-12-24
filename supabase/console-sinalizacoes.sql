-- Console de Atendimento — sinalizações de conteúdo
-- Colaboradores ativos podem enviar e consultar somente as próprias sinalizações.
-- Administradores ativos podem consultar e atualizar toda a fila.

create table if not exists public.console_sinalizacoes (
  id uuid primary key default gen_random_uuid(),
  tipo_item text not null
    check (tipo_item in ('resposta','script')),
  item_id uuid not null,
  item_titulo text not null,
  categoria text not null
    check (categoria in ('desatualizado','incorreto','nao_funciona','sugestao')),
  descricao text not null default '',
  status text not null default 'aberta'
    check (status in ('aberta','em_analise','resolvida','descartada')),
  criado_por uuid not null default auth.uid()
    references auth.users(id) on delete restrict,
  criado_nome text not null,
  resposta_admin text not null default '',
  revisado_por uuid references auth.users(id) on delete set null,
  revisado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint console_sinalizacoes_item_titulo_check
    check (char_length(btrim(item_titulo)) between 1 and 150),
  constraint console_sinalizacoes_criado_nome_check
    check (char_length(btrim(criado_nome)) between 1 and 60),
  constraint console_sinalizacoes_descricao_check
    check (char_length(descricao) <= 500),
  constraint console_sinalizacoes_resposta_admin_check
    check (char_length(resposta_admin) <= 500),
  constraint console_sinalizacoes_revisao_check
    check (
      (status in ('aberta','em_analise') and revisado_em is null and revisado_por is null)
      or
      (status in ('resolvida','descartada') and revisado_em is not null and revisado_por is not null)
    )
);

create index if not exists console_sinalizacoes_status_criado_idx
  on public.console_sinalizacoes (status, criado_em desc);

create index if not exists console_sinalizacoes_autor_criado_idx
  on public.console_sinalizacoes (criado_por, criado_em desc);

create unique index if not exists console_sinalizacoes_sem_duplicata_aberta_idx
  on public.console_sinalizacoes (criado_por, tipo_item, item_id)
  where status in ('aberta','em_analise');

alter table public.console_sinalizacoes enable row level security;

revoke all privileges on table public.console_sinalizacoes from anon, authenticated;
grant select on table public.console_sinalizacoes to authenticated;
grant insert (tipo_item,item_id,item_titulo,categoria,descricao,criado_nome)
  on table public.console_sinalizacoes to authenticated;
grant update (status,resposta_admin,revisado_por,revisado_em,atualizado_em)
  on table public.console_sinalizacoes to authenticated;

drop policy if exists "sinalizacoes membros leem proprias ou admin todas"
  on public.console_sinalizacoes;
create policy "sinalizacoes membros leem proprias ou admin todas"
on public.console_sinalizacoes
for select
to authenticated
using (
  criado_por = (select auth.uid())
  or (select console_private.is_admin())
);

drop policy if exists "sinalizacoes membros ativos criam"
  on public.console_sinalizacoes;
create policy "sinalizacoes membros ativos criam"
on public.console_sinalizacoes
for insert
to authenticated
with check (
  (select console_private.is_member())
  and criado_por = (select auth.uid())
  and status = 'aberta'
  and resposta_admin = ''
  and revisado_por is null
  and revisado_em is null
  and (
    (
      tipo_item = 'resposta'
      and exists (
        select 1
        from public.console_respostas r
        where r.id = item_id
      )
    )
    or
    (
      tipo_item = 'script'
      and exists (
        select 1
        from public.console_scripts s
        where s.id = item_id
          and s.publicado = true
          and s.arquivado = false
      )
    )
  )
);

drop policy if exists "sinalizacoes admins atualizam"
  on public.console_sinalizacoes;
create policy "sinalizacoes admins atualizam"
on public.console_sinalizacoes
for update
to authenticated
using ((select console_private.is_admin()))
with check ((select console_private.is_admin()));

comment on table public.console_sinalizacoes is
  'Fila interna de sinalizações sobre respostas e scripts. Membros leem apenas seus próprios relatos; administradores revisam a fila.';
comment on column public.console_sinalizacoes.item_titulo is
  'Título registrado no momento da sinalização para manter contexto caso o item seja renomeado.';
