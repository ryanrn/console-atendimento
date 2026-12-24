alter table public.console_scripts
  add column if not exists codigo_fonte text;

alter table public.console_scripts
  drop constraint if exists console_scripts_codigo_fonte_size_check;

alter table public.console_scripts
  add constraint console_scripts_codigo_fonte_size_check
  check (codigo_fonte is null or octet_length(codigo_fonte) between 1 and 262144);

comment on column public.console_scripts.codigo_fonte is
  'Conteúdo textual do userscript para scripts pré-carregados como anexo no banco. Não é executado pelo Console.';
