-- Kho ảnh riêng tư: đường dẫn {family_id}/{photo_id}/{variant}
insert into storage.buckets (id, name, public) values ('family', 'family', false) on conflict (id) do update set public = false;

create or replace function private.can_read_object(n text) returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when split_part(n,'/',1) = private.owner_family()::text then true
    when split_part(n,'/',1) is distinct from private.my_family()::text then false
    when split_part(n,'/',2) = 'inbox' then false
    -- Ảnh gốc còn GPS và metadata: thành viên chỉ xem không tải được bản gốc.
    when split_part(n,'/',3) = 'original' then private.can_read_photo(split_part(n,'/',2))
      and (private.edit_family() is not null or exists (select 1 from public.photos where id = split_part(n,'/',2) and kind = 'video'))
    else private.can_read_photo(split_part(n,'/',2)) end
$$;
revoke execute on function private.can_read_object(text) from public, anon;
grant execute on function private.can_read_object(text) to authenticated, service_role;

create policy vtp_read on storage.objects for select to authenticated using (bucket_id = 'family' and (private.can_read_object(name) or owner_id = (select auth.uid())::text));
create policy vtp_add on storage.objects for insert to authenticated with check (bucket_id = 'family' and split_part(name,'/',1) = (select private.edit_family())::text
  and split_part(name,'/',3) in ('thumb','preview','fhd','uhd','original') and split_part(name,'/',4) = '');
create policy vtp_change on storage.objects for update to authenticated using (bucket_id = 'family' and split_part(name,'/',1) = (select private.edit_family())::text and (owner_id = (select auth.uid())::text or (select private.owner_family()) is not null));
create policy vtp_remove on storage.objects for delete to authenticated using (bucket_id = 'family' and split_part(name,'/',1) = (select private.owner_family())::text);
