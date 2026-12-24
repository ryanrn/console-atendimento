-- Hardening explícito de privilégios da tabela de Patch Notes.
-- RLS continua sendo a camada de autorização por linha.

revoke all privileges on table public.console_atualizacoes from anon, authenticated;

grant select on table public.console_atualizacoes to anon, authenticated;
grant insert, update, delete on table public.console_atualizacoes to authenticated;
