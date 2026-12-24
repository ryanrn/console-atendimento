-- Token individual para os endereços estáveis de instalação e atualização do Tampermonkey.
-- O token não abre o bucket: a Edge Function ainda valida publicação e arquivamento
-- antes de entregar somente o arquivo vinculado àquele registro.
alter table public.console_scripts
  add column if not exists distribution_token uuid not null default gen_random_uuid();

create unique index if not exists console_scripts_distribution_token_uidx
  on public.console_scripts (distribution_token);

comment on column public.console_scripts.distribution_token is
  'Token aleatório individual usado na URL de instalação/atualização do Tampermonkey; o endpoint só entrega scripts publicados e não arquivados.';
