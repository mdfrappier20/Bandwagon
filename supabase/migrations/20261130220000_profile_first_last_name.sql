alter table public.profiles add column first_name text, add column last_name text;

-- Backfill existing profiles by splitting the full name at the first space
update public.profiles
   set first_name = nullif(split_part(trim(full_name), ' ', 1), ''),
       last_name = nullif(trim(substr(trim(full_name), length(split_part(trim(full_name), ' ', 1)) + 1)), '')
 where full_name is not null and first_name is null;

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_first text := nullif(trim(new.raw_user_meta_data ->> 'first_name'), '');
  v_last text := nullif(trim(new.raw_user_meta_data ->> 'last_name'), '');
begin
  insert into public.profiles (id, email, first_name, last_name, full_name)
  values (
    new.id, new.email, v_first, v_last,
    coalesce(nullif(trim(concat_ws(' ', v_first, v_last)), ''), new.raw_user_meta_data ->> 'full_name')
  );
  update public.tickets set holder_id = new.id
   where holder_id is null and new.email is not null and lower(holder_email) = lower(new.email);
  return new;
end $$;
