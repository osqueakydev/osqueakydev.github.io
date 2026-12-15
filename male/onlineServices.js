/* =====================================================================
 *  onlineServices.js  -  MALOnline: accounts and cloud data for MALE games
 * ---------------------------------------------------------------------
 *  One account system shared by every game: sign up / sign in / sign out,
 *  profiles, account and per-game settings, cloud save files, game
 *  statistics and leaderboards, and roles with permissions (user,
 *  moderator, admin). Built on Supabase Auth, PostgreSQL with Row Level
 *  Security, and Storage. Friends, messages and chat plug in later as
 *  modules (MALOnline.defineModule), and realtime channels are there now.
 *  It knows nothing about any one game.
 *
 *  ---- Part of the engine (male/Global.js) ----------------------------
 *  - Load order: libs/supabase.js and this file go after male/Global.js
 *    (any place before the game file):
 *        <script src="libs/supabase.js"></script>
 *        <script src="male/onlineServices.js"></script>
 *  - A World owns its client: world.connectOnline({ url, key, game }) makes
 *    one, and world.online / World.online return it. Options left out come
 *    from world.defaults.online (a copy of MALOnline.defaults()).
 *  - Events (online.on('signedIn', ...)) run on the world's ticks, before
 *    Scene.tick, like the rest of the game logic: World's loop calls
 *    MALOnline.tick(world, dt). So they wait while the world is paused.
 *    Promises (await online.auth.signIn(...)) still resolve right away.
 *    A client made before setup() (before the World exists) joins the
 *    active world on its first tick. { events: 'now' } runs events at once instead.
 *  - Play time (online.games.trackPlayTime()) counts the world's ticks, so a
 *    paused world (whenHidden / whenUnfocused 'pause') adds no time.
 *  - Errors are onlineError (male/Global.js) with err.code. The log goes
 *    through new Message() (options.log, default true).
 *  - If male/MALEngine_Encryption.js is loaded, saves can be sealed (the `seal` option).
 *
 *  ---- Setting up the database (once) --------------------------------
 *  Make a Supabase project, then run male/onlineServices.sql in its SQL
 *  Editor. That file builds the tables, the RLS rules, the 'saves' Storage
 *  bucket and the roles, and says how to make the first admin and add games.
 *  Copy the Project URL and the anon ("publishable") key from Project Settings
 *  > API. The anon key is meant to be public: RLS protects the data. Never put
 *  the service_role (secret) key in a game.
 *
 *  ---- Use -----------------------------------------------------------
 *    function setup() {
 *        world = new World(20);
 *        const online = world.connectOnline({
 *            url:  'https://abcd1234.supabase.co',
 *            key:  'the anon / publishable key',
 *            game: 'world_of_theaya',      // a row of the `games` table; default for saves/stats
 *        });
 *        online.on('signedIn', (user, profile) => ...);  // runs on a tick
 *    }
 *    await world.online.ready();           // the saved session is restored (signed in or not)
 *
 *    // Accounts
 *    await online.auth.signUp({ email, password, username: 'Theaya_fan', displayName: 'Fan' });
 *                                          // -> { user, needsConfirmation } (true: an email was sent)
 *    await online.auth.signIn({ email, password });    // -> the profile
 *    await online.auth.signOut();                      // { everywhere: true } signs out every device
 *    await online.auth.resetPassword(email);           // emails a link; then the 'passwordRecovery' event
 *    await online.auth.setPassword(newPassword);
 *    online.signedIn / online.user / online.me         // state (online.me = your profile)
 *    online.installation                               // 'local' (runs from this computer) | 'global' (the website)
 *    // events: 'signedIn', 'signedOut', 'profile', 'permissions', 'passwordRecovery', 'userUpdated', 'error',
 *    //         'sessionExpired' (the saved sign-in was turned down by the server and dropped: sign in again)
 *
 *    // Profiles and settings
 *    await online.profiles.update({ displayName: 'New name', bio: '...' });
 *    await online.profiles.find('Theaya_fan');         // -> profile or null (any account)
 *    await online.settings.set({ language: 'dutch' }); // account-wide; a key set to null is removed
 *    await online.settings.setGame({ volume: 0.5 });   // this game only
 *
 *    // Cloud saves (the file goes to Storage at {user}/{game}/{slot}.bin)
 *    await online.saves.save('1', bytesOrJson, { name: 'Day 12', version: '1.0.0', meta: { day: 12 } });
 *    const data = await online.saves.load('1');        // -> the data, or null if that slot is empty
 *    await online.saves.list();                        // -> [{ slot, name, version, size, meta, updatedAt }]
 *    await online.saves.remove('1');
 *
 *    // Statistics, leaderboards, play time
 *    await online.stats.add('kills', 1);               // also set / max / min / setMany / get / all
 *    await online.stats.leaderboard('kills', { limit: 10 }); // -> [{ rank, username, displayName, value }]
 *    await online.stats.rank('kills');                 // -> your place, or null
 *    const stop = online.games.trackPlayTime();        // counts ticks while signed in; stop() sends the rest
 *
 *    // Roles and permissions
 *    online.can('saves.write')                         // -> true / false (from the signed-in account)
 *    online.permissions.role                           // 'user' | 'moderator' | 'admin'
 *    await online.admin.revoke(userId, 'chat.send', 'spam');   // admins: grant / revoke / reset / setRole
 *
 *    // Friends and online status
 *    await online.friends.request('Theaya_fan');       // by username, id or profile -> 'pending' | 'accepted'
 *    await online.friends.list();                      // -> [{ user, relation: 'friend'|'incoming'|'outgoing'|'blocked', since }]
 *    await online.friends.accept(id) / remove(id) / block(id) / unblock(id)
 *    online.presence.start({ game });                  // "online" while this page is open (signOut ends it); it also
 *                                                      // records where you play from (user_presence.installation_location)
 *    await online.presence.set({ status: 'away', visibleTo: 'friends' });   // online / away / busy / invisible
 *    await online.presence.of([id1, id2]);             // -> { [id]: { state, lastSeen, gameId, installation } } (what you may see)
 *    profiles.avatar is a preset name: draw it with MALAvatars (male/avatars.js); there are no uploads.
 *
 *    // Feedback and bug reports (guests too): the send-feedback Edge Function stores them and emails the
 *    // project's owner (male/onlineFeedback.sql and supabase/functions/send-feedback/index.ts say how to set it up)
 *    await online.feedback.send({ kind: 'bug', about: 'world_of_theaya', message, email });   // -> { id, emailed }
 *    MALOnline.feedbackMailto(report, 'owner@example.com')   // the same report as a mailto: link (no server needed)
 *
 *  Every async call throws onlineError on failure, with err.code:
 *    'no_library'          supabase-js isn't loaded         'not_configured'  no url / key
 *    'not_signed_in'       needs a signed-in account, or the server turned the sign-in down (expired)
 *    'no_permission'       RLS or a permission said no
 *    'invalid_input'       bad username / slot / stat...    'not_found'       no such account / game / file
 *    'username_taken'      sign-up / rename                 'email_taken'     sign-up
 *    'displayname_taken'   sign-up / rename (display names are unique)
 *    'wrong_login'         bad email or password            'email_not_confirmed'
 *    'weak_password'       the server's password rules      'rate_limited'    too many requests
 *    'too_big'             save bigger than maxSaveBytes    'needs_http'      provider login on file://
 *    'conflict'            a unique value is already used   'network'         offline / server unreachable
 *    'not_set_up'          the project lacks the tables / functions: run male/onlineServices.sql in its SQL Editor
 *    'server'              anything else (err.cause has the original error)
 *
 *  ---- Things to know ------------------------------------------------
 *  - Works from file:// and http(s). Supabase's servers allow any origin, so
 *    file:// pages can reach them. Email + password login works everywhere.
 *    Provider logins (Google, Discord...) and the links in emails need the
 *    page to be served over http(s) so the browser can come back to it.
 *  - The session is kept in localStorage under options.storageKey, by default
 *    'male.online.auth.<project>', so every game of the project on the same site
 *    shares one sign-in, and copies pointing at other projects can't mix theirs in
 *    (file:// pages all share one storage). A sign-in saved under the old shared
 *    key 'male.online.auth' moves to the new one when this project made it.
 *  - The saved sign-in is checked with the server when the page starts (not just
 *    read back from storage). One the server turns down gets a fresh token or is
 *    dropped ('sessionExpired'), and calls that the server refuses as signed out
 *    get one retry with a fresh token (online.authRetry; the saves module uses it).
 *  - Everything that runs in the player's browser can be changed by the player:
 *    stats and leaderboards are only as honest as the game. RLS stops players
 *    from touching other accounts. Take 'leaderboard.listed' away from cheaters.
 *  - online.supabase is the raw supabase-js client, for anything not wrapped here.
 *
 *  ---- Adding a module (friends, messages, chat...) -------------------
 *    MALOnline.defineModule('friends', (online) => ({
 *        async list() { const uid = await online.needUser(); return online.query('List friends',
 *            () => online.supabase.from('friends').select('*').eq('user_id', uid)); },
 *    }));
 *    // every client (existing and new) now has online.friends.list()
 *  A module's tables and RLS go in a new .sql file next to onlineServices.sql.
 * ===================================================================== */

const MALOnline = (function () {
    'use strict';

    const VERSION = '1.3.0';

    // The same rules as the CHECK constraints in onlineServices.sql.
    const RULES = {
        username:   /^[A-Za-z0-9_]{3,24}$/,
        gameId:     /^[a-z0-9_]{2,64}$/,
        slot:       /^[A-Za-z0-9_-]{1,32}$/,
        statKey:    /^[a-z0-9_.]{1,64}$/,
        permission: /^[a-z0-9_.]{2,64}$/,
        avatar:     /^[a-z0-9_]{1,32}$/,       // a preset name (male/avatars.js)
        email:      /^[^\s@]+@[^\s@]+\.[^\s@]+$/,   // a feedback report's reply address (onlineFeedback.sql)
    };
    const ROLES = ['user', 'moderator', 'admin'];
    const LIMITS = { displayName: 48, bio: 500, saveName: 64, saveVersion: 32, reason: 500,
        feedback: 5000, feedbackMin: 10, feedbackContext: 4000, email: 254 };

    // Copied into every World's defaults.online (see _makeDefaults in Global.js).
    const DEFAULTS = {
        url: '',
        key: '',
        game: null,
        storageKey: null,                   // localStorage key of the session; null: 'male.online.auth.<project>' (one sign-in for every game of the project)
        installation: null,                 // 'local' | 'global'; null: where the page runs (World.installation)
        saveBucket: 'saves',
        maxSaveBytes: 50 * 1024 * 1024,     // the bucket's limit in onlineServices.sql
        log: true,                          // report sign-ins and background errors in the engine log (Message)
        events: 'tick',                     // 'tick': events run on the world's ticks; 'now': as soon as they happen
    };
    const MAX_QUEUED_EVENTS = 200;

    // ---- Errors -------------------------------------------------------

    function fail(code, message) { throw new onlineError(message, code); }

    // Turns a supabase-js / PostgREST / Storage / Auth error into an onlineError.
    // Storage answers most refusals with HTTP 400 and puts the real status in its body (statusCode '403', '404',
    // '413'...): that one counts. A token the server turns down (expired, ended elsewhere, another project's) is
    // 'not_signed_in', even though the page still has a session.
    const TOKEN_REFUSED = ['session_not_found', 'refresh_token_not_found', 'refresh_token_already_used', 'bad_jwt',
        'no_authorization', 'InvalidJWT', 'PGRST301', 'PGRST303'];
    function wrapError(err, what) {
        if (err instanceof onlineError) return err;
        if (err && err.name === 'MALEncryptionError') return err;
        const msg = (err && err.message) || String(err);
        const code = err && err.code != null ? String(err.code) : '';
        const http = Number(err && err.status) || 0, inner = Number(err && err.statusCode) || 0;
        const status = http === 400 && inner ? inner : (http || inner);
        let c = 'server';
        if (err && (err.name === 'AuthRetryableFetchError' ||
            /failed to fetch|networkerror|load failed|fetch failed|network request failed/i.test(msg))) c = 'network';
        else if (code === 'invalid_credentials') c = 'wrong_login';
        else if (code === 'email_not_confirmed') c = 'email_not_confirmed';
        else if (code === 'user_already_exists' || code === 'email_exists') c = 'email_taken';
        else if (code === 'weak_password' || (err && err.name === 'AuthWeakPasswordError')) c = 'weak_password';
        else if (status === 429 || /^over_.*rate_limit$/.test(code)) c = 'rate_limited';
        else if (TOKEN_REFUSED.includes(code) || (err && err.name === 'AuthSessionMissingError') ||
                 /invalid ?jwt|jwt (expired|malformed)|"exp" claim|signature verification failed|invalid signature|jwserror/i.test(msg)) c = 'not_signed_in';
        else if (code === '42501' || status === 401 || status === 403 || /row-level security|unauthorized/i.test(msg)) c = 'no_permission';
        else if (code === 'PGRST202' || code === 'PGRST205' || code === '42P01' || code === '42883') c = 'not_set_up';   // no such function / table: onlineServices.sql hasn't been run
        else if (code === '23505') c = 'conflict';
        else if (status === 413 || /payload too large|entitytoolarge|maximum allowed size/i.test(msg)) c = 'too_big';
        else if (code === 'P0002' || code === 'PGRST116' || status === 404 || /not.?found/i.test(msg)) c = 'not_found';
        else if (code === '22023' || code === '23514' || code === '23503' || code === '22P02' || code === 'P0001') c = 'invalid_input';
        return new onlineError((what ? what + ': ' : '') + msg, c, err);
    }

    // Runs a supabase-js call ({ data, error }) and returns data, or throws an onlineError.
    async function query(what, fn) {
        let res;
        try { res = await fn(); }
        catch (e) { throw wrapError(e, what); }
        if (res && res.error) throw wrapError(res.error, what);
        return res ? res.data : res;
    }

    // ---- Small helpers --------------------------------------------------

    const validate = {
        username:   s => typeof s === 'string' && RULES.username.test(s),
        gameId:     s => typeof s === 'string' && RULES.gameId.test(s),
        slot:       s => typeof s === 'string' && RULES.slot.test(s),
        statKey:    s => typeof s === 'string' && RULES.statKey.test(s),
        permission: s => typeof s === 'string' && RULES.permission.test(s),
        avatar:     s => typeof s === 'string' && RULES.avatar.test(s),
        email:      s => typeof s === 'string' && s.length <= LIMITS.email && RULES.email.test(s),
        role:       s => ROLES.includes(s),
        displayName: s => typeof s === 'string' && s.trim().length >= 1 && s.trim().length <= LIMITS.displayName,
    };

    function need(check, value, what) {
        if (!validate[check](value)) fail('invalid_input', what + ' is not valid: ' + JSON.stringify(value));
        return value;
    }

    function toCamel(row) {
        if (!row || typeof row !== 'object' || Array.isArray(row)) return row;
        const out = {};
        for (const k in row) out[k.replace(/_([a-z])/g, (m, ch) => ch.toUpperCase())] = row[k];
        return out;
    }

    function savePath(userId, gameId, slot) { return userId + '/' + gameId + '/' + slot + '.bin'; }

    function idOf(user) {
        const id = typeof user === 'string' ? user : user && (user.id || user.userId);
        if (typeof id !== 'string' || !id) fail('invalid_input', 'Expected an account id or a profile');
        return id;
    }

    function isBytes(v) {
        return v instanceof ArrayBuffer || ArrayBuffer.isView(v) || (typeof Blob !== 'undefined' && v instanceof Blob);
    }

    // ---- Where the session is kept ----
    // Sessions used to share one key on every page of a site. On file:// pages every page on the computer shares
    // the same storage, so a copy pointing at another project could leave its sign-in where this project read it
    // (the server then turns its token down). Now each project has its own key.
    const LEGACY_STORAGE_KEY = 'male.online.auth';

    /** The project part of a Supabase URL: 'https://abcd1234.supabase.co' -> 'abcd1234' (another host: the host). */
    function projectRef(url) {
        let host = '';
        try { host = new URL(String(url)).host.toLowerCase(); } catch (e) { host = String(url || '').toLowerCase(); }
        const m = /^([a-z0-9-]+)\.supabase\.(co|in|net)$/.exec(host);
        return (m ? m[1] : host).replace(/[^a-z0-9_.-]/g, '_') || 'default';
    }
    /** The localStorage key of the session: the one given, else 'male.online.auth.<project>'. */
    function storageKeyFor(key, url) { return key || LEGACY_STORAGE_KEY + '.' + projectRef(url); }

    /** A JWT's claims, unchecked (only to see which project issued it), or null. */
    function jwtPayload(token) {
        try {
            const part = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
            const bin = atob(part + '='.repeat((4 - part.length % 4) % 4));
            return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, ch => ch.charCodeAt(0))));
        } catch (e) { return null; }
    }

    /**
     * Moves a session saved under the old shared key to this project's key, when this project issued it. Moved,
     * not copied: two copies would each spend the same refresh token, and the server ends a session whose refresh
     * token is spent twice. Another project's session stays where it was. Returns true when it moved one.
     */
    function adoptLegacySession(storage, key, url) {
        try {
            if (!storage || !key || key === LEGACY_STORAGE_KEY || storage.getItem(key)) return false;
            const text = storage.getItem(LEGACY_STORAGE_KEY);
            if (!text) return false;
            const claims = jwtPayload((JSON.parse(text) || {}).access_token);
            let same = false;
            try { same = !!claims && new URL(String(claims.iss)).host.toLowerCase() === new URL(String(url)).host.toLowerCase(); } catch (e) {}
            if (!same) return false;
            storage.setItem(key, text);
            storage.removeItem(LEGACY_STORAGE_KEY);
            const verifier = storage.getItem(LEGACY_STORAGE_KEY + '-code-verifier');   // a sign-in link that's on its way
            if (verifier && !storage.getItem(key + '-code-verifier')) storage.setItem(key + '-code-verifier', verifier);
            storage.removeItem(LEGACY_STORAGE_KEY + '-code-verifier');
            return true;
        } catch (e) { return false; }
    }

    /** Where the page runs: 'local' (from this computer) or 'global' (a hosted site), see World.installation. */
    function installationHere() {
        if (typeof World !== 'undefined' && typeof World.installationOf === 'function') return World.installation;
        if (typeof location === 'undefined' || !/^https?:$/.test(location.protocol)) return 'local';
        return /^(localhost|127\.|\[?::1)/.test(location.hostname) ? 'local' : 'global';
    }

    /** True when an error says the server couldn't be reached (offline, or it's down), not that it said no. */
    function unreachable(err) {
        if (!err) return false;
        return wrapError(err).code === 'network' || (Number(err.status) || 0) >= 500;
    }

    function pageUrl() {
        const loc = typeof location !== 'undefined' ? location : null;
        return loc && /^https?:$/.test(loc.protocol) ? loc.origin + loc.pathname + loc.search : undefined;
    }

    function activeWorld() {
        return typeof World !== 'undefined' ? World.active : null;
    }

    // What an account may do, by the same rule as has_permission() in the SQL:
    // admin -> everything; else an admin's change for that permission; else the role's default.
    //   role       'user' | 'moderator' | 'admin'
    //   defaults   { user: [...], moderator: [...], admin: [...] }   (role_permissions; an admin has everything anyway)
    //   overrides  { 'chat.send': false, ... }         (user_permissions.allowed)
    //   all        every permission name               (permissions)
    function resolvePermissions({ role, defaults = {}, overrides = {}, all = [] }) {
        const names = new Set(all);
        for (const r in defaults) for (const p of defaults[r]) names.add(p);
        for (const p in overrides) names.add(p);
        const base = new Set(defaults[role] || []);
        return [...names].filter(p => role === 'admin' ||
            (Object.prototype.hasOwnProperty.call(overrides, p) ? !!overrides[p] : base.has(p))).sort();
    }

    // ---- Modules ---------------------------------------------------------

    const MODULES = new Map();     // name -> factory(online)
    const INSTANCES = [];
    const RESERVED = new Set(['ready', 'on', 'off', 'emit', 'can', 'needUser', 'needPermission', 'authRetry', 'query', 'supabase',
        'options', 'game', 'gameOf', 'user', 'me', 'session', 'signedIn', 'close', 'tick', 'world', 'installation']);

    // ---- MALOnline -------------------------------------------------------

    class MALOnline {
        /**
         * Usually made through world.connectOnline(options) or MALOnline.connect(options).
         * options: url, key (required), game, world (default World.active; a client made
         * before any World joins the active one on its first tick), storageKey, saveBucket,
         * maxSaveBytes, log, events ('tick' | 'now'), supabase (the library; default the global).
         */
        constructor(options = {}) {
            const world = options.world || activeWorld() || null;
            const base = world && world.defaults && world.defaults.online ? world.defaults.online : {};
            const o = Object.assign({}, DEFAULTS, base, options);
            delete o.world;
            if (!o.url || !o.key) fail('not_configured', 'MALOnline needs { url, key } from your Supabase project');
            if (o.game !== null && o.game !== undefined) need('gameId', o.game, 'Game id');
            const lib = o.supabase || (typeof supabase !== 'undefined' ? supabase : null);
            if (!lib || typeof lib.createClient !== 'function')
                fail('no_library', 'supabase-js is not loaded: add <script src="libs/supabase.js"> before male/onlineServices.js');
            // the session's key: this project's own, unless one is given. A sign-in this project made under the old
            // shared key moves over (once), so nobody is signed out by the change.
            const givenKey = o.storageKey;
            o.storageKey = storageKeyFor(givenKey, o.url);
            if (!givenKey) {
                let store = null;
                try { store = typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { /* storage turned off */ }
                if (adoptLegacySession(store, o.storageKey, o.url)) this._movedSession = true;
            }
            this.options = o;
            this.world = world;
            this.game = o.game || null;
            /** Where this page runs: 'local' (from this computer) or 'global' (the website); see World.installation. */
            this.installation = o.installation === 'local' || o.installation === 'global' ? o.installation : installationHere();
            this.supabase = lib.createClient(o.url, o.key, {
                auth: { storageKey: o.storageKey, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
            });
            this.session = null;
            this.user = null;       // the Supabase Auth user (id, email...)
            this.me = null;         // your profile (camelCase row of `profiles`)
            this._perms = new Set();
            this._permsLoaded = false;
            this._listeners = {};
            this._queue = [];       // events waiting for the next tick
            this._tickers = [];     // per-tick jobs (play time)
            this._authSeq = 0;
            for (const [name, factory] of MODULES) this[name] = factory(this);
            INSTANCES.push(this);
            this._ready = this._start();
        }

        // ---- Static: the engine side ----

        static get VERSION() { return VERSION; }
        static get RULES() { return RULES; }
        static get ROLES() { return ROLES; }
        static get LIMITS() { return LIMITS; }
        /** Where this page runs: 'local' | 'global' (World.installation). */
        static get installation() { return installationHere(); }

        /** A fresh copy of the default options (World puts one in world.defaults.online). */
        static defaults() { return Object.assign({}, DEFAULTS); }

        /** The client made last by connect() (or null). */
        static get active() { return MALOnline._active || null; }
        static set active(c) { MALOnline._active = c || null; }

        /** Makes a client, or returns the one already made for this project and storageKey. */
        static connect(options = {}) {
            const world = options.world || activeWorld() || null;
            const base = world && world.defaults && world.defaults.online ? world.defaults.online : DEFAULTS;
            const url = options.url || base.url, key = options.key || base.key;
            const storageKey = storageKeyFor(options.storageKey || base.storageKey, url);
            const same = INSTANCES.find(c => c.options.url === url && c.options.key === key && c.options.storageKey === storageKey);
            if (same) {
                if (options.game) same.game = need('gameId', options.game, 'Game id');
                if (options.world) same.world = options.world;
                return (MALOnline.active = same);
            }
            return (MALOnline.active = new MALOnline(options));
        }

        /** The client of a world (world.online): the newest one connected to it. */
        static of(world) {
            for (let i = INSTANCES.length - 1; i >= 0; i--) if (INSTANCES[i].world === world) return INSTANCES[i];
            return null;
        }

        static instances() { return INSTANCES.slice(); }

        /** Called by World's loop on every tick. Clients without a world join the active one. */
        static tick(world, dt) {
            for (const c of INSTANCES.slice()) {
                if (!c.world && world === activeWorld()) c.world = world;
                if (c.world === world) c.tick(dt);
            }
        }

        /** Called by world.stop(): its clients wait for the next active world. */
        static worldStopped(world) {
            for (const c of INSTANCES) if (c.world === world) c.world = null;
        }

        /** Adds a module to every client, existing and new: online[name] = factory(online). */
        static defineModule(name, factory) {
            if (typeof name !== 'string' || !/^[a-zA-Z_$][\w$]*$/.test(name) || RESERVED.has(name))
                fail('invalid_input', 'Bad module name: ' + name);
            if (typeof factory !== 'function') fail('invalid_input', 'A module needs a factory function');
            MODULES.set(name, factory);
            for (const c of INSTANCES) c[name] = factory(c);
        }

        static modules() { return [...MODULES.keys()]; }

        // ---- Instance: state ----

        get signedIn() { return !!this.user; }

        /** Resolves (to this client) once the saved session has been restored. */
        ready() { return this._ready; }

        /** Runs queued events and per-tick jobs. World calls it through MALOnline.tick. */
        tick(dt = 0) {
            if (this._queue.length) {
                const q = this._queue;
                this._queue = [];
                for (const [event, args] of q) this._dispatch(event, args);
            }
            for (const t of this._tickers.slice()) {
                try { t(dt); } catch (e) { this._backgroundError(e, 'Tick'); }
            }
        }

        // ---- Instance: events ----

        on(event, fn) {
            (this._listeners[event] = this._listeners[event] || []).push(fn);
            return () => this.off(event, fn);
        }
        off(event, fn) {
            const list = this._listeners[event];
            if (list) this._listeners[event] = list.filter(f => f !== fn);
        }
        /** Queues an event for the next tick (or runs it now with { events: 'now' }). */
        emit(event, ...args) {
            if (this.options.events === 'now') return this._dispatch(event, args);
            if (!(this._listeners[event] || []).length) return;
            if (this._queue.length >= MAX_QUEUED_EVENTS) this._queue.shift();
            this._queue.push([event, args]);
        }
        _dispatch(event, args) {
            for (const fn of (this._listeners[event] || []).slice()) {
                try { fn(...args); }
                catch (e) {
                    console.error(e);
                    if (event !== 'error') this.emit('error', e);
                }
            }
        }

        // ---- Instance: checks ----

        /** Permission check from the signed-in account's cached permissions (the server checks again). */
        can(permission) {
            if (!this.me) return false;
            return this.me.role === 'admin' || this._perms.has(permission);
        }

        /** Waits for ready(), then returns the signed-in account's id or throws 'not_signed_in'. */
        async needUser() {
            await this._ready;
            if (!this.user) fail('not_signed_in', 'Sign in first');
            return this.user.id;
        }

        /** Throws 'no_permission' early when the cached permissions say no. Only when the profile loaded too:
         *  without it can() can't tell, and the server checks again anyway. */
        needPermission(permission) {
            if (this._permsLoaded && this.me && !this.can(permission))
                fail('no_permission', 'This account may not do that (' + permission + ')');
        }

        /**
         * Runs fn (an async call to the server). When the server turns the sign-in down (an expired or refused
         * token: 'not_signed_in', or row-level security saying no as it does to a signed-out page), it gets a
         * fresh token and runs fn once more. A sign-in that can't be renewed is dropped (signed out on this page,
         * the 'sessionExpired' event) and the call fails with 'not_signed_in'.
         */
        async authRetry(fn) {
            try { return await fn(); }
            catch (e) {
                if (!this.user || !e || (e.code !== 'not_signed_in' && e.code !== 'no_permission')) throw e;
                const fresh = await this._refresh();
                if (fresh === undefined) throw e;   // the server couldn't be reached: the first error stands
                if (!fresh) {
                    await this._dropSession();
                    throw new onlineError('Your sign-in has expired: sign in again', 'not_signed_in', e);
                }
                return await fn();
            }
        }

        query(what, fn) { return query(what, fn); }

        gameOf(opts) {
            const g = (opts && opts.game) || this.game;
            if (!g) fail('invalid_input', 'No game given: pass { game } or set game in connectOnline()');
            return need('gameId', g, 'Game id');
        }

        /** Stops listening for sign-in changes and leaves its world (the session stays saved). */
        close() {
            if (this._authSub) this._authSub.unsubscribe();
            this._tickers = [];
            this._queue = [];
            const i = INSTANCES.indexOf(this);
            if (i >= 0) INSTANCES.splice(i, 1);
            if (MALOnline.active === this) MALOnline.active = INSTANCES[INSTANCES.length - 1] || null;
            this.world = null;
        }

        // ---- Instance: internals ----

        _log(text) {
            if (!this.options.log) return;
            if (typeof Message === 'function' && activeWorld()) new Message('[online] ' + text);
            else console.info('[online] ' + text);
        }

        _backgroundError(err, what) {
            const e = wrapError(err, what);
            this._log(e.message);
            this.emit('error', e);
        }

        async _start() {
            const { data } = this.supabase.auth.onAuthStateChange((event, session) => {
                // supabase-js asks not to call it again from inside this callback.
                setTimeout(() => this._onAuthEvent(event, session), 0);
            });
            this._authSub = data && data.subscription;
            let session = null;
            try {
                const res = await this.supabase.auth.getSession();
                session = res && res.data ? res.data.session : null;
            } catch (e) { this._backgroundError(e, 'Restore session'); }
            if (session) session = await this._checkSession(session);
            await this._setSession(session);
            return this;
        }

        /**
         * The saved sign-in, checked with the server: getSession() only reads what the browser stored, so a token
         * the server no longer takes (expired, ended on another device, another project's) used to leave the page
         * looking signed in while every save was refused. One the server turns down gets a fresh token; when that
         * fails too it's dropped (signed out on this page, 'sessionExpired'). Offline, it's kept as it is.
         */
        async _checkSession(session) {
            const auth = this.supabase.auth;
            if (!auth || typeof auth.getUser !== 'function') return session;
            let res = null;
            try { res = await auth.getUser(); } catch (e) { return session; }
            if (res && !res.error && res.data && res.data.user) return session;
            if (!res || unreachable(res.error)) return session;
            const fresh = await this._refresh();
            if (fresh === undefined) return session;
            if (fresh) return fresh;
            await this._dropSession();
            return null;
        }

        /** A fresh token: the new session, null when the server refused it, undefined when it couldn't be reached. */
        async _refresh() {
            const auth = this.supabase.auth;
            if (!auth || typeof auth.refreshSession !== 'function') return null;
            try {
                const r = await auth.refreshSession();
                if (r && !r.error && r.data && r.data.session) return r.data.session;
                return r && unreachable(r.error) ? undefined : null;
            } catch (e) { return unreachable(e) ? undefined : null; }
        }

        /** The server turned the saved sign-in down for good: sign out on this page only, and say so. */
        async _dropSession() {
            try { await this.supabase.auth.signOut({ scope: 'local' }); } catch (e) { /* it's gone already */ }
            if (this.user) await this._setSession(null);
            this._log('Your sign-in has expired: sign in again');
            this.emit('sessionExpired');
        }

        _onAuthEvent(event, session) {
            if (event === 'INITIAL_SESSION') return;    // _start handles it
            if (event === 'PASSWORD_RECOVERY') this.emit('passwordRecovery', session);
            if (event === 'USER_UPDATED') this.emit('userUpdated', session && session.user);
            this._setSession(session).catch(e => this._backgroundError(e, 'Session'));
        }

        async _setSession(session) {
            const before = this.user && this.user.id;
            this.session = session || null;
            this.user = session ? session.user : null;
            const now = this.user && this.user.id;
            if (!now) {
                if (before) {
                    this.me = null; this._perms = new Set(); this._permsLoaded = false;
                    this._log('Signed out');
                    this.emit('signedOut');
                }
                return;
            }
            if (now === before && (this.me || this._loadingFor === now)) {
                // A token refresh, or the same account again: wait for a load that's still running.
                if (this._loading) await this._loading;
                return;
            }
            const seq = ++this._authSeq;
            this._loadingFor = now;
            this._loading = this._loadAccount(seq);
            try { await this._loading; }
            finally { if (seq === this._authSeq) { this._loading = null; this._loadingFor = null; } }
            if (seq !== this._authSeq || !this.user || this.user.id !== now) return;
            this._log('Signed in as ' + (this.me ? this.me.username : this.user.email));
            this.emit('signedIn', this.user, this.me);
        }

        async _loadAccount(seq) {
            const id = this.user.id;
            const [profile, perms] = await Promise.all([
                query('Load profile', () => this.supabase.from('profiles').select('*').eq('id', id).maybeSingle())
                    .catch(e => { this._backgroundError(e); return null; }),
                query('Load permissions', () => this.supabase.rpc('my_permissions'))
                    .catch(e => { this._backgroundError(e); return null; }),
            ]);
            if (seq !== undefined && seq !== this._authSeq) return;
            this._setProfile(profile ? toCamel(profile) : null);
            this._setPermissions(perms);
        }

        _setProfile(profile) {
            this.me = profile;
            this.emit('profile', profile);
        }

        _setPermissions(list) {
            this._permsLoaded = Array.isArray(list);
            this._perms = new Set((list || []).map(p => typeof p === 'string' ? p : p && (p.my_permissions || p.permission)));
            this.emit('permissions', [...this._perms]);
        }
    }

    // Helpers for tests, tools and modules.
    Object.assign(MALOnline, { validate, savePath, resolvePermissions, toCamel, wrapError, query,
        projectRef, storageKeyFor, jwtPayload, adoptLegacySession, LEGACY_STORAGE_KEY });

    // ---- auth: sign up, sign in, sign out, passwords, delete ------------

    MALOnline.defineModule('auth', (c) => ({
        get user() { return c.user; },
        get session() { return c.session; },
        get signedIn() { return c.signedIn; },

        /** Makes an account. Returns { user, needsConfirmation } (true: the account must confirm its email first). */
        async signUp({ email, password, username, displayName, redirectTo } = {}) {
            if (!email || !password) fail('invalid_input', 'Sign up needs an email and a password');
            need('username', username, 'Username');
            if (displayName && String(displayName).length > LIMITS.displayName) fail('invalid_input', 'Display name is too long');
            if (!(await c.auth.usernameAvailable(username))) fail('username_taken', 'The username "' + username + '" is taken');
            // Display names are unique too (onlineServices_unique_names.sql). Check the name that will be
            // stored - the given one, or the username when none is given. Skip if the database has no
            // display_name_available() yet, so sign-up still works without that file.
            const displayNameToUse = (displayName && String(displayName).trim()) || username;
            let displayNameFree = true;
            try { displayNameFree = await c.auth.displayNameAvailable(displayNameToUse); }
            catch (e) { if (e.code !== 'not_set_up') throw e; }
            if (!displayNameFree) fail('displayname_taken', 'The display name "' + displayNameToUse + '" is taken');
            const data = await query('Sign up', () => c.supabase.auth.signUp({
                email, password,
                options: { data: { username, display_name: displayNameToUse }, emailRedirectTo: redirectTo || pageUrl() },
            }));
            if (data.session) await c._setSession(data.session);
            return { user: data.user, needsConfirmation: !data.session };
        },

        usernameAvailable(name) {
            if (!validate.username(name)) return Promise.resolve(false);
            return query('Check username', () => c.supabase.rpc('username_available', { p_name: name }));
        },

        displayNameAvailable(name) {
            if (!validate.displayName(name)) return Promise.resolve(false);
            return query('Check display name', () => c.supabase.rpc('display_name_available', { p_name: name }));
        },

        /** Email + password. Returns the profile. */
        async signIn({ email, password } = {}) {
            if (!email || !password) fail('invalid_input', 'Sign in needs an email and a password');
            const data = await query('Sign in', () => c.supabase.auth.signInWithPassword({ email, password }));
            await c._setSession(data.session);
            return c.me;
        },

        /** Resends the sign-up confirmation email to an address that signed up but hasn't confirmed yet.
         *  (The server stays quiet about whether the address exists or is already confirmed.) */
        resendConfirmation(email, { redirectTo } = {}) {
            if (!email) fail('invalid_input', 'An email is needed');
            return query('Resend confirmation', () => c.supabase.auth.resend({
                type: 'signup', email, options: { emailRedirectTo: redirectTo || pageUrl() },
            }));
        },

        /** Emails a one-time sign-in link (existing accounts only). */
        sendLoginLink(email, { redirectTo } = {}) {
            if (!email) fail('invalid_input', 'An email is needed');
            return query('Send login link', () => c.supabase.auth.signInWithOtp({
                email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo || pageUrl() },
            }));
        },

        /** 'google', 'discord', 'github'... (enable it in Supabase > Authentication > Providers). Leaves the page. */
        signInWithProvider(provider, { redirectTo, scopes } = {}) {
            const back = redirectTo || pageUrl();
            if (!back) fail('needs_http', 'Provider sign-in needs the page served over http(s), not file://');
            return query('Sign in with ' + provider, () => c.supabase.auth.signInWithOAuth({ provider, options: { redirectTo: back, scopes } }));
        },

        /** { everywhere: true } also signs out every other device. */
        async signOut({ everywhere = false } = {}) {
            await c._ready;
            if (c.user && c.presence) await c.presence.leave().catch(() => {});   // show as offline right away
            try { await query('Sign out', () => c.supabase.auth.signOut({ scope: everywhere ? 'global' : 'local' })); }
            catch (e) { if (e.code !== 'not_signed_in') throw e; }
            finally { await c._setSession(null); }
        },

        /** Emails a password reset link. When it's opened, the 'passwordRecovery' event fires: then call setPassword(). */
        resetPassword(email, { redirectTo } = {}) {
            if (!email) fail('invalid_input', 'An email is needed');
            return query('Reset password', () => c.supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectTo || pageUrl() }));
        },

        async setPassword(password) {
            await c.needUser();
            if (!password) fail('invalid_input', 'A password is needed');
            return query('Change password', () => c.supabase.auth.updateUser({ password }));
        },

        /** Sends a confirmation to the new address; the email changes once it's confirmed. */
        async setEmail(email) {
            await c.needUser();
            if (!email) fail('invalid_input', 'An email is needed');
            return query('Change email', () => c.supabase.auth.updateUser({ email }, { emailRedirectTo: pageUrl() }));
        },

        /** Deletes the account, its save files and all its data, then signs out. Can't be undone. */
        async deleteAccount() {
            const uid = await c.needUser();
            if (c.presence) c.presence.stop();
            const bucket = c.supabase.storage.from(c.options.saveBucket);
            const files = [];
            const walk = async (prefix) => {
                const items = await query('List files', () => bucket.list(prefix, { limit: 1000 }));
                for (const it of items || []) {
                    const p = prefix + '/' + it.name;
                    if (it.id === null) await walk(p); else files.push(p);
                }
            };
            await walk(uid);
            for (let i = 0; i < files.length; i += 100)
                await query('Delete files', () => bucket.remove(files.slice(i, i + 100)));
            await query('Delete account', () => c.supabase.rpc('delete_my_account'));
            try { await c.supabase.auth.signOut({ scope: 'local' }); } catch (e) { /* the account is gone anyway */ }
            await c._setSession(null);
        },
    }));

    // ---- profiles ---------------------------------------------------------

    const PROFILE_FIELDS = { username: 'username', displayName: 'display_name', avatar: 'avatar', bio: 'bio' };

    MALOnline.defineModule('profiles', (c) => ({
        get me() { return c.me; },

        async get(user) {
            const row = await query('Load profile', () => c.supabase.from('profiles').select('*').eq('id', idOf(user)).maybeSingle());
            return row ? toCamel(row) : null;
        },

        /** By username, ignoring case. */
        async find(username) {
            if (!validate.username(username)) return null;
            const row = await query('Find profile', () => c.supabase.from('profiles').select('*')
                .ilike('username', username.replace(/_/g, '\\_')).maybeSingle());
            return row ? toCamel(row) : null;
        },

        usernameAvailable(name) { return c.auth.usernameAvailable(name); },

        displayNameAvailable(name) { return c.auth.displayNameAvailable(name); },

        /** Changes { username, displayName, avatar (a preset name, male/avatars.js), bio } of your profile, or of `user` (moderators). */
        async update(fields = {}, { user } = {}) {
            const uid = await c.needUser();
            const target = user ? idOf(user) : uid;
            c.needPermission(target === uid ? 'profile.edit' : 'moderation.edit_profiles');
            const row = {};
            for (const k in fields) {
                if (!PROFILE_FIELDS[k]) fail('invalid_input', 'Profiles have no field "' + k + '"');
                const v = fields[k] === '' ? null : fields[k];
                if (k === 'username') need('username', v, 'Username');
                else if (k === 'avatar') { if (v !== null) need('avatar', v, 'Avatar'); }
                else if (v !== null && (typeof v !== 'string' || v.length > LIMITS[k])) fail('invalid_input', k + ' is too long');
                row[PROFILE_FIELDS[k]] = v;
            }
            if (!Object.keys(row).length) return target === uid ? c.me : c.profiles.get(target);
            // Display names are unique. For your own profile, check before saving (clear error) when the
            // name actually changes; the unique index backs up races and moderator edits.
            if ('display_name' in row && row.display_name !== null && target === uid) {
                const current = c.me ? String(c.me.displayName || '').trim().toLowerCase() : '';
                if (current !== String(row.display_name).trim().toLowerCase()) {
                    let free = true;
                    try { free = await c.auth.displayNameAvailable(row.display_name); }
                    catch (e) { if (e.code !== 'not_set_up') throw e; }
                    if (!free) fail('displayname_taken', 'The display name "' + row.display_name + '" is taken');
                }
            }
            let saved;
            try {
                saved = await query('Update profile', () => c.supabase.from('profiles').update(row).eq('id', target).select().single());
            } catch (e) {
                if (e.code === 'conflict') e.code = ('display_name' in row && !('username' in row)) ? 'displayname_taken' : 'username_taken';
                if (e.code === 'not_found') e.code = 'no_permission';     // RLS hid the row
                throw e;
            }
            const profile = toCamel(saved);
            if (target === uid) c._setProfile(profile);
            return profile;
        },

        /** Loads your profile and permissions again. */
        async refresh() {
            await c.needUser();
            await c._loadAccount();
            return c.me;
        },
    }));

    // ---- settings: account-wide and per game ------------------------------

    MALOnline.defineModule('settings', (c) => ({
        async get() {
            const uid = await c.needUser();
            const row = await query('Load settings', () => c.supabase.from('user_settings').select('data').eq('user_id', uid).maybeSingle());
            return (row && row.data) || {};
        },
        /** Merges `patch` into the account's settings; a key set to null is removed. Returns the new settings. */
        async set(patch) {
            await c.needUser();
            if (!patch || typeof patch !== 'object' || Array.isArray(patch)) fail('invalid_input', 'Settings must be an object');
            return query('Save settings', () => c.supabase.rpc('merge_settings', { p_patch: patch, p_game: null }));
        },
        async getGame(opts) {
            const uid = await c.needUser();
            const game = c.gameOf(opts);
            const row = await query('Load game settings', () => c.supabase.from('user_games').select('settings')
                .eq('user_id', uid).eq('game_id', game).maybeSingle());
            return (row && row.settings) || {};
        },
        async setGame(patch, opts) {
            await c.needUser();
            const game = c.gameOf(opts);
            if (!patch || typeof patch !== 'object' || Array.isArray(patch)) fail('invalid_input', 'Settings must be an object');
            return query('Save game settings', () => c.supabase.rpc('merge_settings', { p_patch: patch, p_game: game }));
        },
    }));

    // ---- permissions ------------------------------------------------------

    MALOnline.defineModule('permissions', (c) => ({
        get role() { return c.me ? c.me.role : null; },
        get isAdmin() { return this.role === 'admin'; },
        get isModerator() { return this.role === 'moderator' || this.role === 'admin'; },
        /** The signed-in account's permissions (admins: every one of them can() says yes to). */
        get list() { return [...c._perms].sort(); },
        can(permission) { return c.can(permission); },

        async refresh() {
            await c.needUser();
            c._setPermissions(await query('Load permissions', () => c.supabase.rpc('my_permissions')));
            return c.permissions.list;
        },

        /** Every permission: [{ id, description }]. */
        all() { return query('List permissions', () => c.supabase.from('permissions').select('*').order('id')); },

        /** What each role starts with: { user: [...], moderator: [...], admin: [...] } (admins have everything anyway). */
        async defaults() {
            const rows = await query('List role permissions', () => c.supabase.from('role_permissions').select('*'));
            const out = {};
            for (const r of rows || []) (out[r.role] = out[r.role] || []).push(r.permission);
            return out;
        },

        /** An account's role, its permissions and the admin's changes. Others need 'moderation.view_users'. */
        async of(user) {
            const target = idOf(user);
            const [profile, overrideRows, defaults, all] = await Promise.all([
                c.profiles.get(target),
                query('Load permission changes', () => c.supabase.from('user_permissions').select('*').eq('user_id', target)),
                c.permissions.defaults(),
                c.permissions.all(),
            ]);
            if (!profile) fail('not_found', 'No such account');
            const overrides = {}, changes = {};
            for (const r of overrideRows || []) { overrides[r.permission] = r.allowed; changes[r.permission] = toCamel(r); }
            return {
                role: profile.role,
                permissions: resolvePermissions({ role: profile.role, defaults, overrides, all: (all || []).map(p => p.id) }),
                changes,
            };
        },
    }));

    // ---- admin (admins only; each change is written to admin_log) ----------

    MALOnline.defineModule('admin', (c) => {
        const after = async (target) => { if (c.user && target === c.user.id) await c._loadAccount(); };
        const setPermission = async (user, permission, allowed, reason) => {
            await c.needUser();
            const target = idOf(user);
            need('permission', permission, 'Permission');
            if (reason && String(reason).length > LIMITS.reason) fail('invalid_input', 'Reason is too long');
            await query('Change permission', () => c.supabase.rpc('admin_set_permission',
                { p_user: target, p_permission: permission, p_allowed: allowed, p_reason: reason || null }));
            await after(target);
        };
        return {
            /** 'user' | 'moderator' | 'admin'. The last admin can't be demoted. */
            async setRole(user, role) {
                await c.needUser();
                const target = idOf(user);
                need('role', role, 'Role');
                await query('Change role', () => c.supabase.rpc('admin_set_role', { p_user: target, p_role: role }));
                await after(target);
            },
            /** Gives the account this permission, whatever its role says (until reset). */
            grant(user, permission, reason) { return setPermission(user, permission, true, reason); },
            /** Takes this permission away from the account (until reset). */
            revoke(user, permission, reason) { return setPermission(user, permission, false, reason); },
            /** Back to what the account's role gives. */
            reset(user, permission) { return setPermission(user, permission, null, null); },
            /** Recent admin changes, newest first. { target, limit } */
            async log({ target, limit = 50 } = {}) {
                await c.needUser();
                const rows = await query('Load admin log', () => {
                    let q = c.supabase.from('admin_log').select('*').order('created_at', { ascending: false }).limit(limit);
                    if (target) q = q.eq('target', idOf(target));
                    return q;
                });
                return (rows || []).map(toCamel);
            },
        };
    });

    // ---- games --------------------------------------------------------------

    MALOnline.defineModule('games', (c) => ({
        async list() {
            return ((await query('List games', () => c.supabase.from('games').select('*').order('name'))) || []).map(toCamel);
        },
        async get(id) {
            const row = await query('Load game', () => c.supabase.from('games').select('*').eq('id', id || c.gameOf()).maybeSingle());
            return row ? toCamel(row) : null;
        },
        /** The games this account has played: [{ gameId, firstPlayed, lastPlayed, playSeconds }]. */
        async mine() {
            const uid = await c.needUser();
            const rows = await query('List my games', () => c.supabase.from('user_games')
                .select('game_id, first_played, last_played, play_seconds').eq('user_id', uid).order('last_played', { ascending: false }));
            return (rows || []).map(toCamel);
        },
        /** Adds play time (and marks the game as played now). */
        async recordPlay(seconds = 0, opts) {
            await c.needUser();
            return query('Record play time', () => c.supabase.rpc('record_play',
                { p_game: c.gameOf(opts), p_seconds: Math.max(0, Math.round(seconds)) }));
        },
        /** Counts the world's ticks (so a paused world adds nothing) while signed in, and sends
         *  the time every `every` seconds and when the tab is hidden. Returns stop(), which sends the rest. */
        trackPlayTime({ every = 60, game } = {}) {
            const g = c.gameOf({ game });
            let pending = 0, sinceSend = 0;
            const send = () => {
                const s = Math.floor(pending);
                if (!c.user || s < 1) return;
                pending -= s; sinceSend = 0;
                c.games.recordPlay(s, { game: g }).catch(e => { pending += s; c._backgroundError(e); });
            };
            const ticker = (dt) => {
                if (!c.user) { pending = 0; sinceSend = 0; return; }
                pending += dt; sinceSend += dt;
                if (sinceSend >= every) send();
            };
            c._tickers.push(ticker);
            const onHide = () => { if (document.visibilityState === 'hidden') send(); };
            if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onHide);
            return () => {
                c._tickers = c._tickers.filter(t => t !== ticker);
                if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onHide);
                send();
            };
        },
        /** Admins: adds or edits a game. */
        async add({ id, name, description = null } = {}) {
            need('gameId', id, 'Game id');
            if (!name) fail('invalid_input', 'A game needs a name');
            return toCamel(await query('Save game', () => c.supabase.from('games').upsert({ id, name, description }).select().single()));
        },
    }));

    // ---- saves: cloud save slots ---------------------------------------------

    function saveInfo(row) {
        return row && {
            slot: row.slot, game: row.game_id, name: row.name, version: row.game_version, format: row.format,
            size: row.size, meta: row.meta || {}, createdAt: row.created_at, updatedAt: row.updated_at,
        };
    }

    function encryption() {
        if (typeof MALEngine_Encryption === 'undefined') fail('no_library', 'The seal option needs male/MALEngine_Encryption.js');
        return MALEngine_Encryption;
    }

    MALOnline.defineModule('saves', (c) => {
        const bucket = () => c.supabase.storage.from(c.options.saveBucket);
        // (every call gets one more try with a fresh token when the server turns the sign-in down: authRetry)
        return {
            /** Every slot of this game: [{ slot, name, version, format, size, meta, createdAt, updatedAt }], newest first. */
            async list(opts) {
                await c.needUser();
                const game = c.gameOf(opts);
                return c.authRetry(async () => {
                    const rows = await query('List saves', () => c.supabase.from('saves').select('*')
                        .eq('user_id', c.user.id).eq('game_id', game).order('updated_at', { ascending: false }));
                    return (rows || []).map(saveInfo);
                });
            },

            async info(slot, opts) {
                await c.needUser();
                const game = c.gameOf(opts);
                need('slot', slot, 'Save slot');
                return c.authRetry(async () => saveInfo(await query('Load save info', () => c.supabase.from('saves').select('*')
                    .eq('user_id', c.user.id).eq('game_id', game).eq('slot', slot).maybeSingle())));
            },

            /** Stores `data` in a slot, replacing what was there.
             *  data   bytes (Uint8Array / ArrayBuffer / Blob, e.g. a .malengine file) or any JSON value
             *  opts   name, version (the game's version), meta (a small object shown in save lists),
             *         seal ({ key, type }: encode with MALEngine_Encryption first), game
             *  Returns the slot's info. */
            async save(slot, data, opts = {}) {
                const uid = await c.needUser();
                const game = c.gameOf(opts);
                need('slot', slot, 'Save slot');
                c.needPermission('saves.write');
                if (opts.name && String(opts.name).length > LIMITS.saveName) fail('invalid_input', 'Save name is too long');
                if (opts.version && String(opts.version).length > LIMITS.saveVersion) fail('invalid_input', 'Save version is too long');
                if (opts.meta !== undefined && (!opts.meta || typeof opts.meta !== 'object' || Array.isArray(opts.meta)))
                    fail('invalid_input', 'Save meta must be an object');
                if (opts.seal) data = encryption().encode(data, opts.seal);
                let blob, format;
                if (isBytes(data)) {
                    format = 'bytes';
                    blob = data instanceof Blob ? data : new Blob([data], { type: 'application/octet-stream' });
                } else {
                    if (data === undefined) fail('invalid_input', 'Nothing to save');
                    let text;
                    try { text = JSON.stringify(data); } catch (e) { fail('invalid_input', 'The save can\'t be stored as JSON: ' + e.message); }
                    format = 'json';
                    blob = new Blob([text], { type: 'application/json' });
                }
                if (blob.size > c.options.maxSaveBytes)
                    fail('too_big', 'The save is ' + blob.size + ' bytes; the most is ' + c.options.maxSaveBytes);
                return c.authRetry(async () => {
                    await query('Upload save', () => bucket().upload(savePath(uid, game, slot), blob,
                        { upsert: true, cacheControl: '0', contentType: format === 'json' ? 'application/json' : 'application/octet-stream' }));
                    const row = await query('Save slot info', () => c.supabase.from('saves').upsert({
                        user_id: uid, game_id: game, slot, format, size: blob.size,
                        name: opts.name || null, game_version: opts.version || null, meta: opts.meta || {},
                    }, { onConflict: 'user_id,game_id,slot' }).select().single());
                    return saveInfo(row);
                });
            },

            /** The slot's data (a Uint8Array for bytes, the value for JSON), or null when the slot is empty.
             *  opts: seal ({ key, type }: decode with MALEngine_Encryption; a tampered file throws MALEncryptionError), game */
            async load(slot, opts = {}) {
                const info = await c.saves.info(slot, opts);
                if (!info) return null;
                const blob = await c.authRetry(() => query('Download save', () => bucket().download(savePath(c.user.id, info.game, slot))));
                const bytes = new Uint8Array(await blob.arrayBuffer());
                if (info.format === 'json') {
                    const text = new TextDecoder().decode(bytes);
                    try { return JSON.parse(text); } catch (e) { fail('server', 'The saved JSON is damaged: ' + e.message); }
                }
                return opts.seal ? encryption().decode(bytes, opts.seal) : bytes;
            },

            /** Empties a slot. Returns true when there was something to delete. */
            async remove(slot, opts) {
                const uid = await c.needUser();
                const game = c.gameOf(opts);
                need('slot', slot, 'Save slot');
                const rows = await query('Delete save', () => c.supabase.from('saves').delete()
                    .eq('user_id', uid).eq('game_id', game).eq('slot', slot).select('slot'));
                await query('Delete save file', () => bucket().remove([savePath(uid, game, slot)]));
                return !!(rows && rows.length);
            },
        };
    });

    // ---- stats and leaderboards ------------------------------------------------

    MALOnline.defineModule('stats', (c) => {
        const change = async (key, value, mode, opts) => {
            await c.needUser();
            const game = c.gameOf(opts);
            need('statKey', key, 'Stat name');
            if (typeof value !== 'number' || !isFinite(value)) fail('invalid_input', 'A stat must be a finite number');
            c.needPermission('stats.write');
            return Number(await query('Change stat', () => c.supabase.rpc('stat_change',
                { p_game: game, p_key: key, p_value: value, p_mode: mode })));
        };
        return {
            /** One stat of an account (default: yours) -> a number, or null if it was never set. */
            async get(key, opts = {}) {
                const game = c.gameOf(opts);
                need('statKey', key, 'Stat name');
                const uid = opts.user ? idOf(opts.user) : await c.needUser();
                const row = await query('Load stat', () => c.supabase.from('game_stats').select('value')
                    .eq('user_id', uid).eq('game_id', game).eq('key', key).maybeSingle());
                return row ? Number(row.value) : null;
            },
            /** Every stat of an account in this game -> { kills: 12, ... }. */
            async all(opts = {}) {
                const game = c.gameOf(opts);
                const uid = opts.user ? idOf(opts.user) : await c.needUser();
                const rows = await query('Load stats', () => c.supabase.from('game_stats').select('key, value')
                    .eq('user_id', uid).eq('game_id', game));
                const out = {};
                for (const r of rows || []) out[r.key] = Number(r.value);
                return out;
            },
            set(key, value, opts) { return change(key, value, 'set', opts); },
            add(key, amount = 1, opts) { return change(key, amount, 'add', opts); },
            /** Keeps the higher of the stored value and `value` (best score). */
            max(key, value, opts) { return change(key, value, 'max', opts); },
            /** Keeps the lower one (best time). */
            min(key, value, opts) { return change(key, value, 'min', opts); },
            /** Sets several at once: { kills: 3, deaths: 1 }. */
            async setMany(values, opts) {
                const uid = await c.needUser();
                const game = c.gameOf(opts);
                c.needPermission('stats.write');
                const rows = Object.keys(values || {}).map(key => {
                    need('statKey', key, 'Stat name');
                    const v = values[key];
                    if (typeof v !== 'number' || !isFinite(v)) fail('invalid_input', 'Stat "' + key + '" must be a finite number');
                    return { user_id: uid, game_id: game, key, value: v };
                });
                if (rows.length) await query('Save stats', () => c.supabase.from('game_stats').upsert(rows, { onConflict: 'user_id,game_id,key' }));
            },
            /** Deletes one stat (or all, without a key) of yours, or of `user` (moderators). */
            async reset(key, opts = {}) {
                const me = await c.needUser();
                const game = c.gameOf(opts);
                const uid = opts.user ? idOf(opts.user) : me;
                if (uid !== me) c.needPermission('moderation.reset_stats');
                await query('Reset stats', () => {
                    let q = c.supabase.from('game_stats').delete().eq('user_id', uid).eq('game_id', game);
                    if (key !== undefined && key !== null) q = q.eq('key', need('statKey', key, 'Stat name'));
                    return q;
                });
            },
            /** A page of a leaderboard: [{ rank, userId, username, displayName, avatar, value, updatedAt }].
             *  opts: limit (1-100, default 10), offset, ascending (true: lowest first, e.g. times), game */
            async leaderboard(key, opts = {}) {
                const game = c.gameOf(opts);
                need('statKey', key, 'Stat name');
                const rows = await query('Load leaderboard', () => c.supabase.rpc('get_leaderboard', {
                    p_game: game, p_key: key, p_limit: opts.limit || 10, p_offset: opts.offset || 0, p_ascending: !!opts.ascending,
                }));
                return (rows || []).map(r => Object.assign(toCamel(r), { rank: Number(r.rank), value: Number(r.value) }));
            },
            /** An account's place (default: yours), or null when it has no value or isn't listed. */
            async rank(key, opts = {}) {
                const game = c.gameOf(opts);
                need('statKey', key, 'Stat name');
                const uid = opts.user ? idOf(opts.user) : await c.needUser();
                const r = await query('Load rank', () => c.supabase.rpc('get_stat_rank',
                    { p_game: game, p_key: key, p_user: uid, p_ascending: !!opts.ascending }));
                return r === null || r === undefined ? null : Number(r);
            },
        };
    });

    // ---- friends: requests, friends and blocks (table friendships) --------------

    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    MALOnline.defineModule('friends', (c) => {
        // an account id, a profile, or a username
        const target = async (user) => {
            if (typeof user === 'string' && !UUID.test(user)) {
                const p = await c.profiles.find(user);
                if (!p) fail('not_found', 'There is no player called "' + user + '"');
                return p.id;
            }
            return idOf(user);
        };
        const rpc = async (what, name, user) => {
            await c.needUser();
            const id = await target(user);
            return query(what, () => c.supabase.rpc(name, { p_user: id }));
        };
        return {
            /** Everyone you're connected to: [{ user: profile, relation, since }], relation:
             *  'friend' | 'incoming' (asked you) | 'outgoing' (you asked) | 'blocked' (you blocked them). */
            async list() {
                const uid = await c.needUser();
                const rows = (await query('List friends', () => c.supabase.from('friendships').select('*'))) || [];
                const ids = [...new Set(rows.map(r => r.requester === uid ? r.addressee : r.requester))];
                const profiles = ids.length
                    ? (await query('Load friends', () => c.supabase.from('profiles').select('*').in('id', ids))) || []
                    : [];
                const byId = new Map(profiles.map(p => [p.id, toCamel(p)]));
                return rows.map(r => {
                    const mine = r.requester === uid, other = mine ? r.addressee : r.requester;
                    const relation = r.status === 'accepted' ? 'friend' : r.status === 'blocked' ? 'blocked' : mine ? 'outgoing' : 'incoming';
                    return { user: byId.get(other) || { id: other }, relation, since: r.updated_at };
                });
            },
            /** Asks a player (id, profile or username) to be friends. Returns 'pending', or 'accepted'
             *  when they had already asked you. Needs 'friends.use'. */
            request(user) { c.needPermission('friends.use'); return rpc('Send friend request', 'friend_request', user); },
            accept(user) { c.needPermission('friends.use'); return rpc('Accept friend request', 'friend_accept', user); },
            /** Declines / cancels a request, removes a friend, or unblocks: they all end what's between you. */
            remove(user) { return rpc('Remove friend', 'friend_remove', user); },
            decline(user) { return this.remove(user); },
            unblock(user) { return this.remove(user); },
            /** Blocks a player: ends any friendship, and they can't ask again or see your status. */
            block(user) { return rpc('Block player', 'friend_block', user); },
        };
    });

    // ---- presence: online status (table user_presence) -------------------------

    const PRESENCE_STATES = ['online', 'away', 'busy', 'invisible'];
    const PRESENCE_VISIBILITY = ['everyone', 'friends', 'nobody'];

    MALOnline.defineModule('presence', (c) => {
        let timer = null, beatGame = null, beatWhere = null, onShow = null;
        let oldServer = false;   // the project's presence_heartbeat() has no p_installation yet (onlineServices.sql not re-run)
        const beat = () => {
            if (!c.user) return;
            const args = oldServer ? { p_game: beatGame } : { p_game: beatGame, p_installation: beatWhere };
            query('Presence', () => c.supabase.rpc('presence_heartbeat', args)).catch(e => {
                if (!oldServer && e.code === 'not_set_up') {   // an older database: beat without the installation
                    oldServer = true;
                    c._log('Presence: run male/onlineServices.sql again to record installation_location');
                    return beat();
                }
                c._backgroundError(e);
            });
        };
        const stop = () => {
            if (timer) clearInterval(timer);
            timer = null;
            if (onShow && typeof document !== 'undefined') document.removeEventListener('visibilitychange', onShow);
            onShow = null;
        };
        return {
            STATES: PRESENCE_STATES,
            VISIBILITY: PRESENCE_VISIBILITY,
            get running() { return !!timer; },
            /** Where this page runs, as the heartbeat reports it: 'local' | 'global' (online.installation). */
            get installation() { return beatWhere || c.installation; },

            /** Your own status: { status, visibleTo, lastSeen, onlineUntil, gameId, installationLocation } or null. */
            async get() {
                const uid = await c.needUser();
                const row = await query('Load status', () => c.supabase.from('user_presence').select('*').eq('user_id', uid).maybeSingle());
                return row ? toCamel(row) : null;
            },
            /** Sets your status ('online' | 'away' | 'busy' | 'invisible') and/or who sees it ('everyone' | 'friends' | 'nobody'). */
            async set({ status, visibleTo } = {}) {
                await c.needUser();
                if (status !== undefined && !PRESENCE_STATES.includes(status)) fail('invalid_input', 'Unknown status: ' + status);
                if (visibleTo !== undefined && !PRESENCE_VISIBILITY.includes(visibleTo)) fail('invalid_input', 'Unknown visibility: ' + visibleTo);
                await query('Save status', () => c.supabase.rpc('presence_set', { p_status: status ?? null, p_visible_to: visibleTo ?? null }));
            },
            /** What you may see of these accounts' status: { [id]: { state, lastSeen, gameId, installation } }. state is
             *  'online' | 'away' | 'busy' | 'offline'; installation is where they play from ('local' | 'global', null
             *  while offline); an account that hides its status from you is left out. */
            async of(users) {
                await c.needUser();
                const ids = [...new Set((users || []).map(idOf))].slice(0, 200);
                if (!ids.length) return {};
                const rows = (await query('Load status', () => c.supabase.rpc('get_presence', { p_users: ids }))) || [];
                const out = {};
                for (const r of rows) out[r.user_id] = { state: r.state, lastSeen: r.last_seen, gameId: r.game_id, installation: r.installation_location ?? null };
                return out;
            },
            /** Shows you as online while this page is open: a heartbeat every `every` seconds while signed in and
             *  the page is visible (game: the game being played, default the client's; installation: where this page
             *  runs, default online.installation, saved as user_presence.installation_location). Returns stop(). */
            start({ game = c.game, every = 60, installation = c.installation } = {}) {
                stop();
                beatGame = game || null;
                beatWhere = installation === 'local' || installation === 'global' ? installation : c.installation;
                beat();
                timer = setInterval(() => { if (typeof document === 'undefined' || !document.hidden) beat(); }, Math.max(15, every) * 1000);
                if (typeof document !== 'undefined') {
                    onShow = () => { if (!document.hidden) beat(); };
                    document.addEventListener('visibilitychange', onShow);
                }
                return stop;
            },
            stop,
            /** Stops the heartbeat and shows you as offline now (signOut does this). */
            async leave() {
                stop();
                if (c.user) await query('Leave', () => c.supabase.rpc('presence_leave'));
            },
        };
    });

    // ---- realtime: channels for chat, presence and live games -----------------

    MALOnline.defineModule('realtime', (c) => ({
        /** A supabase-js realtime channel (broadcast / presence / database changes).
         *    const ch = online.realtime.channel('lobby:world_of_theaya');
         *    ch.on('broadcast', { event: 'say' }, ({ payload }) => ...).subscribe();
         *    ch.send({ type: 'broadcast', event: 'say', payload: { text: 'hi' } });
         *  supabase-js calls these handlers as messages arrive, not on ticks. */
        channel(name, opts) { return c.supabase.channel(name, opts); },
        remove(channel) { return c.supabase.removeChannel(channel); },
        removeAll() { return c.supabase.removeAllChannels(); },
    }));

    // ---- feedback: bug reports, problems and ideas, emailed to the project's owner ------
    // The project's send-feedback Edge Function (supabase/functions/send-feedback/index.ts) checks a report again,
    // stores it in the feedback table (male/onlineFeedback.sql) and emails it. Guests can send one too: a signed-in
    // player's token goes with the request, so the report says which account sent it.

    const FEEDBACK_KINDS = ['bug', 'problem', 'idea', 'other'];
    const FEEDBACK_FUNCTION = 'send-feedback';
    const FEEDBACK_LABELS = { bug: 'Bug', problem: 'Problem', idea: 'Idea', other: 'Feedback' };
    const MAILTO_MESSAGE = 1500;   // characters of the message a mailto: link carries (mail apps cut long links)

    /** What the page knows that helps find a problem: where it runs, the browser, screen and language. A page run from
     *  disk sends only its file name (its full path would show the player's folders). */
    function feedbackContext() {
        const out = { installation: installationHere() };
        try {
            if (typeof location !== 'undefined') out.page = /^https?:$/.test(location.protocol)
                ? location.origin + location.pathname : decodeURIComponent(location.pathname.split('/').pop() || '');
            if (typeof navigator !== 'undefined') { out.browser = navigator.userAgent; out.language = navigator.language; }
            if (typeof screen !== 'undefined') out.screen = screen.width + 'x' + screen.height + ' @' + ((typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);
            if (typeof innerWidth === 'number') out.window = innerWidth + 'x' + innerHeight;
            if (typeof World !== 'undefined' && World.device) out.device = World.device;
        } catch (e) { /* what's there is enough */ }
        return out;
    }

    /**
     * Checks a report and returns what is sent: { kind, about, message, email, context }.
     *   kind     'bug' | 'problem' | 'idea' | 'other'
     *   about    what it's about: a game id ('world_of_theaya') or 'engine' (default: `game`, else 'engine')
     *   message  LIMITS.feedbackMin..LIMITS.feedback characters
     *   email    optional: where an answer can go (becomes the email's Reply-To)
     *   context  optional object, added to feedbackContext() (the game's version, language...)
     * Throws 'invalid_input' or 'too_big'.
     */
    function feedbackReport({ kind = 'other', about, message, email, context } = {}, game) {
        if (!FEEDBACK_KINDS.includes(kind)) fail('invalid_input', 'Unknown kind of feedback: ' + kind);
        about = about || game || 'engine';
        need('gameId', about, 'What the feedback is about');
        const text = String(message == null ? '' : message).trim();
        if (text.length < LIMITS.feedbackMin) fail('invalid_input', 'The message is too short (at least ' + LIMITS.feedbackMin + ' characters)');
        if (text.length > LIMITS.feedback) fail('too_big', 'The message is longer than ' + LIMITS.feedback + ' characters');
        const mail = String(email == null ? '' : email).trim();
        if (mail && !validate.email(mail)) fail('invalid_input', 'That email address is not valid');
        if (context !== undefined && context !== null && (typeof context !== 'object' || Array.isArray(context)))
            fail('invalid_input', 'Feedback context must be an object');
        const ctx = Object.assign(feedbackContext(), context || {});
        let json = '';
        try { json = JSON.stringify(ctx); } catch (e) { fail('invalid_input', 'Feedback context can\'t be sent as JSON'); }
        if (json.length > LIMITS.feedbackContext) fail('too_big', 'The feedback context is too big');
        return { kind, about, message: text, email: mail || null, context: ctx };
    }

    /** A mailto: link to `to` carrying a report, for when the server can't take it (accounts off, offline, the function
     *  not deployed yet): the player's own email app sends it. A long message is cut to MAILTO_MESSAGE characters. */
    function feedbackMailto(input, to) {
        if (typeof to !== 'string' || !validate.email(to)) fail('invalid_input', 'No address to send feedback to');
        const r = feedbackReport(input);
        const firstLine = r.message.split(/\r?\n/)[0];
        const subject = '[' + FEEDBACK_LABELS[r.kind] + '] ' + r.about + ': ' + (firstLine.length > 60 ? firstLine.slice(0, 59) + '…' : firstLine);
        const message = r.message.length > MAILTO_MESSAGE ? r.message.slice(0, MAILTO_MESSAGE) + '\n[...cut short]' : r.message;
        const lines = [message, '', '----'];
        for (const k in r.context) lines.push(k + ': ' + (typeof r.context[k] === 'string' ? r.context[k] : JSON.stringify(r.context[k])));
        return 'mailto:' + encodeURI(to) + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(lines.join('\n'));
    }

    /** The onlineError code for a refusal of the send-feedback function: its HTTP status and its { error, message } body. */
    function feedbackErrorCode(status, body) {
        const said = body && typeof body.error === 'string' ? body.error : '';
        if (['invalid_input', 'too_big', 'rate_limited', 'not_set_up', 'server'].includes(said)) return said;
        if (status === 404) return 'not_set_up';         // the function isn't deployed
        if (status === 401) return 'not_set_up';         // deployed with JWT verification on: the publishable key isn't a JWT
        if (status === 429) return 'rate_limited';
        if (status === 413) return 'too_big';
        if (status === 400 || status === 422) return 'invalid_input';
        if (status === 403) return 'no_permission';
        return 'server';
    }

    MALOnline.defineModule('feedback', (c) => ({
        KINDS: FEEDBACK_KINDS,
        /** Sends a report (see feedbackReport) to the send-feedback function. Returns { id, emailed }: emailed is false
         *  when the server stored it but couldn't email it (its row then has email_error). */
        async send(input = {}) {
            const report = feedbackReport(input, c.game);
            report.context.installation = c.installation;
            await c.ready();   // the saved sign-in (if any) is restored, so its token goes with the request
            let res;
            try { res = await c.supabase.functions.invoke(FEEDBACK_FUNCTION, { body: report, timeout: 30000 }); }
            catch (e) { throw wrapError(e, 'Send feedback'); }
            const err = res && res.error;
            if (err) {
                const resp = err.context && typeof err.context.status === 'number' ? err.context : res.response;
                if (err.name === 'FunctionsFetchError' || !resp)   // offline, or no answer in time
                    throw new onlineError('Send feedback: ' + ((err.context && err.context.message) || err.message), 'network', err);
                let body = null;
                try { body = await resp.clone().json(); } catch (e) { /* not JSON */ }
                const code = feedbackErrorCode(resp.status, body);
                if (resp.status === 401) c._log('Feedback: deploy the send-feedback function with JWT verification off (--no-verify-jwt)');
                throw new onlineError('Send feedback: ' + ((body && (body.message || body.msg)) || 'HTTP ' + resp.status), code, err);
            }
            const data = (res && res.data) || {};
            return { id: data.id ?? null, emailed: !!data.emailed };
        },
    }));

    Object.assign(MALOnline, { FEEDBACK_KINDS, feedbackContext, feedbackReport, feedbackMailto, feedbackErrorCode });

    return MALOnline;
})();
