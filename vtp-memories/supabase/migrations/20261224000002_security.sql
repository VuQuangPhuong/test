-- VTP Memories – phân quyền (Row Level Security)
create or replace function private.role_in(fam uuid) returns text language sql stable security definer set search_path = '' as
$$ select role from public.members where user_id = (select auth.uid()) and family_id = fam $$;
create or replace function private.my_family() returns uuid language sql stable security definer set search_path = '' as
$$ select family_id from public.members where user_id = (select auth.uid()) $$;
create or replace function private.owner_family() returns uuid language sql stable security definer set search_path = '' as
$$ select family_id from public.members where user_id = (select auth.uid()) and role = 'owner' $$;
create or replace function private.edit_family() returns uuid language sql stable security definer set search_path = '' as
$$ select family_id from public.members where user_id = (select auth.uid()) and role in ('owner','editor') $$;

create or replace function private.can_read_album(aid text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.albums a join public.members m on m.family_id = a.family_id and m.user_id = (select auth.uid())
    where a.id = aid and (m.role = 'owner' or a.created_by = m.user_id
      or (m.role = 'editor' and a.privacy <> 'private')
      or (m.role = 'family' and a.privacy <> 'private' and a.status = 'published' and not a.hidden and a.deleted_at is null)))
$$;
create or replace function private.can_read_photo(pid text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.photos p join public.members m on m.family_id = p.family_id and m.user_id = (select auth.uid())
    where p.id = pid and (m.role = 'owner' or p.created_by = m.user_id
      or ((m.role = 'editor' or p.deleted_at is null) and exists (select 1 from public.album_photos ap where ap.photo_id = pid and ap.deleted_at is null and private.can_read_album(ap.album_id)))))
$$;

-- Máy chủ cấp seq/rev, giữ nguyên chủ sở hữu dòng dữ liệu.
create or replace function private.touch() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.seq := nextval('public.vtp_seq');
  if tg_op = 'INSERT' then
    new.family_id := coalesce(new.family_id, private.my_family());
    new.created_by := coalesce((select auth.uid()), new.created_by);
    new.rev := 1;
  else
    new.family_id := old.family_id; new.created_by := old.created_by; new.created_at := old.created_at; new.rev := old.rev + 1;
  end if;
  return new;
end $$;
create or replace function private.tick() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.sync_ticks (family_id, seq) select private.my_family(), currval('public.vtp_seq') where private.my_family() is not null
  on conflict (family_id) do update set seq = excluded.seq, at = now();
  return null;
end $$;
-- Thành viên cập nhật không được tự nới quyền riêng tư của album người khác.
create or replace function private.guard_album() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.privacy <> old.privacy and (select auth.uid()) is not null and private.role_in(old.family_id) <> 'owner' then
    raise exception 'Chỉ chủ sở hữu được đổi quyền riêng tư của album' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guard_album before update on public.albums for each row execute function private.guard_album();

do $$
declare t text;
begin
  foreach t in array array['people','children','events','photos','photo_meta','albums','album_photos','milestones','letters','drafts','board_items','books','user_templates'] loop
    execute format('alter table public.%I alter column family_id drop not null', t);
    execute format('alter table public.%I add constraint %I check (family_id is not null)', t, t || '_family');
    execute format('alter table public.%I add constraint %I foreign key (family_id) references public.families on delete cascade', t, t || '_family_fk');
    execute format('create index on public.%I (family_id, seq)', t);
    execute format('create trigger touch before insert or update on public.%I for each row execute function private.touch()', t);
    execute format('create trigger tick after insert or update or delete on public.%I for each statement execute function private.tick()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    -- Chỉ chủ sở hữu được xóa hẳn; mọi người khác chỉ đưa vào thùng rác.
    execute format('create policy del on public.%I for delete to authenticated using (family_id = (select private.owner_family()))', t);
  end loop;
end $$;
grant usage on sequence public.vtp_seq to authenticated, service_role;

create policy sel on public.people for select to authenticated using (family_id = (select private.my_family()));
create policy sel on public.children for select to authenticated using (family_id = (select private.my_family()));
create policy sel on public.events for select to authenticated using (family_id = (select private.owner_family()) or created_by = (select auth.uid())
  or exists (select 1 from public.photos p where p.event_id = events.id));
create policy sel on public.photos for select to authenticated using (family_id = (select private.owner_family()) or created_by = (select auth.uid()) or private.can_read_photo(id));
create policy sel on public.photo_meta for select to authenticated using (family_id = (select private.owner_family()) or created_by = (select auth.uid())
  or (family_id = (select private.edit_family()) and private.can_read_photo(id)));
create policy sel on public.albums for select to authenticated using (family_id = (select private.owner_family()) or created_by = (select auth.uid()) or private.can_read_album(id));
create policy sel on public.album_photos for select to authenticated using (family_id = (select private.owner_family()) or created_by = (select auth.uid()) or private.can_read_album(album_id));
create policy sel on public.milestones for select to authenticated using (family_id = (select private.edit_family()) or (family_id = (select private.my_family()) and (photo_id is null or private.can_read_photo(photo_id))));
-- Thư chưa tới ngày mở: máy chủ không trả về cho bất kỳ ai ngoài người viết và chủ sở hữu.
create policy sel on public.letters for select to authenticated using (family_id = (select private.owner_family()) or created_by = (select auth.uid())
  or (family_id = (select private.my_family()) and deleted_at is null and coalesce(open_at,'') <> '' and open_at <= to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')));
create policy sel on public.drafts for select to authenticated using (family_id = (select private.owner_family()) or created_by = (select auth.uid()));
create policy sel on public.board_items for select to authenticated using (family_id = (select private.edit_family()));
create policy sel on public.user_templates for select to authenticated using (family_id = (select private.edit_family()));
create policy sel on public.books for select to authenticated using (family_id = (select private.owner_family()) or created_by = (select auth.uid()) or private.can_read_album(album_id));

do $$
declare t text;
begin
  foreach t in array array['people','children','events','photos','photo_meta','albums','album_photos','milestones','letters','drafts','board_items','books','user_templates'] loop
    execute format('create policy ins on public.%I for insert to authenticated with check (family_id = (select private.edit_family()))', t);
  end loop;
  foreach t in array array['people','children','events','milestones','board_items','user_templates'] loop
    execute format('create policy upd on public.%I for update to authenticated using (family_id = (select private.edit_family())) with check (family_id = (select private.edit_family()))', t);
  end loop;
end $$;
create policy upd on public.photos for update to authenticated using (family_id = (select private.edit_family()) and (family_id = (select private.owner_family()) or created_by = (select auth.uid()) or private.can_read_photo(id)));
create policy upd on public.photo_meta for update to authenticated using (family_id = (select private.owner_family()) or created_by = (select auth.uid()));
create policy upd on public.albums for update to authenticated using (family_id = (select private.edit_family()) and (family_id = (select private.owner_family()) or created_by = (select auth.uid()) or privacy <> 'private'));
create policy upd on public.album_photos for update to authenticated using (family_id = (select private.edit_family()) and (family_id = (select private.owner_family()) or created_by = (select auth.uid()) or private.can_read_album(album_id)));
-- Không cho gắn ảnh/album mình không được xem: nếu không, người cập nhật có thể tự mở quyền xem ảnh riêng tư.
create policy ins_guard on public.album_photos as restrictive for insert to authenticated with check (private.can_read_album(album_id) and private.can_read_photo(photo_id));
create policy upd_guard on public.album_photos as restrictive for update to authenticated using (true) with check (private.can_read_album(album_id) and private.can_read_photo(photo_id));
create policy upd on public.books for update to authenticated using (family_id = (select private.edit_family()) and (family_id = (select private.owner_family()) or created_by = (select auth.uid()) or private.can_read_album(album_id)));
create policy upd on public.letters for update to authenticated using (family_id = (select private.owner_family()) or created_by = (select auth.uid()));
create policy upd on public.drafts for update to authenticated using (family_id = (select private.owner_family()) or created_by = (select auth.uid()));

-- Bảng quản trị
do $$
declare t text;
begin
  foreach t in array array['families','members','invites','sync_ticks','share_links','share_secrets','pin_attempts','comments','reactions','contributions','tv_sessions','rate_hits'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
grant usage on all sequences in schema public to service_role;
grant select, update on public.families to authenticated;
grant select, update, delete on public.members to authenticated;
grant select, insert, delete on public.invites to authenticated;
grant select on public.sync_ticks to authenticated;
grant select, insert, update, delete on public.share_links to authenticated;
grant select, insert, delete on public.comments to authenticated;
grant select, insert, delete on public.reactions to authenticated;
grant select, update, delete on public.contributions to authenticated;

create policy fam_sel on public.families for select to authenticated using (id = (select private.my_family()));
create policy fam_upd on public.families for update to authenticated using (id = (select private.owner_family()));
create policy mem_sel on public.members for select to authenticated using (family_id = (select private.my_family()));
-- Chủ sở hữu quản lý người khác, không tự hạ quyền chính mình (tránh album mồ côi).
create policy mem_upd on public.members for update to authenticated using (family_id = (select private.owner_family()) and user_id <> (select auth.uid())) with check (family_id = (select private.owner_family()));
create policy mem_del on public.members for delete to authenticated using (family_id = (select private.owner_family()) and user_id <> (select auth.uid()));
create policy inv_all on public.invites for all to authenticated using (family_id = (select private.owner_family())) with check (family_id = (select private.owner_family()));
create policy tick_sel on public.sync_ticks for select to authenticated using (family_id = (select private.my_family()));
create policy link_all on public.share_links for all to authenticated using (family_id = (select private.owner_family())) with check (family_id = (select private.owner_family()));
create policy com_sel on public.comments for select to authenticated using (family_id = (select private.my_family()) and private.can_read_album(album_id));
create policy com_ins on public.comments for insert to authenticated with check (family_id = (select private.my_family()) and user_id = (select auth.uid()) and private.can_read_album(album_id));
create policy com_del on public.comments for delete to authenticated using (family_id = (select private.owner_family()) or user_id = (select auth.uid()));
create policy rea_sel on public.reactions for select to authenticated using (family_id = (select private.my_family()));
create policy rea_ins on public.reactions for insert to authenticated with check (family_id = (select private.my_family()) and visitor = (select auth.uid())::text and private.can_read_photo(photo_id));
create policy rea_del on public.reactions for delete to authenticated using (visitor = (select auth.uid())::text or family_id = (select private.owner_family()));
create policy con_all on public.contributions for all to authenticated using (family_id = (select private.owner_family())) with check (family_id = (select private.owner_family()));

/* ---------- Hàm cho ứng dụng ---------- */
-- Bản cài đặt dành cho MỘT gia đình: người đầu tiên tạo là chủ sở hữu, sau đó không ai tạo thêm được.
create or replace function public.create_family(family_name text, my_name text) returns uuid language plpgsql security definer set search_path = '' as $$
declare fid uuid; u uuid := auth.uid();
begin
  if u is null then raise exception 'Cần đăng nhập' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(8421);
  if exists (select 1 from public.families) then raise exception 'Gia đình đã được tạo. Hãy nhờ chủ sở hữu mời bạn.' using errcode = '42501'; end if;
  insert into public.families (name) values (coalesce(nullif(trim(family_name),''),'Chuyện nhà mình')) returning id into fid;
  insert into public.members (family_id, user_id, role, display_name, email) values (fid, u, 'owner', coalesce(my_name,''), coalesce(auth.jwt()->>'email',''));
  insert into public.sync_ticks (family_id) values (fid);
  return fid;
end $$;
create or replace function public.accept_invite(my_name text) returns text language plpgsql security definer set search_path = '' as $$
declare i public.invites; u uuid := auth.uid(); mail text;
begin
  -- Chỉ tin email đã xác nhận trong hệ thống đăng nhập.
  select lower(email) into mail from auth.users where id = u and email_confirmed_at is not null;
  if mail is null then return null; end if;
  select * into i from public.invites where email = mail limit 1;
  if i.id is null then return null; end if;
  insert into public.members (family_id, user_id, role, display_name, email) values (i.family_id, u, i.role, coalesce(my_name,''), mail) on conflict do nothing;
  delete from public.invites where id = i.id;
  return i.role;
end $$;
create or replace function public.storage_usage() returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum((o.metadata->>'size')::bigint), 0) from storage.objects o where o.bucket_id = 'family' and split_part(o.name, '/', 1) = private.edit_family()::text
$$;
create or replace function public.set_share_pin(link uuid, pin text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.share_links where id = link and family_id = private.owner_family()) then raise exception 'Không có quyền' using errcode = '42501'; end if;
  if pin is null or pin = '' then
    delete from public.share_secrets where link_id = link; update public.share_links set has_pin = false where id = link; return;
  end if;
  if pin !~ '^[0-9]{4,8}$' then raise exception 'Mã PIN gồm 4 đến 8 chữ số'; end if;
  insert into public.share_secrets values (link, extensions.crypt(pin, extensions.gen_salt('bf', 8))) on conflict (link_id) do update set pin_hash = excluded.pin_hash;
  update public.share_links set has_pin = true where id = link;
end $$;
-- Chỉ Edge Function gọi được. Sai 5 lần/15 phút mỗi nơi, 30 lần/giờ mỗi đường link thì khóa.
create or replace function public.check_share_pin(link uuid, pin text, who text) returns text language plpgsql security definer set search_path = '' as $$
declare h text; good boolean;
begin
  perform pg_advisory_xact_lock(hashtext(link::text));
  if (select count(*) from public.pin_attempts a where a.link_id = link and a.who = check_share_pin.who and not a.ok and a.at > now() - interval '15 minutes') >= 5
     or (select count(*) from public.pin_attempts a where a.link_id = link and not a.ok and a.at > now() - interval '1 hour') >= 30 then return 'locked'; end if;
  select pin_hash into h from public.share_secrets where link_id = link;
  good := h is not null and extensions.crypt(coalesce(pin,''), h) = h;
  insert into public.pin_attempts (link_id, who, ok) values (link, who, good);
  return case when good then 'ok' else 'wrong' end;
end $$;
create or replace function public.rate_ok(k text, max_hits int, seconds int) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from public.rate_hits where at < now() - interval '1 day';
  if (select count(*) from public.rate_hits where key = k and at > now() - make_interval(secs => seconds)) >= max_hits then return false; end if;
  insert into public.rate_hits (key) values (k);
  return true;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.create_family(text,text), public.accept_invite(text), public.storage_usage(), public.set_share_pin(uuid,text) to authenticated;
revoke execute on function public.check_share_pin(uuid,text,text), public.rate_ok(text,int,int) from authenticated;
grant execute on function public.check_share_pin(uuid,text,text), public.rate_ok(text,int,int) to service_role;
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.sync_ticks;
  end if;
end $$;
