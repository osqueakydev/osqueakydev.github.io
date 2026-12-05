-- ============================================================
--  onlineServices_hardening.sql  -  optional tightenings for onlineServices.sql
-- ------------------------------------------------------------
--  Paste into Supabase > SQL Editor > New query > Run.
--  Safe to re-run (every statement drops-then-creates or is idempotent).
--  Run onlineServices.sql first; this only adds restrictions on top.
--
--  SECTION A - World of Theaya save slots
--    Locks the `saves` rows and Storage objects for game_id
--    'world_of_theaya' to its real slots and its sealed-bytes container.
--    What it CAN enforce (reliably):
--      * game_id must be a registered game, and for World of Theaya the
--        slot must be slot1 / slot2 / auto
--      * the container must be raw bytes (the .malengine file), never JSON
--      * the Storage object must be  <uid>/world_of_theaya/<slot>.bin
--    What it CANNOT enforce (no SQL/Storage rule can read file bytes):
--      * that the blob really IS a valid, untampered .malengine file.
--        Only an Edge Function that downloads it and runs the MALEngine
--        HMAC check can verify that - and because the seal key ships in
--        the game client, even that can't prove the CONTENTS are honest.
--        See the note at the bottom.
--
--    NOTE on existing data: the CHECK constraints are added NOT VALID, so
--    rows already in the table are left alone and only NEW writes are
--    checked. Your current saves (slot1/slot2/auto, format 'bytes') already
--    satisfy them, so nothing you have today should break.
-- ============================================================


-- ---- A1. saves table: allowed slots + sealed-bytes container ----------------

alter table public.saves drop constraint if exists saves_wot_slots;
alter table public.saves add constraint saves_wot_slots
    check (game_id <> 'world_of_theaya' or slot in ('slot1', 'slot2', 'auto'))
    not valid;

alter table public.saves drop constraint if exists saves_wot_format;
alter table public.saves add constraint saves_wot_format
    check (game_id <> 'world_of_theaya' or format = 'bytes')
    not valid;


-- ---- A2. Storage: a world_of_theaya object must be <slot>.bin ----------------
-- These replace the upload/replace policies from onlineServices.sql, adding one
-- clause: for the world_of_theaya folder, the file name must be a real slot.
-- Other games keep the original (any name in their own folder) rule.

drop policy if exists "saves bucket: upload own" on storage.objects;
create policy "saves bucket: upload own" on storage.objects for insert to authenticated
    with check (
        bucket_id = 'saves'
        and (storage.foldername(name))[1] = (select auth.uid())::text
        and (storage.foldername(name))[2] in (select g.id from public.games g)
        and ( (storage.foldername(name))[2] <> 'world_of_theaya'
              or storage.filename(name) in ('slot1.bin', 'slot2.bin', 'auto.bin') )
        and (select public.has_permission('saves.write'))
    );

drop policy if exists "saves bucket: replace own" on storage.objects;
create policy "saves bucket: replace own" on storage.objects for update to authenticated
    using (bucket_id = 'saves' and (storage.foldername(name))[1] = (select auth.uid())::text)
    with check (
        bucket_id = 'saves'
        and (storage.foldername(name))[1] = (select auth.uid())::text
        and (storage.foldername(name))[2] in (select g.id from public.games g)
        and ( (storage.foldername(name))[2] <> 'world_of_theaya'
              or storage.filename(name) in ('slot1.bin', 'slot2.bin', 'auto.bin') )
        and (select public.has_permission('saves.write'))
    );

-- (read / delete policies are unchanged: reading or deleting your own saved
--  files is always allowed. See onlineServices.sql.)


-- ============================================================
--  Verifying the bytes are a real .malengine file (OPTIONAL, server-side)
-- ------------------------------------------------------------
--  Can't be done in SQL. It needs a Supabase Edge Function that:
--    1. receives the save (or the Storage path) with the caller's JWT,
--    2. checks the MALEngine header and runs the HMAC verify with the
--       seal key kept as a FUNCTION SECRET (never in the browser),
--    3. writes the saves row only if the file verifies.
--  Caveat: the same seal key is in the shipped game, so a modified client
--  can still produce a validly-sealed file with cheated contents. This
--  check blocks junk / other-format / tampered uploads, not re-sealed
--  cheats. Ask if you want this function written.
-- ============================================================
