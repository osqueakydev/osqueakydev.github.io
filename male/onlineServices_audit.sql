-- ============================================================
--  onlineServices_audit.sql  -  READ-ONLY security audit
-- ------------------------------------------------------------
--  Paste into Supabase > SQL Editor > New query > Run.
--  It changes NOTHING (only SELECTs). It reports whether Row Level
--  Security is actually protecting your data from the public
--  (anon / publishable) key that ships in the game.
--
--  What a SAFE database looks like:
--    Section 1  -> returns ZERO rows   (every table has RLS on)
--    Section 2  -> anon/authenticated have only the privileges
--                  onlineServices.sql intends (mostly SELECT; plus
--                  INSERT/UPDATE/DELETE on saves & game_stats for
--                  authenticated, which Section 3 limits to own rows)
--    Section 3  -> every write policy's test mentions auth.uid()
--                  (or an admin / permission check), never plain "true"
--    Section 4  -> returns ZERO rows   (no write policy hits every row)
--
--  If Section 1 or Section 4 returns ANY row, that is the real hole:
--  re-run onlineServices.sql, and add RLS + policies to any table it
--  doesn't cover.
-- ============================================================


-- 1. Tables in `public` with RLS OFF.  Each row = the public key can
--    read/write that table with no row checks at all.  Want: 0 rows.
select n.nspname as schema,
       c.relname  as table,
       c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'            -- ordinary tables
  and c.relrowsecurity = false
order by c.relname;


-- 2. What the PUBLIC roles can do on each table.
--    anon          = a signed-out visitor holding the publishable key
--    authenticated = any signed-in account
--    DELETE/UPDATE/INSERT here is only safe because RLS (Section 3)
--    restricts WHICH rows.  A table that appears here AND in Section 1
--    (RLS off) is wide open.
select grantee,
       table_name,
       string_agg(privilege_type, ', ' order by privilege_type) as privileges
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon', 'authenticated')
group by grantee, table_name
order by table_name, grantee;


-- 3. Every RLS policy and the row test it applies.  For each table that
--    accepts writes, the DELETE/UPDATE/INSERT policy should tie rows to
--    the caller (auth.uid()) or to an admin/permission function.
select tablename,
       policyname,
       cmd,
       roles,
       coalesce(qual,       '(none)') as using_test,
       coalesce(with_check, '(none)') as with_check_test
from pg_policies
where schemaname = 'public'
order by tablename, cmd, policyname;


-- 4. The dangerous case, flagged on its own: a WRITE policy that applies
--    to ALL rows -- a DELETE/UPDATE whose USING is just "true", or an
--    INSERT whose WITH CHECK is just "true".  Want: 0 rows.
select tablename,
       policyname,
       cmd,
       coalesce(qual,       '(none)') as using_test,
       coalesce(with_check, '(none)') as with_check_test
from pg_policies
where schemaname = 'public'
  and (
        (cmd in ('DELETE', 'UPDATE', 'ALL') and qual = 'true') or
        (cmd in ('INSERT', 'UPDATE', 'ALL') and with_check = 'true')
      )
order by tablename;
