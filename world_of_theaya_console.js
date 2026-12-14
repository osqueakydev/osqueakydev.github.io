/* =====================================================================
 *  World of Theaya - the admin console, the gamerules and the game numbers
 * ---------------------------------------------------------------------
 *  Loaded after world_of_theaya_sounds.js and before world_of_theaya.js (see world_of_theaya.html). Nothing here
 *  touches the game while the page loads: the game reads WOT_GAMERULES / WOT_GAME_NUMBERS as it runs, and the console
 *  only works once a game is being played.
 *
 *    WOT_GAMERULES       the rules the world plays by (time.speed, weather.cycle, entity.max...), read through GameRules
 *    WOT_GAME_NUMBERS    what has happened in the world, counted (kills, deaths, blocks mined...), kept by GameNumbers
 *                        Both are part of every save (SaveGame.capture / apply in world_of_theaya.js).
 *    readConsoleCommand  reads a command line into a tree: the sound trigger language (wot_audio_commands.txt), plus
 *                        negative numbers and "quoted text"
 *    CONSOLE_COMMANDS    every command: the subjects (player, weather, time, creatures, cell...) and their steps
 *    ConsoleRun          runs a command tree and says what happened (in the player's language: THEAYA_TEXT 'console.*')
 *    AdminConsole        the console on screen. Enter opens it (the `console` bind in THEAYA_BINDS), for accounts with
 *                        the 'admin' role only (MALOnline; _devSecrets.adminConsole opens it to everyone, for testing)
 *  The command language, every command, gamerule and game number: wot_console_commands.txt.
 * ===================================================================== */


/* ---------------------------------------------------------------------
 * 1. Gamerules
 * --------------------------------------------------------------------- */
/**
 * WOT_GAMERULES: the rules the world plays by. Each rule is a value at a path, and the path is its command in the
 * admin console: WOT_GAMERULES.time.speed is `time.speed` (time.speed shows it, time.speed[2] sets it, time.speed.reset
 * puts the default back). The values written here are the defaults: every new world starts with them, and a save
 * keeps its world's own (SaveGame.capture / apply), so a world goes on playing by the rules it was given.
 *   true / false   a switch            a number   a multiplier (1 = as usual) or a count; GAMERULE_LIMITS: its range
 * The game reads them through GameRules: GameRules.num('time.speed'), GameRules.on('weather.cycle').
 * entity.caps holds limits of one creature type or behaviour, set with <creature>.max[n] in the console: zombie.max[30],
 * deer.max[20], #hostile.max[12] (empty: every creature keeps its usual numbers; see Mobs.canSpawn).
 */
const WOT_GAMERULES = {
    time: {
        speed: 1,          // how fast game time flows: 2 = days pass twice as fast, 0.5 = half as fast, 0 = it stands still
        cycle: true,       // false: the clock stops (the hour stays, and the weather and the crops wait with it)
    },
    weather: {
        cycle: true,       // false: no weather comes on its own (weather.set still starts one, and it ends as usual)
        lightning: true,   // false: storms never strike
    },
    entity: {
        spawning: true,    // monsters come on their own: zombies at night and in caves, orcs, goblins back to their camps
        animals: true,     // animals are topped up to their numbers as they're hunted
        max: 250,          // creatures in the world at once, every kind together: nothing spawns on its own past this
        caps: {},          // one creature type's or behaviour's own limit: { zombie: 30, deer: 20, '#hostile': 12 }
        evolution: 1,      // how fast enemies gather experience toward their next evolution (EVOLVE; 0 = they never evolve)
        scaling: 1,        // how much stronger enemies get as you level up (DANGER; 0 = they stay as they are)
    },
    survival: {
        hunger: 1,         // how fast hunger drains (0 = never)
        thirst: 1,         // how fast thirst drains (0 = never)
        regen: 1,          // how fast health comes back on its own (0 = never)
        damage: 1,         // damage the player takes from creatures and lightning (0 = none)
    },
    player: {
        immortal: false,   // true: the player can't die (health stops at 1)
        speed: 1,          // walking speed
        mining: 1,         // how fast timed work goes: mining, chopping, digging, tilling, laying foundations
    },
    death: {
        penalty: true,     // dying costs xp and skill levels (DEATH); false: it only sends you home
    },
    world: {
        growth: 1,         // how fast crops and wild plants grow
        regrowth: true,    // natural blocks grow back where they were taken (Regrowth)
        xp: 1,             // experience gained
        drops: 1,          // how many items blocks and creatures drop (1.5 = half as many again, rounded by chance)
    },
};
/** The range of a number rule (int: whole numbers only). A number rule left out here takes any number from 0 up. */
const GAMERULE_LIMITS = {
    'time.speed':      { min: 0, max: 100 },
    'entity.max':      { min: 0, max: 1000, int: true },
    'entity.caps':     { min: 0, max: 1000, int: true },   // each limit in it
    'entity.evolution':{ min: 0, max: 100 },
    'entity.scaling':  { min: 0, max: 10 },
    'survival.hunger': { min: 0, max: 20 },
    'survival.thirst': { min: 0, max: 20 },
    'survival.regen':  { min: 0, max: 100 },
    'survival.damage': { min: 0, max: 100 },
    'player.speed':    { min: 0.1, max: 5 },
    'player.mining':   { min: 0.1, max: 100 },
    'world.growth':    { min: 0, max: 100 },
    'world.xp':        { min: 0, max: 100 },
    'world.drops':     { min: 0, max: 20 },
};

const GameRules = {
    /** WOT_GAMERULES as written above: what a new world starts with and what reset puts back. */
    defaults: JSON.parse(JSON.stringify(WOT_GAMERULES)),
    /** Rules that hold an object of their own (a limit per creature) instead of one value. */
    OBJECT_RULES: ['entity.caps'],
    _paths: null,
    /** Every rule's path, in the order WOT_GAMERULES lists them ('time.speed', 'time.cycle', 'weather.cycle'...). */
    paths(){
        if(this._paths) return this._paths;
        const out = [], walk = (o, pre) => {
            for(const [k, v] of Object.entries(o)){
                const p = pre ? pre + '.' + k : k;
                if(v && typeof v === 'object' && !Array.isArray(v) && !this.OBJECT_RULES.includes(p)) walk(v, p);
                else out.push(p);
            }
        };
        walk(this.defaults, '');
        return this._paths = out;
    },
    has(path){ return this.paths().includes(path); },
    _at(root, path){ return String(path).split('.').reduce((o, k) => o == null || typeof o !== 'object' ? undefined : o[k], root); },
    /** A rule's value now (undefined when there's no such rule). */
    get(path){ return this._at(WOT_GAMERULES, path); },
    default(path){ return this._at(this.defaults, path); },
    /** A number rule (fallback when it isn't a number). */
    num(path, fallback = 1){ const v = Number(this.get(path)); return Number.isFinite(v) ? v : fallback; },
    /** A switch (fallback when it isn't one: a switch left out of WOT_GAMERULES stays as the game always was). */
    on(path, fallback = true){ const v = this.get(path); return typeof v === 'boolean' ? v : fallback; },
    /** 'bool' | 'number' | 'object' (entity.caps). */
    type(path){ const d = this.default(path); return typeof d === 'boolean' ? 'bool' : typeof d === 'number' ? 'number' : 'object'; },
    limits(path){ return GAMERULE_LIMITS[path] || null; },
    /** Change a rule: true / false for a switch, a number in its range for a number rule. { ok, old, value } or { ok:false, why: 'unknown' | 'type' | 'range' }. */
    set(path, value){
        if(!this.has(path) || this.OBJECT_RULES.includes(path)) return { ok:false, why:'unknown' };
        const type = this.type(path), old = this.get(path);
        if(type === 'bool'){
            if(typeof value !== 'boolean') return { ok:false, why:'type', type };
        } else {
            value = Number(value);
            if(!Number.isFinite(value)) return { ok:false, why:'type', type };
            const L = this.limits(path) || { min: 0, max: Infinity };
            if(L.int) value = Math.round(value);
            if(value < L.min || value > L.max) return { ok:false, why:'range', limits: L };
        }
        this._put(path, value);
        return { ok:true, old, value };
    },
    _put(path, value){
        const keys = path.split('.'), last = keys.pop();
        let o = WOT_GAMERULES;
        for(const k of keys){ if(!o[k] || typeof o[k] !== 'object') o[k] = {}; o = o[k]; }
        o[last] = value;
    },
    reset(path){ this._put(path, JSON.parse(JSON.stringify(this.default(path) ?? null))); },
    resetAll(){ for(const p of this.paths()) this.reset(p); },
    isDefault(path){ return JSON.stringify(this.get(path)) === JSON.stringify(this.default(path)); },

    /* ----- creature limits (entity.caps): <creature>.max[n] in the console ----- */
    /** The limit of a creature type ('zombie') or behaviour ('#hostile'), or null when it has none of its own. */
    capOf(key){ const c = this.get('entity.caps'), v = c && typeof c === 'object' ? c[key] : undefined; return typeof v === 'number' && Number.isFinite(v) ? v : null; },
    setCap(key, n){
        const L = this.limits('entity.caps');
        n = Number(n);
        if(!Number.isFinite(n)) return { ok:false, why:'type' };
        n = Math.round(n);
        if(n < L.min || n > L.max) return { ok:false, why:'range', limits: L };
        let caps = this.get('entity.caps');
        if(!caps || typeof caps !== 'object'){ caps = {}; this._put('entity.caps', caps); }
        const old = this.capOf(key);
        caps[key] = n;
        return { ok:true, old, value: n };
    },
    clearCap(key){ const c = this.get('entity.caps'); if(c && typeof c === 'object') delete c[key]; },

    /* ----- saves ----- */
    /** For the save file (SaveGame.capture). */
    capture(){ return JSON.parse(JSON.stringify(WOT_GAMERULES)); },
    /** From a save (SaveGame.apply): the defaults, with every saved rule that's still a rule laid over them. */
    load(saved){
        this.resetAll();
        if(!saved || typeof saved !== 'object') return;
        for(const p of this.paths()){
            if(this.OBJECT_RULES.includes(p)) continue;
            const v = this._at(saved, p);
            if(v !== undefined) this.set(p, v);   // (a value of the wrong kind or out of range keeps the default)
        }
        const caps = this._at(saved, 'entity.caps');
        if(caps && typeof caps === 'object') for(const [k, n] of Object.entries(caps)) this.setCap(k, n);
    },
};

/** The creature groups ('#' names) the console knows: every creature, or one behaviour ('#animal' = passive and neutral ones). */
const CREATURE_GROUPS = ['entity', 'creature', 'hostile', 'passive', 'neutral', 'animal'];
/** The behaviour groups a creature type is in: 'hostile', or 'passive' / 'neutral' plus 'animal'. */
function creatureGroups(def){ const b = def && def.behaviour; return !b ? [] : b === 'hostile' ? [b] : [b, 'animal']; }


/* ---------------------------------------------------------------------
 * 2. Game numbers
 * --------------------------------------------------------------------- */
/**
 * WOT_GAME_NUMBERS: what has happened in the world, counted (its statistics). The game adds to them as it goes:
 * GameNumbers.moment hears every moment the game reports (TheayaAudio.emit: kills, deaths, crafting, farming,
 * fishing...), and a few are counted where they happen (damage, walking, play time). Every save keeps them.
 * The admin console reads and changes them: numbers (all of them), numbers.kills (one group), numbers.kills.zombie[10].
 * The values written here are what a new world starts with. `kills` gets a count per creature type the first time one
 * of them is killed (kills.zombie).
 */
const WOT_GAME_NUMBERS = {
    time:    { played: 0, days: 0 },        // seconds played in this world (not while paused), new days it lived through
    player:  { deaths: 0, levelups: 0, walked: 0, damageTaken: 0, damageDealt: 0 },   // walked: cells
    kills:   { total: 0 },                  // creatures the player killed, and one count per type
    blocks:  { mined: 0, placed: 0 },
    items:   { crafted: 0, eaten: 0, used: 0, dropped: 0 },   // used: eaten, drunk or used on yourself (bandages)
    farming: { tilled: 0, planted: 0, watered: 0, harvested: 0 },
    fishing: { casts: 0, caught: 0, junk: 0 },
    world:   { weathers: 0, lightning: 0, evolutions: 0 },  // weathers that came, lightning strikes, creatures that evolved
    console: { commands: 0 },               // admin console commands run in this world
};

const GameNumbers = {
    /** WOT_GAME_NUMBERS as written above: what a new world starts with and what reset goes back to. */
    zero: JSON.parse(JSON.stringify(WOT_GAME_NUMBERS)),
    /** Groups that take new counts as they come (one per creature type). */
    OPEN: ['kills'],
    _day: null,
    groups(){ return Object.keys(WOT_GAME_NUMBERS); },
    /** Every count's path ('time.played', 'kills.total', 'kills.zombie'...). */
    paths(){ const out = []; for(const [g, o] of Object.entries(WOT_GAME_NUMBERS)) for(const k of Object.keys(o)) out.push(g + '.' + k); return out; },
    _split(path){ const p = String(path).split('.'); return p.length === 2 && p[0] && p[1] ? p : null; },
    /** Can this count be there? (one that is, or a new one in an open group: kills.<creature>) */
    canHave(path){
        const p = this._split(path), o = p && WOT_GAME_NUMBERS[p[0]];
        return !!o && /^[A-Za-z_][A-Za-z0-9_]*$/.test(p[1]) && (p[1] in o || this.OPEN.includes(p[0]));
    },
    get(path){ const p = this._split(path), o = p && WOT_GAME_NUMBERS[p[0]], v = o ? o[p[1]] : undefined; return typeof v === 'number' && Number.isFinite(v) ? v : 0; },
    /** Set a count (never below 0). False when it can't be there. */
    set(path, n){
        n = Number(n);
        if(!this.canHave(path) || !Number.isFinite(n)) return false;
        const [g, k] = this._split(path);
        WOT_GAME_NUMBERS[g][k] = Math.max(0, n);
        return true;
    },
    add(path, n = 1){ return this.set(path, this.get(path) + (Number(n) || 0)); },
    /** Back to what a new world starts with: one count, one group, or everything (no path). */
    reset(path = null){
        if(!path){ for(const g of Object.keys(WOT_GAME_NUMBERS)) delete WOT_GAME_NUMBERS[g]; Object.assign(WOT_GAME_NUMBERS, JSON.parse(JSON.stringify(this.zero))); return true; }
        if(WOT_GAME_NUMBERS[path] && !path.includes('.')){ WOT_GAME_NUMBERS[path] = JSON.parse(JSON.stringify(this.zero[path] || {})); return true; }
        if(!this.canHave(path)) return false;
        const [g, k] = this._split(path);
        if(this.zero[g] && k in this.zero[g]) WOT_GAME_NUMBERS[g][k] = this.zero[g][k]; else delete WOT_GAME_NUMBERS[g][k];
        return true;
    },
    /** A moment the game reported (TheayaAudio.emit, see AUDIO_MOMENTS): count what it was. who = 'player', a creature or a block. */
    moment(name, who, data){
        data = data || {};
        const me = who === 'player' || (typeof player !== 'undefined' && who === player);
        switch(name){
            case 'die':
                if(me) this.add('player.deaths');
                else if(who && who.def && who.type && data.byPlayer){ this.add('kills.total'); this.add('kills.' + who.type); }
                break;
            case 'levelup': this.add('player.levelups', data.ups || 1); break;
            case 'craft':   this.add('items.crafted', data.count || 1); break;
            case 'eat':     this.add('items.eaten'); break;
            case 'use':     this.add('items.used'); break;
            case 'drop':    this.add('items.dropped'); break;
            case 'place':   this.add('blocks.placed'); break;
            case 'mined':   this.add('blocks.mined'); break;
            case 'till':    this.add('farming.tilled'); break;
            case 'plant':   this.add('farming.planted'); break;
            case 'water':   this.add('farming.watered'); break;
            case 'harvest': this.add('farming.harvested'); break;
            case 'cast':    this.add('fishing.casts'); break;
            case 'catch':   this.add((data.tags || []).includes('junk') ? 'fishing.junk' : 'fishing.caught'); break;
            case 'lightning': this.add('world.lightning'); break;
            case 'evolve':    this.add('world.evolutions'); break;
        }
    },
    /** Every game tick that the world runs (gameTick): play time, and the days going by. */
    tick(dt){
        this.add('time.played', dt);
        const d = typeof Clock !== 'undefined' ? Clock.dayIndex : null;
        if(this._day != null && d > this._day) this.add('time.days');
        this._day = d;
    },
    /** For the save file (SaveGame.capture). */
    capture(){ return JSON.parse(JSON.stringify(WOT_GAME_NUMBERS)); },
    /** From a save (SaveGame.apply, at its end): a new world's numbers, with every saved count laid over them. */
    load(saved){
        this.reset();
        this._day = null;
        if(!saved || typeof saved !== 'object') return;
        for(const [g, o] of Object.entries(saved)) if(o && typeof o === 'object') for(const [k, n] of Object.entries(o)) this.set(g + '.' + k, n);
    },
};
// Every moment the game reports goes through TheayaAudio.emit (world_of_theaya_sounds.js), which plays its sounds.
// GameNumbers hears each one first, sounds on or off.
if(typeof TheayaAudio !== 'undefined'){
    const playSounds = TheayaAudio.emit;
    TheayaAudio.emit = function(name, who = null, data = {}){
        try { GameNumbers.moment(name, who, data); } catch(e){ console.warn('GameNumbers:', e); }
        return playSounds.call(this, name, who, data);
    };
}


/* ---------------------------------------------------------------------
 * 3. The command language: reading a command line
 *   The sound triggers' language (wot_audio_commands.txt): subject.step[filter].step, #groups, A & B, A | B, !A,
 *   A@B, comparisons and ( ). A command line also takes negative numbers (player.teleport[-1, 4]) and "quoted text"
 *   in a filter. The trees are the triggers' trees ({ type:'chain', steps:[ { name, tag, filter } ], pos }...); a
 *   filter item can also be { value:'text', str:true }.
 * --------------------------------------------------------------------- */
class consoleCommandError extends Error {
    /** code = what's wrong (its text is THEAYA_TEXT 'console.read.<code>'), vars = for that text, pos = where (0-based). */
    constructor(code, vars, pos, source){
        super(`${code} at character ${pos + 1} in console command "${source}"`);
        this.name = 'consoleCommandError';
        this.code = code; this.vars = vars || {}; this.pos = pos; this.source = source;
    }
}
/** A command line -> tokens { t, v, pos } (t: 'name', 'num', 'str', 'cmp' or the symbol itself). */
function _consoleTokens(src){
    const out = [];
    let i = 0;
    const valueCanStart = () => { const p = out[out.length - 1]; return !p || ['[', ',', '(', 'cmp', '&', '|', '!', '@'].includes(p.t); };
    while(i < src.length){
        const c = src[i];
        if(/\s/.test(c)){ i++; continue; }
        const two = src.slice(i, i + 2);
        if(two === '>=' || two === '<=' || two === '==' || two === '!='){ out.push({ t:'cmp', v:two, pos:i }); i += 2; continue; }
        if(c === '>' || c === '<'){ out.push({ t:'cmp', v:c, pos:i }); i++; continue; }
        if(c === '='){   // time.speed = 2: values go in brackets
            const left = src.slice(0, i).trim(), right = src.slice(i + 1).trim();
            throw new consoleCommandError('equals', { fix: right ? `${left}[${right}]` : left + '[...]' }, i, src);
        }
        if('#.[],!&|@()'.includes(c)){ out.push({ t:c, v:c, pos:i }); i++; continue; }
        if(c === '"' || c === "'"){
            let j = i + 1, s = '';
            while(j < src.length && src[j] !== c){ if(src[j] === '\\' && j + 1 < src.length) j++; s += src[j]; j++; }
            if(j >= src.length) throw new consoleCommandError('quote', {}, i, src);
            out.push({ t:'str', v:s, pos:i });
            i = j + 1;
            continue;
        }
        const rest = src.slice(i);
        let m = (c === '-' && valueCanStart() ? /^-\d+(?:\.\d+)?/ : /^\d+(?:\.\d+)?/).exec(rest);
        if(m){ out.push({ t:'num', v:Number(m[0]), pos:i }); i += m[0].length; continue; }
        m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(rest);
        if(m){ out.push({ t:'name', v:m[0], pos:i }); i += m[0].length; continue; }
        throw new consoleCommandError('char', { what: c }, i, src);
    }
    return out;
}
/** Reads one command line into a tree. Throws consoleCommandError when it can't. */
function readConsoleCommand(src){
    src = String(src ?? '');
    const tk = _consoleTokens(src);
    let k = 0;
    const is = (t, ahead = 0) => !!tk[k + ahead] && tk[k + ahead].t === t;
    const shown = () => !tk[k] ? '' : tk[k].t === 'str' ? `"${tk[k].v}"` : String(tk[k].v);
    const fail = (code, vars) => { throw new consoleCommandError(code, vars, tk[k] ? tk[k].pos : src.length, src); };
    const expect = (t, what) => { if(!is(t)) fail(tk[k] ? 'close' : 'closeEnd', { what }); return tk[k++]; };

    const list = (type, op, next) => {
        const items = [next()];
        while(is(op)){ k++; items.push(next()); }
        return items.length === 1 ? items[0] : { type, items };
    };
    const or  = () => list('or', '|', and);
    const and = () => list('and', '&', unary);
    function unary(){
        if(is('!')){ k++; return { type:'not', expr: unary() }; }
        return at();
    }
    function at(){
        let n = compare();
        while(is('@')){ k++; n = { type:'at', target: n, context: compare() }; }
        return n;
    }
    function compare(){
        const left = primary();
        if(!is('cmp')) return left;
        const op = tk[k++].v;
        if(!is('num')) fail('number', { op });
        return { type:'compare', op, left, right: tk[k++].v };
    }
    let inFilter = 0;   // > 0 while reading a filter's items, where a bare number or text is allowed
    function primary(){
        if(is('(')){ k++; const n = or(); expect(')', ')'); return n; }
        if(inFilter && is('num')) return { type:'number', value: tk[k++].v };
        if(inFilter && is('str')) return { type:'string', value: tk[k++].v };
        const pos = tk[k] ? tk[k].pos : src.length;
        const steps = [step()];
        while(is('.')){ k++; steps.push(step()); }
        return { type:'chain', steps, pos };
    }
    function step(){
        const tag = is('#') ? (k++, true) : false;
        if(!is('name')) fail(tk[k] ? 'name' : 'nameEnd', { what: shown() });
        const name = tk[k++].v;
        let filter = null;
        if(is('!') && is('[', 1)){ k++; filter = { negate:true, items: filterItems() }; }
        else if(is('[')) filter = { negate:false, items: filterItems() };
        return { name, tag, filter };
    }
    // a filter item: a name, #name, !name, a number or "text" stays flat ({ value, tag, not, str }); anything else is a whole condition ({ expr })
    const bare = n => n.type === 'chain' && n.steps.length === 1 && !n.steps[0].filter;
    function filterItem(n){
        if(n.type === 'number') return { value: n.value, tag: false, not: false };
        if(n.type === 'string') return { value: n.value, tag: false, not: false, str: true };
        if(bare(n)) return { value: n.steps[0].name, tag: n.steps[0].tag, not: false };
        if(n.type === 'not' && bare(n.expr)) return { value: n.expr.steps[0].name, tag: n.expr.steps[0].tag, not: true };
        return { expr: n };
    }
    function filterItems(){
        expect('[', '[');
        inFilter++;
        const items = [];
        for(;;){
            if(is(']') || !tk[k]) fail('item');
            items.push(filterItem(or()));
            if(!is(',')) break;
            k++;
        }
        inFilter--;
        expect(']', ']');
        return items;
    }

    if(!tk.length) fail('empty');
    const tree = or();
    if(k < tk.length) fail('unexpected', { what: shown() });
    return tree;
}


/* ---------------------------------------------------------------------
 * 4. Commands
 *   CONSOLE_COMMANDS: subject -> { show(ctx, sel), filter (the arg type a filter on the subject names), steps }.
 *   A step is one of
 *     value  { get(ctx, sel), set(v, ctx, sel), type, min, max, add?, reset? }   x shows it, x[v] / x.set[v] sets it,
 *            x.add[n] adds to it, x.reset puts it back (when it has reset)
 *     verb   { args: [[name, type, default], ...], run(args, ctx, sel) }           x[args] does it (no default = needed)
 *     group  { steps, show }                                                       more steps under it
 *     pick   { of: type, steps, show }                                             x[thing] picks one, then its steps
 *   Every run / show / get says what happened with ctx.say(text, color) and returns its result: truthy = it worked
 *   (or the condition holds), so `A & B` runs B only after A worked. It throws consoleFail when it can't do it.
 *   sel = { head (the subject's step), filter (the subject's filter), path, pick }; ctx.where = what '@' named
 *   ({ cell, point, range }). The help text of each one is THEAYA_TEXT 'console.cmd.<path>' (help[...]).
 * --------------------------------------------------------------------- */
/** Output colors. */
const CC = { cmd:'#8fd0ff', ok:'#8fe39a', info:'#dfe6f0', value:'#ffe38a', warn:'#ffb070', err:'#ff8a7a', dim:'#8a93a6', head:'#ffd75e' };

/** A command that can't do what it was asked: its text (already in the player's language) is printed, and the line stops. */
class consoleFail extends Error {
    constructor(text){ super(text); this.name = 'consoleFail'; this.text = text; }
}
const _cfail = (key, vars) => { throw new consoleFail(T(key, vars)); };
/** A value as the console prints it: numbers with at most 2 decimals, true / false, '-' for nothing. */
const _cfmt = v => typeof v === 'number' ? (Number.isFinite(v) ? String(Math.round(v * 100) / 100) : String(v)) : v == null ? '-' : String(v);
/** A filter item as a plain value: a number, a name ('#tag' and '!name' keep their mark) or "quoted text". */
function _citem(it){
    if(!it) return undefined;
    if(it.expr) _cfail('console.err.notValue', { what: ConsoleRun.text(it.expr) });
    if(typeof it.value === 'number') return it.value;
    return it.str ? it.value : (it.not ? '!' : '') + (it.tag ? '#' : '') + it.value;
}
function _cnum(v, what){ const n = typeof v === 'number' ? v : Number(v); if(!Number.isFinite(n)) _cfail('console.err.notNumber', { value: _cfmt(v), what }); return n; }
function _cbool(v, what){
    if(v === true || v === false) return v;
    const s = String(v).toLowerCase();
    if(['true', 'on', 'yes', '1'].includes(s)) return true;
    if(['false', 'off', 'no', '0'].includes(s)) return false;
    _cfail('console.err.notBool', { value: _cfmt(v), what });
}
const _cchoice = (v, list, what) => list.includes(v) ? v : _cfail('console.err.noChoice', { value: _cfmt(v), what, known: list.join(', ') });
const TIME_NAMES = ['dawn', 'noon', 'dusk', 'midnight'];
const BLOCK_TYPES = ['wood', 'stone', 'soil', 'crop', 'torch', 'workbench', 'glass', 'chest', 'container', 'campfire'];   // '#' types (TheayaAudio.blockIs; #campfire: a block's plain tag)

/**
 * What a command's argument can be: read(value, name) checks it and turns it into what the command uses (or fails),
 * options() lists what Tab completes it with, label is how help writes it.
 */
const CONSOLE_ARGS = {
    number:     { label:'n', read: (v, w) => _cnum(v, w) },
    int:        { label:'n', read: (v, w) => Math.round(_cnum(v, w)) },
    count:      { label:'n', read: (v, w) => { const n = Math.round(_cnum(v, w)); return n >= 1 ? n : _cfail('console.err.atLeast', { what: w, min: 1 }); } },
    bool:       { label:'true|false', read: (v, w) => _cbool(v, w), options: () => ['true', 'false'] },
    text:       { label:'"text"', read: v => String(v) },
    item:       { label:'item', read: v => Items.has(v) ? v : _cfail('console.err.noItem', { id: _cfmt(v) }), options: () => [...Items.defs.keys()] },
    itemKey:    { label:'item|#tag', read: v => String(v).startsWith('#') || Items.has(v) ? v : _cfail('console.err.noItem', { id: _cfmt(v) }), options: () => [...Items.defs.keys()] },
    block:      { label:'block|none', read: v => v === 'none' ? null : Blocks.get(v) ? v : _cfail('console.err.noBlock', { id: _cfmt(v) }), options: () => ['none', ...Object.keys(Blocks.defs)] },
    blockKey:   { label:'block|#type', read: v => String(v), options: () => [...BLOCK_TYPES.map(t => '#' + t), ...Object.keys(Blocks.defs)] },
    ground:     { label:'ground', read: (v, w) => _cchoice(v, Object.keys(groundTypes), w), options: () => Object.keys(groundTypes) },
    creature:   { label:'creature', read: (v, w) => _cchoice(v, Object.keys(CREATURES), w), options: () => Object.keys(CREATURES) },
    mobFilter:  { label:'type|behaviour|ai|role', read: v => String(v), options: () => _cmobWords() },
    weather:    { label:'weather', read: (v, w) => _cchoice(v, ['clear', ...Object.keys(_weatherControl)], w), options: () => ['clear', ...Object.keys(_weatherControl)] },
    skill:      { label:'skill', read: (v, w) => _cchoice(v, Object.keys(Skills.defs), w), options: () => Object.keys(Skills.defs) },
    // (the levels the setting can be: Despair is only a new world's, from the New Game screen)
    difficulty: { label:'difficulty', read: (v, w) => _cchoice(v, Difficulty.levels, w), options: () => Difficulty.levels },
    armorSet:   { label:'set', read: (v, w) => _cchoice(v, Object.keys(ARMOR_SETS), w), options: () => Object.keys(ARMOR_SETS) },
    hour:       { label:'hour|dawn|noon|dusk|midnight', options: () => TIME_NAMES,
                  read: (v, w) => typeof v === 'number' ? (v >= 0 && v <= 24 ? v : _cfail('console.err.range', { what: w, min: 0, max: 24 })) : _cchoice(v, TIME_NAMES, w) },
    overflow:   { label:'trash|push|pop', read: (v, w) => _cchoice(v, ['trash', 'push', 'pop'], w), options: () => ['trash', 'push', 'pop'] },
    place:      { label:'x|spawn|home|mouse', read: (v, w) => typeof v === 'number' ? v : _cchoice(v, ['spawn', 'home', 'mouse'], w), options: () => ['spawn', 'home', 'mouse'] },
    structure:  { label:'id', read: (v, w) => _cchoice(v, Object.keys(STRUCTURES), w), options: () => Object.keys(STRUCTURES) },
    structList: { label:'all|exist', read: (v, w) => _cchoice(v, ['all', 'exist'], w), options: () => ['all', 'exist'] },
    spawnHow:   { label:'natural|force', read: (v, w) => _cchoice(v, ['natural', 'force'], w), options: () => ['natural', 'force'] },
    help:       { label:'command', read: v => v, options: () => ConsoleRun.topNames() },
};
/** A verb's arguments from its filter, by its spec [[name, type, default], ...] (no default: it has to be given). */
function _cargs(spec, filter, usage){
    const items = filter ? filter.items : [];
    if(filter && filter.negate) _cfail('console.err.negated', { usage });
    if(items.length > spec.length) _cfail('console.err.tooMany', { usage });
    return spec.map(([name, type, dflt], i) => {
        if(i >= items.length){ if(dflt === undefined) _cfail('console.err.needs', { usage }); return dflt; }
        return CONSOLE_ARGS[type].read(_citem(items[i]), name);
    });
}

const _cval   = (get, set, type = 'number', more = {}) => Object.assign({ kind:'value', get, set, type }, more);
const _cverb  = (args, run, more = {}) => Object.assign({ kind:'verb', args, run }, more);
const _cgroup = (steps, show, more = {}) => Object.assign({ kind:'group', steps, show }, more);
const _cday   = () => Math.max(1, Clock.dayIndex - Clock.startDay + 1);
const _chere  = () => { const pc = playerCell(); if(!pc) _cfail('console.err.noPlayer'); return pc; };
const _cname  = id => `${nameOf(id)} (${id})`;
const _cstack = it => T('item.count', { n: it.count, name: nameOf(it.id) });

/* ----- the player ----- */
/** A new level number, with the max health the levels in between give or take (XP.healthPerLevel), no skill picks. */
function _csetLevel(v){
    const d = v - Levels.level;
    Levels.level = v;
    Levels.xp = Math.min(Levels.xp, Levels.need() * 0.999);
    player.maxHealth = Math.max(1, player.maxHealth + XP.healthPerLevel * d);
    player.health = Math.max(1, Math.min(player.maxHealth, player.health + Math.max(0, XP.healthPerLevel * d)));
}
/** A skill / upgrade to exactly `n` (through Skills.take / lose, so what a level gives comes and goes with it). */
function _csetSkill(id, n, ctx){
    const d = Skills.defs[id], want = Math.max(0, Math.min(d.max, Math.round(n)));
    while(Skills.level(id) < want) if(!Skills.take(id)) break;
    while(Skills.level(id) > want){
        if(Skills.level(id) > 1){ Skills.lose(id); continue; }
        delete Skills.levels[id];   // (Skills.lose stops at level 1: the last one comes off here)
        if(d.onLose) d.onLose(0);
    }
    ctx.say(T('console.skill.set', { name: d.name, level: Skills.level(id), max: d.max }), CC.ok);
    return true;
}
/** Exactly n xp (no skill or gamerule bonus), with every level-up it brings (and their skill picks). */
function _cgiveXp(n, ctx){
    const before = Levels.level;
    gainXp(n, '', true);
    ctx.say(T('console.xp.gained', { n: _cfmt(n), level: Levels.level }) + (Levels.level > before ? T('console.xp.levels', { n: Levels.level - before }) : ''), CC.ok);
    return true;
}
/** Every item the player carries and wears (inventory slot order, then the armor). */
function _citems(){
    const inv = player.inventory, out = [];
    for(let s = 1; s <= inv.slots; s++) if(inv[s]) out.push(inv[s]);
    for(const s of ARMOR_SLOTS){ const it = player.gear[s].getSlot(0); if(it) out.push(it); }
    return out;
}
const _cheld = () => heldItem() || _cfail('console.err.emptyHand');
/** Moves the player to cell c (or the nearest free cell around it): jobs, fights, the fishing line and the boat end there. */
function _cteleport(c, ctx){
    if(!c || !Theaya.zone.inBounds(c.x, c.y)) _cfail('console.err.outside', { x: c ? c.x : '?', y: c ? c.y : '?' });
    const spot = Hex.disc(c, 4).find(q => Theaya.zone.inBounds(q.x, q.y) && isPassable(q.x, q.y) && !Mobs.occ.has(cellIndex(q.x, q.y))
        && !(groundAt(q.x, q.y) || {}).water);   // (on land: a boat would have to come along)
    if(!spot) _cfail('console.err.blocked', { x: c.x, y: c.y });
    Act.job = null; Act.combat = null;
    reelIn(true);
    if(Boat.aboard) setBoating(false);
    areaZones.home.stopMove(player);
    if(!areaZones.home.move(player, spot.x, spot.y)) _cfail('console.err.blocked', { x: spot.x, y: spot.y });
    ctx.say(T('console.player.teleported', { x: spot.x, y: spot.y }), CC.ok);
    return true;
}
/** The player's cell for an '@' place word (teleport@mouse and the like). */
function _cplaceCell(word){
    if(word === 'spawn') return { x: Theaya.spawn.x, y: Theaya.spawn.y };
    if(word === 'home'){ const h = heartSpawnCell(); return h || _cfail('console.err.noHome'); }
    if(word === 'mouse'){ const c = areaZones.home.toCell(mouse.x, mouse.y); return c || _cfail('console.err.noMouseCell'); }
    return null;
}

/* ----- creatures ----- */
/** Everything a creature filter can name: types, behaviours, AI levels, roles. */
function _cmobWords(){
    const roles = new Set();
    for(const d of Object.values(CREATURES)) for(const r of Object.keys(d.roles || {})) roles.add(r);
    return [...Object.keys(CREATURES), 'hostile', 'passive', 'neutral', 'animal', 'dark', ...MOB_AI.levels, ...roles];
}
/** Is creature m a `name`? (its type, behaviour, 'animal', 'dark', its AI level or its role) */
function _cmobIs(m, name){
    const d = m.def;
    return m.type === name || d.behaviour === name || m.ai === name || (m.role != null && m.role === name)
        || name === 'creature' || name === 'entity' || (name === 'animal' && creatureGroups(d).includes('animal')) || (name === 'dark' && !!d.dark);
}
function _cmobFilter(filter, m){
    if(!filter) return true;
    const any = filter.items.some(it => {
        if(it.expr) _cfail('console.err.notValue', { what: ConsoleRun.text(it.expr) });
        const r = _cmobIs(m, String(it.value));
        return it.not ? !r : r;
    });
    return filter.negate ? !any : any;
}
/** The creatures a selection names: its type or group, its filter, and '@' (a range around the place, or the one at the mouse). */
function _cmobs(sel, ctx){
    const h = sel.head, w = ctx.where || {};
    let list = Mobs.list.filter(m => m.alive && (h.tag ? (h.name === 'entity' || h.name === 'creature' || _cmobIs(m, h.name)) : m.type === h.name) && _cmobFilter(sel.filter, m));
    if(w.range != null){ const c = w.cell || _chere(); list = list.filter(m => hexDist(m, c) <= w.range); }
    else if(w.point){   // @mouse: the one nearest the mouse (within about a cell)
        let best = null, bd = HEX_W * 1.2;
        for(const m of list){ const d = Math.hypot(m.px - w.point.x, m.py - w.point.y); if(d < bd){ bd = d; best = m; } }
        list = best ? [best] : [];
    } else if(w.cell) list = list.filter(m => m.x === w.cell.x && m.y === w.cell.y);
    return list;
}
/** What a creature selection is called in messages: 'Zombie' or '#hostile' (with its filter). */
const _cmobsName = sel => (sel.head.tag ? '#' + sel.head.name : nameOf(sel.head.name)) + (sel.filter ? ConsoleRun.filterText(sel.filter) : '');
/** The entity.caps key of a selection: 'zombie' / '#hostile', or null for every creature (#creature / #entity: entity.max). */
function _ccapKey(sel){
    if(sel.filter) _cfail('console.err.capFilter', { what: _cmobsName(sel) });
    const h = sel.head;
    if(!h.tag) return h.name;
    return h.name === 'entity' || h.name === 'creature' ? null : '#' + h.name;
}
/** Free cells for n new creatures of a type, nearest `center` first (never the player's cell; around the player: 2+ cells away). */
function _cspawnSpots(type, center, n){
    const def = CREATURES[type], pc = playerCell(), out = [];
    const minR = pc && pc.x === center.x && pc.y === center.y ? 2 : 0;
    for(let r = minR; r <= 14 && out.length < n; r++) for(const c of Hex.ring(center, r)){
        if(out.length >= n) break;
        if(!Theaya.zone.inBounds(c.x, c.y) || Mobs.occ.has(cellIndex(c.x, c.y)) || (pc && pc.x === c.x && pc.y === c.y)) continue;
        if(def.mover !== 'bird' && !isPassable(c.x, c.y, def.mover)) continue;
        if(out.some(o => o.x === c.x && o.y === c.y)) continue;
        out.push(c);
    }
    return out;
}

/* ----- the world ----- */
/** Does the weather match a filter (weather[rain], weather[snow | hail])? The same check as the sound trigger weather[...]. */
const _cweatherIs = filter => TheayaAudio.matchFilter(filter, { type:'event', ev: { name:'weather', data: TheayaAudio.weatherNow() } });
function _cweatherText(){
    const W = Weather.current;
    let t = W ? T('console.weather.now', { name: Weather.name(), days: _cfmt(Math.max(0, (W.end - Clock.elapsed) / Clock.day)) }) : T('console.weather.clearNow');
    if(Weather.next) t += T('console.weather.next', { name: nameOf(Weather.next.type), days: _cfmt(Math.max(0, (Weather.next.start - Clock.elapsed) / Clock.day)) });
    return t;
}
/** A weather verb on weather[...]: only when the weather matches (else it says so and returns false). */
function _cweatherHolds(sel, ctx){
    if(!sel.filter || _cweatherIs(sel.filter)) return true;
    ctx.say(T('console.condition', { what: 'weather' + ConsoleRun.filterText(sel.filter), result: 'false', value: Weather.name() }), CC.warn);
    return false;
}
function _cweatherEnd(ctx, sel){
    if(!_cweatherHolds(sel, ctx)) return false;
    if(!Weather.current){ ctx.say(T('console.weather.already'), CC.warn); return false; }
    setWeather('clear');
    ctx.say(T('console.weather.ended'), CC.ok);
    return true;
}
/** Sets the clock: an hour (today, it can go back) or the next dawn / noon / dusk / midnight. */
function _csetHour(h){
    if(typeof h === 'number'){ setTime(h % 24); return; }
    const D = Clock.day, part = { dawn: 0, noon: 0.25, dusk: Clock.sunTime / D, midnight: 0.75 }[h];   // of a day, from its sunrise (06:00)
    let t = Clock.dayIndex * D + part * D;
    if(t <= Clock.elapsed) t += D;
    Clock.elapsed = t;
    Weather.lastDay = Clock.dayIndex;   // (as setTime: the jump doesn't roll the day's weather again)
}
/** The cells a cell command works on: cell[x, y], the '@' place or the cell under the mouse; @range[n] = all within n of it. */
function _ccells(sel, ctx){
    const w = ctx.where || {};
    let c;
    if(sel.filter){ const [x, y] = _cargs([['x', 'int'], ['y', 'int']], sel.filter, 'cell[x, y]'); c = { x, y }; }
    else if(w.cell) c = w.cell;
    else c = _cmouseCell();
    return _carea(c, ctx);
}
const _cmouseCell = () => areaZones.home.toCell(mouse.x, mouse.y) || _cfail('console.err.noMouseCell');
/** Cell c (it has to be on the map), and with @range[n] every cell within n of it (10 at most). */
function _carea(c, ctx){
    const w = ctx.where || {};
    if(!Theaya.zone.inBounds(c.x, c.y)) _cfail('console.err.outside', { x: c.x, y: c.y });
    const r = w.range != null ? Math.max(0, Math.min(10, Math.round(w.range))) : 0;
    return Hex.disc(c, r).filter(q => Theaya.zone.inBounds(q.x, q.y));
}
/**
 * Puts block `id` (null: none) on each of `cells`, in place of what's there, but never on top of the player (a block that
 * stops them) or on the boat the player is in. A queen's egg sac put on a spider nest is laid on it (b.nest, as Queens.lay
 * does: its brood lives there; only a sac on a nest hatches). Returns { n (cells changed), skipped }.
 */
function _cputBlock(cells, id){
    const def = id && Blocks.get(id), pc = playerCell();
    let n = 0, skipped = 0;
    for(const c of cells){
        if(def && pc && pc.x === c.x && pc.y === c.y && blocksMover(def, 'player')){ skipped++; continue; }   // not on top of the player
        if(boatHasPlayer(cellIndex(c.x, c.y))){ skipped++; continue; }
        setBlock(c.x, c.y, id);
        if(id === QUEEN.sac){
            const k = (Theaya.structures || []).findIndex(s => s.type === QUEEN.nest && !s.abandoned && hexDist(s, c) <= STRUCTURES[s.type].radius);
            if(k >= 0) Theaya.blocks[cellIndex(c.x, c.y)].nest = k;
        }
        n++;
    }
    return { n, skipped };
}
/** The one block id a block[...] filter names (block.place): an id, or a piece of one that only one block's id has (block[sac]: spider_egg_sac). */
function _cblockId(filter){
    const it = filter && filter.items.length === 1 && !filter.negate ? filter.items[0] : null;
    if(!it || it.expr || it.tag || it.not) _cfail('console.err.placeOne', { usage: 'block[id].place[x, y] / block[id].place@mouse' });
    const v = String(_citem(it));
    if(Blocks.get(v)) return v;
    const ids = Object.keys(Blocks.defs).filter(id => id.includes(v.toLowerCase()));
    if(ids.length === 1) return ids[0];
    if(ids.length) _cfail('console.err.blockWhich', { id: v, list: ids.slice(0, 12).join(', ') + (ids.length > 12 ? ', …' : '') });
    _cfail('console.err.noBlock', { id: v });
}
function _ccellText(c){
    const i = cellIndex(c.x, c.y), b = Theaya.blocks[i], m = Mobs.occ.get(i);
    const parts = [T('console.cell.at', { x: c.x, y: c.y }), b ? _cname(b.id) : T('console.cell.noBlock'), T('console.cell.ground', { ground: Theaya.ground[i] }),
        nameOf(Theaya.biome[i]), `${Math.round(temperatureAt(c.x, c.y))}°C`];
    if(isWaterCell(i)) parts.push(T('console.cell.water', { n: _cfmt(Theaya.water[i] ?? 0), max: WATER_UNITS }));
    if(Theaya.foundations.has(i)) parts.push(T('console.cell.foundation', { kind: Theaya.foundations.get(i) }));
    if(m) parts.push(T('console.cell.creature', { name: Mobs.nameOf(m), hp: _cfmt(m.hp), max: _cfmt(Mobs.maxHp(m)) }));
    return parts.join(' · ');
}
/** Block cells near the '@' place (default: the player) within its range (default r), whose block fits the filter. */
function _cblocks(sel, ctx, r){
    const w = ctx.where || {}, c = w.cell || _chere(), range = Math.max(0, Math.min(40, Math.round(w.range ?? r)));
    const out = [];
    for(const q of Hex.disc(c, range)){
        if(!Theaya.zone.inBounds(q.x, q.y)) continue;
        const i = cellIndex(q.x, q.y), b = Theaya.blocks[i];
        if(!b || boatHasPlayer(i)) continue;
        if(!sel.filter || TheayaAudio.matchFilter(sel.filter, { type:'block', id: b.id, def: Blocks.get(b.id), b })) out.push(i);
    }
    return { cells: out, range };
}
/** The structures in the world (camps, forts, nests) a structure selection names, with their index. */
const _cstructs = sel => (Theaya.structures || []).map((s, k) => ({ s, k })).filter(({ s }) => STRUCTURES[s.type] && (!sel.filter || TheayaAudio.matchFilter(sel.filter, s.type)));

/* ----- sounds (the audio command: ConsoleRun.audio) ----- */
/** What the audio command takes after the file, and their ranges: numbers on their own are volume, then rate; any of
 *  them can be named, name[n] (pitch and pan only so). */
const AUDIO_OPTS = { volume: { min: 0, max: 1 }, rate: { min: 0.25, max: 4 }, pitch: { min: 0.25, max: 4 }, pan: { min: -1, max: 1 } };
const _cword = s => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s);   // a name that can be a step (a folder of THEAYA_SOUNDS: audio.entity.wolf)
/** A name as it goes in a filter: as it is when it reads as one ('die.mp3', '#fist_1', 'atlas[2]'), else in quotes ("walk_#soil_loose.mp3"). */
const _cquote = s => /^#?[A-Za-z_]\w*(\.[A-Za-z_]\w*)*$|^atlas\[\d+\]$/.test(s) ? s : JSON.stringify(s);
/** How a folder of THEAYA_SOUNDS (its path) is written: audio.entity.wolf, or audio["<path>"] when a name in it isn't one word. */
const _caudioRef = path => !path ? 'audio' : path.split('/').every(_cword) ? 'audio.' + path.split('/').join('.') : `audio[${JSON.stringify(path)}]`;
/** What a folder of THEAYA_SOUNDS holds, in its order: { key, kind: 'folder' | 'file' | 'atlas', v } (an atlas's entries are
 *  'atlas', or 'atlas[1]', 'atlas[2]'... when it has more than one). */
function _caudioItems(tree){
    const out = [];
    for(const [k, v] of Object.entries(tree || {})){
        if(k === 'atlas' && Array.isArray(v)){
            const list = v.filter(_isSoundConfig);
            list.forEach((cfg, i) => out.push({ key: list.length > 1 ? `atlas[${i + 1}]` : 'atlas', kind:'atlas', v: cfg }));
            continue;
        }
        out.push({ key: k, kind: soundIsFolder(k, v) ? 'folder' : 'file', v });
    }
    return out;
}
/** Every path in THEAYA_SOUNDS, in quotes (Tab after audio[ : the whole-path form). */
function _caudioPaths(tree = THEAYA_SOUNDS, pre = '', out = []){
    for(const it of _caudioItems(tree)){
        out.push(JSON.stringify(pre + it.key));
        if(it.kind === 'folder') _caudioPaths(it.v, pre + it.key + '/', out);
    }
    return out;
}
/** A list for a message, cut after `max` names. */
const _clist = (names, max = 16) => !names.length ? T('key.none') : names.slice(0, max).join(', ') + (names.length > max ? ', …' : '');

const CONSOLE_COMMANDS = {
    player: {
        show(ctx){
            const p = player, pc = playerCell();
            if(!ctx.quiet) ctx.say(T('console.player.show', { hp: _cfmt(p.health), max: _cfmt(p.maxHealth), hunger: _cfmt(p.hunger), thirst: _cfmt(p.thirst),
                level: Levels.level, xp: _cfmt(Levels.xp), need: Levels.need(), x: pc ? pc.x : '?', y: pc ? pc.y : '?' }), CC.value);
            return true;
        },
        steps: {
            health:     _cval(() => player.health, v => { player.health = Math.max(0, Math.min(player.maxHealth, v)); }),
            maxHealth:  _cval(() => player.maxHealth, v => { player.maxHealth = v; player.health = Math.min(player.health, v); }, 'number', { min: 1, max: 100000 }),
            hunger:     _cval(() => player.hunger, v => { player.hunger = Math.max(0, Math.min(100, v)); }),
            thirst:     _cval(() => player.thirst, v => { player.thirst = Math.max(0, Math.min(100, v)); }),
            saturation: _cval(() => player.satruation, v => { player.satruation = Math.max(0, Math.min(SURVIVAL.saturationMax, v)); }),
            level:      _cval(() => Levels.level, v => _csetLevel(v), 'int', { min: 1, max: 1000 }),
            xp:         _cval(() => Levels.xp, v => { Levels.xp = Math.max(0, Math.min(Levels.need() * 0.999, v)); }, 'number', { add: (n, ctx) => _cgiveXp(n, ctx) }),
            heal: _cverb([], (a, ctx) => {
                Object.assign(player, { health: player.maxHealth, hunger: 100, thirst: 100, satruation: SURVIVAL.saturationMax, poison: null });
                ctx.say(T('console.player.healed'), CC.ok);
                return true;
            }),
            kill: _cverb([], (a, ctx) => { respawn(); ctx.say(T('console.player.killed'), CC.ok); return true; }),
            cure: _cverb([], (a, ctx) => { const was = !!player.poison; player.poison = null; ctx.say(T(was ? 'console.player.cured' : 'console.player.notPoisoned'), was ? CC.ok : CC.warn); return was; }),
            poison: _cverb([['dps', 'number'], ['seconds', 'number', 12]], ([dps, secs], ctx) => {
                player.poison = { left: Math.max(0.1, secs), dps: Math.max(0, dps) };
                ctx.say(T('console.player.poisoned', { dps: _cfmt(dps), secs: _cfmt(secs) }), CC.ok);
                return true;
            }),
            teleport: _cverb([['x', 'place', null], ['y', 'int', null]], ([x, y], ctx) => {
                if(typeof x === 'number'){
                    if(y == null) _cfail('console.err.needs', { usage: 'player.teleport[x, y]' });
                    return _cteleport({ x: Math.round(x), y }, ctx);
                }
                if(x) return _cteleport(_cplaceCell(x), ctx);
                if(ctx.where && ctx.where.cell) return _cteleport(ctx.where.cell, ctx);
                _cfail('console.err.needs', { usage: 'player.teleport[x, y] / player.teleport[spawn] / player.teleport@mouse' });
            }),
            give: _cverb([['item', 'item'], ['count', 'count', 1]], ([id, n], ctx) => {
                const left = giveItems(id, Math.min(n, 9999));
                if(left >= n) _cfail('console.inv.noRoom');
                ctx.say(T('console.inv.given', { items: T('item.count', { n: n - left, name: nameOf(id) }) }) + (left ? T('console.inv.leftOver', { n: left }) : ''), CC.ok);
                return true;
            }),
            repair: _cverb([], (a, ctx) => {
                let n = 0;
                for(const it of _citems()){ const d = it.get && it.get('durability'); if(d && d.value < d.max){ d.value = d.max; n++; } }
                ctx.say(T('console.player.repaired', { n }), n ? CC.ok : CC.warn);
                return n > 0;
            }),
            levelup: _cverb([['n', 'count', 1]], ([n], ctx) => {
                const before = Levels.level;
                for(let k = 0; k < Math.min(n, 200); k++) gainXp(Levels.need() - Levels.xp, '', true);
                ctx.say(T('console.player.leveled', { from: before, to: Levels.level }), CC.ok);
                return true;
            }),
            inventory: _cgroup({
                // the player's SurvivalInventory.append(item, slot, overflow): no slot = stacks first, then the first free slot
                append: _cverb([['item', 'item'], ['count', 'count', 1], ['slot', 'int', null], ['overflow', 'overflow', 'trash']], ([id, n, slot, overflow], ctx) => {
                    const inv = player.inventory, max = Items.maxStack(id), before = inv.countOf(id);
                    let pushed = null;
                    if(slot != null && slot !== 0){
                        if(slot < 1 || slot > inv.slots) _cfail('console.err.range', { what: 'slot', min: 1, max: inv.slots });
                        const was = inv[slot], r = inv.append(Items.create(id, Math.min(n, max)), slot, overflow);
                        if(r === false) _cfail('console.inv.noRoom');
                        if(r instanceof Item) inv.give(r);                                  // 'pop' hands back what was there: it goes into the backpack
                        else if(was && inv[slot] !== was && !was.canStackWith(inv[slot])) pushed = was;   // ('trash' / 'push': the engine keeps it in inv.trashed / inv.push)
                    } else {
                        for(let left = Math.min(n, 9999); left > 0; left -= max) if(!inv.append(Items.create(id, Math.min(left, max)))) break;
                    }
                    inv._changed({ event:'console' });
                    const added = inv.countOf(id) - before;
                    if(added <= 0 && !pushed) _cfail('console.inv.noRoom');
                    TheayaAudio.emit('ui', null, { what:'inventory', phase:'append', id });
                    const items = T('item.count', { n: Math.max(0, added), name: nameOf(id) });
                    ctx.say((slot ? T('console.inv.appendedSlot', { items, slot }) : T('console.inv.appended', { items }))
                        + (pushed ? T('console.inv.replaced', { items: _cstack(pushed), mode: overflow }) : ''), CC.ok);
                    return true;
                }),
                remove: _cverb([['item', 'itemKey'], ['count', 'count', null]], ([key, n], ctx) => {
                    const inv = player.inventory, have = inv.countOf(key);
                    if(!have){ ctx.say(T('console.inv.none', { item: Recipe.label(key) }), CC.warn); return false; }
                    const took = inv.take(key, n == null ? have : n);
                    ctx.say(T('console.inv.removed', { n: took, item: Recipe.label(key) }), CC.ok);
                    return took;
                }),
                clear: _cverb([], (a, ctx) => {
                    const inv = player.inventory;
                    let n = 0;
                    for(let s = 1; s <= inv.slots; s++) if(inv[s]){ inv[s] = null; n++; }
                    inv._changed({ event:'console' });
                    ctx.say(T('console.inv.cleared', { n }), CC.ok);
                    return true;
                }),
                count: _cverb([['item', 'itemKey']], ([key], ctx) => {
                    const n = player.inventory.countOf(key);
                    if(!ctx.quiet) ctx.say(T('console.inv.counted', { n, item: Recipe.label(key) }), CC.value);
                    return n;
                }),
            }, ctx => {
                const inv = player.inventory, lines = [];
                for(let s = 1; s <= inv.slots; s++) if(inv[s]) lines.push(T('console.inv.slot', { slot: s, items: _cstack(inv[s]), where: T(inv.isHotbarSlot(s) ? 'console.inv.hotbar' : 'console.inv.backpack') }));
                ctx.say(T('console.inv.title', { n: lines.length, slots: inv.slots }), CC.head);
                for(const l of lines) ctx.say('  ' + l, CC.info);
                return lines.length;
            }),
            hand: _cgroup({
                count:  _cval(() => _cheld().count, v => { const it = _cheld(); it.count = Math.max(1, Math.min(it.getMaxStack(), Math.round(v))); player.inventory._changed({ event:'console' }); }, 'int', { min: 1 }),
                repair: _cverb([], (a, ctx) => {
                    const it = _cheld(), d = it.get && it.get('durability');
                    if(!d) _cfail('console.err.noDurability', { item: nameOf(it.id) });
                    d.value = d.max;
                    ctx.say(T('console.hand.repaired', { item: nameOf(it.id) }), CC.ok);
                    return true;
                }),
                remove: _cverb([], (a, ctx) => { const it = _cheld(); player.inventory.removeRef(it); ctx.say(T('console.hand.removed', { items: _cstack(it) }), CC.ok); return true; }),
            }, ctx => {
                const it = heldItem();
                if(!it){ ctx.say(T('console.err.emptyHand'), CC.warn); return false; }
                const d = it.get && it.get('durability');
                ctx.say(T('console.hand.show', { items: _cstack(it), id: it.id, slot: GameUI.hotbar }) + (d ? T('console.hand.durability', { v: _cfmt(d.value), max: _cfmt(d.max) }) : ''), CC.value);
                return true;
            }),
            armor: _cgroup({
                set: _cverb([['set', 'armorSet']], ([id], ctx) => {
                    ARMOR_PIECES.forEach((p, k) => { const piece = ARMOR_SETS[id].pieces[k]; if(piece && Items.has(piece)) player.gear[p.slot].setSlot(0, Items.create(piece)); });
                    ctx.say(T('console.armor.set', { set: id }), CC.ok);
                    return true;
                }),
                clear: _cverb([], (a, ctx) => { for(const s of ARMOR_SLOTS) player.gear[s].setSlot(0, null); ctx.say(T('console.armor.cleared'), CC.ok); return true; }),
            }, ctx => {
                const worn = ARMOR_SLOTS.map(s => [s, player.gear[s].getSlot(0)]);
                ctx.say(T('console.armor.title', { def: playerDefense() }), CC.head);
                for(const [s, it] of worn) ctx.say(`  ${s}: ` + (it ? _cname(it.id) : T('key.none')), CC.info);
                return true;
            }),
            skill: { kind:'pick', of:'skill',
                show(ctx, sel){ const id = sel.pick, d = Skills.defs[id]; if(!ctx.quiet) ctx.say(T('console.value', { what: `player.skill[${id}]`, value: `${Skills.level(id)} / ${d.max}` }), CC.value); return Skills.level(id); },
                steps: {
                    set:   _cverb([['level', 'int']], ([n], ctx, sel) => _csetSkill(sel.pick, n, ctx)),
                    max:   _cverb([], (a, ctx, sel) => _csetSkill(sel.pick, Skills.defs[sel.pick].max, ctx)),
                    reset: _cverb([], (a, ctx, sel) => _csetSkill(sel.pick, 0, ctx)),
                },
            },
            skills: _cgroup({
                max:   _cverb([], (a, ctx) => { for(const id of Object.keys(Skills.defs)) _csetSkill(id, Skills.defs[id].max, { say(){} }); ctx.say(T('console.skills.maxed'), CC.ok); return true; }),
                reset: _cverb([], (a, ctx) => { for(const id of Object.keys(Skills.defs)) _csetSkill(id, 0, { say(){} }); ctx.say(T('console.skills.reset'), CC.ok); return true; }),
            }, ctx => {
                ctx.say(T('console.skills.title', { level: Levels.level }), CC.head);
                for(const [id, d] of Object.entries(Skills.defs)) ctx.say(`  ${id}: ${Skills.level(id)} / ${d.max}  (${d.name})`, Skills.level(id) ? CC.info : CC.dim);
                return true;
            }),
        },
    },

    // every creature type (zombie, bear...) and group (#hostile, #passive, #neutral, #animal, #creature, #entity) is this subject
    '#creature': {
        filter: 'mobFilter',
        show(ctx, sel){ return CONSOLE_COMMANDS['#creature'].steps.count.run([], ctx, sel); },
        steps: {
            count: _cverb([], (a, ctx, sel) => {
                const n = _cmobs(sel, ctx).length;
                if(!ctx.quiet) ctx.say(T('console.mobs.count', { what: _cmobsName(sel), n, all: Mobs.list.length }), CC.value);
                return n;
            }),
            list: _cverb([], (a, ctx, sel) => {
                const list = _cmobs(sel, ctx), pc = playerCell(), MAX = 40;
                ctx.say(T('console.mobs.count', { what: _cmobsName(sel), n: list.length, all: Mobs.list.length }), CC.head);
                for(const m of list.slice(0, MAX)) ctx.say('  ' + T('console.mobs.line', { name: Mobs.nameOf(m), id: m.id, x: m.x, y: m.y, hp: _cfmt(m.hp), max: _cfmt(Mobs.maxHp(m)),
                    ai: m.ai, role: m.role ? ' · ' + m.role : '', dist: pc ? hexDist(m, pc) : '?' }), CC.info);
                if(list.length > MAX) ctx.say('  ' + T('console.mobs.more', { n: list.length - MAX }), CC.dim);
                return list.length;
            }),
            kill: _cverb([], (a, ctx, sel) => {
                const list = _cmobs(sel, ctx);
                for(const m of list) Mobs.kill(m, false);
                ctx.say(T('console.mobs.killed', { n: list.length, what: _cmobsName(sel) }), list.length ? CC.ok : CC.warn);
                return list.length;
            }),
            remove: _cverb([], (a, ctx, sel) => {
                const list = _cmobs(sel, ctx);
                for(const m of list) Mobs.remove(m);
                ctx.say(T('console.mobs.removed', { n: list.length, what: _cmobsName(sel) }), list.length ? CC.ok : CC.warn);
                return list.length;
            }),
            heal: _cverb([], (a, ctx, sel) => {
                const list = _cmobs(sel, ctx);
                for(const m of list) m.hp = Mobs.maxHp(m);
                ctx.say(T('console.mobs.healed', { n: list.length, what: _cmobsName(sel) }), list.length ? CC.ok : CC.warn);
                return list.length;
            }),
            // A Growing Danger: evolve them now, as they would or into a kind of your choice (zombie.evolve, zombie.evolve[ghoul])
            evolve: _cverb([['into', 'creature', null]], ([into], ctx, sel) => {
                let n = 0;
                for(const m of _cmobs(sel, ctx)){
                    const opts = m.def.evolve ? Object.keys(m.def.evolve.into || {}) : [];
                    if(into ? !opts.includes(into) : !opts.length) continue;
                    const fit = Evolve.options(m).map(([id]) => id);
                    if(Evolve.into(m, into || fit[Math.floor(Math.random() * fit.length)] || opts[Math.floor(Math.random() * opts.length)])) n++;
                }
                if(!n) _cfail('console.err.cantEvolve', { what: _cmobsName(sel) });
                ctx.say(T('console.mobs.evolved', { n, what: _cmobsName(sel) }), CC.ok);
                return n;
            }),
            spawn: _cverb([['count', 'count', 1]], ([n], ctx, sel) => {
                const type = sel.head.tag ? null : sel.head.name;
                if(!type) _cfail('console.err.spawnType', { what: '#' + sel.head.name });
                const def = CREATURES[type], words = sel.filter ? sel.filter.items.map(it => String(_citem(it))) : [];
                const role = words.find(w => def.roles && def.roles[w]), ai = words.find(w => MOB_AI.levels.includes(w));   // goblin[archer].spawn, zombie[genius].spawn
                const center = (ctx.where && ctx.where.cell) || _chere(), spots = _cspawnSpots(type, center, Math.min(n, 100));
                if(!spots.length) _cfail('console.err.noSpace');
                for(const c of spots){ const m = Mobs.spawn(type, c.x, c.y, role ? { role } : {}); if(ai) m.ai = ai; }
                ctx.say(T('console.mobs.spawned', { n: spots.length, name: nameOf(type), x: center.x, y: center.y }), CC.ok);
                return spots.length;
            }),
            // its own limit (a gamerule, entity.caps): zombie.max[30]; #creature.max / #entity.max is entity.max (every creature)
            max: { kind:'value', type:'int', min: 0, max: 1000,
                get(ctx, sel){ const key = _ccapKey(sel); return key === null ? GameRules.get('entity.max') : GameRules.capOf(key); },
                text: v => v == null ? T('console.mobs.noCap') : _cfmt(v),
                set(v, ctx, sel){ const key = _ccapKey(sel); const r = key === null ? GameRules.set('entity.max', v) : GameRules.setCap(key, v); if(!r.ok) _cfail('console.err.range', { what: 'max', min: 0, max: 1000 }); },
                reset(ctx, sel){
                    const key = _ccapKey(sel);
                    if(key === null) GameRules.reset('entity.max'); else GameRules.clearCap(key);
                    ctx.say(T('console.mobs.capReset', { what: _cmobsName(sel) }), CC.ok);
                    return true;
                } },
        },
    },

    weather: {
        filter: 'weather',
        show(ctx, sel){
            if(sel.filter){
                const yes = _cweatherIs(sel.filter);
                if(!ctx.quiet) ctx.say(T('console.condition', { what: 'weather' + ConsoleRun.filterText(sel.filter), result: String(yes), value: Weather.name() }), yes ? CC.ok : CC.warn);
                return yes;
            }
            if(!ctx.quiet) ctx.say(_cweatherText(), CC.value);
            return Weather.type;
        },
        steps: {
            set: _cverb([['weather', 'weather'], ['days', 'number', 0.2]], ([type, days], ctx, sel) => {
                if(!_cweatherHolds(sel, ctx)) return false;
                if(type === 'clear') return _cweatherEnd(ctx, { filter: null });
                days = Math.max(0.01, Math.min(100, days));
                setWeather(type, days);
                ctx.say(T('console.weather.set', { name: Weather.name(), days: _cfmt(days) }), CC.ok);
                return true;
            }),
            end:   _cverb([], (a, ctx, sel) => _cweatherEnd(ctx, sel)),
            clear: _cverb([], (a, ctx, sel) => _cweatherEnd(ctx, sel)),
            strike: _cverb([], (a, ctx, sel) => {
                if(!_cweatherHolds(sel, ctx)) return false;
                _chere();
                Weather.strike();
                ctx.say(T('console.weather.struck'), CC.ok);
                return true;
            }),
            list: _cverb([], (a, ctx) => { ctx.say(T('console.weather.list', { list: ['clear', ...Object.keys(_weatherControl)].join(', ') }), CC.info); return true; }),
        },
    },

    time: {
        filter: 'hour',
        show(ctx, sel){
            if(sel.filter) return CONSOLE_COMMANDS.time.steps.set.run(_cargs(CONSOLE_COMMANDS.time.steps.set.args, sel.filter, 'time[hour]'), ctx, sel);   // time[12] = time.set[12]
            if(!ctx.quiet) ctx.say(T('console.time.show', { time: Clock.timeText(), day: _cday(), date: Clock.dateText(), season: nameOf(Clock.season()), speed: _cfmt(Clock.speed) }), CC.value);
            return Clock.hour;
        },
        steps: {
            set: _cverb([['hour', 'hour']], ([h], ctx) => { _csetHour(h); ctx.say(T('console.time.set', { time: Clock.timeText(), day: _cday() }), CC.ok); return true; }),
            add: _cverb([['hours', 'number']], ([h], ctx) => {
                Clock.elapsed = Math.max(0, Clock.elapsed + h / 24 * Clock.day);
                Weather.lastDay = Clock.dayIndex;
                ctx.say(T('console.time.set', { time: Clock.timeText(), day: _cday() }), CC.ok);
                return true;
            }),
            day:  _cval(() => _cday(), v => { Clock.elapsed = Math.max(0, (Clock.startDay + v - 1) * Clock.day + Clock.elapsed % Clock.day); Weather.lastDay = Clock.dayIndex; }, 'int', { min: 1, max: 100000 }),
            hour: _cval(() => Clock.hour, v => setTime(v % 24), 'number', { min: 0, max: 24 }),
        },
    },

    cell: {
        filter: 'int',
        show(ctx, sel){
            const cells = _ccells(sel, ctx);
            for(const c of cells.slice(0, 30)) ctx.say(_ccellText(c), CC.value);
            if(cells.length > 30) ctx.say(T('console.mobs.more', { n: cells.length - 30 }), CC.dim);
            return true;
        },
        steps: {
            block: _cval((ctx, sel) => { const c = _ccells(sel, ctx)[0], b = blockAt(c.x, c.y); return b ? b.id : 'none'; },
                (id, ctx, sel) => {
                    const { n, skipped } = _cputBlock(_ccells(sel, ctx), id);
                    if(!n) _cfail('console.err.notThere');
                    if(n > 1 || skipped) ctx.say(T('console.cell.changed', { n }) + (skipped ? T('console.cell.skipped', { n: skipped }) : ''), CC.ok);
                }, 'block'),
            ground: _cval((ctx, sel) => { const c = _ccells(sel, ctx)[0]; return Theaya.ground[cellIndex(c.x, c.y)]; },
                (g, ctx, sel) => {
                    const pc = playerCell();
                    let n = 0, skipped = 0;
                    for(const c of _ccells(sel, ctx)){
                        const i = cellIndex(c.x, c.y);
                        if((pc && pc.x === c.x && pc.y === c.y && !groundTypes[g].passable) || boatHasPlayer(i)){ skipped++; continue; }   // not from under the player
                        setGround(c.x, c.y, g);
                        if(groundTypes[g].water && Theaya.water[i] == null) Theaya.water[i] = WATER_UNITS;
                        n++;
                    }
                    if(!n) _cfail('console.err.notThere');
                    if(n > 1 || skipped) ctx.say(T('console.cell.changed', { n }) + (skipped ? T('console.cell.skipped', { n: skipped }) : ''), CC.ok);
                }, 'ground'),
            clear: _cverb([], (a, ctx, sel) => {
                let n = 0;
                for(const c of _ccells(sel, ctx)) if(blockAt(c.x, c.y) && !boatHasPlayer(cellIndex(c.x, c.y))){ setBlock(c.x, c.y, null); n++; }
                ctx.say(T('console.cell.cleared', { n }), n ? CC.ok : CC.warn);
                return n;
            }),
        },
    },

    block: {
        filter: 'blockKey',
        show(ctx, sel){ return CONSOLE_COMMANDS.block.steps.count.run([], ctx, sel); },
        steps: {
            count: _cverb([], (a, ctx, sel) => {
                const { cells, range } = _cblocks(sel, ctx, 12);
                if(!ctx.quiet) ctx.say(T('console.blocks.count', { n: cells.length, what: 'block' + (sel.filter ? ConsoleRun.filterText(sel.filter) : ''), r: range }), CC.value);
                return cells.length;
            }),
            remove: _cverb([], (a, ctx, sel) => {
                const { cells, range } = _cblocks(sel, ctx, 6);
                for(const i of cells){ const { x, y } = cellXY(i); setBlock(x, y, null); }
                ctx.say(T('console.blocks.removed', { n: cells.length, r: range }), cells.length ? CC.ok : CC.warn);
                return cells.length;
            }),
            // puts the filter's block by its id (any block, also one no item places: block[spider_egg_sac].place@mouse) on
            // cell x, y, the '@' place or the cell under the mouse; @range[n]: on every cell within n of it. See _cputBlock.
            place: _cverb([['x', 'int', null], ['y', 'int', null]], ([x, y], ctx, sel) => {
                const id = _cblockId(sel.filter);
                if(x != null && y == null) _cfail('console.err.needs', { usage: 'block[id].place[x, y]' });
                const c = x != null ? { x, y } : (ctx.where && ctx.where.cell) || _cmouseCell(), cells = _carea(c, ctx);
                const { n, skipped } = _cputBlock(cells, id);
                if(!n) _cfail('console.err.notThere');
                ctx.say(T(cells.length > 1 ? 'console.blocks.placedMany' : 'console.blocks.placed', { name: _cname(id), n, x: c.x, y: c.y })
                    + (skipped ? T('console.cell.skipped', { n: skipped }) : ''), CC.ok);
                return n;
            }),
        },
    },

    // the structures (STRUCTURES: goblin camps, kobold forts, spider nests); the filter names their ids: structure[goblin_camp]
    structure: {
        filter: 'structure',
        show(ctx, sel){ return CONSOLE_COMMANDS.structure.steps.list.run(['exist'], ctx, sel); },
        steps: {
            // exist: the ones in the world (standing or abandoned); all: every structure id, and how many of it stand
            list: _cverb([['all|exist', 'structList', 'exist']], ([which], ctx, sel) => {
                if(which === 'all'){
                    const ids = Object.keys(STRUCTURES).filter(id => !sel.filter || TheayaAudio.matchFilter(sel.filter, id));
                    ctx.say(T('console.camp.allTitle', { n: ids.length }), CC.head);
                    for(const id of ids){
                        const n = (Theaya.structures || []).filter(s => s.type === id && Structures.alive(s)).length;
                        ctx.say('  ' + T('console.camp.idLine', { id, name: nameOf(id), n }), n ? CC.info : CC.dim);
                    }
                    return ids.length;
                }
                const list = _cstructs(sel), pc = playerCell();
                ctx.say(T('console.camp.title', { n: list.length }), CC.head);
                for(const { s, k } of list) ctx.say('  ' + T('console.camp.line', { name: nameOf(s.type), x: s.x, y: s.y,
                    state: T(Structures.alive(s) ? 'console.camp.standing' : 'console.camp.abandoned'),
                    n: Mobs.list.filter(m => m.alive && m.home === k).length, dist: pc ? hexDist(s, pc) : '?' }), Structures.alive(s) ? CC.info : CC.dim);
                return list.length;
            }),
            count: _cverb([], (a, ctx, sel) => {
                const n = _cstructs(sel).filter(({ s }) => Structures.alive(s)).length;
                if(!ctx.quiet) ctx.say(T('console.camp.count', { n }), CC.value);
                return n;
            }),
            teleport: _cverb([], (a, ctx, sel) => {
                const pc = _chere(), standing = _cstructs(sel).filter(({ s }) => Structures.alive(s)).sort((p, q) => hexDist(p.s, pc) - hexDist(q.s, pc));
                if(!standing.length) _cfail('console.err.noCamp');
                const s = standing[0].s, r = (STRUCTURES[s.type].radius ?? 2) + 1;
                return _cteleport(Hex.ring(s, r).find(c => Theaya.zone.inBounds(c.x, c.y) && isPassable(c.x, c.y)) || s, ctx);
            }),
            // builds one around the '@' place (else you). natural: on the nearest spot where it could stand on its own, by
            // the rules the world generation and respawns go by (Structures.place: its biomes, clear ground, room from the
            // other structures, away from your camp, a kobold fort by a cave), never over you; @range[n] keeps it within n
            // cells of the place. force: right on the place whatever is there (Structures.forceAt). Its creatures come
            // the next second, as at any structure (the gamerules and creature limits still count).
            spawn: _cverb([['id', 'structure'], ['method', 'spawnHow', 'natural']], ([type, method], ctx) => {
                const def = STRUCTURES[type], w = ctx.where || {}, pc = _chere(), c = w.cell || pc, name = nameOf(type);
                if(!Theaya.zone.inBounds(c.x, c.y)) _cfail('console.err.outside', { x: c.x, y: c.y });
                if(method === 'force'){
                    const r = Structures.forceAt(type, c, new Set([cellIndex(pc.x, pc.y)]));
                    if(!r) _cfail('console.err.noForce', { name });
                    ctx.say(T('console.camp.forced', { name, x: c.x, y: c.y }) + (r.left ? T('console.camp.left', { n: r.left }) : ''), CC.ok);
                    return true;
                }
                const within = w.range != null ? Math.max(0, Math.round(w.range)) : Infinity;
                if(!Structures.place(type, def, 1, Math.random, { live: true, from: pc, away: def.radius + 1, nearest: c, within }))
                    _cfail(within < Infinity ? 'console.err.noSpotWithin' : 'console.err.noSpot', { name, r: within, x: c.x, y: c.y });
                const s = Theaya.structures[Theaya.structures.length - 1];
                ctx.say(T('console.camp.built', { name, x: s.x, y: s.y, dist: hexDist(s, c), fx: c.x, fy: c.y }), CC.ok);
                return true;
            }),
        },
    },

    game: {
        show(ctx){
            ctx.say(T('console.game.show', { version: GAME_VERSION, name: GAME_VERSION_NAME, seed: LAUNCH.seed, day: _cday(), difficulty: T('difficulty.' + Difficulty.id) }), CC.value);
            return true;
        },
        steps: {
            save: _cverb([], (a, ctx) => {
                if(!AutoSave.can()) _cfail('console.err.cantSave');
                const r = AutoSave.save();
                if(!r) _cfail('console.err.saveFailed');
                ctx.say(T(r.cloud ? 'console.game.savedCloud' : 'console.game.saved', { day: r.meta.day }), CC.ok);
                // (the slot's copy resolves to true, or why it didn't happen: see SaveSlots.autoUpload)
                if(r.cloud) r.cloud.then(res => AdminConsole.print(res === true ? T('console.game.cloudOk')
                    : T('console.game.cloudFailed', { why: SaveSlots.why(res) }), res === true ? CC.ok : CC.warn));
                return true;
            }),
            // (a Despair world's can't be changed, not even here: Difficulty.locked)
            difficulty: _cval(() => Difficulty.id, v => { if(Difficulty.locked) _cfail('console.err.difficultyLocked'); Difficulty.set(v); }, 'difficulty'),
            version:    _cval(() => `${GAME_VERSION} "${GAME_VERSION_NAME}"`, null, 'text'),
            seed:       _cval(() => LAUNCH.seed, null, 'int'),
        },
    },

    // the gamerules, the game numbers and the sounds have commands of their own (ConsoleRun.rules / numbers / audio); these
    // entries are for help and Tab
    gamerules: { special:'rules', steps: { reset: _cverb([], () => true) } },
    numbers:   { special:'numbers', steps: { reset: _cverb([], () => true) } },
    audio:     { special:'audio', steps: { stop: _cverb([], () => true) } },

    help: {
        filter: 'help',
        show(ctx, sel){ return ConsoleRun.help(sel.filter ? sel.filter.items : null, ctx); },
        steps: {},
    },
    clear: {
        show(ctx){ ctx.flags.clear = true; return true; },
        steps: {},
    },
};
// Each command's help text: THEAYA_TEXT 'console.cmd.<path>' (the creature commands: 'console.cmd.creature.<step>').
for(const [k, s] of Object.entries(CONSOLE_COMMANDS)){
    const name = (spec, path) => { spec.help = 'console.cmd.' + path; for(const [kk, ss] of Object.entries(spec.steps || {})) name(ss, path + '.' + kk); };
    name(s, k === '#creature' ? 'creature' : k);
}


/* ---------------------------------------------------------------------
 * 5. Running commands
 * --------------------------------------------------------------------- */
const RULE_HEADS = ['gamerules', 'gamerule', 'rules'];
const ConsoleRun = {
    /** Runs a command line. Returns { lines: [{ text, color }], clear } (clear: the `clear` command ran). */
    run(src){
        const ctx = this.context();
        let tree;
        try { tree = readConsoleCommand(src); }
        catch(e){
            if(!(e instanceof consoleCommandError)) throw e;
            ctx.say(T('console.err.read', { pos: e.pos + 1, why: T('console.read.' + e.code, e.vars) }), CC.err);
            ctx.say('  ' + e.source, CC.dim);
            ctx.say('  ' + ' '.repeat(Math.max(0, e.pos)) + '^', CC.err);
            // audio.entity.Walking[walk_#soil_loose.mp3]: a file name with #, - or a space needs quotes
            if(/^\s*audio\b[^\[]*\[\s*[^"'\s\],][^"'\],]*[#\- ]/i.test(src)) ctx.say(T('console.audio.quote'), CC.info);
            return { lines: ctx.out, clear: false };
        }
        try { this.exec(tree, ctx); }
        catch(e){
            if(e instanceof consoleFail) ctx.say(e.text, CC.err);
            else { console.error('Admin console:', e); ctx.say(T('console.err.crash', { why: e && e.message || String(e) }), CC.err); }
        }
        return { lines: ctx.out, clear: ctx.flags.clear };
    },
    /** What a command runs with: out (the lines it said), where ('@'), quiet (say no values: the left side of a comparison), flags. */
    context(){
        return { out: [], where: null, quiet: false, flags: { clear: false },
                 say(text, color = CC.info){ for(const l of String(text).split('\n')) this.out.push({ text: l, color }); } };
    },
    /** ctx with some fields changed (the output stays shared). */
    _with(ctx, more){ const c = Object.create(ctx); Object.assign(c, more); return c; },

    exec(n, ctx){
        switch(n.type){
            case 'and': {   // each one in turn, while they work
                let v = true;
                for(const it of n.items){ v = this.exec(it, ctx); if(!v) return v; }
                return v;
            }
            case 'or': {    // until one works (a failing one only warns)
                let v = false;
                for(const it of n.items){
                    try { v = this.exec(it, ctx); }
                    catch(e){ if(!(e instanceof consoleFail)) throw e; ctx.say(e.text, CC.warn); v = false; }
                    if(v) return v;
                }
                return v;
            }
            case 'not': {
                const r = !this.exec(n.expr, this._with(ctx, { quiet: true }));
                if(!ctx.quiet) ctx.say(T('console.conditionBare', { what: this.text(n), result: String(r) }), r ? CC.ok : CC.warn);
                return r;
            }
            case 'compare': {
                const v = Number(this.exec(n.left, this._with(ctx, { quiet: true })));
                const r = { '>': v > n.right, '<': v < n.right, '>=': v >= n.right, '<=': v <= n.right, '==': v === n.right, '!=': v !== n.right }[n.op];
                if(!ctx.quiet) ctx.say(T('console.condition', { what: this.text(n), result: String(r), value: _cfmt(v) }), r ? CC.ok : CC.warn);
                return r;
            }
            case 'at': return this.exec(n.target, this._with(ctx, { where: Object.assign({}, ctx.where, this.where(n.context)) }));
            case 'chain': return this.chain(n, ctx);
        }
        _cfail('console.err.notCommand', { what: this.text(n) });
    },

    /** What '@' names: a place ({ cell, point }) and / or a range ({ range }). */
    where(n){
        if(n.type === 'at') return Object.assign(this.where(n.target), this.where(n.context));   // @mouse@range[3]
        if(n.type !== 'chain' || n.steps.length !== 1) _cfail('console.err.where', { what: this.text(n) });
        const s = n.steps[0], args = s.filter ? s.filter.items.map(_citem) : [];
        if(s.tag || CREATURES[s.name]){   // @zombie, @#hostile: the nearest one to the player (mob: which one, for audio)
            const pc = _chere(), list = _cmobs({ head: s, filter: null }, this.context()).sort((a, b) => hexDist(a, pc) - hexDist(b, pc));
            if(!list.length) _cfail('console.err.noneNear', { what: s.tag ? '#' + s.name : nameOf(s.name) });
            return { cell: { x: list[0].x, y: list[0].y }, mob: list[0] };
        }
        switch(s.name){
            case 'mouse': case 'cursor': return { cell: _cplaceCell('mouse'), point: { x: mouse.x, y: mouse.y } };
            case 'player': case 'me': return { cell: _chere() };
            case 'spawn': case 'home': return { cell: _cplaceCell(s.name) };
            case 'cell': {
                if(args.length !== 2 || !args.every(v => typeof v === 'number')) _cfail('console.err.needs', { usage: '@cell[x, y]' });
                const c = { x: Math.round(args[0]), y: Math.round(args[1]) };
                if(!Theaya.zone.inBounds(c.x, c.y)) _cfail('console.err.outside', c);
                return { cell: c };
            }
            case 'range': {
                const r = Number(args[0]);
                if(args.length !== 1 || !(r >= 0)) _cfail('console.err.needs', { usage: '@range[n]' });
                return { range: Math.min(60, r) };
            }
            case 'structure': {   // @structure[goblin_camp]: the middle of the nearest one standing
                const pc = _chere(), list = _cstructs({ filter: s.filter }).filter(({ s: c }) => Structures.alive(c)).sort((a, b) => hexDist(a.s, pc) - hexDist(b.s, pc));
                if(!list.length) _cfail('console.err.noCamp');
                return { cell: { x: list[0].s.x, y: list[0].s.y } };
            }
        }
        _cfail('console.err.where', { what: this.text(n) });
    },

    /** One chain: a gamerule, a game number or a subject's command. */
    chain(n, ctx){
        const steps = n.steps, s0 = steps[0];
        if(!s0.tag && RULE_HEADS.includes(s0.name)){ if(s0.filter) _cfail('console.err.noFilter', { what: s0.name }); return this.rules(steps.slice(1), ctx, true); }
        if(!s0.tag){ const r = this.rules(steps, ctx, false); if(r !== undefined) return r; }
        if(!s0.tag && s0.name === 'numbers'){ if(s0.filter) _cfail('console.err.noFilter', { what: s0.name }); return this.numbers(steps.slice(1), ctx); }
        if(!s0.tag && s0.name === 'audio') return this.audio(steps, ctx);
        const subj = this.subjectOf(s0);
        if(!subj){
            if(!s0.tag && CREATURE_GROUPS.includes(s0.name)) _cfail('console.err.needsHash', { name: s0.name });
            _cfail('console.err.unknown', { name: (s0.tag ? '#' : '') + s0.name });
        }
        return this.walk(subj, steps, ctx);
    },
    /** The subject a chain starts with: a CONSOLE_COMMANDS entry; creature types and '#' groups are '#creature'. */
    subjectOf(s0){
        if(!s0) return null;
        if(s0.tag) return CREATURE_GROUPS.includes(s0.name) ? CONSOLE_COMMANDS['#creature'] : null;
        if(s0.name === '#creature') return null;
        if(CONSOLE_COMMANDS[s0.name] && !CONSOLE_COMMANDS[s0.name].special) return CONSOLE_COMMANDS[s0.name];
        if(typeof CREATURES !== 'undefined' && CREATURES[s0.name]) return CONSOLE_COMMANDS['#creature'];
        return null;
    },
    /** Follows a chain's steps through its subject's commands, and runs / shows / sets what it ends on. */
    walk(subj, steps, ctx){
        const s0 = steps[0], sel = { head: s0, filter: s0.filter, path: [(s0.tag ? '#' : '') + s0.name], pick: null };
        if(s0.filter && !subj.filter) _cfail('console.err.noFilter', { what: sel.path[0] });
        let spec = subj;
        for(let k = 1; k < steps.length; k++){
            const s = steps[k], child = !s.tag && spec.steps && Object.prototype.hasOwnProperty.call(spec.steps, s.name) ? spec.steps[s.name] : null;
            if(!child) _cfail('console.err.step', { step: (s.tag ? '#' : '') + s.name, what: sel.path.join('.'), known: this.childrenOf(sel.path.map(p => p)).join(', ') });
            sel.path.push(s.name);
            const last = k === steps.length - 1, label = sel.path.join('.');
            if(child.kind === 'verb'){
                if(!last) _cfail('console.err.after', { what: label });
                return child.run(_cargs(child.args || [], s.filter, this.usage(label, child)), ctx, sel);
            }
            if(child.kind === 'value'){
                if(last) return s.filter ? this.setValue(child, s.filter, label, ctx, sel) : this.getValue(child, label, ctx, sel);
                if(s.filter || k + 1 !== steps.length - 1) _cfail('console.err.after', { what: label });
                return this.valueOp(child, steps[k + 1], label, ctx, sel);
            }
            if(child.kind === 'pick'){
                if(!s.filter) _cfail('console.err.needs', { usage: this.usage(label, child) });
                sel.pick = _cargs([[child.of, child.of]], s.filter, this.usage(label, child))[0];
            } else if(s.filter) _cfail('console.err.noFilter', { what: label });
            spec = child;
            if(last) return this.show(spec, label, ctx, sel);
        }
        return this.show(subj, sel.path[0], ctx, sel);
    },
    show(spec, label, ctx, sel){
        if(spec.show) return spec.show(ctx, sel);
        ctx.say(T('console.help.known', { what: label, known: Object.keys(spec.steps || {}).join(', ') }), CC.info);
        return true;
    },
    getValue(spec, label, ctx, sel){
        const v = spec.get(ctx, sel);
        if(!ctx.quiet) ctx.say(T('console.value', { what: label, value: spec.text ? spec.text(v) : _cfmt(v) }), CC.value);
        return v;
    },
    setValue(spec, filter, label, ctx, sel){
        if(!spec.set) _cfail('console.err.readOnly', { what: label });
        const usage = this.usage(label, spec), [v] = _cargs([[label, spec.type]], filter, usage);
        if(typeof v === 'number'){
            const lo = typeof spec.min === 'function' ? spec.min() : spec.min, hi = typeof spec.max === 'function' ? spec.max() : spec.max;
            if((lo != null && v < lo) || (hi != null && v > hi)) _cfail('console.err.range', { what: label, min: lo ?? '...', max: hi ?? '...' });
        }
        const old = spec.get(ctx, sel);
        spec.set(v, ctx, sel);
        const now = spec.get(ctx, sel), f = spec.text || _cfmt;
        ctx.say(T('console.set', { what: label, old: f(old), value: f(now) }), CC.ok);
        return true;
    },
    /** x.set[v] / x.add[n] / x.reset on a value. */
    valueOp(spec, op, label, ctx, sel){
        if(op.tag) _cfail('console.err.step', { step: '#' + op.name, what: label, known: 'set, add, reset' });
        if(op.name === 'set') return this.setValue(spec, op.filter, label, ctx, sel);
        if(op.name === 'add' && ['number', 'int'].includes(spec.type)){
            const [n] = _cargs([['n', 'number']], op.filter, label + '.add[n]');
            if(spec.add) return spec.add(n, ctx, sel);
            const now = Number(spec.get(ctx, sel));
            return this.setValue(spec, { negate:false, items: [{ value: (Number.isFinite(now) ? now : 0) + n, tag:false, not:false }] }, label, ctx, sel);
        }
        if(op.name === 'reset' && spec.reset && !op.filter) return spec.reset(ctx, sel);
        _cfail('console.err.step', { step: op.name, what: label, known: ['set', ['number', 'int'].includes(spec.type) && 'add', spec.reset && 'reset'].filter(Boolean).join(', ') });
    },

    /* ----- gamerules ----- */
    /**
     * A gamerule command: <rule> (time.speed), <rule>[v] / .set[v], <rule>.reset, a group (survival, gamerules.time),
     * <group>.reset, or the whole list (gamerules). `forced` = it was written gamerules.<...>; otherwise it only takes
     * steps that are a rule, or a rule group no subject has the name of (undefined: the subject gets them).
     */
    rules(steps, ctx, forced){
        if(steps.some(s => s.tag)){ if(!forced) return undefined; _cfail('console.err.noRule', { name: this.text({ type:'chain', steps }) }); }
        const names = steps.map(s => s.name);
        let k = names.length;
        while(k > 0 && !GameRules.has(names.slice(0, k).join('.'))) k--;
        if(k > 0){
            const path = names.slice(0, k).join('.'), last = steps[k - 1], rest = steps.slice(k);
            if(steps.slice(0, k - 1).some(s => s.filter)) _cfail('console.err.noFilter', { what: names.slice(0, k - 1).join('.') });
            if(GameRules.OBJECT_RULES.includes(path)){
                if(last.filter || rest.length) _cfail('console.err.capsHow');
                return this.showRule(path, ctx);
            }
            if(!rest.length) return last.filter ? this.setRule(path, last.filter, ctx) : this.showRule(path, ctx);
            const op = rest[0];
            if(last.filter || rest.length > 1) _cfail('console.err.after', { what: path });
            if(op.name === 'set') return this.setRule(path, op.filter, ctx);
            if(op.name === 'reset' && !op.filter){
                GameRules.reset(path);
                ctx.say(T('console.rule.reset', { rule: path, value: _cfmt(GameRules.get(path)) }), CC.ok);
                return true;
            }
            _cfail('console.err.step', { step: op.name, what: path, known: 'set, reset' });
        }
        // a group of rules: the list, or .reset for all of them
        const resetting = names[names.length - 1] === 'reset', group = (resetting ? names.slice(0, -1) : names).join('.');
        const inGroup = GameRules.paths().filter(p => !group || p.startsWith(group + '.'));
        if(!forced && (!inGroup.length || this.subjectOf(steps[0]))) return undefined;
        if(!inGroup.length || steps.some(s => s.filter) || (resetting ? names.slice(0, -1) : names).includes('reset')) _cfail('console.err.noRule', { name: group || names.join('.') });
        if(resetting){
            for(const p of inGroup) GameRules.reset(p);
            ctx.say(T('console.rules.reset', { n: inGroup.length }), CC.ok);
            return true;
        }
        if(!ctx.quiet) this.listRules(inGroup, ctx);
        return true;
    },
    ruleText(path){
        const v = GameRules.get(path);
        if(GameRules.OBJECT_RULES.includes(path)){ const e = Object.entries(v || {}); return e.length ? e.map(([k, n]) => `${k} ${n}`).join(', ') : T('key.none'); }
        return _cfmt(v);
    },
    showRule(path, ctx){
        if(!ctx.quiet) ctx.say(T('console.value', { what: path, value: this.ruleText(path) }) + (GameRules.isDefault(path) ? '' : T('console.rule.changed', { value: _cfmt(GameRules.default(path)) })), CC.value);
        return GameRules.get(path);
    },
    setRule(path, filter, ctx){
        const type = GameRules.type(path), usage = `${path}[${type === 'bool' ? 'true|false' : 'n'}]`;
        const [v] = _cargs([[path, type === 'bool' ? 'bool' : 'number']], filter, usage);
        const r = GameRules.set(path, v);
        if(!r.ok) r.why === 'range' ? _cfail('console.err.range', { what: path, min: r.limits.min, max: r.limits.max }) : _cfail('console.err.needs', { usage });
        ctx.say(T('console.rule.set', { rule: path, old: _cfmt(r.old), value: _cfmt(r.value) }), CC.ok);
        return true;
    },
    listRules(paths, ctx){
        ctx.say(T('console.rules.title', { n: paths.length }), CC.head);
        for(const p of paths) ctx.say(`  ${p} = ${this.ruleText(p)}` + (GameRules.isDefault(p) ? '' : T('console.rule.changed', { value: _cfmt(GameRules.default(p)) })), GameRules.isDefault(p) ? CC.info : CC.value);
    },

    /* ----- game numbers ----- */
    /** numbers, numbers.<group>, numbers.<group>.<count> ([n] / .set[n] / .add[n] / .reset), numbers.reset, numbers.<group>.reset */
    numbers(steps, ctx){
        const names = steps.map(s => s.name), bad = () => _cfail('console.err.noNumber', { name: ['numbers', ...names].join('.') });
        if(steps.some(s => s.tag)) bad();
        if(!names.length){ if(!ctx.quiet) for(const g of GameNumbers.groups()) this.listNumbers(g, ctx); return true; }
        if(names.length === 1 && names[0] === 'reset' && !steps[0].filter){ GameNumbers.reset(); ctx.say(T('console.numbers.reset', { what: 'numbers' }), CC.ok); return true; }
        const g = names[0];
        if(!WOT_GAME_NUMBERS[g] || steps[0].filter) bad();
        if(names.length === 1){ if(!ctx.quiet) this.listNumbers(g, ctx); return true; }
        if(names.length === 2 && names[1] === 'reset' && !steps[1].filter){ GameNumbers.reset(g); ctx.say(T('console.numbers.reset', { what: 'numbers.' + g }), CC.ok); return true; }
        const path = g + '.' + names[1], label = 'numbers.' + path, last = steps[1], rest = steps.slice(2);
        if(!GameNumbers.canHave(path)) bad();
        const set = (filter, add) => {
            const [n] = _cargs([['n', 'number']], filter, label + (add ? '.add[n]' : '[n]')), old = GameNumbers.get(path);
            GameNumbers.set(path, add ? old + n : n);
            ctx.say(T('console.set', { what: label, old: _cfmt(old), value: _cfmt(GameNumbers.get(path)) }), CC.ok);
            return true;
        };
        if(!rest.length){
            if(last.filter) return set(last.filter, false);
            if(!ctx.quiet) ctx.say(T('console.value', { what: label, value: _cfmt(GameNumbers.get(path)) }), CC.value);
            return GameNumbers.get(path);
        }
        if(last.filter || rest.length > 1 || rest[0].tag) _cfail('console.err.after', { what: label });
        const op = rest[0];
        if(op.name === 'set') return set(op.filter, false);
        if(op.name === 'add') return set(op.filter, true);
        if(op.name === 'reset' && !op.filter){ GameNumbers.reset(path); ctx.say(T('console.numbers.reset', { what: label }), CC.ok); return true; }
        _cfail('console.err.step', { step: op.name, what: label, known: 'set, add, reset' });
    },
    listNumbers(g, ctx){
        const o = WOT_GAME_NUMBERS[g] || {};
        ctx.say(`numbers.${g}: ` + Object.entries(o).map(([k, v]) => `${k} ${_cfmt(v)}`).join(' · '), CC.info);
    },

    /* ----- sounds ----- */
    /**
     * The sounds of THEAYA_SOUNDS (world_of_theaya_sounds.js), by their folders:
     *   audio                    its folders                    audio.entity.wolf   what's in a folder
     *   audio.<folder>…[file, volume?, rate?, pitch[n]?, pan[n]?]
     *                            plays a file of it once, as the game plays it (TheayaAudio.playFile): what isn't given
     *                            is its audio object's; numbers on their own are volume, then rate, and any of the four can
     *                            be named (rate[2]). The file can be `atlas` (a pick of the folder's atlas, atlas[n] when it
     *                            has more), a name in quotes ("walk_#soil_loose.mp3"), or a path ("wolf/die.mp3").
     *   audio[<"path">, …]       the same by its whole path, for a folder whose name isn't one word
     *   audio.stop               stops what it played
     * '@' is where the sound comes from (@zombie, @mouse: the creature there, else the cell), @range[n] its proxy range.
     */
    audio(steps, ctx){
        const last = steps[steps.length - 1];
        if(steps.length === 2 && !last.tag && last.name === 'stop'){
            if(steps[0].filter || last.filter) _cfail('console.err.noFilter', { what: 'audio.stop' });
            const n = TheayaAudio.stopPlayed();
            if(!ctx.quiet) ctx.say(n ? T('console.audio.stopped', { n, s: n === 1 ? '' : 's', en: n === 1 ? '' : 'en' }) : T('console.audio.none'), n ? CC.ok : CC.info);
            return true;
        }
        // the folder the steps go to (audio.entity.wolf); only the last step can have [ ]
        let f = soundAt([]);
        for(let k = 1; k < steps.length; k++){
            if(steps[k - 1].filter) _cfail('console.err.after', { what: _caudioRef(f.path) + ConsoleRun.filterText(steps[k - 1].filter) });
            const s = steps[k], name = (s.tag ? '#' : '') + s.name, next = soundAt([...this.audioSegs(f.path), name]);
            if(!next || next.kind !== 'folder') this.audioNoFolder(f, name, steps.slice(k + 1).map(t => (t.tag ? '#' : '') + t.name));
            f = next;
        }
        if(!last.filter) return this.audioList(f, ctx);
        const usage = `${_caudioRef(f.path)}[file, volume?, rate?, pitch[n]?, pan[n]?]`;
        if(last.filter.negate) _cfail('console.err.negated', { usage });
        const [first, ...more] = last.filter.items, name = this.audioName(first);
        const what = soundAt([...this.audioSegs(f.path), ...name.split('/').filter(Boolean)]) || this.audioMissing(f, name);
        if(what.kind === 'folder'){
            if(more.length) _cfail('console.err.audioFolderOpts', { path: _caudioRef(what.path) });
            return this.audioList(what, ctx);
        }
        const o = this.audioOptions(more, usage);
        // where it comes from ('@'): the creature there (@zombie: that one; @mouse: the one nearest the mouse), else the cell
        const w = ctx.where || {};
        let at = null, mob = null;
        if(w.cell){
            if(w.mob && w.mob.alive && w.mob.x === w.cell.x && w.mob.y === w.cell.y) mob = w.mob;
            if(!mob && w.point){
                let bd = HEX_W * 1.2;
                for(const m of Mobs.list){ if(!m.alive) continue; const d = Math.hypot(m.px - w.point.x, m.py - w.point.y); if(d < bd){ bd = d; mob = m; } }
            }
            if(!mob) mob = Mobs.list.find(m => m.alive && m.x === w.cell.x && m.y === w.cell.y) || null;
            at = mob ? { mob } : { cell: w.cell };
        }
        const src = mob || w.cell;
        const r = TheayaAudio.playFile(what, Object.assign({}, o, { at, range: w.range, onFail: file => AdminConsole.print(T('console.audio.loadFail', { file }), CC.err) }));
        if(!r.ok){
            if(r.why === 'off') _cfail('console.err.audioOff');
            if(r.why === 'empty') _cfail('console.err.audioEmpty', { path: what.path });
            if(r.why === 'far') _cfail('console.err.audioFar', { file: what.path, x: src.x, y: src.y, d: r.dist, range: _cfmt(r.range) });
            _cfail(r.why === 'load' ? 'console.err.audioLoad' : 'console.err.audioStart', { file: r.file || what.path });
        }
        // what it played and how: the numbers as they'd be written in its audio object
        const parts = ['volume ' + _cfmt(r.volume) + (r.key ? ` (${r.key})` : '') + (r.shift ? T('console.audio.slider', { tag: r.tag, n: (r.shift > 0 ? '+' : '') + _cfmt(r.shift) }) : ''),
                       'rate ' + _cfmt(r.rate)];
        if(Math.abs(r.pitch - 1) > 1e-9) parts.push('pitch ' + _cfmt(r.pitch));
        if(r.pan) parts.push('pan ' + _cfmt(r.pan));
        let how = parts.join(', ') + (r.of > 1 ? T('console.audio.version', { n: r.version, of: r.of }) : '');
        if(at) how += r.proxy ? T('console.audio.from', { x: src.x, y: src.y, d: r.dist, heard: Math.round(r.near * 100) }) : T('console.audio.everywhere');
        const file = what.kind === 'atlas' && !r.file.startsWith(what.folder + '/atlas') ? `${what.path} → ${r.file.split('/').pop()}` : r.file;
        ctx.say(T('console.audio.playing', { file, how }), CC.ok);
        return true;
    },
    /** A path's names ('entity/wolf' -> ['entity', 'wolf']; '' -> []). */
    audioSegs(path){ return path ? path.split('/') : []; },
    /** The file a filter's first item names, as text: die.mp3, #fist_1, atlas[2], "walk_#soil_loose.mp3", "wolf/die.mp3". */
    audioName(it){
        if(!it) _cfail('console.err.needs', { usage: 'audio.<folder>[file]' });
        if(it.expr){
            if(it.expr.type !== 'chain') _cfail('console.err.notValue', { what: this.text(it.expr) });
            return this.text(it.expr);
        }
        return String(_citem(it));
    },
    /** What a name the audio command didn't find was after: says what the deepest folder it got to has instead (and fails). */
    audioMissing(f, name){
        const segs = name.split('/').filter(Boolean);
        let k = 0;
        while(k < segs.length - 1){
            const n = soundAt([...this.audioSegs(f.path), segs[k]]);
            if(!n || n.kind !== 'folder') break;
            f = n; k++;
        }
        if(k < segs.length - 1) this.audioNoFolder(f, segs[k], segs.slice(k + 1));     // "wolfz/die.mp3": no folder wolfz
        const miss = segs.slice(k).join('/'), path = _caudioRef(f.path);
        if(/^atlas(\[\d+\])?$/i.test(miss)){
            const n = _caudioItems(f.tree).filter(i => i.kind === 'atlas').length;
            _cfail(n > 1 ? 'console.err.audioAtlasN' : n ? 'console.err.audioAtlasOne' : 'console.err.audioNoAtlas', { path, n });
        }
        _cfail('console.err.audioFile', { name: miss || name, path, list: _clist(_caudioItems(f.tree).filter(i => i.kind !== 'folder').map(i => _cquote(i.key))) });
    },
    /** Fails for a name that isn't a folder of f: a file of f it was after (wolf.die / wolf.die.mp3 -> wolf[die.mp3]), else what f has. */
    audioNoFolder(f, name, rest = []){
        const path = _caudioRef(f.path), items = _caudioItems(f.tree), low = String(name).toLowerCase();
        const dotted = [name, ...rest].join('.').toLowerCase();
        const file = items.find(i => i.kind !== 'folder' && (i.key.toLowerCase() === low || i.key.toLowerCase() === dotted || i.key.toLowerCase().replace(/\.[a-z0-9]+$/, '') === low));
        if(file) _cfail('console.err.audioIsFile', { name: file.key, usage: `${path}[${_cquote(file.key)}]` });
        const folders = items.filter(i => i.kind === 'folder').map(i => _cquote(i.key));
        _cfail(folders.length ? 'console.err.audioFolder' : 'console.err.audioNoFolders', { name, path, list: _clist(folders) });
    },
    /** The audio command's values after the file: numbers on their own are volume, then rate; name[n] names one. */
    audioOptions(items, usage){
        const o = {}, order = ['volume', 'rate'], known = 'volume[n], rate[n], pitch[n], pan[n]';
        let next = 0;
        for(const it of items){
            let name, v;
            const n = it.expr, s = n && n.type === 'chain' && n.steps.length === 1 && !n.steps[0].tag ? n.steps[0] : null;
            if(s && s.filter){
                name = s.name.toLowerCase();
                if(!AUDIO_OPTS[name]) _cfail('console.err.audioOption', { name: s.name, known });
                if(s.filter.negate || s.filter.items.length !== 1) _cfail('console.err.needs', { usage: name + '[n]' });
                v = _citem(s.filter.items[0]);
            }
            else if(!n && typeof it.value === 'number'){
                if(next >= order.length) _cfail('console.err.tooMany', { usage });
                name = order[next++]; v = it.value;
            }
            else _cfail('console.err.audioOption', { name: n ? this.text(n) : _cfmt(_citem(it)), known });
            if(name in o) _cfail('console.err.audioTwice', { name });
            const lim = AUDIO_OPTS[name], x = _cnum(v, name);
            if(x < lim.min || x > lim.max) _cfail('console.err.range', { what: name, min: lim.min, max: lim.max });
            o[name] = x;
        }
        return o;
    },
    /** What's in a folder of THEAYA_SOUNDS: its folders, then its files (each with its audio object in a line) and its atlas. */
    audioList(f, ctx){
        if(ctx.quiet) return true;
        const items = _caudioItems(f.tree), folders = items.filter(i => i.kind === 'folder'), files = items.filter(i => i.kind !== 'folder');
        const typed = !f.path || f.path.split('/').every(_cword), pre = f.path ? f.path + '/' : '', atlas = items.some(i => i.kind === 'atlas');
        ctx.say(T('console.audio.folder', { path: _caudioRef(f.path), folders: folders.length, files: files.length }), CC.head);
        if(folders.length) ctx.say('  ' + T('console.audio.folders', { list: folders.map(i => typed && _cword(i.key) ? i.key : JSON.stringify(pre + i.key)).join(', ') }), CC.info);
        for(const it of files){
            // (a folder whose path isn't all one-word names: each file by its whole path, audio["<path>"])
            const name = typed ? _cquote(it.key) : `audio[${JSON.stringify(pre + it.key)}]`;
            const obj = it.v && typeof it.v === 'object';
            let about;
            if(it.kind === 'atlas') about = (it.v.synth ? '' : T('console.audio.atlasLine', { n: soundAtlasFiles(f.path).length, method: it.v.method || 'random' }) + ' · ') + this.audioAbout(it.v);
            else if(obj) about = this.audioAbout(it.v);
            else about = T(atlas && it.v !== false ? 'console.audio.inAtlas' : 'console.audio.noObject');
            ctx.say(`  ${name}  ${about}`, obj ? CC.info : CC.dim);
        }
        if(!f.path) ctx.say(T('console.audio.howTo'), CC.dim);
        return true;
    },
    /** An audio object in a line: its trigger, volume, rate, proxy range and tag ('wolf.die · volume 0.3 · rate 2 · range 9 · creature'). */
    audioAbout(cfg){
        const t = cfg.trigger, v = cfg.volume, parts = [];
        if(cfg.synth) parts.push(T('console.audio.synth'));
        parts.push(t == null ? T('console.audio.noTrigger') : typeof t === 'object' ? String(t.start ?? '') : String(t));
        if(v != null) parts.push('volume ' + (typeof v === 'object' ? '{' + Object.entries(v).map(([k, n]) => `${k} ${_cfmt(n)}`).join(', ') + '}' : _cfmt(v)));
        if(Number(cfg.rate) > 0 && Number(cfg.rate) !== 1) parts.push('rate ' + _cfmt(Number(cfg.rate)));
        if(cfg.proxy && typeof cfg.proxy === 'object' && cfg.proxy.range != null) parts.push('range ' + _cfmt(Number(cfg.proxy.range)));
        if(cfg.tag) parts.push(String(cfg.tag));
        return parts.join(' · ');
    },
    /** Tab after audio.<folder>. : its folders that can be steps (and stop, after audio.). */
    audioChildren(rest){
        const f = soundAt(rest);
        if(!f || f.kind !== 'folder') return [];
        const out = _caudioItems(f.tree).filter(i => i.kind === 'folder' && _cword(i.key)).map(i => i.key);
        return rest.length ? out : [...out, 'stop'];
    },
    /** Tab in audio.<folder>[ … ]: its files first (audio[ : every path, in quotes), then the values' names. */
    audioArgs(rest, index){
        if(index > 0) return Object.keys(AUDIO_OPTS);
        const f = soundAt(rest);
        if(!f || f.kind !== 'folder') return [];
        if(!rest.length) return _caudioPaths();
        return _caudioItems(f.tree).filter(i => i.kind !== 'folder').map(i => _cquote(i.key));
    },
    /** The hint line for audio…: how a folder's files are played, or what audio.stop does. */
    audioDescribe(rest){
        if(rest.length === 1 && rest[0] === 'stop') return `audio.stop  ${T('console.cmd.audio.stop')}`;
        const f = soundAt(rest);
        return f && f.kind === 'folder' ? `${_caudioRef(f.path)}[file, volume?, rate?, pitch[n]?, pan[n]?]  ${T('console.cmd.audio')}` : null;
    },

    /* ----- help ----- */
    help(items, ctx){
        if(!items || !items.length){
            ctx.say(T('console.help.title'), CC.head);
            for(const name of ['player', 'weather', 'time', 'creature', 'cell', 'block', 'structure', 'audio', 'game', 'gamerules', 'numbers', 'help', 'clear'])
                ctx.say(`  ${name === 'creature' ? 'zombie, bear… / #hostile, #animal, #creature…' : name === 'block' ? 'block[…]' : name === 'structure' ? 'structure[…]' : name === 'audio' ? 'audio.…[file]' : name}  ${T('console.cmd.' + name)}`, CC.info);
            ctx.say(T('console.help.syntax'), CC.dim);
            ctx.say(T('console.help.syntax2'), CC.dim);
            return true;
        }
        for(const it of items){
            const path = it.expr ? (it.expr.type === 'chain' ? it.expr.steps.map(s => (s.tag ? '#' : '') + s.name) : null) : [String(_citem(it))];
            if(!path) _cfail('console.err.notValue', { what: this.text(it.expr) });
            this.helpFor(path, ctx);
        }
        return true;
    },
    helpFor(path, ctx){
        const head = path[0], joined = path.join('.');
        if(RULE_HEADS.includes(head)){
            const pre = path.slice(1).join('.'), list = GameRules.paths().filter(p => !pre || p === pre || p.startsWith(pre + '.'));
            ctx.say(T('console.help.rules'), CC.head);
            for(const p of list) this.ruleHelp(p, ctx);
            return;
        }
        if(head === 'numbers'){
            ctx.say(T('console.help.numbers'), CC.head);
            for(const g of GameNumbers.groups()) ctx.say(`  numbers.${g}  ${T('console.num.' + g)}`, CC.info);
            return;
        }
        if(head === 'audio'){
            ctx.say(`audio.<folder>…[file, volume?, rate?, pitch[n]?, pan[n]?]  ${T('console.cmd.audio')}`, CC.head);
            ctx.say(`  audio.stop  ${T('console.cmd.audio.stop')}`, CC.info);
            ctx.say('  ' + T('console.audio.howTo'), CC.dim);
            return;
        }
        if(GameRules.has(joined)){ this.ruleHelp(joined, ctx); return; }
        const spec = this.resolve(path);
        const rules = GameRules.paths().filter(p => p.startsWith(joined + '.'));
        if(!spec){
            if(rules.length){ for(const p of rules) this.ruleHelp(p, ctx); return; }
            _cfail('console.err.unknown', { name: joined });
        }
        ctx.say(`${this.usage(joined, spec, true)}  ${T(spec.help)}`, CC.head);
        const walk = (s, pre, depth) => {
            for(const [k, c] of Object.entries(s.steps || {})){
                const p = pre + '.' + k;
                ctx.say('  ' + '  '.repeat(depth) + `${this.usage(p, c)}  ${T(c.help)}`, CC.info);
                if(c.kind === 'group' || c.kind === 'pick') walk(c, c.kind === 'pick' ? `${p}[${c.of}]` : p, depth + 1);
            }
        };
        walk(spec, spec.kind === 'pick' ? `${joined}[${spec.of}]` : joined, 0);
        for(const p of rules) this.ruleHelp(p, ctx);
    },
    ruleHelp(p, ctx){
        const L = GameRules.limits(p), type = GameRules.type(p);
        const range = type === 'bool' ? 'true | false' : type === 'object' ? '' : L ? `${L.min} – ${L.max}` : '0 – ...';
        ctx.say(`  ${p} = ${this.ruleText(p)}${range ? '  (' + range + ')' : ''}  ${T('console.rule.' + p)}`, GameRules.isDefault(p) ? CC.info : CC.value);
    },
    /** How a command is written: 'player.inventory.append[item, count?, slot?, overflow?]'. full = also the subject's own filter. */
    usage(label, spec, full = false){
        switch(spec.kind){
            case 'verb':  return label + (spec.args && spec.args.length ? `[${spec.args.map(([n, , d]) => d === undefined ? n : n + '?').join(', ')}]` : '');
            case 'value': return label + (spec.set ? `[${(CONSOLE_ARGS[spec.type] || CONSOLE_ARGS.number).label}]` : '');
            case 'pick':  return `${label}[${spec.of}]`;
        }
        return label + (full && spec.filter ? `[${CONSOLE_ARGS[spec.filter].label}]` : '');
    },
    /** The command a path of names leads to ('player.inventory' -> the inventory group), or null. */
    resolve(path){
        let spec = this.subjectOf({ name: String(path[0]).replace(/^#/, ''), tag: String(path[0]).startsWith('#') });
        if(!spec && CONSOLE_COMMANDS[path[0]] && CONSOLE_COMMANDS[path[0]].special) spec = CONSOLE_COMMANDS[path[0]];
        for(const name of path.slice(1)){
            const next = spec && spec.steps && Object.prototype.hasOwnProperty.call(spec.steps, name) ? spec.steps[name] : null;
            if(!next) return null;
            spec = next;
        }
        return spec;
    },

    /* ----- what can be typed (Tab, the hint line) ----- */
    /** The names a line can start with: the subjects, the rule groups no subject has, the creature types and groups. */
    topNames(){
        const subjects = Object.keys(CONSOLE_COMMANDS).filter(k => k !== '#creature');
        const groups = [...new Set(GameRules.paths().map(p => p.split('.')[0]))].filter(g => !subjects.includes(g));
        return [...subjects, ...groups, ...Object.keys(CREATURES), ...CREATURE_GROUPS.map(g => '#' + g)];
    },
    /** The step names that can follow a path of names (commands and gamerules). */
    childrenOf(path){
        if(!path.length) return [];
        const head = String(path[0]);
        const ruleKids = p => { const pre = p.length ? p.join('.') + '.' : ''; return [...new Set(GameRules.paths().filter(r => r.startsWith(pre)).map(r => r.slice(pre.length).split('.')[0]))]; };
        if(RULE_HEADS.includes(head)){
            const rest = path.slice(1);
            return GameRules.has(rest.join('.')) ? ['set', 'reset'] : [...ruleKids(rest), 'reset'];
        }
        if(head === 'numbers'){
            if(path.length === 1) return [...GameNumbers.groups(), 'reset'];
            if(path.length === 2) return WOT_GAME_NUMBERS[path[1]] ? [...Object.keys(WOT_GAME_NUMBERS[path[1]]), 'reset'] : [];
            return ['set', 'add', 'reset'];
        }
        if(head === 'audio') return this.audioChildren(path.slice(1));
        const out = new Set();
        if(GameRules.has(path.join('.'))) ['set', 'reset'].forEach(n => out.add(n));
        else for(const k of ruleKids(path)) out.add(k);
        const spec = this.resolve(path);
        if(spec){
            for(const k of Object.keys(spec.steps || {})) out.add(k);
            if(spec.kind === 'value'){ if(spec.set) out.add('set'); if(['number', 'int'].includes(spec.type) && spec.set) out.add('add'); if(spec.reset) out.add('reset'); }
        }
        return [...out];
    },
    /** What can go in a filter at position `index` after a path of names. */
    argOptions(path, index){
        if(path[0] === 'audio') return this.audioArgs(path.slice(1), index);
        const joined = path.join('.'), rule = RULE_HEADS.includes(path[0]) ? path.slice(1).join('.') : joined;
        if(GameRules.has(rule)) return GameRules.type(rule) === 'bool' && index === 0 ? ['true', 'false'] : [];
        if(path[path.length - 1] === 'set' && GameRules.has(path.slice(RULE_HEADS.includes(path[0]) ? 1 : 0, -1).join('.'))) return this.argOptions(path.slice(0, -1), index);
        const spec = this.resolve(path);
        if(!spec){
            const parent = path.length > 1 && this.resolve(path.slice(0, -1));   // x.set[...] on a value
            return parent && parent.kind === 'value' && path[path.length - 1] === 'set' && index === 0 ? this.typeOptions(parent.type) : [];
        }
        if(spec.kind === 'verb'){ const a = (spec.args || [])[index]; return a ? this.typeOptions(a[1]) : []; }
        if(spec.kind === 'value') return index === 0 ? this.typeOptions(spec.type) : [];
        if(spec.kind === 'pick') return index === 0 ? this.typeOptions(spec.of) : [];
        return path.length === 1 && spec.filter ? this.typeOptions(spec.filter) : [];
    },
    typeOptions(type){ const t = CONSOLE_ARGS[type]; try { return t && t.options ? t.options() : []; } catch(e){ return []; } },
    /** One line for the hint under the input: how the command at the caret is written, and what it does. */
    describe(path){
        if(!path.length) return null;
        if(path[0] === 'audio') return this.audioDescribe(path.slice(1));
        const joined = path.join('.'), rule = RULE_HEADS.includes(path[0]) ? path.slice(1).join('.') : joined;
        if(GameRules.has(rule)) return `${rule}[${GameRules.type(rule) === 'bool' ? 'true|false' : 'n'}] = ${this.ruleText(rule)}  ${T('console.rule.' + rule)}`;
        const spec = this.resolve(path);
        if(spec && spec.help && THEAYA_TEXT[spec.help]) return `${this.usage(joined, spec, path.length === 1)}  ${T(spec.help)}`;
        return null;
    },

    /* ----- writing trees back as text (messages) ----- */
    filterText(f){ return (f.negate ? '!' : '') + '[' + f.items.map(it => it.expr ? this.text(it.expr) : it.str ? JSON.stringify(it.value) : (it.not ? '!' : '') + (it.tag ? '#' : '') + it.value).join(', ') + ']'; },
    text(n){
        if(!n) return '';
        const sub = c => c.type === 'and' || c.type === 'or' ? `(${this.text(c)})` : this.text(c);
        switch(n.type){
            case 'chain':   return n.steps.map(s => (s.tag ? '#' : '') + s.name + (s.filter ? this.filterText(s.filter) : '')).join('.');
            case 'at':      return this.text(n.target) + '@' + this.text(n.context);
            case 'compare': return `${this.text(n.left)} ${n.op} ${n.right}`;
            case 'not':     return '!' + sub(n.expr);
            case 'and':     return n.items.map(sub).join(' & ');
            case 'or':      return n.items.map(sub).join(' | ');
            case 'number':  return String(n.value);
            case 'string':  return JSON.stringify(n.value);
        }
        return '';
    },
};


/* ---------------------------------------------------------------------
 * 6. The admin console on screen
 *   Enter (the `console` bind) opens it, for accounts with the 'admin' role (or _devSecrets.adminConsole). It sits
 *   at the top of the screen between the stats and the clock, over the running game (the world doesn't pause).
 *   While its line has the focus the game's keys are off (uiTextBox). Enter runs the line, Enter on an empty line
 *   or Esc closes it, Tab completes, Up / Down go through earlier lines, Page Up / Down and the mouse wheel scroll
 *   what it said. A click on the world leaves the line (the console stays open), Enter takes you back to it.
 *   handleInput calls input(hit) first thing, hudLayer.render calls draw() (before the quick hint and tooltip).
 * --------------------------------------------------------------------- */
const AdminConsole = {
    open: false,
    log: [],                 // { text, color } (newest last)
    MAX_LOG: 400,
    history: [],             // lines run before (newest last), kept in localStorage
    HISTORY_KEY: 'theaya.console.history',
    MAX_HISTORY: 60,
    histAt: null,            // where Up / Down are in the history (null: on the line being typed)
    draft: '',               // the line being typed while going through the history
    scroll: 0,               // lines scrolled up from the newest
    tabList: null,           // the completions Tab found (shown under the line until something is typed)
    rows: 12,                // log lines shown (the last layout)
    box: null,               // the line: a uiTextBox, made the first time the console opens
    _focusNext: false,       // put the typing in the line once it's drawn (draw): a text box that hasn't been drawn yet counts as hidden and drops its focus
    _hint: null, _hintKey: null,

    /** May the console open? An admin account (MALOnline role 'admin'), or _devSecrets.adminConsole; and a game going on. */
    allowed(){
        if(typeof Theaya === 'undefined' || !Theaya.ready || (typeof Menu !== 'undefined' && Menu.active)) return false;
        if(typeof _devSecrets !== 'undefined' && _devSecrets.adminConsole) return true;
        const c = typeof TheayaOnline !== 'undefined' ? TheayaOnline.client : null;
        return !!(c && c.signedIn && c.permissions && c.permissions.isAdmin);
    },
    /** The console's font: a monospaced one, falling back to the HUD's (for Japanese). */
    font(){ const f = typeof hudFont === 'function' ? hudFont() : 'sans-serif'; return 'Consolas,Menlo,' + (f === 'sans-serif' ? 'monospace' : f + ',monospace'); },
    ensureBox(){
        if(this.box) return this.box;
        const b = this.box = new uiTextBox(0, 0, 400, 28, { maxLength: 500, format: { text: { size: 13 }, padding: 9, radius: 6,
            colors: { base:'#0b0e15', focus:'#0b0e15', outline:'rgba(255,255,255,0.18)', outlineFocus:'#ffd75e' } } }, 'theaya_hud');
        b.on('submit', e => this.submit(e.value));
        b.on('cancel', () => this.hide());
        b.on('input', () => { this.tabList = null; this.histAt = null; });
        try { const h = JSON.parse(localStorage.getItem(this.HISTORY_KEY) || '[]'); if(Array.isArray(h)) this.history = h.filter(s => typeof s === 'string').slice(-this.MAX_HISTORY); } catch(e){}
        return b;
    },
    show(){
        if(!this.allowed()) return false;
        const first = !this.open && !this.log.length;
        this.open = true;
        this.ensureBox();
        if(first) this.print(T('console.welcome'), CC.dim);
        this._focusNext = true;   // (draw focuses it, right after drawing it)
        return true;
    },
    hide(){
        this.open = false;
        this.tabList = null;
        this._focusNext = false;
        if(this.box) this.box.blur();
    },
    focus(){
        if(!this.box) return;
        this.box.focus();
        const n = this.box.value.length;
        this.box.select(n);
    },
    get typing(){ return !!(this.open && this.box && this.box.focused); },
    print(text, color = CC.info){
        for(const l of String(text).split('\n')) this.log.push({ text: l, color });
        if(this.log.length > this.MAX_LOG) this.log.splice(0, this.log.length - this.MAX_LOG);
        this.scroll = 0;
    },
    /** Enter in the line: run it (an empty line closes the console). */
    submit(value){
        const src = String(value ?? '').trim();
        if(!src){ this.hide(); return; }
        this.box.clear();
        this.tabList = null; this.histAt = null;
        if(this.history[this.history.length - 1] !== src){
            this.history.push(src);
            if(this.history.length > this.MAX_HISTORY) this.history.splice(0, this.history.length - this.MAX_HISTORY);
            try { localStorage.setItem(this.HISTORY_KEY, JSON.stringify(this.history)); } catch(e){}
        }
        this.print('> ' + src, CC.cmd);
        if(!this.allowed()){ this.print(T('console.denied'), CC.err); this.hide(); return; }
        const r = ConsoleRun.run(src);
        if(r.clear) this.log = [];
        for(const l of r.lines) this.print(l.text, l.color);
        GameNumbers.add('console.commands');
    },
    /** Up / Down: the lines run before. */
    browse(dir){
        const h = this.history;
        if(!h.length || !this.box) return;
        if(this.histAt == null){ if(dir > 0) return; this.draft = this.box.value; this.histAt = h.length; }
        this.histAt = Math.max(0, Math.min(h.length, this.histAt + dir));
        const v = this.histAt === h.length ? this.draft : h[this.histAt];
        if(this.histAt === h.length) this.histAt = null;
        this.box.value = v;
        this.box.select(v.length);
        this.tabList = null;
    },
    scrollBy(n){ this.scroll = Math.max(0, this.scroll + n); },

    /* ----- Tab ----- */
    /** What's being typed at the caret: { partial, start, kind: 'top' | 'step' | 'arg' | 'place', path, arg }. */
    context(before){
        // in "quoted text" that isn't closed yet, the partial is all of it from its quote (Tab: audio.entity.Walking["walk_#soil_)
        let quoteAt = -1;
        for(let i = 0, q = null; i < before.length; i++){
            const c = before[i];
            if(q){ if(c === '\\') i++; else if(c === q){ q = null; quoteAt = -1; } }
            else if(c === '"' || c === "'"){ q = c; quoteAt = i; }
        }
        const partial = quoteAt >= 0 ? before.slice(quoteAt) : /#?[A-Za-z0-9_]*$/.exec(before)[0], start = before.length - partial.length;
        let depth = 0, open = -1, commas = 0, quote = null;
        for(let i = start - 1; i >= 0; i--){   // the innermost '[' still open before the caret
            const c = before[i];
            if(quote){ if(c === quote) quote = null; continue; }
            if(c === '"' || c === "'"){ quote = c; continue; }
            if(c === ']') depth++;
            else if(c === '['){ if(depth === 0){ open = i; break; } depth--; }
            else if(c === ',' && depth === 0) commas++;
        }
        if(open >= 0){
            const inner = before.slice(open + 1, start);
            // inside a filter a whole condition can start again ([fill_water | milk]): after & | ( ! it's a new chain
            if(/[&|(!]\s*$/.test(inner) || /^\s*$/.test(inner) || /,\s*$/.test(inner)) return { partial, start, kind:'arg', path: this.pathBefore(before.slice(0, open)), arg: commas };
            const prev = inner.replace(/\s+$/, '');
            if(prev.endsWith('.')) return { partial, start, kind:'step', path: this.pathBefore(before.slice(0, start).replace(/\s*\.\s*$/, '')) };
            return { partial, start, kind:'arg', path: this.pathBefore(before.slice(0, open)), arg: commas };
        }
        const prev = before.slice(0, start).replace(/\s+$/, '');
        if(prev.endsWith('.')) return { partial, start, kind:'step', path: this.pathBefore(prev.slice(0, -1)) };
        if(prev.endsWith('@')) return { partial, start, kind:'place', path: [] };
        return { partial, start, kind:'top', path: [] };
    },
    /** The step names of the chain that ends where `s` ends ('player.skill[hunter]' -> ['player', 'skill']). */
    pathBefore(s){
        const names = [];
        let i = s.length;
        for(;;){
            while(i > 0 && /\s/.test(s[i - 1])) i--;
            if(s[i - 1] === ']'){   // skip a filter
                let d = 0;
                while(i > 0){ i--; if(s[i] === ']') d++; else if(s[i] === '['){ d--; if(d === 0) break; } }
                if(s[i - 1] === '!') i--;
            }
            let j = i;
            while(j > 0 && /[A-Za-z0-9_]/.test(s[j - 1])) j--;
            if(j === i) break;
            let name = s.slice(j, i);
            if(s[j - 1] === '#'){ name = '#' + name; j--; }
            names.unshift(name);
            i = j;
            while(i > 0 && /\s/.test(s[i - 1])) i--;
            if(s[i - 1] !== '.') break;
            i--;
        }
        return names;
    },
    options(c){
        switch(c.kind){
            case 'top':   return ConsoleRun.topNames();
            case 'place': return ['mouse', 'player', 'spawn', 'home', 'cell', 'range', 'structure', ...Object.keys(CREATURES), ...CREATURE_GROUPS.map(g => '#' + g)];
            case 'step':  return ConsoleRun.childrenOf(c.path);
            case 'arg':   return ConsoleRun.argOptions(c.path, c.arg);
        }
        return [];
    },
    /** Tab: complete the word at the caret (as far as every match agrees), listing the matches under the line. */
    complete(){
        const b = this.box, el = b && b._el;
        if(!el) return;
        const caret = el.selectionStart ?? b.value.length, text = b.value, before = text.slice(0, caret), after = text.slice(caret);
        // (a quote at the start doesn't count: "walk matches "walk_#soil_loose.mp3", and walk does too)
        const bare = s => String(s).replace(/^["']/, '').toLowerCase(), c = this.context(before), low = bare(c.partial);
        const opts = [...new Set(this.options(c))].filter(o => bare(o).startsWith(low)).sort();
        if(!opts.length){ this.tabList = { none: true }; return; }
        const common = opts.reduce((a, o) => { let i = 0; while(i < a.length && i < o.length && a[i].toLowerCase() === o[i].toLowerCase()) i++; return a.slice(0, i); });
        const insert = opts.length === 1 ? opts[0] : common.length > c.partial.length ? common : c.partial;
        b.value = before.slice(0, c.start) + insert + after;
        b.select(c.start + insert.length);
        this.tabList = opts.length > 1 ? { list: opts } : null;
    },
    /** The hint under the line: Tab's matches, else how the command at the caret is written. */
    hintLine(){
        if(this.tabList) return this.tabList.none ? { text: T('console.noMatch'), color: CC.warn } : { text: T('console.matches', { list: this.tabList.list.join('  ') }), color: CC.value };
        const b = this.box, el = b && b._el;
        if(!el || !b.value.trim()) return { text: T('console.keys'), color: CC.dim };
        const key = b.value + '|' + el.selectionStart;
        if(this._hintKey !== key){
            this._hintKey = key;
            const c = this.context(b.value.slice(0, el.selectionStart ?? b.value.length));
            const full = c.kind === 'arg' ? c.path : c.kind === 'place' ? [] : [...c.path, c.partial].filter(Boolean);
            let text = null;
            try { text = ConsoleRun.describe(full) || (c.kind !== 'arg' ? ConsoleRun.describe(c.path) : null); } catch(e){ text = null; }
            this._hint = text ? { text, color: CC.info } : { text: T('console.keys'), color: CC.dim };
        }
        return this._hint;
    },

    /* ----- every tick (handleInput) ----- */
    /** Enter opens the console (or puts the typing back in its line), a click on it types there, the wheel over it scrolls it.
     *  Returns true when the tick's input was the console's. */
    input(hit){
        if(this.open && !this.allowed()) this.hide();
        if(typeof Keys !== 'undefined' && Keys.pressed('default@console') && this.allowed()){ this.show(); return true; }
        if(!this.open) return false;
        const over = !!(hit && hit.kind === 'console');
        if(over && Keys.pressed('mouse@left')) this._focusNext = true;
        if(over && _wheelInput.steps){ this.scrollBy(-_wheelInput.steps * 3); _wheelInput.steps = 0; _wheelInput.dx = _wheelInput.dy = 0; }
        return false;
    },

    /* ----- drawing (hudLayer.render) ----- */
    /** Where it goes: between the stats panel (top left) and the clock (top right), or across the top on a narrow window. */
    layout(){
        let x0 = 272, x1 = width - 260;
        if(x1 - x0 < 440){ x0 = 12; x1 = width - 12; }
        const w = Math.min(900, x1 - x0), x = Math.round(x0 + (x1 - x0 - w) / 2), y = 12;
        const rows = Math.max(4, Math.min(16, Math.floor((height * 0.46 - 100) / 16)));
        const logY = y + 32, inputY = logY + rows * 16 + 6, hintY = inputY + 36;
        return { x, y, w, h: hintY + 18 - y, rows, logY, inputY, hintY };
    },
    /** A log entry broken into lines that fit `w` px (cached per entry). */
    wrap(entry, w, font){
        if(entry._w === w && entry._f === font) return entry._lines;
        const out = [], words = String(entry.text).split(/(\s+)/);
        let line = '';
        const push = () => { out.push(line); line = ''; };
        for(const word of words){
            if(textWidth(line + word) <= w){ line += word; continue; }
            if(line.trim()) push();
            if(/^\s+$/.test(word)){ line = ''; continue; }
            let piece = '';
            for(const ch of word){ if(textWidth(piece + ch) > w && piece){ out.push(piece); piece = ''; } piece += ch; }   // a word wider than the line
            line = piece;
        }
        if(line || !out.length) out.push(line);
        entry._w = w; entry._f = font; entry._lines = out;
        return out;
    },
    draw(){
        if(!this.open) return;
        if(!this.allowed()){ this.hide(); return; }
        const L = this.layout(), typing = this.typing, font = this.font();
        this.rows = L.rows;
        push();
        noStroke(); fill(10, 13, 20, typing ? 238 : 205); rect(L.x, L.y, L.w, L.h, 10);
        noFill(); stroke(255, 215, 94, typing ? 110 : 45); strokeWeight(1); rect(L.x + 0.5, L.y + 0.5, L.w - 1, L.h - 1, 10);
        // the title, and the cell under the mouse (for cell[x, y] / player.teleport[x, y])
        noStroke(); textFont(hudFont()); textStyle(BOLD); textSize(13); fill(CC.head); textAlign(LEFT, CENTER);
        text(T('console.title'), L.x + 12, L.y + 16);
        textStyle(NORMAL); textSize(10.5); fill(150); textAlign(RIGHT, CENTER);
        const mc = areaZones.home.toCell(mouse.x, mouse.y);
        text((mc ? T('console.mouseAt', { x: mc.x, y: mc.y }) + '   ' : '') + (typing ? T('console.keysShort') : T('console.unfocused', { key: bindText(Binds.get('console')) })), L.x + L.w - 12, L.y + 16);
        // what it said: the newest at the bottom, scrolled up by `scroll` lines
        textFont(font); textSize(12.5); textAlign(LEFT, TOP);
        const lw = L.w - 24, lines = [];
        for(const e of this.log) for(const t of this.wrap(e, lw, font)) lines.push({ text: t, color: e.color });
        this.scroll = Math.max(0, Math.min(this.scroll, lines.length - L.rows));
        const startAt = Math.max(0, lines.length - L.rows - this.scroll);
        for(let k = 0; k < L.rows && startAt + k < lines.length; k++){ const ln = lines[startAt + k]; fill(ln.color); text(ln.text, L.x + 12, L.logY + k * 16); }
        if(this.scroll > 0){ fill(CC.dim); textAlign(RIGHT, TOP); textSize(10.5); text(T('console.scrolled', { n: this.scroll }), L.x + L.w - 12, L.logY + (L.rows - 1) * 16 + 2); }
        // the line
        const b = this.ensureBox();
        b.format.text.font = font;
        b.placeholder = T('console.placeholder');
        b.place(L.x + 10, L.inputY, L.w - 20, 30).render();
        if(this._focusNext){ this._focusNext = false; this.focus(); }
        // under it: Tab's matches, or how the command being typed is written
        const hint = this.hintLine();
        textFont(font); textSize(11); textAlign(LEFT, TOP); fill(hint.color);
        let ht = hint.text;
        while(ht.length > 4 && textWidth(ht) > L.w - 24) ht = ht.slice(0, -2);
        if(ht !== hint.text) ht = ht.slice(0, -1) + '…';
        text(ht, L.x + 12, L.hintY);
        pop();
        region(L.x, L.y, L.w, L.h, { kind:'console' });   // clicks here don't reach the world; the wheel scrolls it
        region(L.x + 10, L.inputY, L.w - 20, 30, { kind:'console', text: true });
    },
};
// Keys the line keeps for the console (in the capture phase, before the text box itself sees them): Tab completes
// instead of leaving the line, Up / Down go through the history, Page Up / Down scroll, and a held Enter doesn't
// repeat (which would run an empty line and close the console right after it opened).
window.addEventListener('keydown', e => {
    const b = AdminConsole.box;
    if(!b || !b._el || e.target !== b._el || e.isComposing || e.keyCode === 229) return;
    const take = () => { e.preventDefault(); e.stopPropagation(); };
    if(e.key === 'Enter' && e.repeat){ take(); return; }
    if(e.key === 'Tab'){ take(); AdminConsole.complete(); return; }
    if(e.key === 'ArrowUp' || e.key === 'ArrowDown'){ take(); AdminConsole.browse(e.key === 'ArrowUp' ? -1 : 1); return; }
    if(e.key === 'PageUp' || e.key === 'PageDown'){ take(); AdminConsole.scrollBy((e.key === 'PageUp' ? 1 : -1) * Math.max(1, AdminConsole.rows - 1)); }
}, true);
