-- Club owners and admins manage their own promo codes. Fans never read this table; they use check_promo().
create policy "club HQ manage promo codes" on public.promo_codes for all to authenticated
  using (private.is_club_member(club_id, array['owner','admin']::public.club_role[]) or private.is_platform_admin())
  with check (private.is_club_member(club_id, array['owner','admin']::public.club_role[]) or private.is_platform_admin());
