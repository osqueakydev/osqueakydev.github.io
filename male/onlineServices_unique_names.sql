-- =====================================================================
--  onlineServices_unique_names.sql  -  unique display names
-- ---------------------------------------------------------------------
--  Run AFTER onlineServices.sql, in Supabase > SQL Editor > New query >
--  Run. Safe to re-run.
--
--  Usernames are ALREADY unique: onlineServices.sql has the
--  profiles_username_lower index, and auth.signUp() calls
--  username_available() and throws 'username_taken'. This file adds the
--  same protection for the DISPLAY NAME, so the pair are both unique:
--    * display_name_available(name)  - lets the sign-up / profile form
--                                      show "that name is taken" BEFORE saving
--    * a UNIQUE INDEX on display_name - the hard guarantee that wins races
--
--  Uniqueness rule (mirrors username, plus trimming): two display names
--  clash when they match after trimming spaces and ignoring case, so
--  "Alex", "alex" and " alex " are treated as the same name. Any
--  characters are still allowed, up to 48 (the column rule is unchanged).
--
--  IMPORTANT - existing duplicates: a UNIQUE index cannot be created while
--  duplicate display names already exist. Section 2 lists them; Section 3
--  stops with a readable message if any remain. Rename the clashes, then
--  re-run this file.
--
--  THIS IS ONLY THE DATABASE HALF. The friendly "choose a different name"
--  error still needs the client to call display_name_available() in
--  signUp / profiles.update (male/onlineServices.js). Without that change
--  the index still blocks duplicates, but a clash surfaces as an opaque
--  database error instead of a clean message.
-- =====================================================================


-- 1. The availability check. security definer + empty search_path mirror
--    username_available; it is callable before sign-in (PUBLIC execute, the
--    Postgres default) so the sign-up form can use it.
create or replace function public.display_name_available(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
    select p_name is not null
       and char_length(btrim(p_name)) between 1 and 48
       and not exists (
           select 1 from public.profiles
           where lower(btrim(display_name)) = lower(btrim(p_name))
       );
$$;


-- 2. Existing duplicate display names (run this on its own to see the
--    clashing accounts). Must be empty before Section 3 can succeed.
select lower(btrim(display_name)) as name,
       count(*)                   as accounts,
       array_agg(username)        as usernames
from public.profiles
where display_name is not null
group by lower(btrim(display_name))
having count(*) > 1
order by count(*) desc;


-- 3. Guard, then the unique index. The guard turns a raw index-violation
--    into a readable instruction if duplicates still exist.
do $$
begin
    if exists (
        select 1 from public.profiles
        where display_name is not null
        group by lower(btrim(display_name))
        having count(*) > 1
    ) then
        raise exception
            'Duplicate display names exist - rename the clashes (see the query above), then re-run this file.'
            using errcode = 'P0001';
    end if;
end $$;

create unique index if not exists profiles_display_name_lower
    on public.profiles (lower(btrim(display_name)));
