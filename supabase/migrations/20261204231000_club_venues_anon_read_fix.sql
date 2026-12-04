-- Same fix as club_sponsors: admin and HQ policies applied to every role, so logged-out visitors
-- got a permission error on private.is_club_member and the whole venues query failed.
drop policy "club admins manage venues" on public.club_venues;
drop policy "HQ reads venues" on public.club_venues;
drop policy "public reads venues of active clubs" on public.club_venues;

create policy "club admins manage venues" on public.club_venues for all to authenticated
  using (private.is_club_member(club_id, array['owner'::club_role, 'admin'::club_role]))
  with check (private.is_club_member(club_id, array['owner'::club_role, 'admin'::club_role]));
create policy "HQ reads venues" on public.club_venues for select to authenticated
  using (private.is_platform_admin());
create policy "public reads venues of active clubs" on public.club_venues for select to anon, authenticated
  using (exists (select 1 from public.clubs c where c.id = club_venues.club_id and c.status = 'active'));

revoke insert, update, delete, truncate, references, trigger on public.club_venues from anon;
