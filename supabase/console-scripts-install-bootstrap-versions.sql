-- Primeiro pacote servido pelo endpoint estável do Tampermonkey.
-- Incrementa o patch dos scripts atualmente publicados para que instalações
-- anteriores reconheçam a nova distribuição com @updateURL/@downloadURL.
update public.console_scripts
set versao = versao || '.1'
where publicado = true
  and arquivado = false
  and versao ~ '^\d+\.\d+$';
