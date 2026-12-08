-- =====================================================================
--  onlineFeedback.sql  -  bug reports, problems and ideas (MALOnline's feedback module)
-- ---------------------------------------------------------------------
--  Run this whole file in the Supabase dashboard (SQL Editor > New query >
--  paste > Run), after onlineServices.sql: it uses profiles, permissions and
--  has_permission(). It is safe to run again after editing.
--
--  How a report travels:
--    the "Send feedback" form (index.html, World of Theaya's start menu)
--      -> online.feedback.send(...)                 male/onlineServices.js
--      -> the send-feedback Edge Function           supabase/functions/send-feedback/index.ts
--           checks it, limits how often one sender can send, stores it here
--           (with the service role) and emails it to the project's owner.
--  Players never write this table themselves: anon / authenticated have no
--  insert grant, so every report goes through the function's checks.
--  Setting the function up (deploy, mail secrets) is described at the top of
--  its file.
--
--  Who reads them: moderators and admins ('feedback.read'); admins (or anyone
--  given 'feedback.manage') can set status / note. In the SQL Editor:
--    select id, created_at, kind, about, username, reply_to, left(message, 80) as message, status, email_error
--      from public.feedback order by id desc;
--    update public.feedback set status = 'fixed', note = 'Fixed in 1.1.62' where id = 12;
-- =====================================================================


create table if not exists public.feedback (
    id          bigint generated always as identity primary key,
    created_at  timestamptz not null default now(),
    user_id     uuid references public.profiles (id) on delete set null,   -- null: a guest (or an account deleted since)
    username    text,                                                       -- the sender's username when they sent it
    reply_to    text check (reply_to is null or (char_length(reply_to) <= 254
                            and reply_to ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
    kind        text not null check (kind in ('bug', 'problem', 'idea', 'other')),
    about       text not null check (about ~ '^[a-z0-9_]{2,64}$'),        -- a game id, or 'engine'
    message     text not null check (char_length(message) between 10 and 5000),
    context     jsonb not null default '{}'                                 -- page, browser, screen, game version...
                check (jsonb_typeof(context) = 'object' and pg_column_size(context) <= 8192),
    ip_hash     text,          -- a keyed hash of the sender's network address: only to limit how often a guest sends
    emailed_at  timestamptz,   -- when the email went out (null: it didn't; see email_error)
    email_error text,
    status      text not null default 'new' check (status in ('new', 'seen', 'fixed', 'wont_fix', 'duplicate')),
    note        text check (char_length(note) <= 1000)
);

-- the function counts each sender's recent reports (and all of them) before it stores a new one
create index if not exists feedback_created on public.feedback (created_at desc);
create index if not exists feedback_user    on public.feedback (user_id, created_at desc);
create index if not exists feedback_ip      on public.feedback (ip_hash, created_at desc);


-- ---------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------

insert into public.permissions (id, description) values
    ('feedback.read',   'Read the feedback and bug reports players sent'),
    ('feedback.manage', 'Set a feedback report''s status and note')
on conflict (id) do update set description = excluded.description;

insert into public.role_permissions (role, permission) values
    ('moderator', 'feedback.read')
on conflict do nothing;
-- Admins need no rows: has_permission() is always true for them.


-- ---------------------------------------------------------------------
-- Row Level Security (the service role, which the function uses, skips it)
-- ---------------------------------------------------------------------

alter table public.feedback enable row level security;

revoke all on public.feedback from anon, authenticated;
-- the send-feedback function connects as service_role: newer projects no longer grant it new tables by themselves
grant select, insert, update on public.feedback to service_role;
-- and it reads the sender's profile, so the email can name them
grant select on public.profiles to service_role;
grant select on public.feedback to authenticated;
grant update (status, note) on public.feedback to authenticated;

drop policy if exists "feedback: read" on public.feedback;
create policy "feedback: read" on public.feedback for select to authenticated
    using ((select public.has_permission('feedback.read')));

drop policy if exists "feedback: manage" on public.feedback;
create policy "feedback: manage" on public.feedback for update to authenticated
    using ((select public.has_permission('feedback.manage')))
    with check ((select public.has_permission('feedback.manage')));
