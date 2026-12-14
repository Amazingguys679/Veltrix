-- Veltrix website: ban status check
-- Run this once in Supabase > SQL Editor > New query > Run.
--
-- Lets the website ask "is this account still banned, and until when?" for a
-- visitor who was banned (banned users are logged out, so the site can't ask
-- as them). It only returns the ban end time, or nothing when the account is
-- not banned. It never returns emails, names or any other account data.

create or replace function public.veltrix_ban_status(uid uuid default null, mail text default null)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select u.banned_until
  from auth.users u
  where u.banned_until > now()
    and ((uid is not null and u.id = uid)
      or (mail is not null and lower(u.email) = lower(mail)))
  limit 1;
$$;

revoke all on function public.veltrix_ban_status(uuid, text) from public;
grant execute on function public.veltrix_ban_status(uuid, text) to anon, authenticated;
