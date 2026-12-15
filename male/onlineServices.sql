-- =====================================================================
--  onlineServices.sql  -  the Supabase database for male/onlineServices.js
-- ---------------------------------------------------------------------
--  Run this whole file once in the Supabase dashboard (SQL Editor > New
--  query > paste > Run). It is safe to run again after editing: tables are
--  only created when missing, and functions, policies and triggers are
--  replaced.
--
--  The tree it builds (every table is keyed by the account id, a uuid):
--
--    auth.users            Supabase Auth (email, password, sessions)
--     |
--     +- profiles          the public account: username, display name, avatar (a preset), bio, role
--     |   +- user_settings     account-wide settings (private)
--     |   +- user_presence     online status: chosen status, who sees it, last seen, and where the account
--     |                        plays from: installation_location 'local' | 'global' (private; get_presence)
--     |   +- friendships       friends, friend requests and blocks (one row per pair)
--     |   +- user_permissions  permissions an admin added or took away (private)
--     |   +- user_games        one row per game the account has played (private)
--     |       +- saves         save slots in that game (the bytes live in Storage)
--     |       +- game_stats    one number per stat name (public: leaderboards)
--     |
--    games                 every game that uses the account system
--    permissions           every permission name
--    role_permissions      the permissions each role starts with
--    admin_log             what admins changed and when
--
--  Storage bucket 'saves' (private):  {user_id}/{game_id}/{slot}.bin
--
--  ---- Roles and permissions --------------------------------------------
--  Every account has ONE role: 'user', 'moderator' or 'admin'.
--  What an account may do = its role's permissions (role_permissions),
--  plus any an admin granted it, minus any an admin took away
--  (user_permissions.allowed true / false). Those changes are permanent until
--  an admin resets them. Admins can always do everything.
--  Check one with public.has_permission('saves.write').
--
--  ---- After running this file -----------------------------------------
--  1. Make yourself the first admin (the SQL Editor may change roles; the
--     game can't):
--       update public.profiles set role = 'admin' where username = 'your_name';
--  2. Add each game that uses the account system (see "Your games" at the end).
--  3. Authentication > URL Configuration: set the Site URL to where the
--     game is hosted, so the links in confirmation / password emails go there.
-- =====================================================================


-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

create table if not exists public.games (
    id          text primary key check (id ~ '^[a-z0-9_]{2,64}$'),
    name        text not null check (char_length(name) between 1 and 80),
    description text check (char_length(description) <= 1000),
    created_at  timestamptz not null default now()
);

create table if not exists public.profiles (
    id           uuid primary key references auth.users (id) on delete cascade,
    username     text not null check (username ~ '^[A-Za-z0-9_]{3,24}$'),
    display_name text check (char_length(display_name) <= 48),
    avatar       text check (avatar ~ '^[a-z0-9_]{1,32}$'),   -- a preset of male/avatars.js, by name (no uploads)
    bio          text check (char_length(bio) <= 500),
    role         text not null default 'user' check (role in ('user', 'moderator', 'admin')),
    created_at   timestamptz not null default now(),
    updated_at   timestamptz not null default now()
);
-- Usernames are unique without regard to case ('Theaya' and 'theaya' are the same name).
create unique index if not exists profiles_username_lower on public.profiles (lower(username));
-- Projects set up with an older copy of this file had avatar_url (never used) instead of avatar.
alter table public.profiles add column if not exists avatar text check (avatar ~ '^[a-z0-9_]{1,32}$');
drop function if exists public.get_leaderboard(text, text, integer, integer, boolean);   -- it returned avatar_url
alter table public.profiles drop column if exists avatar_url;

create table if not exists public.user_settings (
    user_id    uuid primary key references public.profiles (id) on delete cascade,
    data       jsonb not null default '{}' check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 65536),
    updated_at timestamptz not null default now()
);

create table if not exists public.permissions (
    id          text primary key check (id ~ '^[a-z0-9_.]{2,64}$'),
    description text
);

create table if not exists public.role_permissions (
    role       text not null check (role in ('user', 'moderator', 'admin')),
    permission text not null references public.permissions (id) on delete cascade,
    primary key (role, permission)
);

create table if not exists public.user_permissions (
    user_id    uuid not null references public.profiles (id) on delete cascade,
    permission text not null references public.permissions (id) on delete cascade,
    allowed    boolean not null,              -- true = granted, false = taken away
    reason     text check (char_length(reason) <= 500),
    granted_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    primary key (user_id, permission)
);

create table if not exists public.admin_log (
    id         bigint generated always as identity primary key,
    actor      uuid references public.profiles (id) on delete set null,
    target     uuid references public.profiles (id) on delete set null,
    action     text not null,
    detail     jsonb not null default '{}',
    created_at timestamptz not null default now()
);

create table if not exists public.user_games (
    user_id      uuid not null references public.profiles (id) on delete cascade,
    game_id      text not null references public.games (id) on delete cascade,
    first_played timestamptz not null default now(),
    last_played  timestamptz not null default now(),
    play_seconds bigint not null default 0 check (play_seconds >= 0),
    settings     jsonb not null default '{}' check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 65536),
    primary key (user_id, game_id)
);

create table if not exists public.saves (
    user_id      uuid not null,
    game_id      text not null,
    slot         text not null check (slot ~ '^[A-Za-z0-9_-]{1,32}$'),
    name         text check (char_length(name) <= 64),
    game_version text check (char_length(game_version) <= 32),
    format       text not null default 'bytes' check (format in ('bytes', 'json')),
    size         integer not null default 0 check (size >= 0),
    meta         jsonb not null default '{}' check (jsonb_typeof(meta) = 'object' and pg_column_size(meta) <= 8192),
    created_at   timestamptz not null default now(),
    updated_at   timestamptz not null default now(),
    primary key (user_id, game_id, slot),
    foreign key (user_id, game_id) references public.user_games (user_id, game_id) on delete cascade
);

create table if not exists public.game_stats (
    user_id    uuid not null,
    game_id    text not null,
    key        text not null check (key ~ '^[a-z0-9_.]{1,64}$'),
    value      numeric not null,
    updated_at timestamptz not null default now(),
    primary key (user_id, game_id, key),
    foreign key (user_id, game_id) references public.user_games (user_id, game_id) on delete cascade
);
create index if not exists game_stats_board on public.game_stats (game_id, key, value);

-- Friends: one row per pair of accounts, whichever of them asked first.
--   pending   requester asked, addressee hasn't answered
--   accepted  they are friends
--   blocked   requester blocked addressee (the blocked one can't see the row, and can't ask again)
-- Only the friend_* functions below change it.
create table if not exists public.friendships (
    requester  uuid not null references public.profiles (id) on delete cascade,
    addressee  uuid not null references public.profiles (id) on delete cascade,
    status     text not null default 'pending' check (status in ('pending', 'accepted', 'blocked')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (requester, addressee),
    check (requester <> addressee)
);
-- one row per pair, whichever way round
create unique index if not exists friendships_pair on public.friendships (least(requester, addressee), greatest(requester, addressee));
create index if not exists friendships_addressee on public.friendships (addressee);

-- Online status: private (only its owner reads the row); others see it through get_presence(),
-- which applies visible_to and blocks. Pages keep online_until in the future while they're open
-- (presence_heartbeat); after that runs out the account shows as offline.
create table if not exists public.user_presence (
    user_id      uuid primary key references public.profiles (id) on delete cascade,
    status       text not null default 'online' check (status in ('online', 'away', 'busy', 'invisible')),
    visible_to   text not null default 'everyone' check (visible_to in ('everyone', 'friends', 'nobody')),
    last_seen    timestamptz,
    online_until timestamptz,
    game_id      text references public.games (id) on delete set null,
    -- where the account plays from, sent with every heartbeat: 'local' = a copy running from a computer's disk,
    -- 'global' = the website (GitHub Pages). See World.installation in male/Global.js.
    installation_location text check (installation_location in ('local', 'global')),
    updated_at   timestamptz not null default now()
);
-- projects set up before installation_location existed
alter table public.user_presence add column if not exists installation_location text
    check (installation_location in ('local', 'global'));
-- accounts made before this table existed
insert into public.user_presence (user_id) select id from public.profiles on conflict (user_id) do nothing;


-- ---------------------------------------------------------------------
-- Permission names and what each role starts with
-- ---------------------------------------------------------------------

insert into public.permissions (id, description) values
    ('profile.edit',             'Change your own username, display name, avatar and bio'),
    ('saves.write',              'Upload save files'),
    ('stats.write',              'Record game statistics'),
    ('leaderboard.listed',       'Show up on leaderboards (take it away from cheaters)'),
    ('friends.use',              'Send and accept friend requests (future)'),
    ('messages.send',            'Send private messages (future)'),
    ('chat.send',                'Talk in real-time chat (future)'),
    ('moderation.view_users',    'See other accounts'' permission changes'),
    ('moderation.edit_profiles', 'Change other accounts'' username, display name, avatar and bio'),
    ('moderation.reset_stats',   'Delete other accounts'' statistics'),
    ('games.manage',             'Add and edit games (admins only)'),
    ('users.manage',             'Change roles and permissions (admins only)'),
    ('beta.access',              'Play the beta version of the games (the website''s /beta/): every admin has it, testers get it from an admin')
on conflict (id) do update set description = excluded.description;
-- beta.access: every admin account has it by its role (the admin row further down), with nothing to grant.
-- A tester gets it from an admin, one account at a time:
--   insert into public.user_permissions (user_id, permission, allowed)
--   select id, 'beta.access', true from public.profiles where username = 'their_name'
--   on conflict (user_id, permission) do update set allowed = true;
-- (or from code signed in as an admin: online.admin.grant(user, 'beta.access'))

insert into public.role_permissions (role, permission)
select r.role, p.permission
from (values ('user'), ('moderator')) as r (role)
cross join (values ('profile.edit'), ('saves.write'), ('stats.write'), ('leaderboard.listed'),
                   ('friends.use'), ('messages.send'), ('chat.send')) as p (permission)
on conflict do nothing;

insert into public.role_permissions (role, permission) values
    ('moderator', 'moderation.view_users'),
    ('moderator', 'moderation.edit_profiles'),
    ('moderator', 'moderation.reset_stats')
on conflict do nothing;
-- The admin role. Admins need no rows here to have a permission: has_permission() is always true for them. The
-- rows below write out what every admin account has by its role, so it shows in this table too and stays if
-- that rule ever changes: the beta.
insert into public.role_permissions (role, permission) values
    ('admin', 'beta.access')
on conflict do nothing;


-- ---------------------------------------------------------------------
-- Permission checks
-- ---------------------------------------------------------------------

create or replace function public.is_admin(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.profiles where id = p_user and role = 'admin');
$$;

-- The rule from the top of this file: admin -> always; else the admin's change
-- for this account if there is one; else the role's default.
create or replace function public.has_permission(p_permission text, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
    select coalesce((
        select case
            when pr.role = 'admin' then true
            else coalesce(
                (select up.allowed from public.user_permissions up
                  where up.user_id = pr.id and up.permission = p_permission),
                exists (select 1 from public.role_permissions rp
                         where rp.role = pr.role and rp.permission = p_permission))
        end
        from public.profiles pr where pr.id = p_user
    ), false);
$$;

-- Every permission the signed-in account has.
create or replace function public.my_permissions()
returns setof text language sql stable security definer set search_path = '' as $$
    select p.id from public.permissions p where public.has_permission(p.id, auth.uid()) order by p.id;
$$;


-- ---------------------------------------------------------------------
-- Accounts
-- ---------------------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
    new.updated_at = now();
    return new;
end $$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
    for each row execute function public.touch_updated_at();

-- A new Auth account gets its profile right away. The username comes from the
-- sign-up form (options.data.username); if it's missing, invalid or taken
-- the account gets player_<10 hex digits> and can rename itself later.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
    wanted text := new.raw_user_meta_data ->> 'username';
    chosen text;
begin
    if wanted is null or wanted !~ '^[A-Za-z0-9_]{3,24}$'
       or exists (select 1 from public.profiles where lower(username) = lower(wanted)) then
        chosen := 'player_' || substr(replace(new.id::text, '-', ''), 1, 10);
    else
        chosen := wanted;
    end if;
    insert into public.profiles (id, username, display_name)
    values (new.id, chosen,
            coalesce(nullif(left(new.raw_user_meta_data ->> 'display_name', 48), ''), chosen));
    insert into public.user_settings (user_id) values (new.id);
    insert into public.user_presence (user_id) values (new.id) on conflict (user_id) do nothing;
    return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
    for each row execute function public.handle_new_user();

-- Callable before signing in, so the sign-up form can say "taken".
create or replace function public.username_available(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
    select p_name ~ '^[A-Za-z0-9_]{3,24}$'
       and not exists (select 1 from public.profiles where lower(username) = lower(p_name));
$$;

-- Merges p_patch into the account's settings (p_game null) or one game's
-- settings. A key set to null is removed. Returns the new settings.
create or replace function public.merge_settings(p_patch jsonb, p_game text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    uid    uuid := auth.uid();
    result jsonb;
begin
    if uid is null then raise exception 'Not signed in' using errcode = '42501'; end if;
    if jsonb_typeof(p_patch) <> 'object' then raise exception 'Settings must be an object' using errcode = '22023'; end if;
    if p_game is null then
        insert into public.user_settings as s (user_id, data) values (uid, jsonb_strip_nulls(p_patch))
        on conflict (user_id) do update set data = jsonb_strip_nulls(s.data || excluded.data), updated_at = now()
        returning data into result;
    else
        insert into public.user_games as g (user_id, game_id, settings) values (uid, p_game, jsonb_strip_nulls(p_patch))
        on conflict (user_id, game_id) do update set settings = jsonb_strip_nulls(g.settings || p_patch)
        returning settings into result;
    end if;
    return result;
end $$;

-- Deletes the signed-in account and everything under it. The client removes
-- its Storage files first (Supabase doesn't let SQL delete Storage files).
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
    if uid is null then raise exception 'Not signed in' using errcode = '42501'; end if;
    if public.is_admin(uid) and (select count(*) from public.profiles where role = 'admin') <= 1 then
        raise exception 'The last admin can''t delete their account' using errcode = 'P0001';
    end if;
    delete from auth.users where id = uid;
end $$;


-- ---------------------------------------------------------------------
-- Admin tools (every change is written to admin_log)
-- ---------------------------------------------------------------------

create or replace function public.admin_set_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare old_role text;
begin
    if not public.is_admin() then raise exception 'Only an admin can change roles' using errcode = '42501'; end if;
    if p_role not in ('user', 'moderator', 'admin') then raise exception 'Unknown role %', p_role using errcode = '22023'; end if;
    select role into old_role from public.profiles where id = p_user;
    if old_role is null then raise exception 'No such account' using errcode = 'P0002'; end if;
    if old_role = 'admin' and p_role <> 'admin'
       and (select count(*) from public.profiles where role = 'admin') <= 1 then
        raise exception 'Can''t remove the last admin' using errcode = 'P0001';
    end if;
    update public.profiles set role = p_role where id = p_user;
    insert into public.admin_log (actor, target, action, detail)
    values (auth.uid(), p_user, 'set_role', jsonb_build_object('from', old_role, 'to', p_role));
end $$;

-- p_allowed: true grants the permission, false takes it away, null removes the
-- change (back to the role's default).
create or replace function public.admin_set_permission(p_user uuid, p_permission text, p_allowed boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if not public.is_admin() then raise exception 'Only an admin can change permissions' using errcode = '42501'; end if;
    if not exists (select 1 from public.profiles where id = p_user) then raise exception 'No such account' using errcode = 'P0002'; end if;
    if not exists (select 1 from public.permissions where id = p_permission) then
        raise exception 'Unknown permission %', p_permission using errcode = '22023';
    end if;
    if p_allowed is null then
        delete from public.user_permissions where user_id = p_user and permission = p_permission;
    else
        insert into public.user_permissions (user_id, permission, allowed, reason, granted_by)
        values (p_user, p_permission, p_allowed, p_reason, auth.uid())
        on conflict (user_id, permission) do update
            set allowed = excluded.allowed, reason = excluded.reason,
                granted_by = excluded.granted_by, created_at = now();
    end if;
    insert into public.admin_log (actor, target, action, detail)
    values (auth.uid(), p_user, 'set_permission',
            jsonb_build_object('permission', p_permission, 'allowed', p_allowed, 'reason', p_reason));
end $$;


-- ---------------------------------------------------------------------
-- Games, saves and statistics
-- ---------------------------------------------------------------------

-- A save or stat for a game the account hasn't played yet creates its user_games row.
create or replace function public.ensure_user_game()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    insert into public.user_games (user_id, game_id) values (new.user_id, new.game_id)
    on conflict (user_id, game_id) do update set last_played = now();
    new.updated_at = now();
    return new;
end $$;

drop trigger if exists saves_ensure_game on public.saves;
create trigger saves_ensure_game before insert or update on public.saves
    for each row execute function public.ensure_user_game();
drop trigger if exists game_stats_ensure_game on public.game_stats;
create trigger game_stats_ensure_game before insert or update on public.game_stats
    for each row execute function public.ensure_user_game();

-- Adds play time (0..86400 seconds per call) to the signed-in account's game.
create or replace function public.record_play(p_game text, p_seconds integer default 0)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
    insert into public.user_games as g (user_id, game_id, play_seconds)
    values (auth.uid(), p_game, greatest(0, least(coalesce(p_seconds, 0), 86400)))
    on conflict (user_id, game_id) do update
        set play_seconds = g.play_seconds + excluded.play_seconds, last_played = now();
end $$;

-- Changes one stat in a single step: p_mode 'set', 'add', 'max' (keep the
-- higher) or 'min' (keep the lower). Runs as the caller, so the RLS rules
-- below apply. Returns the stored value.
create or replace function public.stat_change(p_game text, p_key text, p_value numeric, p_mode text default 'set')
returns numeric language plpgsql security invoker set search_path = '' as $$
declare result numeric;
begin
    if p_mode not in ('set', 'add', 'max', 'min') then raise exception 'Unknown mode %', p_mode using errcode = '22023'; end if;
    insert into public.game_stats as s (user_id, game_id, key, value)
    values (auth.uid(), p_game, p_key, p_value)
    on conflict (user_id, game_id, key) do update set value = case p_mode
        when 'add' then s.value + excluded.value
        when 'max' then greatest(s.value, excluded.value)
        when 'min' then least(s.value, excluded.value)
        else excluded.value end
    returning value into result;
    return result;
end $$;

-- One page of a leaderboard. Accounts without 'leaderboard.listed' are left out.
create or replace function public.get_leaderboard(p_game text, p_key text, p_limit integer default 10,
                                                  p_offset integer default 0, p_ascending boolean default false)
returns table (rank bigint, user_id uuid, username text, display_name text, avatar text,
               value numeric, updated_at timestamptz)
language sql stable security invoker set search_path = '' as $$
    select * from (
        select rank() over (order by case when p_ascending then s.value else -s.value end) as rank,
               s.user_id, p.username, p.display_name, p.avatar, s.value, s.updated_at
        from public.game_stats s
        join public.profiles p on p.id = s.user_id
        where s.game_id = p_game and s.key = p_key and public.has_permission('leaderboard.listed', s.user_id)
    ) board
    order by board.rank, board.updated_at
    limit least(greatest(coalesce(p_limit, 10), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
$$;

-- An account's place on a leaderboard (null when it has no value or isn't listed).
create or replace function public.get_stat_rank(p_game text, p_key text, p_user uuid default auth.uid(),
                                                p_ascending boolean default false)
returns bigint language sql stable security invoker set search_path = '' as $$
    select 1 + (select count(*) from public.game_stats s
                where s.game_id = p_game and s.key = p_key
                  and public.has_permission('leaderboard.listed', s.user_id)
                  and (case when p_ascending then s.value < mine.value else s.value > mine.value end))
    from public.game_stats mine
    where mine.user_id = p_user and mine.game_id = p_game and mine.key = p_key
      and public.has_permission('leaderboard.listed', p_user);
$$;


-- ---------------------------------------------------------------------
-- Friends (friendships) and online status (user_presence)
-- ---------------------------------------------------------------------

create or replace function public.are_friends(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.friendships f
                   where f.status = 'accepted'
                     and ((f.requester = p_a and f.addressee = p_b) or (f.requester = p_b and f.addressee = p_a)));
$$;

-- true when either of them blocked the other
create or replace function public.is_blocked(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.friendships f
                   where f.status = 'blocked'
                     and ((f.requester = p_a and f.addressee = p_b) or (f.requester = p_b and f.addressee = p_a)));
$$;

-- Asks p_user to be friends. If p_user had already asked, this accepts instead.
-- Returns 'pending' (asked, waiting) or 'accepted' (friends now).
create or replace function public.friend_request(p_user uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
    uid   uuid := auth.uid();
    f_row public.friendships;
begin
    if uid is null then raise exception 'Not signed in' using errcode = '42501'; end if;
    if not public.has_permission('friends.use', uid) then raise exception 'This account may not add friends' using errcode = '42501'; end if;
    if p_user is null or p_user = uid then raise exception 'You can''t add yourself' using errcode = '22023'; end if;
    if not exists (select 1 from public.profiles where id = p_user) then raise exception 'No such account' using errcode = 'P0002'; end if;
    select * into f_row from public.friendships f
     where (f.requester = uid and f.addressee = p_user) or (f.requester = p_user and f.addressee = uid);
    if found then
        if f_row.status = 'blocked' and f_row.requester = uid then
            raise exception 'You blocked this player: unblock them first' using errcode = '22023';
        end if;
        if f_row.status = 'blocked' then raise exception 'You can''t add this player' using errcode = '42501'; end if;
        if f_row.status = 'accepted' then return 'accepted'; end if;
        if f_row.requester = uid then return 'pending'; end if;
        update public.friendships set status = 'accepted', updated_at = now()
         where requester = p_user and addressee = uid;
        return 'accepted';
    end if;
    if (select count(*) from public.friendships where requester = uid and status = 'pending') >= 100 then
        raise exception 'Too many friend requests are waiting for an answer' using errcode = 'P0001';
    end if;
    insert into public.friendships (requester, addressee) values (uid, p_user);
    return 'pending';
end $$;

create or replace function public.friend_accept(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
    if uid is null then raise exception 'Not signed in' using errcode = '42501'; end if;
    if not public.has_permission('friends.use', uid) then raise exception 'This account may not add friends' using errcode = '42501'; end if;
    update public.friendships set status = 'accepted', updated_at = now()
     where requester = p_user and addressee = uid and status = 'pending';
    if not found then raise exception 'No friend request from that player' using errcode = 'P0002'; end if;
end $$;

-- Ends whatever is between the caller and p_user: declines or cancels a request, removes a friend,
-- or lifts the caller's own block. (A block p_user placed on the caller stays.) Returns true when
-- something was removed.
create or replace function public.friend_remove(p_user uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
    if uid is null then raise exception 'Not signed in' using errcode = '42501'; end if;
    delete from public.friendships f
     where ((f.requester = uid and f.addressee = p_user) or (f.requester = p_user and f.addressee = uid))
       and not (f.status = 'blocked' and f.requester = p_user);
    return found;
end $$;

-- Blocks p_user: ends any friendship or request between them, and p_user can no longer ask or see
-- the caller's online status.
create or replace function public.friend_block(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
    if uid is null then raise exception 'Not signed in' using errcode = '42501'; end if;
    if p_user is null or p_user = uid then raise exception 'You can''t block yourself' using errcode = '22023'; end if;
    if not exists (select 1 from public.profiles where id = p_user) then raise exception 'No such account' using errcode = 'P0002'; end if;
    -- already blocked by the other one: the pair can hold one row, and they can't reach each other anyway
    if exists (select 1 from public.friendships where requester = p_user and addressee = uid and status = 'blocked') then return; end if;
    delete from public.friendships f
     where (f.requester = uid and f.addressee = p_user) or (f.requester = p_user and f.addressee = uid);
    insert into public.friendships (requester, addressee, status) values (uid, p_user, 'blocked');
end $$;

-- The caller's chosen status and who may see it (null keeps the current value).
create or replace function public.presence_set(p_status text default null, p_visible_to text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
    if uid is null then raise exception 'Not signed in' using errcode = '42501'; end if;
    insert into public.user_presence as p (user_id, status, visible_to)
    values (uid, coalesce(p_status, 'online'), coalesce(p_visible_to, 'everyone'))
    on conflict (user_id) do update
        set status = coalesce(p_status, p.status), visible_to = coalesce(p_visible_to, p.visible_to), updated_at = now();
end $$;

-- "Still here": a page calls it about once a minute while it's open (p_game: the game being played;
-- p_installation: where the page runs, 'local' or 'global', null keeps the last one).
drop function if exists public.presence_heartbeat(text);   -- the version without p_installation (two would be ambiguous)
create or replace function public.presence_heartbeat(p_game text default null, p_installation text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
    if uid is null then raise exception 'Not signed in' using errcode = '42501'; end if;
    if p_installation is not null and p_installation not in ('local', 'global') then
        raise exception 'Unknown installation location %', p_installation using errcode = '22023';
    end if;
    insert into public.user_presence as p (user_id, last_seen, online_until, game_id, installation_location)
    values (uid, now(), now() + interval '150 seconds', p_game, p_installation)
    on conflict (user_id) do update
        set last_seen = now(), online_until = now() + interval '150 seconds', game_id = p_game,
            installation_location = coalesce(p_installation, p.installation_location);
end $$;

-- Signing out: show as offline right away.
create or replace function public.presence_leave()
returns void language plpgsql security definer set search_path = '' as $$
begin
    if auth.uid() is null then return; end if;
    update public.user_presence set online_until = now(), last_seen = now(), game_id = null where user_id = auth.uid();
end $$;

-- What the caller may see of these accounts' status (up to 200). Left out: accounts whose
-- visible_to doesn't include the caller, and blocks either way. state is 'online' | 'away' |
-- 'busy' | 'offline' ('invisible' counts as offline, except to its owner). game_id and
-- installation_location only show while the account is online.
drop function if exists public.get_presence(uuid[]);   -- its columns changed (installation_location)
create or replace function public.get_presence(p_users uuid[])
returns table (user_id uuid, state text, last_seen timestamptz, game_id text, installation_location text)
language sql stable security definer set search_path = '' as $$
    select p.user_id,
           case when p.status = 'invisible' and p.user_id <> auth.uid() then 'offline'
                when p.online_until is null or p.online_until < now() then 'offline'
                else p.status end,
           case when p.status = 'invisible' and p.user_id <> auth.uid() then null else p.last_seen end,
           case when p.status = 'invisible' and p.user_id <> auth.uid() then null
                when p.online_until is null or p.online_until < now() then null
                else p.game_id end,
           case when p.status = 'invisible' and p.user_id <> auth.uid() then null
                when p.online_until is null or p.online_until < now() then null
                else p.installation_location end
    from public.user_presence p
    where auth.uid() is not null
      and p.user_id = any (p_users[1:200])
      and (p.user_id = auth.uid()
           or (not public.is_blocked(p.user_id, auth.uid())
               and (p.visible_to = 'everyone'
                    or (p.visible_to = 'friends' and public.are_friends(p.user_id, auth.uid())))));
$$;


-- ---------------------------------------------------------------------
-- Row Level Security: who may read and write each table
-- ---------------------------------------------------------------------

alter table public.games            enable row level security;
alter table public.profiles         enable row level security;
alter table public.user_settings    enable row level security;
alter table public.permissions      enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_permissions enable row level security;
alter table public.admin_log        enable row level security;
alter table public.user_games       enable row level security;
alter table public.saves            enable row level security;
alter table public.game_stats       enable row level security;
alter table public.friendships      enable row level security;
alter table public.user_presence    enable row level security;

-- Table privileges first (RLS then picks the rows). Writes that aren't
-- granted here only happen through the functions above.
revoke all on public.games, public.profiles, public.user_settings, public.permissions,
              public.role_permissions, public.user_permissions, public.admin_log,
              public.user_games, public.saves, public.game_stats,
              public.friendships, public.user_presence from anon, authenticated;
grant select on public.games, public.profiles, public.permissions, public.role_permissions,
                public.game_stats to anon, authenticated;
grant select on public.user_settings, public.user_permissions, public.admin_log,
                public.user_games, public.saves, public.friendships, public.user_presence to authenticated;
grant insert, update, delete on public.games, public.saves, public.game_stats to authenticated;
-- The role column is left out on purpose: only admin_set_role() changes it.
grant update (username, display_name, avatar, bio) on public.profiles to authenticated;

-- friendships: the rows you're in, except a block someone placed on you (writes: friend_* functions).
drop policy if exists "friendships: own" on public.friendships;
create policy "friendships: own" on public.friendships for select to authenticated
    using (requester = (select auth.uid()) or (addressee = (select auth.uid()) and status <> 'blocked'));

-- user_presence: only your own row (others: get_presence(); writes: presence_* functions).
drop policy if exists "user_presence: own" on public.user_presence;
create policy "user_presence: own" on public.user_presence for select to authenticated
    using (user_id = (select auth.uid()));

-- games: everyone reads; admins edit.
drop policy if exists "games: read" on public.games;
create policy "games: read" on public.games for select to anon, authenticated using (true);
drop policy if exists "games: admins write" on public.games;
create policy "games: admins write" on public.games for all to authenticated
    using ((select public.is_admin())) with check ((select public.is_admin()));

-- profiles: everyone reads (usernames show on leaderboards and friend lists).
-- You edit your own with 'profile.edit'; moderators edit others with 'moderation.edit_profiles'.
drop policy if exists "profiles: read" on public.profiles;
create policy "profiles: read" on public.profiles for select to anon, authenticated using (true);
drop policy if exists "profiles: edit" on public.profiles;
create policy "profiles: edit" on public.profiles for update to authenticated
    using ((id = (select auth.uid()) and (select public.has_permission('profile.edit')))
           or (select public.has_permission('moderation.edit_profiles')))
    with check ((id = (select auth.uid()) and (select public.has_permission('profile.edit')))
                or (select public.has_permission('moderation.edit_profiles')));

-- user_settings / user_games: only the owner reads them (writes go through merge_settings / record_play).
drop policy if exists "user_settings: own" on public.user_settings;
create policy "user_settings: own" on public.user_settings for select to authenticated
    using (user_id = (select auth.uid()));
drop policy if exists "user_games: own" on public.user_games;
create policy "user_games: own" on public.user_games for select to authenticated
    using (user_id = (select auth.uid()));

-- permissions / role_permissions: everyone reads.
drop policy if exists "permissions: read" on public.permissions;
create policy "permissions: read" on public.permissions for select to anon, authenticated using (true);
drop policy if exists "role_permissions: read" on public.role_permissions;
create policy "role_permissions: read" on public.role_permissions for select to anon, authenticated using (true);

-- user_permissions: your own, or anyone's with 'moderation.view_users'.
drop policy if exists "user_permissions: read" on public.user_permissions;
create policy "user_permissions: read" on public.user_permissions for select to authenticated
    using (user_id = (select auth.uid()) or (select public.has_permission('moderation.view_users')));

-- admin_log: admins only.
drop policy if exists "admin_log: admins read" on public.admin_log;
create policy "admin_log: admins read" on public.admin_log for select to authenticated
    using ((select public.is_admin()));

-- saves: only the owner; writing needs 'saves.write'.
drop policy if exists "saves: read own" on public.saves;
create policy "saves: read own" on public.saves for select to authenticated
    using (user_id = (select auth.uid()));
drop policy if exists "saves: insert own" on public.saves;
create policy "saves: insert own" on public.saves for insert to authenticated
    with check (user_id = (select auth.uid()) and (select public.has_permission('saves.write')));
drop policy if exists "saves: update own" on public.saves;
create policy "saves: update own" on public.saves for update to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()) and (select public.has_permission('saves.write')));
drop policy if exists "saves: delete own" on public.saves;
create policy "saves: delete own" on public.saves for delete to authenticated
    using (user_id = (select auth.uid()));

-- game_stats: everyone reads (leaderboards); the owner writes with 'stats.write';
-- moderators with 'moderation.reset_stats' delete.
drop policy if exists "game_stats: read" on public.game_stats;
create policy "game_stats: read" on public.game_stats for select to anon, authenticated using (true);
drop policy if exists "game_stats: insert own" on public.game_stats;
create policy "game_stats: insert own" on public.game_stats for insert to authenticated
    with check (user_id = (select auth.uid()) and (select public.has_permission('stats.write')));
drop policy if exists "game_stats: update own" on public.game_stats;
create policy "game_stats: update own" on public.game_stats for update to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()) and (select public.has_permission('stats.write')));
drop policy if exists "game_stats: delete" on public.game_stats;
create policy "game_stats: delete" on public.game_stats for delete to authenticated
    using (user_id = (select auth.uid()) or (select public.has_permission('moderation.reset_stats')));


-- ---------------------------------------------------------------------
-- Storage: the 'saves' bucket (private, 50 MB per file)
-- Files live at {user_id}/{game_id}/{slot}.bin; only the owner reaches them.
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('saves', 'saves', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- The game folder must be a row of public.games. That check reads the file's path (name) OUTSIDE the
-- sub-select on purpose: inside `select ... from public.games`, a bare `name` means games.name ('World of
-- Theaya'), not the file's path, and the check then refused every upload ("new row violates row-level
-- security policy", Storage's HTTP 400).
drop policy if exists "saves bucket: read own" on storage.objects;
create policy "saves bucket: read own" on storage.objects for select to authenticated
    using (bucket_id = 'saves' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "saves bucket: upload own" on storage.objects;
create policy "saves bucket: upload own" on storage.objects for insert to authenticated
    with check (bucket_id = 'saves'
                and (storage.foldername(name))[1] = (select auth.uid())::text
                and (storage.foldername(name))[2] in (select g.id from public.games g)
                and (select public.has_permission('saves.write')));
drop policy if exists "saves bucket: replace own" on storage.objects;
create policy "saves bucket: replace own" on storage.objects for update to authenticated
    using (bucket_id = 'saves' and (storage.foldername(name))[1] = (select auth.uid())::text)
    with check (bucket_id = 'saves'
                and (storage.foldername(name))[1] = (select auth.uid())::text
                and (storage.foldername(name))[2] in (select g.id from public.games g)
                and (select public.has_permission('saves.write')));
drop policy if exists "saves bucket: delete own" on storage.objects;
create policy "saves bucket: delete own" on storage.objects for delete to authenticated
    using (bucket_id = 'saves' and (storage.foldername(name))[1] = (select auth.uid())::text);


-- ---------------------------------------------------------------------
-- Your games: one row per game that uses the account system. The id is
-- what the game passes as `game` to OnlineServices.connect().
-- ---------------------------------------------------------------------

insert into public.games (id, name) values
    ('world_of_theaya', 'World of Theaya'),
    ('shooter_demo',    'Shooter Demo')
on conflict (id) do nothing;


-- ---------------------------------------------------------------------
-- Auth email rate limiting  (Send Email Hook)
-- ---------------------------------------------------------------------
--  Goal: at most 3 sign-up confirmation emails per account per UTC day
--  (the automatic one + 2 resends). UNBYPASSABLE: Supabase Auth itself
--  calls public.send_email() before sending any auth email, so an edited
--  client that calls auth.resend() directly still goes through it.
--
--  !!!  DO NOT register this hook until the SEND block is finished and
--       tested with a throwaway account.  !!!
--  Registering it (Dashboard > Authentication > Hooks > Send Email >
--  "Postgres function" > public.send_email) makes Supabase STOP sending
--  auth emails itself and hand EVERY one to this function:
--    * it REPLACES the custom SMTP you configured;
--    * if this function errors, NO auth emails are sent (new sign-ups
--      included), not just resends.
--  The table, policy, grants and rate-limit logic below are safe to run
--  now; nothing changes until you register the hook.
--
--  Before registering, also:
--    1. Extensions: enable `http` (Dashboard > Database > Extensions).
--    2. Vault: add a secret 'resend_api_key' (Project Settings > Vault)
--       and make sure supabase_auth_admin can read it.
--    3. Resend: verify a sending domain (needed to email arbitrary
--       testers) and set v_from below to a sender on it.
--  Sending email from Postgres is fiddly (the `http`-extension schema,
--  Vault access and the email_data field names all need checking against
--  your project). If you'd rather, make the hook an Edge Function and keep
--  only the table + counter here.
-- ---------------------------------------------------------------------

create table if not exists public.auth_email_sends (
    user_id uuid    not null,
    day     date    not null default (now() at time zone 'utc')::date,
    count   integer not null default 0,
    primary key (user_id, day)
);
alter table public.auth_email_sends enable row level security;
-- Only Supabase Auth (the hook) touches it; anon / authenticated get nothing.
drop policy if exists "auth_email_sends: auth admin" on public.auth_email_sends;
create policy "auth_email_sends: auth admin" on public.auth_email_sends
    for all to supabase_auth_admin using (true) with check (true);

-- GoTrue calls this before sending each auth email. event shape:
--   { "user": { "id", "email", ... },
--     "email_data": { "token_hash", "email_action_type", "redirect_to", "site_url", ... } }
-- For 'signup' (sign-up confirmation and its resends) it counts the day's sends and
-- refuses past the cap; every other auth email passes straight through.
create or replace function public.send_email(event jsonb)
returns jsonb
language plpgsql
as $$
declare
    v_user   uuid := (event -> 'user' ->> 'id')::uuid;
    v_email  text := event -> 'user' ->> 'email';
    v_action text := event -> 'email_data' ->> 'email_action_type';
    v_hash   text := event -> 'email_data' ->> 'token_hash';
    v_to     text := coalesce(event -> 'email_data' ->> 'redirect_to', 'https://osqueakydev.github.io');
    v_max    int  := 3;      -- confirmation emails per account per day: 1 sign-up + 2 resends. Change to taste.
    v_count  int;
    v_key    text;
    v_from   text := 'MAL Engine <accounts@YOUR-VERIFIED-DOMAIN>';   -- a verified Resend sender
    v_link   text;
begin
    if v_action = 'signup' then
        insert into public.auth_email_sends (user_id, count) values (v_user, 1)
        on conflict (user_id, day) do update set count = public.auth_email_sends.count + 1
        returning count into v_count;
        if v_count > v_max then
            -- Over today's limit: GoTrue surfaces this as a failed send.
            return jsonb_build_object('error', jsonb_build_object(
                'http_code', 429,
                'message', 'You have already been sent today''s confirmation emails. Please try again tomorrow.'));
        end if;
    end if;

    -- ============ SEND THE EMAIL  (complete + TEST before registering the hook) ============
    -- The confirmation link GoTrue would have embedded (verify endpoint on your project):
    v_link := 'https://qhhnfqmnptjymvxacqio.supabase.co/auth/v1/verify'
              || '?token='       || v_hash
              || '&type='        || v_action
              || '&redirect_to=' || v_to;

    -- Resend API key from Vault:
    select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key';
    if v_key is null then
        raise exception 'send_email hook: no resend_api_key in Vault - finish setup before registering the hook';
    end if;

    -- POST to Resend via the `http` extension (schema-qualify to where you enabled it; usually extensions.*):
    perform extensions.http((
        'POST',
        'https://api.resend.com/emails',
        array[extensions.http_header('Authorization', 'Bearer ' || v_key)],
        'application/json',
        jsonb_build_object(
            'from',    v_from,
            'to',      array[v_email],
            'subject', 'Confirm your MAL Engine account',
            'html',    '<p>Confirm your email address to finish creating your account.</p>'
                       || '<p><a href="' || v_link || '">Confirm email address</a></p>'
        )::text
    )::extensions.http_request);
    -- =======================================================================================

    return '{}'::jsonb;   -- success: the email was sent
end $$;

-- Only Supabase Auth may run the hook; keep it off the public Data APIs.
grant usage    on schema   public              to supabase_auth_admin;
grant execute  on function public.send_email(jsonb) to supabase_auth_admin;
revoke execute on function public.send_email(jsonb) from anon, authenticated, public;
grant all      on public.auth_email_sends      to supabase_auth_admin;
