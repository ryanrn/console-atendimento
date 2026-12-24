alter table public.console_scripts
  drop constraint if exists console_scripts_arquivo_check;

alter table public.console_scripts
  add constraint console_scripts_arquivo_check
  check (arquivo_nome ~* '[.]user[.]js$');
