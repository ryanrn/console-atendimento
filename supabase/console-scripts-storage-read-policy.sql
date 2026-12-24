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
