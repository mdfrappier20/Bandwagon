-- The admin and HQ policies applied to every role, so logged-out visitors hit a permission error
-- calling private.is_club_member and the whole sponsors query failed. Limit them to signed-in users.
drop policy "club admins manage sponsors" on public.club_sponsors;
drop policy "HQ reads sponsors" on public.club_sponsors;
drop policy "public reads sponsors of active clubs" on public.club_sponsors;

create policy "club admins manage sponsors" on public.club_sponsors for all to authenticated
  using (private.is_club_member(club_id, array['owner'::club_role, 'admin'::club_role]))
  with check (private.is_club_member(club_id, array['owner'::club_role, 'admin'::club_role]));
create policy "HQ reads sponsors" on public.club_sponsors for select to authenticated
  using (private.is_platform_admin());
create policy "public reads sponsors of active clubs" on public.club_sponsors for select to anon, authenticated
  using (exists (select 1 from public.clubs c where c.id = club_id and c.status = 'active'));

revoke insert, update, delete, truncate, references, trigger on public.club_sponsors from anon;
