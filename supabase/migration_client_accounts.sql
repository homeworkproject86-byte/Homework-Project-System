begin;
alter table public.profiles add column if not exists username text;
create unique index if not exists profiles_username_unique on public.profiles (username) where username is not null;
alter table public.profiles drop constraint if exists profiles_username_format;
alter table public.profiles add constraint profiles_username_format check (username is null or username ~ '^[a-z0-9][a-z0-9_.-]{2,39}$');
-- Only trusted server-side app_metadata supplies the username; public user_metadata cannot assign one.
create or replace function public.new_profile() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.profiles(id,name,email,username,role)
  values(new.id,coalesce(new.raw_user_meta_data->>'name',new.email),new.email,new.raw_app_meta_data->>'hwp_username','client');
  return new;
end $$;
commit;
