// ============================================================
// Global.js
// ------------------------------------------------------------
// Core engine bootstrap: error classes, utility functions,
// FPS tracking, the Message system, the p5 colorText extension,
// and the World class (fixed-timestep game loop + render loop).
//
// This file is intentionally dependency-light so it can load
// first, before any other engine file, when running from disk.
// ============================================================

// ============================================
// ERROR CLASSES
// ============================================
// Custom error types so console output clearly shows which
// subsystem failed (rendering, hitbox, scene, world, etc.).
class rendererError extends Error {
    constructor(msg) { super(msg); this.name = "GameObject|Rendering"; }
}
class gameObjectError extends Error {
    constructor(msg) { super(msg); this.name = "GameObject"; }
}
class hitboxError extends Error {
    constructor(msg) { super(msg); this.name = "GameObject|HitBox"; }
}
class sceneError extends Error {
    constructor(msg) { super(msg); this.name = "Scene"; }
}
class typeError extends Error {
    constructor(msg) { super(msg); this.name = "MALE|TypeError"; }
}
class numberError extends Error {
    constructor(msg) { super(msg); this.name = "MALE|NumaricalError"; }
}
class worldError extends Error {
    constructor(msg) { super(msg); this.name = "MALE"; }
}
class tileMatrixError extends Error {
    constructor(msg) { super(msg); this.name = "TileMatrix"; }
}
// Thrown by MALOnline (male/onlineServices.js). `code` says what went wrong
// ('not_signed_in', 'no_permission', 'network', ...); `cause` is the original error.
class onlineError extends Error {
    constructor(msg, code = 'server', cause) {
        super(msg);
        this.name = "MALE|Online";
        this.code = code;
        if (cause !== undefined) this.cause = cause;
    }
}

// ============================================
// UTILITY FUNCTIONS
// ============================================



/**
 * Pads a number with leading zeros and trailing zeros so it
 * always has `totalLength` integer digits and `decimalPlaces`
 * decimal digits. Example: pad(3, 4, 2) -> "0003.00".
 */
function pad(num, totalLength = 1, decimalPlaces = 2) {
    let str = num + '';

    if (str.includes('.')) {
        let parts = str.split('.');
        let intPart = parts[0];
        let decPart = parts[1];

        while (decPart.length < decimalPlaces) {
            decPart += '0';
        }
        decPart = decPart.slice(0, decimalPlaces);
        str = intPart + '.' + decPart;
    } else {
        str = str + '.' + '0'.repeat(decimalPlaces);
    }

    let intPart = str.split('.')[0];
    let decPart = str.split('.')[1];

    while (intPart.length < totalLength) {
        intPart = '0' + intPart;
    }

    return intPart + (decimalPlaces > 0 ? '.' : '') + decPart;
}




// ============================================
// FPS TRACKER
// ============================================
// Measures render FPS and keeps a rolling average. Updates
// World.stats so HUD scripts can read fpsColor / averageFPS.
class FPSTracker {
    constructor() {
        this.frameCount = 0;
        this.currentFPS = 0;
        this.lastUpdateTime = performance.now();
        this.updateInterval = 500;
        this.fpsHistory = [];
        this.maxHistory = 60;
        this.averageFPS = 0;
    }

    tick() {
        this.frameCount++;
        const now = performance.now();

        if (now - this.lastUpdateTime >= this.updateInterval) {
            const elapsedSeconds = (now - this.lastUpdateTime) / 1000;
            this.currentFPS = Math.round(this.frameCount / elapsedSeconds);

            this.fpsHistory.push(this.currentFPS);
            if (this.fpsHistory.length > this.maxHistory) {
                this.fpsHistory.shift();
            }

            if (this.fpsHistory.length > 0) {
                const sum = this.fpsHistory.reduce((a, b) => a + b, 0);
                this.averageFPS = Math.round(sum / this.fpsHistory.length);
            }

            if (typeof World !== 'undefined' && World.stats) {
                World.stats.fps = this.currentFPS;
                World.stats.averageFPS = this.averageFPS;

                if (this.currentFPS < 30) {
                    World.stats.fpsColor = "red";
                } else if (this.currentFPS < 50) {
                    World.stats.fpsColor = "yellow";
                } else {
                    World.stats.fpsColor = "green";
                }
            }

            this.frameCount = 0;
            this.lastUpdateTime = now;
        }
    }

    getFPS() { return this.currentFPS; }
    getAverageFPS() { return this.averageFPS; }

    getPerformanceStatus() {
        if (this.currentFPS < 30) return "Poor";
        if (this.currentFPS < 50) return "Fair";
        return "Good";
    }
}

const fpsTracker = new FPSTracker();

// ============================================
// MESSAGE SYSTEM
// ============================================
// All runtime messages (including Unit Test output) go through
// this class. Messages are filtered by World.chat.rules and
// flushed to the console once per second by the main loop.
// ============================================
// MESSAGE SYSTEM
// ============================================
// All runtime messages (including Unit Test output) go through
// this class. Messages are filtered by the active World's chat
// rules and flushed to the console once per second by its loop.
class Message {
    static init(msg) {
        if (!msg) return;
        const world = World.active;
        if (!world || !world.chat) return;
        let query = world.chat.rules.every(rule => rule.test(msg.message));
        if (query || msg.logs) world.chat.messages.push(msg);
        else world.chat.query.push(msg);
        if (Message.logs) Message.logs.push(msg);
        else Message.logs = [msg];
    }

    constructor(msg, logs = true, exe = false) {
        this.message = msg;
        this.time = World.active ? World.active.currentTime : 0;
        this.executable = exe;
        this.log = logs;
        Message.init(this);
    }
}
// ============================================
// P5.JS COLOR TEXT EXTENSIONS
// ============================================
// Adds colorText("\\red|Hello| \\blue|World|", x, y) which
// parses inline color codes and draws each segment with the
// current text settings (size, align, style).
if (typeof p5 !== 'undefined') {
    p5.prototype._parseColoredText = function (str) {
        const lines = str.split('\n');
        const result = [];

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const regex = /\\([^|\\\n]+)\|([^|]+)\|/g;
            const parts = [];
            let lastIndex = 0;
            let match;

            while ((match = regex.exec(line)) !== null) {
                if (match.index > lastIndex) {
                    parts.push({ text: line.substring(lastIndex, match.index), color: null });
                }
                parts.push({ text: match[2], color: match[1] });
                lastIndex = match.index + match[0].length;
            }

            if (lastIndex < line.length) {
                parts.push({ text: line.substring(lastIndex), color: null });
            }

            const lineParts = parts.length ? parts : [{ text: line, color: null }];
            result.push(...lineParts);

            if (i < lines.length - 1) {
                result.push({ text: '\n', color: null, isNewline: true });
            }
        }

        return result;
    };

    p5.prototype.colorText = function (str, x = 0, y = 0, horizontal = LEFT, vertical = BASELINE, maxWidth) {
        const parts = this._parseColoredText(str);
        let currentX = x;
        let currentY = y;

        const originalFill = this.drawingContext.fillStyle;

        for (const part of parts) {
            if (part.isNewline) {
                currentX = x;
                currentY += (this.textLeading() || 20);
                continue;
            }

            if (part.color) {
                try {
                    this.fill(part.color);
                } catch (e) {
                    this.fill(originalFill);
                }
            }

            this.text(part.text, currentX, currentY, maxWidth);
            currentX += this.textWidth(part.text);
        }

        this.fill(originalFill);
        return this;
    };
}

// ============================================
// PING TRACKING
// ============================================
let refresher = {
    last: -1,
    ping: -1,
};

// ============================================
// WORLD CLASS
// ============================================
// Owns a fixed-timestep game loop. Rendering happens every
// animation frame; game logic (object updates, object scripts,
// input polling) only runs on a "tick" whose duration is set
// by `tickLength` (ms). Default 20ms -> 50 ticks/sec.
//
// ALL mutable state lives on the INSTANCE (this.canvas,
// this.tick, this.mouse, ...). The only static members are:
//   World.active    - the currently-running instance (or null)
//   World.instances - all live instances
//   World.started   - whether any instance has ever been created
//
// For backwards compatibility with older engine code that
// still reads World.canvas, World.mouse, etc., static getters
// proxy to World.active. New code should prefer `this.` inside
// the class or `world.` / `World.active.` outside it.
class World {
    // ---------- Static registry ----------
    static get active() { return World._active || null; }
    static set active(w) { World._active = w; }

    static get instances() { return World._instances || []; }

    static get started() { return !!World._started; }
    static set started(v) { World._started = !!v; }

    // ---------- Backward-compat proxies to the active world ----------
    // These let older code keep reading World.canvas, World.mouse,
    // etc. New code should read from the instance directly.
    static get canvas()       { return World.active ? World.active.canvas       : undefined; }
    static get mouse()        { return World.active ? World.active.mouse        : undefined; }
    static get keyboard()     { return World.active ? World.active.keyboard     : undefined; }
    static get controller()   { return World.active ? World.active.controller   : undefined; }
    static get gestures()     { return World.active ? World.active.gestures     : undefined; }
    static get camera()       { return World.active ? World.active.camera       : undefined; }
    static get chat()         { return World.active ? World.active.chat         : undefined; }
    static get stats()        { return World.active ? World.active.stats        : undefined; }
    static get defaults()     { return World.active ? World.active.defaults     : undefined; }
    static get tick()         { return World.active ? World.active.tick         : 0; }
    static get tickLength()   { return World.active ? World.active.tickLength   : 20; }
    static get tickRate()     { return World.active ? World.active.tickRate     : 50; }
    static get updateTick()   { return World.active ? World.active.updateTick   : false; }
    static get currentTime()  { return World.active ? World.active.currentTime  : 0; }
    static get time()         { return World.active ? World.active.time         : 0; }
    static get startTime()    { return World.active ? World.active.startTime    : performance.now(); }
    static get ping()         { return World.active ? World.active.ping         : -1; }
    static get players()      { return World.active ? World.active.players      : []; }
    static get gyroKeyboard() { return World.active ? World.active.gyroKeyboard : undefined; }
    static get debugMode()    { return World.active ? World.active.debugMode    : false; }
    static get language()     { return World.active ? World.active.language     : 'english'; }
    static get online()       { return World.active ? World.active.online       : null; }

    // ---------- Where the engine runs (static, no instance needed) ----------

    /**
     * Where this page runs, its installation location:
     *   'local'   from this computer: a file:// page, or a server on this computer or the local network
     *             (localhost, 127.x, ::1, 10.x, 192.168.x, 172.16-31.x, *.local)
     *   'global'  a hosted site, such as the GitHub Pages website
     * Local copies share their browser storage with every other page on the computer (file://) and are often
     * a different version than the website, so games use it to keep saves apart (World of Theaya) and the
     * online services report it (MALOnline presence). Setting World.installation = 'local' | 'global'
     * overrides the detection (tests); null goes back to detecting it.
     */
    static get installation() {
        if (World._installation) return World._installation;
        return World.installationOf(typeof location !== 'undefined' ? location.href : '');
    }
    static set installation(v) {
        if (v != null && v !== 'local' && v !== 'global') throw new worldError("World.installation is 'local' or 'global'");
        World._installation = v || null;
    }
    /** The installation location of a page address: 'local' | 'global' (see World.installation). */
    static installationOf(url) {
        let u;
        try { u = new URL(String(url)); } catch (e) { return 'local'; }
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return 'local';   // file:, and anything that isn't a website
        const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
        if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h === '0.0.0.0' || h === '::1') return 'local';
        if (/^(127|10)\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^169\.254\./.test(h)) return 'local';
        if (/^(f[cd][0-9a-f]{2}|fe80):/.test(h)) return 'local';   // IPv6 private / link-local
        return 'global';
    }

    /**
     * Which version of the site this page belongs to, its release channel:
     *   'release'  the site everyone plays: the website's root, and every local copy
     *   'beta'     new code being tried out before it's released: the `beta` branch, published in the website's /beta/
     *              folder (.github/workflows/static.yml), for accounts with the 'beta.access' permission
     * Both share the website's browser storage, so games keep their saves apart by it (World of Theaya). Taken from the
     * page's address (a website page in /beta/); ?channel=beta (or release) in it picks one, to try the beta's rules on a
     * local copy, and setting World.channel = 'release' | 'beta' overrides it; null goes back to the address.
     */
    static get channel() {
        if (World._channel) return World._channel;
        return World.channelOf(typeof location !== 'undefined' ? location.href : '');
    }
    static set channel(v) {
        if (v != null && v !== 'release' && v !== 'beta') throw new worldError("World.channel is 'release' or 'beta'");
        World._channel = v || null;
    }
    /** The release channel of a page address: 'beta' for a website page in /beta/ (or ?channel=beta), else 'release'. */
    static channelOf(url) {
        let u;
        try { u = new URL(String(url)); } catch (e) { return 'release'; }
        const q = /[?&]channel=(release|beta)\b/.exec(u.search || '');
        if (q) return q[1];
        return World.inBetaFolder(url) ? 'beta' : 'release';
    }
    /** Is this address a page in the website's /beta/ folder (the beta's copy of the site)? */
    static inBetaFolder(url) {
        let u;
        try { u = new URL(String(url)); } catch (e) { return false; }
        return World.installationOf(url) === 'global' && /^\/beta\//.test(u.pathname);
    }
    /** The way from this page to the site's root: '../' from a page in the beta's folder, else ''. */
    static get siteRoot() {
        return World.inBetaFolder(typeof location !== 'undefined' ? location.href : '') ? '../' : '';
    }
    /** The address of `page` (from the site's root, like 'world_of_theaya.html') in a channel's copy of the site, from this
     *  page: World.channelUrl('beta', 'index.html') is 'beta/index.html' from the root, 'index.html' from the beta. A
     *  local copy has no beta folder: there it's the page in this folder, with '?channel=beta' for the beta. */
    static channelUrl(channel, page) {
        if (World.installationOf(typeof location !== 'undefined' ? location.href : '') !== 'global') return page + (channel === 'beta' ? '?channel=beta' : '');
        const url = World.siteRoot + (channel === 'beta' ? 'beta/' : '') + page;
        return url.replace(/^\.\.\/beta\//, '');   // (a beta page to another beta page: no need to go up and back down)
    }

    // ---------- The player's device and screen (static, no instance needed) ----------

    /**
     * The player's 'home' device: 'mobile' (a phone or tablet: touch is the main input) or 'computer'
     * (a mouse and keyboard). Games use it to show touch controls; getInput('default@<action>') also
     * reads an action's `mobile` binds on a mobile device. Taken from the browser (World.detectDevice);
     * a page address with ?device=mobile (or computer) picks one, and setting World.device = 'mobile' |
     * 'computer' overrides it (to try the mobile controls on a computer); null goes back to detecting it.
     */
    static get device() {
        if (World._device) return World._device;
        // ?device= in the page address: read once (games ask for the device many times a frame, and reading location
        // isn't free; the address's query only changes with a new page)
        if (World._queryDevice === undefined) {
            const m = typeof location !== 'undefined' ? /[?&]device=(mobile|computer)\b/.exec(location.search || '') : null;
            World._queryDevice = m ? m[1] : null;
        }
        if (World._queryDevice) return World._queryDevice;
        if (!World._detectedDevice) World._detectedDevice = World.detectDevice();
        return World._detectedDevice;
    }
    static set device(v) {
        if (v != null && v !== 'mobile' && v !== 'computer') throw new worldError("World.device is 'mobile' or 'computer'");
        World._device = v || null;
    }
    /** What the browser says the device is: 'mobile' | 'computer' (see World.device). */
    static detectDevice() {
        if (typeof navigator === 'undefined') return 'computer';
        const nav = navigator, ua = nav.userAgent || '';
        if (nav.userAgentData && nav.userAgentData.mobile === true) return 'mobile';
        if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobi|Silk|Kindle/i.test(ua)) return 'mobile';
        if (/Macintosh/.test(ua) && nav.maxTouchPoints > 1) return 'mobile';   // iPadOS says it's a Mac
        try {   // no hint in the name: a touch screen without any mouse or trackpad
            if (nav.maxTouchPoints > 0 && typeof matchMedia === 'function' && !matchMedia('(any-pointer: fine)').matches) return 'mobile';
        } catch (e) { /* old browser */ }
        return 'computer';
    }
    static get isMobile() { return World.device === 'mobile'; }
    /** The page's width / height (World.pageSize, CSS px): above 1 is wider than tall. */
    static get aspectRatio() { const p = World.pageSize(); return p.width / p.height; }
    /** 'landscape' (wider than tall, or square) or 'portrait'. A phone turned sideways fires the World's resize (world.onResize). */
    static get orientation() { return World.aspectRatio >= 1 ? 'landscape' : 'portrait'; }
    /**
     * Everything about the screen in one object, to lay a game out by:
     * { device, touch, width, height (the page, CSS px), canvasWidth, canvasHeight (p5's width / height),
     *   aspectRatio, orientation, pixelRatio (devicePixelRatio) }.
     */
    static get display() {
        const p = World.pageSize(), c = World.active && World.active.canvas;
        return {
            device: World.device,
            touch: typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0,
            width: p.width, height: p.height,
            canvasWidth: c ? c.width : p.width, canvasHeight: c ? c.height : p.height,
            aspectRatio: p.width / p.height,
            orientation: p.width >= p.height ? 'landscape' : 'portrait',
            pixelRatio: (typeof window !== 'undefined' && window.devicePixelRatio) || 1,
        };
    }

    /**
     * Gives the page a mobile viewport when it has none (<meta name="viewport">): without one a phone lays
     * the page out 980 px wide, zoomed out, and waits after each tap to see if it's a double-tap zoom.
     */
    static ensureViewport() {
        if (typeof document === 'undefined' || !document.head) return;
        if (document.querySelector('meta[name="viewport"]')) return;   // the page's own
        const m = document.createElement('meta');
        m.name = 'viewport';
        m.content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
        document.head.appendChild(m);
    }

    // ---------- Language helpers (static, no instance needed) ----------

    /**
     * Turns a language code or name into the lowercase English name the engine
     * uses: 'en-US' -> 'english', 'es' -> 'spanish', 'Japanese' -> 'japanese'.
     * Anything that isn't a 2-3 letter code is treated as a name already.
     */
    static languageName(tag) {
        if (tag == null) return '';
        const str = String(tag).trim();
        const base = str.split(/[-_]/)[0].toLowerCase();
        if (!/^[a-z]{2,3}$/.test(base)) return str.toLowerCase();
        if (!World._langNameCache) World._langNameCache = {};
        if (World._langNameCache[base]) return World._langNameCache[base];
        let name = World._LANG_NAMES[base] || '';
        if (!name) {
            try {
                const n = new Intl.DisplayNames(['en'], { type: 'language' }).of(base);
                if (n && n.toLowerCase() !== base) name = n.toLowerCase();
            } catch (e) { /* old browser: fall through to the bare code */ }
        }
        return (World._langNameCache[base] = name || base);
    }

    /** The browser's language preferences as engine names, most preferred first, no repeats. */
    static detectLanguages() {
        const nav = typeof navigator !== 'undefined' ? navigator : {};
        const tags = (nav.languages && nav.languages.length) ? nav.languages : [nav.language];
        const out = [];
        tags.forEach(t => {
            const n = World.languageName(t);
            if (n && !out.includes(n)) out.push(n);
        });
        return out;
    }
    objects(returner)   {
        if(!World.active)   return false;
        switch(returner){
            case 'type':
                const list = [];
                shell.allObjects.filter(o => !o.deleted ? o : false).forEach(o => list.push(o.constructor.name));
                return list;
            default:
                return shell.allObjects.filter(o => !o.deleted ? o : false)
        }
    }
    /* 
        {
            <action>:<input>
        }
        {
            left:z,
            reload:r,
            ect...
        }
    */
    binds(type,obj){
        const bind = this.defaults.binds[type];
        if(!bind)return;

        const targets = Object.keys(obj);

    }
    // ---------- Static convenience accessors ----------
    static getMain() { return World.active; }

    static getFPS() {
        return fpsTracker ? fpsTracker.getFPS() : 0;
    }
    static getAverageFPS() {
        return fpsTracker ? fpsTracker.getAverageFPS() : 0;
    }
    static getPerformanceStatus() {
        return fpsTracker ? fpsTracker.getPerformanceStatus() : "Unknown";
    }

    /**
     * Stops every live instance and clears the static registry.
     * For a single instance, prefer `worldInstance.stop()`.
     */
    static delete() {
        (World._instances || []).slice().forEach(w => w.stop());
        World._instances = [];
        World._active = null;
        World._started = false;
    }

    // ============================================================
    // INSTANCE
    // ============================================================

    /**
     * @param {number} tickLength ms per game tick (default 20)
     */
    constructor(tickLength = 20) {
        // Register this instance BEFORE init so any code that
        // calls World.active during init sees this one.
        if (!World._instances) World._instances = [];
        World._instances.push(this);
        if (!World._active) World.active = this;
        World.started = true;

        // ---- Identity ----
        this.id = "MALE:world[" + Math.random().toString(36).substring(2) + "]";
        this.loops = 0;

        // ---- Timing ----
        this.startTime = performance.now();
        this.currentTime = 0;
        this.time = 0;
        this.tick = 0;
        this.tickLength = tickLength > 0 ? tickLength : 20;
        this.tickRate = 1000 / this.tickLength;
        this._tickDeltaSeconds = this.tickLength / 1000;
        this._tickAccumulator = 0;
        // Most ticks one frame runs to catch up after a slow one (0 = no cap: up to a quarter second's worth). The time
        // past the cap is dropped, so a device that can't keep up runs the game a little slower instead of a burst of
        // ticks making the next frame slow too. Not in a hidden tab, which catches up as before (backgroundCatchUp).
        this.maxTicksPerFrame = 0;
        this.updateTick = false;
        this.ping = -1;

        // ---- Running state ----
        this.started = true;    // per-instance "has init run"
        this.paused = false;
        this._rafHandle = null;
        this._running = false;
        this._initialized = false;

        // ---- Background / focus (see _startBackgroundTimer, _watchFocus) ----
        // What the game does when the player looks away. Each is 'run' or 'pause':
        //   whenHidden:    the tab is hidden (switched tabs, minimized the browser).
        //                  'run' keeps real ticks going (driven by a Worker timer).
        //   whenUnfocused: the page is still showing but another program has focus.
        // 'pause' freezes ticks (game time, scene.time, physics) until the player is back;
        // nothing is caught up afterwards. Changing either takes effect right away.
        this.whenHidden = 'run';
        this.whenUnfocused = 'run';
        this.backgroundFps = 0;        // renders per second while hidden and running (0 = none: nobody can see them)
        this.backgroundCatchUp = 60;   // most seconds of game time one background step may run, if the browser stalls the timer
        this.backgroundTimer = 'none'; // what drives hidden-tab ticks: 'worker' (steady), 'interval' (throttled backup) or 'none'
        this.hidden = typeof document !== 'undefined' && !!document.hidden;
        this.focusLost = false;        // true while the browser window is out of focus (page still showing)
        this.onHidden = null;          // () => {}  the tab was hidden
        this.onShown = null;           // () => {}  the tab is showing again
        this.onFocusLost = null;       // () => {}  the window lost focus (not a tab switch): e.g. open a pause menu
        this.onFocusGained = null;     // () => {}  the window got focus back
        this._bgTimer = null;
        this._lastFrameAt = 0;

        // Debug mode enables developer tools such as the DevConsole
        // (backtick to open). Off by default; see setDebugMode().
        this.debugMode = false;

        // ---- Systems (created in init()) ----
        this.mouse = null;
        this.keyboard = null;
        this.controller = null;
        this.camera = null;
        this.canvas = null;
        this.gyroKeyboard = null;

        // ---- Data containers ----
        this.players = [];
        this.chat = {
            messages: [],
            query: [],
            rules: [],
        };

        // ---- Stats ----
        this.stats = {
            fps: 0,
            averageFPS: 0,
            fpsColor: 'white',
            standardFPS: 60,
            tickRate: this.tickRate,
            measuredTickRate: 0,
            ping: { current: -1, max: -1, min: Infinity, color: 'white' },
        };

        // ---- Per-instance defaults ----
        // Built fresh so instances never share nested references.
        this.defaults = World._makeDefaults();

        // ---- Dialog table (see addDialog / getText) ----
        // { key: { english: 'Hello', spanish: 'Hola' }, ... }
        this.dialog = {};

        // ---- Time conversion helpers (bound to this instance) ----
        this.msToTicks = (ms) => ms / this.tickLength;
        this.ticksToMs = (t = this.tick) => t * this.tickLength;
        this.tickToSeconds = (t = this.tick) => (t * this.tickLength) / 1000;
        this.getTick = (total = false) => {
            if (total) return this.tick;
            const ticksPerSecond = 1000 / this.tickLength;
            return this.tick - Math.floor(this.tick / ticksPerSecond) * ticksPerSecond;
        };

        this.init();
        this.startLoop();
        this.loops += 1;

        console.debug(
            `${this.id} started: rendering every frame, ` +
            `game ticks every ${this.tickLength}ms (${this.tickRate} ticks/sec)`
        );
    }

    /**
     * Shared template for per-instance defaults. Returns a fresh
     * object each call so instances never share nested references.
     */
    static _makeDefaults() {
        return {
            _world: { size: 1080, aspect: 9 / 16 },
            scene: "blank",
            classes: ['Message', 'shell', 'Hitbox', 'gameObject', 'Transform', 'Camera', 'Scene'],
            _classes: ['Message', 'shell', 'Hitbox', 'gameObject', 'Transform', 'Camera', 'Scene'],
            gameObject: {
                constructor: [0, 0, 20, 20, "blank"],
                collision: { enabled: true, static: true, pushable: true, solid: true },
                friction: 0.98,
                gravity: 98,
                terminalVelocity: 2000,
            },
            input: { device: 'keyboard', style: 'gyro' },
            // Online services (male/onlineServices.js): what world.connectOnline() uses
            // when its options leave something out (url, key, game, storageKey, ...).
            online: typeof MALOnline !== 'undefined' ? MALOnline.defaults() : {},
            // Language. Names are lowercase English names ('english', 'spanish', ...);
            // codes like 'es' or 'pt-BR' are accepted anywhere and turned into names.
            //   user:   the player's languages, most preferred first (from the browser;
            //           world.setLanguage(name) moves a choice to the front)
            //   system: what the game ships. world.language is the first user language
            //           in `supported`, otherwise `default`.
            lang: {
                user: World.detectLanguages(),
                system: {
                    supported: [],
                    default: 'english',
                },
            },
            // An action's `mobile` binds are getInput strings of the mobile domain (mobile_gestures, male/inputs.js);
            // they work next to the keyboard / controller's on a mobile device (World.device). Add more with
            // world.addMobileBinds({ action: 'mobile@swipe:up' }), or world.defineBinds / setBind(action, input, 'mobile').
            binds: {
                left:  { keyboard: 'a', controller: 'stick@left:x', mobile: 'mobile@drag:left' },
                right: { keyboard: 'd', controller: 'stick@left:x', mobile: 'mobile@drag:right' },
                up:    { keyboard: ['w', 'space'], controller: ['stick@left:y', 'button@select'], mobile: 'mobile@drag:up' },
                down:  { keyboard: ['s', 'shift'], controller: ['stick@left:y', 'button@back'], mobile: 'mobile@drag:down' },
                interact: { keyboard: 'mouse@left', controller: 'trigger@right', mobile: 'mobile@tap' },
                use:      { keyboard: 'mouse@right', controller: 'trigger@left', mobile: 'mobile@hold' },
            },
            // gameNotification:{
            //     position:{
            //         x:0,
            //         y:0,
            //     },
            //     scale:{
            //         x:150,
            //         y:40,
            //     },
            //     displayMode:[LEFT,TOP],
            //     maxStack:5,
            //     duration:5,
            // },
            getBind: (b) => {
                const world = World.active;
                if (!world) return false;
                const bind = world.defaults.binds[b];
                if (!bind) return false;
                return bind[world.defaults.input.device];
            },
        };
    }

    /**
     * Per-instance initialization. Creates input systems, the
     * p5 canvas, the main camera, and the default scene. Safe to
     * call once per instance.
     */
    init() {
        if (this._initialized) return;
        this._initialized = true;

        // Input systems become instance properties.
        this.mouse = new Mouse();
        this.keyboard = new Keyboard();
        this.controller = new _Controller();
        // Touch gestures (swipe, drag, double tap, long press, pinch...): getInput('mobile@...').
        this.gestures = typeof mobile_gestures !== 'undefined' ? new mobile_gestures() : null;

        // Global aliases for convenience - these point at the
        // ACTIVE world's inputs. For multi-world code, read
        // world.mouse directly instead.
        if (World.active === this) {
            window.mouse = this.mouse;
            window.keyboard = this.keyboard;
            window.controller = this.controller;
            window.gestures = this.gestures;
        }

        console.warn(
            "World time tracks have millisecond errors! \n" +
            "Using any display components in the main() function will be bugged!"
        );

        // ----- Class registration + init -----
        let classes = [];
        let msg = "Successfully Registered Classes: \n";
        for (let i = 0; i < this.defaults.classes.length; i++) {
            let c = this.defaults.classes[i];
            try {
                classes[i] = eval(c);
                msg += (`${c}${i < this.defaults.classes.length - 1 ? ", " : ""}`);
            } catch (e) {
                console.error(`Class Registration Failure: "${c}"`);
            }
        }
        console.table(msg);

        console.debug("Attempting Class initializations...");
        let intdds = 0;
        msg = "Successfully initialized Classes: \n";
        classes.forEach(cl => {
            try {
                if (typeof cl.init === 'function') cl.init();
                msg += (`${this.defaults.classes[intdds]}${intdds < this.defaults.classes.length - 1 ? ", " : ""}`);
            } catch (e) {
                console.error(`Class ${this.defaults.classes[intdds]} failed initialization!`);
            }
            intdds++;
        });
        console.table(msg);

        this.defaults.classes = {};
        for (let c in this.defaults._classes) {
            let cl = this.defaults._classes[c];
            this.defaults.classes[cl] = classes[c];
        }

        // ----- Canvas + camera + default scene -----
        frameRate(60);
        this.fitPage(true);   // the page is the canvas and never scrolls (see fitPage)
        const page = World.pageSize(true);
        this.canvas = createCanvas(page.width, page.height);

        // (its view size comes from the canvas; zoom: see "Zoom" in Camera.js)
        this.camera = new Camera(0, 0, {
            zoom: 1,
            minZoom: 0.1,
            maxZoom: 2,
            zoomSpeed: 12,   // setZoom / zoomIn / zoomOut ease at this rate per second (0 = instant)
        });
        this._watchResize();

        new Scene("blank", 70, () => {
			push();
			fill('#ff0000');
			text('Blank',20,20);
			pop();
		});
        
        new Scene("startpage", 50, ()=>{
            push();

            pop();
        });

    }

    /**
     * Starts the per-instance rAF loop.
     *
     * NOTE: the loop body is a `const gameLoop = (t) => {...}`
     * arrow function, NOT `this._mainLoop = function() {...}`.
     * This matters:
     *   - Arrow functions capture `this` lexically, so every
     *     `this.tick`, `this.canvas`, etc. inside the loop
     *     refers to the World instance (not `window`).
     *   - The closure-locals (lastTime, tickRateTimer,
     *     ticksThisSecond) are declared once in startLoop and
     *     persist across frames, instead of being reset every
     *     time the loop recursed through `this._mainLoop`.
     */
    startLoop() {
        if (this._running) return;   // already running
        this._running = true;

        let lastTime = performance.now();
        this.tick = 0;
        this._tickAccumulator = 0;

        if (this.defaults.input.device == 'keyboard' &&
            this.defaults.input.style == 'gyro' &&
            !this.gyroKeyboard) {
            this.gyroKeyboard = new KeyboardStick({
                left:  this.defaults.getBind('left'),
                right: this.defaults.getBind('right'),
                up:    this.defaults.getBind('up'),
                down:  this.defaults.getBind('down'),
            });
        }

        let tickRateTimer = 0;
        let ticksThisSecond = 0;

        /*
         * One step of the loop: the ticks that are due, then (when `draw`) a render.
         * requestAnimationFrame drives it while the tab is visible. Browsers stop rAF in a
         * hidden tab, so the background timer (see _startBackgroundTimer) drives it there:
         * the game keeps running, rendering only `backgroundFps` times a second (function
         * scene scripts run on renders, so they keep going too, just slower).
         */
        const step = (currentTime, draw) => {
            World._frameNo = (World._frameNo || 0) + 1;   // (a new frame: World.windowSize measures the page again)
            // the screen's scaling changed (another monitor, or a page zoom with no resize event): fit the canvas again
            if (draw && this.resizeToWindow && typeof window !== 'undefined' && window.devicePixelRatio !== this._lastDpr) {
                this._lastDpr = window.devicePixelRatio;
                this.resizeToWindow();
            }
            if (this.paused) {
                lastTime = currentTime;
                return;
            }
            // Paused by whenHidden / whenUnfocused: no ticks, and the time away is
            // dropped (lastTime keeps moving) so nothing is caught up on return.
            // A visible page keeps rendering, so a pause overlay or menu still draws.
            if (this.autoPaused) {
                lastTime = currentTime;
                this._tickAccumulator = 0;
                if (draw && !document.hidden) {
                    if (typeof Scene !== 'undefined' && Scene.render) Scene.render();
                    if (typeof DevConsole !== 'undefined') DevConsole.render();
                }
                return;
            }

            if (draw) fpsTracker.tick();
            if (this.gyroKeyboard) this.gyroKeyboard.update();

            let deltaTime = (currentTime - lastTime) / 1000;
            // A hidden tab's timer can be throttled (to 1/s or slower without a Worker):
            // let it catch up more time per step there, so the game doesn't fall behind.
            const maxDelta = document.hidden ? this.backgroundCatchUp : 0.25;
            if (deltaTime > maxDelta) deltaTime = maxDelta;
            if (deltaTime < 0) deltaTime = 0;
            lastTime = currentTime;

            rectMode(CENTER);
            window.fps = fpsTracker.getFPS();
            window.averageFPS = fpsTracker.getAverageFPS();
            window.mouse = this.mouse;
            window.keyboard = this.keyboard;
            window.controller = this.controller;
            window.ping = this.ping;
            window.deltaTime = deltaTime;

            // ---- Fixed-timestep game ticks ----
            this._tickAccumulator += deltaTime;
            let ticksNow = 0;
            while (this._tickAccumulator >= this._tickDeltaSeconds) {
                // fell behind (a slow frame): at most maxTicksPerFrame ticks, and the time past them is dropped
                if (this.maxTicksPerFrame > 0 && ticksNow >= this.maxTicksPerFrame && !document.hidden) {
                    this._tickAccumulator %= this._tickDeltaSeconds;
                    break;
                }
                ticksNow += 1;
                this._tickAccumulator -= this._tickDeltaSeconds;
                this.tick += 1;
                ticksThisSecond += 1;
                this.updateTick = true;

                // Input since the last tick: a tap shorter than a tick still reads as pressed for this one.
                if (this.mouse && typeof this.mouse.beginTick === 'function') this.mouse.beginTick();
                if (this.gestures && typeof this.gestures.beginTick === 'function') this.gestures.beginTick();

                // Debug console first, so it can claim input before the game reads it.
                if (typeof DevConsole !== 'undefined') DevConsole.tick();

                if (this.controller && this.controller.connected) {
                    this.controller.update();
                }
                // Online events (signedIn, profile, ...) and play time, before game logic.
                if (typeof MALOnline !== 'undefined') MALOnline.tick(this, this._tickDeltaSeconds);
                if (typeof Scene !== 'undefined' && Scene.tick) {
                    Scene.tick(this._tickDeltaSeconds);
                }
                if (typeof main == "function") main();

                this.updateTick = false;

                // Flush chat messages to console once per second.
                if (this.tick % 25 == 0) {
                    if (this.chat && this.chat.messages && typeof this.chat.messages.filter === 'function') {
                        this.chat.messages.forEach(m => {
                            if (m.log) console.log(m.message);
                            m.log = false;
                            m.logged = true;
                        });
                        this.chat.messages = [];
                    }
                }

                // Sync object refs into scenes.
                if (gameObject && gameObject.objects && Array.isArray(gameObject.objects)) {
                    gameObject.objects.forEach(obj => {
                        if (obj.deleted) return;
                        if (Scene && Scene.scenes && Array.isArray(Scene.scenes)) {
                            Scene.scenes.forEach(scene => {
                                if (!obj.scenes.includes(scene.id)) {
                                    if (scene.objects && Array.isArray(scene.objects)) {
                                        let idx = scene.objects.indexOf(obj);
                                        if (idx > -1) scene.objects.splice(idx, 1);
                                    }
                                    return;
                                }
                                if (scene.objects && Array.isArray(scene.objects) && scene.objects.includes(obj)) {
                                    let idx = scene.objects.indexOf(obj);
                                    if (idx > -1) scene.objects[idx] = obj;
                                    return;
                                }
                                if (scene.objects && Array.isArray(scene.objects)) {
                                    scene.objects.push(obj);
                                }
                            });
                        }
                    });
                }

                // Remove deleted objects.
                if (gameObject && gameObject.objects && Array.isArray(gameObject.objects) && typeof gameObject.objects.filter === 'function') {
                    gameObject.objects = gameObject.objects.filter(obj => !obj.deleted);
                } else if (gameObject && gameObject.objects && !Array.isArray(gameObject.objects)) {
                    gameObject.objects = [];
                }
                if (Hitbox && Hitbox.objects && Array.isArray(Hitbox.objects) && typeof Hitbox.objects.filter === 'function') {
                    Hitbox.objects = Hitbox.objects.filter(hb => !hb.deleted);
                } else if (Hitbox && Hitbox.objects && !Array.isArray(Hitbox.objects)) {
                    Hitbox.objects = [];
                }
            }

            // Measured tick rate (updates once per second).
            tickRateTimer += deltaTime;
            if (tickRateTimer >= 1) {
                this.stats.measuredTickRate = ticksThisSecond;
                ticksThisSecond = 0;
                tickRateTimer -= 1;
            }

            // ---- Render (every frame) ----
            if (draw) {
                if (typeof Scene !== 'undefined' && Scene.render) {
                    Scene.render();
                }
                // Console + panels draw last, in screen space, on top of the scene.
                if (typeof DevConsole !== 'undefined') DevConsole.render();
            }

            this.currentTime = (performance.now() - this.startTime);
            this.time = this.currentTime / 1000;
            this.ping = Math.floor(performance.now() - (this.currentTime + this.startTime));
            this.getPing();
        };
        this._step = step;
        // Restarts the clock from now: the next step runs no ticks for the time before it.
        this._resetClock = () => { lastTime = performance.now(); this._tickAccumulator = 0; };

        const gameLoop = (currentTime) => {
            this._lastFrameAt = performance.now();
            step(currentTime, true);
            this._rafHandle = requestAnimationFrame(gameLoop);
        };

        this._rafHandle = requestAnimationFrame(gameLoop);
        this._startBackgroundTimer();
        this._watchFocus();
    }

    /** True while whenHidden / whenUnfocused is holding the game still. */
    get autoPaused() {
        if (this.hidden) return this.whenHidden === 'pause';
        return this.focusLost && this.whenUnfocused === 'pause';
    }

    /** Older name for whenHidden: true = 'run', false = 'pause'. */
    get runInBackground() { return this.whenHidden !== 'pause'; }
    set runInBackground(v) { this.whenHidden = v ? 'run' : 'pause'; }

    /**
     * Keeps the game running in a hidden tab (rAF doesn't fire there). A Web Worker's
     * timer isn't throttled like the page's, so it sends a step every tickLength ms
     * and the game runs tick by tick in real time (world.backgroundTimer = 'worker').
     * setInterval runs alongside as a backup for browsers that refuse the worker; the
     * browser slows it to once a second (once a minute in Chrome after 5 minutes), so
     * each of its steps runs the ticks it missed, up to backgroundCatchUp seconds.
     */
    _startBackgroundTimer() {
        if (this._bgTimer) return;
        let lastRender = 0;
        const onTimer = (fromWorker) => {
            if (fromWorker === true) this.backgroundTimer = 'worker';
            if (!this._running) return;
            const now = performance.now();
            // only when rAF isn't running (hidden tab, or rAF stalled for a while)
            if (!document.hidden && now - (this._lastFrameAt || 0) < 250) return;
            const fps = this.backgroundFps;
            // draw only in a hidden tab: a visible page with slow frames keeps rAF for drawing (no extra renders on top)
            const draw = document.hidden && fps > 0 && now - lastRender >= 1000 / fps;
            if (draw) lastRender = now;
            this._step(now, draw);
        };
        // setInterval always runs as a backup (a worker can fail silently on some browsers).
        // Calling step from both is harmless: it advances by the time passed, not per call.
        let intervalId = setInterval(onTimer, this.tickLength);
        this.backgroundTimer = 'interval';
        let worker = null;
        try {
            const src = 'let h=null;onmessage=e=>{clearInterval(h);if(e.data>0)h=setInterval(()=>postMessage(0),e.data);};';
            const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
            worker = new Worker(url);
            setTimeout(() => URL.revokeObjectURL(url), 10000);   // not right away: the worker loads it asynchronously
            worker.onmessage = () => onTimer(true);
            worker.onerror = (e) => {   // a browser that won't run it: the setInterval backup carries on
                if (e && e.preventDefault) e.preventDefault();
                worker.terminate();
                worker = null;
                this.backgroundTimer = 'interval';
            };
            worker.postMessage(this.tickLength);
        } catch (e) {
            worker = null;
        }
        this._bgTimer = {
            stop: () => {
                clearInterval(intervalId);
                if (worker) worker.terminate();
                worker = null;
                this.backgroundTimer = 'none';
            },
            // a new tick length (setTickLength): both timers step at it from now on
            retime: (ms) => {
                clearInterval(intervalId);
                intervalId = setInterval(onTimer, ms);
                if (worker) worker.postMessage(ms);
            },
        };
    }

    /**
     * Tracks where the player is looking, for whenHidden / whenUnfocused:
     *  - the tab hidden or shown (visibilitychange): world.hidden, onHidden / onShown
     *  - the browser WINDOW losing focus while the page is still showing (clicking
     *    another program): world.focusLost, onFocusLost / onFocusGained.
     *    Switching tabs does NOT count as losing focus; it counts as hidden.
     * Coming back from a pause restarts the clock, so the time away isn't caught up.
     */
    _watchFocus() {
        if (this._focusWatched) return;
        this._focusWatched = true;
        this.focusLost = false;
        this.hidden = !!document.hidden;

        // run `change`, and restart the clock if that ended an automatic pause
        const update = (change) => {
            const was = this.autoPaused;
            change();
            if (was && !this.autoPaused && this._resetClock) this._resetClock();
        };

        document.addEventListener('visibilitychange', () => {
            if (document.hidden === this.hidden) return;
            update(() => { this.hidden = document.hidden; });
            const hook = this.hidden ? this.onHidden : this.onShown;
            if (typeof hook === 'function') hook();
        });
        window.addEventListener('blur', () => {
            // a tab switch also blurs the window, then hides the page: wait a moment and check
            setTimeout(() => {
                if (document.hidden || document.hasFocus() || this.focusLost) return;
                update(() => { this.focusLost = true; });
                if (typeof this.onFocusLost === 'function') this.onFocusLost();
            }, 60);
        });
        window.addEventListener('focus', () => {
            if (!this.focusLost) return;
            update(() => { this.focusLost = false; });
            if (typeof this.onFocusGained === 'function') this.onFocusGained();
        });
    }

    /**
     * The size the canvas should be, in whole CSS pixels. With fitPage on, that's the
     * page's real viewport: documentElement.clientWidth / Height (no scroll bars) and the
     * visual viewport, rounded down. window.innerWidth / Height count a scroll bar and can
     * round up past the real viewport at some browser zoom levels and screen scalings,
     * and that fraction of a pixel was enough to give the page scroll bars.
     * While a screen is emulated (World.emulateScreen), it's that screen's size instead.
     */
    static pageSize(fit = !World.active || World.active.pageFit !== false) {
        const e = World._emuScreen;
        return e ? { width: e.width, height: e.height } : World.windowSize(fit);
    }
    /** The real window's size (what pageSize gives when no screen is emulated). Measured once a frame: games ask for it
     *  many times a frame, and reading the page's size can make the browser lay the page out again. A resize (and
     *  resizeToWindow) measures it afresh. */
    static windowSize(fit = !World.active || World.active.pageFit !== false) {
        if (!World._winWatch && typeof window !== 'undefined') {   // a resize measures it afresh (capture: before the page's own listeners)
            World._winWatch = true;
            const fresh = () => { World._winSize = null; };
            window.addEventListener('resize', fresh, true);
            if (window.visualViewport) window.visualViewport.addEventListener('resize', fresh);
        }
        const c = World._winSize;
        if (c && c.fit === fit && c.frame === World._frameNo && c.frame != null) return { width: c.width, height: c.height };
        const s = World._measureWindow(fit);
        World._winSize = { fit, frame: World._frameNo, width: s.width, height: s.height };
        return s;
    }
    static _measureWindow(fit) {
        let w = window.innerWidth, h = window.innerHeight;
        if (fit && typeof document !== 'undefined' && document.documentElement) {
            const de = document.documentElement, vv = window.visualViewport;
            if (de.clientWidth > 0) w = Math.min(w, de.clientWidth);
            if (de.clientHeight > 0) h = Math.min(h, de.clientHeight);
            if (vv && vv.scale === 1 && vv.width > 0) { w = Math.min(w, vv.width); h = Math.min(h, vv.height); }   // (not while pinch-zoomed)
        }
        return { width: Math.max(1, Math.floor(w)), height: Math.max(1, Math.floor(h)) };
    }

    /**
     * Screen emulation, to try another screen's layout (a phone's) on a computer: World.emulateScreen =
     * { width, height } (CSS px) makes World.pageSize report that size, so the canvas, World.orientation /
     * aspectRatio / display and everything laid out from them act as on that screen. The canvas is drawn that
     * size in the middle of the window, on a dark page, framed with rounded corners like a phone. null (the
     * default) is the real window again. With World.device = 'mobile' it plays as a phone; swap width and
     * height to hold it upright. (The screen's pixel density stays the computer's: only sharpness differs.)
     */
    static get emulateScreen() { return World._emuScreen ? { ...World._emuScreen } : null; }
    static set emulateScreen(v) {
        const s = v && +v.width > 0 && +v.height > 0 ? { width: Math.floor(+v.width), height: Math.floor(+v.height) } : null;
        World._emuScreen = s;
        if (typeof document !== 'undefined') {
            let st = document.getElementById('male-emulate-screen');
            if (s && !st) {
                st = document.createElement('style');
                st.id = 'male-emulate-screen';
                st.textContent = 'html,body{background:#121418}' +
                    'canvas.p5Canvas{border-radius:16px;box-shadow:0 0 0 2px #3b404c,0 0 0 9px #07080a,0 14px 44px rgba(0,0,0,.65)}';
                (document.head || document.documentElement).appendChild(st);
            } else if (!s && st) st.remove();
        }
        if (World.active && World.active.resizeToWindow) World.active.resizeToWindow();
    }

    /**
     * fitPage(true) (the default, set when the World is made): the page is just the canvas.
     * The html / body margins go, overflow is hidden, so the page can't get scroll bars or be
     * scrolled (by the wheel, the keyboard, or the browser bringing a focused element into
     * view; anything that still scrolls it is put back), and the canvas is sized by
     * World.pageSize. fitPage(false) gives the page back its normal styles and scrolling.
     */
    fitPage(on = true) {
        this.pageFit = !!on;
        if (typeof document === 'undefined') return this;
        const id = 'male-fit-page';
        let style = document.getElementById(id);
        if (on && !style) {
            style = document.createElement('style');
            style.id = id;
            // touch-action:none: the browser doesn't pan, zoom or wait for a double-tap zoom on a touch, so
            // touches reach the game right away (Mouse / mobile_gestures); no text selection, callout or tap flash
            style.textContent =
                'html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;overscroll-behavior:none;' +
                'touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}' +
                'input,textarea{-webkit-user-select:text;user-select:text}' +
                'body>main{margin:0;padding:0}canvas.p5Canvas{display:block;touch-action:none}';
            (document.head || document.documentElement).appendChild(style);
        } else if (!on && style) style.remove();
        if (on) World.ensureViewport();
        if (on && !this._unscroll) {
            this._unscroll = () => { if (this.pageFit && (window.scrollX || window.scrollY)) window.scrollTo(0, 0); };
            window.addEventListener('scroll', this._unscroll);
        }
        if (on) this._unscroll();
        if (this.resizeToWindow) this.resizeToWindow();
        return this;
    }

    /**
     * Keeps the canvas the size of the window. When the window is resized the
     * canvas is resized to match (the camera reads its view size from the canvas),
     * so growing the window never leaves an undrawn white strip. The next render
     * frame redraws it. Hook: world.onResize(width, height), called after the resize.
     * world.resizeToWindow() runs it by hand.
     */
    _watchResize() {
        if (this._resizeWatched) return;
        this._resizeWatched = true;
        this.resizeToWindow = () => {
            if (!this.canvas) return;
            World._winSize = null;   // (measured afresh: see windowSize)
            const css = World.pageSize(this.pageFit !== false), dpr = window.devicePixelRatio || 1;
            // canvas px per CSS px: the page zoom made up for (lockZoom), and the UI scale (setUiScale: fewer, bigger canvas pixels)
            const k = (this.zoomLocked ? World.pageZoom : 1) / this.uiScale;
            // Whatever k is, the canvas keeps the screen's sharpness: its backing store is exactly one pixel per screen
            // pixel. It's `bw` screen pixels across (the window, rounded up), so pixelDensity = bw / w, and it gets just
            // enough rows to cover the window's height (p5 makes it floor(h * pd) tall). Its CSS size is then the backing
            // store's in CSS px, which can pass the window's edge by part of a pixel: cut off (overflow is hidden, see
            // fitPage), never a gap, and never stretched by a pixel (that would blur the middle of the screen).
            const w = Math.max(1, Math.round(css.width * k));
            const bw = Math.max(1, Math.ceil(css.width * dpr - 1e-6)), needH = Math.max(1, Math.ceil(css.height * dpr - 1e-6));
            const pd = (bw + 1e-6) / w;   // (p5 truncates w * pd: a hair over bw, so it can't land on bw - 1)
            let h = Math.max(1, Math.ceil(needH / pd - 1e-6));
            if (Math.floor(h * pd) < needH) h++;
            const cssW = bw / dpr + 'px', cssH = Math.floor(h * pd) / dpr + 'px';
            const el = this.canvas.elt;
            if (el) {   // an emulated screen (World.emulateScreen) sits in the middle of the real window
                const emu = World._emuScreen;
                if (emu) {
                    const real = World.windowSize(this.pageFit !== false);
                    const left = Math.max(0, Math.round((real.width - emu.width) / 2)) + 'px', top = Math.max(0, Math.round((real.height - emu.height) / 2)) + 'px';
                    if (el.style.position !== 'fixed' || el.style.left !== left || el.style.top !== top) Object.assign(el.style, { position: 'fixed', left, top });
                    this._emuPlaced = true;
                } else if (this._emuPlaced) { Object.assign(el.style, { position: '', left: '', top: '' }); this._emuPlaced = false; }
            }
            const styled = !el || (el.style.width === cssW && el.style.height === cssH);
            if (width === w && height === h && styled && Math.abs(pixelDensity() - pd) < 1e-9) return;
            if (Math.abs(pixelDensity() - pd) >= 1e-9) pixelDensity(pd);
            resizeCanvas(w, h);
            if (el) { el.style.width = cssW; el.style.height = cssH; }   // (p5 sets the CSS size to w x h)
            // the pointer's canvas position changed with k: work it out again from where it is on the page
            const m = this.mouse;
            if (m && Number.isFinite(m.clientX) && Number.isFinite(m.clientY)) {
                const c = World.clientToCanvas(m.clientX, m.clientY);
                m.rawX = c.x; m.rawY = c.y;
            }
            if (this.camera && typeof this.camera._fitView === 'function') this.camera._fitView();
            if (typeof this.onResize === 'function') this.onResize(w, h);
        };
        window.addEventListener('resize', this.resizeToWindow);
        if (window.visualViewport) window.visualViewport.addEventListener('resize', this.resizeToWindow);
        // devicePixelRatio can change without a resize (the window dragged to another screen): watch it too
        const watchDpr = () => {
            if (!this._resizeWatched || !window.matchMedia) return;
            const mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
            const on = () => { mq.removeEventListener('change', on); this.resizeToWindow(); watchDpr(); };
            mq.addEventListener('change', on);
            this._dprWatch = () => mq.removeEventListener('change', on);
        };
        watchDpr();
    }

    // ==================== PAGE ZOOM ====================
    // Browsers don't say what the page zoom is: devicePixelRatio is the screen's scaling (set
    // in the OS) times the page zoom. So the engine tracks it: the first reading is taken as
    // the zoom Chromium browsers report through outerWidth / innerWidth (else 100%), and from
    // then on a devicePixelRatio change on the same screen is a zoom change, while one that
    // comes with a different screen (the window moved to another monitor) keeps the zoom.

    /** The page zoom the engine has tracked (1 = 100%). See the PAGE ZOOM notes. */
    static get pageZoom() {
        if (typeof window === 'undefined') return 1;
        const Z = World._zoomState || (World._zoomState = { base: null, dpr: 0, screen: '' });
        const dpr = window.devicePixelRatio || 1, scr = World._screenKey();
        if (Z.base == null) Z.base = dpr / World._guessZoom();
        else if (dpr !== Z.dpr && scr !== Z.screen) Z.base = dpr / (Z.dpr / Z.base);   // another screen: the same zoom on it
        Z.dpr = dpr; Z.screen = scr;
        return dpr / Z.base;
    }
    static _screenKey() {
        const s = window.screen || {};
        return [s.width, s.height, s.availLeft, s.availTop].join(',');
    }
    /** The page zoom at load, from outerWidth / innerWidth (Chromium measures the window outside the page's zoom); 1 when it doesn't add up. */
    static _guessZoom() {
        const ow = window.outerWidth, iw = window.innerWidth, oh = window.outerHeight, ih = window.innerHeight;
        if (!(ow > 0 && iw > 0 && oh > 0 && ih > 0)) return 1;
        const levels = [0.25, 0.3, 1 / 3, 0.5, 2 / 3, 0.75, 0.8, 0.9, 1, 1.1, 1.2, 1.25, 4 / 3, 1.5, 1.7, 1.75, 2, 2.4, 2.5, 3, 4, 5];
        const r = ow / iw;
        let best = 1, err = Infinity;
        for (const z of levels) { const e = Math.abs(r - z) / z; if (e < err) { err = e; best = z; } }
        if (best === 1 || err > 0.02) return 1;
        // at that zoom the window's borders (across) and the browser's bars (above) must make sense, or a side panel fooled it
        const side = ow - iw * best, top = oh - ih * best;
        return side >= -4 && side <= 40 && top >= 0 && top <= 220 ? best : 1;
    }

    /**
     * lockZoom(true): the browser's page zoom doesn't change the page. Ctrl / Cmd with + - = 0,
     * Ctrl + mouse wheel and trackpad pinches are stopped while the page has focus; a zoom the
     * browser applies anyway (its menu, or one it remembered for the page) is undone: the
     * canvas keeps its size in 100%-zoom pixels (p5's width / height), drawn over the whole
     * window at full sharpness, so the HUD and menus look the same at any zoom. Mouse positions
     * go through World.clientToCanvas, so they line up. lockZoom(false) lets the zoom through.
     * The camera's field of view never follows the page zoom (Camera.fixView, 'device' units).
     */
    lockZoom(on = true) {
        this.zoomLocked = !!on;
        if (typeof window === 'undefined') return this;
        if (on && !this._zoomKeys) {
            this._zoomKeys = (e) => {
                if (!this.zoomLocked || !(e.ctrlKey || e.metaKey)) return;
                if (['+', '-', '=', '_', '0'].includes(e.key) || ['Equal', 'Minus', 'Digit0', 'NumpadAdd', 'NumpadSubtract', 'Numpad0'].includes(e.code)) e.preventDefault();
            };
            this._zoomWheel = (e) => { if (this.zoomLocked && e.ctrlKey) e.preventDefault(); };   // (a trackpad pinch is a ctrl + wheel)
            this._zoomGesture = (e) => { if (this.zoomLocked) e.preventDefault(); };            // (Safari's pinch)
            window.addEventListener('keydown', this._zoomKeys, { capture: true });
            window.addEventListener('wheel', this._zoomWheel, { capture: true, passive: false });
            for (const g of ['gesturestart', 'gesturechange']) window.addEventListener(g, this._zoomGesture, { capture: true, passive: false });
        }
        if (!on && this.canvas && typeof pixelDensity === 'function') pixelDensity(window.devicePixelRatio || 1);
        if (this.resizeToWindow) this.resizeToWindow();
        return this;
    }

    /**
     * The UI scale: how big everything drawn in canvas pixels is (HUD, menus, their text), 1 = 100%.
     * setUiScale(1.25) makes it a quarter bigger: the canvas gets fewer, bigger pixels (p5's width /
     * height shrink by 1.25, so layouts that read them each frame just get less room), at the same
     * sharpness. The mouse (World.clientToCanvas) follows, and a camera with a fixView in 'device'
     * units shows the world exactly as before, so only the UI changes size.
     */
    get uiScale() { return this._uiScale > 0 && isFinite(this._uiScale) ? this._uiScale : 1; }
    set uiScale(s) { this.setUiScale(s); }
    setUiScale(s) {
        s = +s;
        this._uiScale = s > 0 && isFinite(s) ? Math.max(0.1, Math.min(10, s)) : 1;
        if (this.resizeToWindow) this.resizeToWindow();
        return this;
    }

    /** Client (page) coordinates -> canvas pixels (p5's width / height), whatever the canvas's place and CSS size. */
    static clientToCanvas(cx, cy) {
        const c = World.active && World.active.canvas, el = c && c.elt;
        if (!el || !el.getBoundingClientRect) return { x: cx, y: cy };
        const r = el.getBoundingClientRect();
        const sx = r.width > 0 ? c.width / r.width : 1, sy = r.height > 0 ? c.height / r.height : 1;
        return { x: (cx - r.left) * sx, y: (cy - r.top) * sy };
    }
    /** Canvas pixels -> client (page) coordinates, for DOM elements placed over the canvas. */
    static canvasToClient(x, y) {
        const c = World.active && World.active.canvas, el = c && c.elt;
        if (!el || !el.getBoundingClientRect) return { x, y };
        const r = el.getBoundingClientRect();
        const sx = c.width > 0 ? r.width / c.width : 1, sy = c.height > 0 ? r.height / c.height : 1;
        return { x: r.left + x * sx, y: r.top + y * sy };
    }
    /** CSS px per canvas px (1 unless the zoom lock is making up for a page zoom). */
    static get canvasCssScale() {
        const c = World.active && World.active.canvas, el = c && c.elt;
        const cw = el && el.getBoundingClientRect ? el.getBoundingClientRect().width : 0;   // (its CSS size can be fractional)
        return c && c.width > 0 && cw > 0 ? cw / c.width : 1;
    }

    // ==================== PER-INSTANCE METHODS ====================

    /** Turns developer tools (DevConsole, ...) on or off for this world. */
    setDebugMode(on = true) {
        this.debugMode = !!on;
        return this;
    }

    /** Pauses ticks and rendering (loop stays alive, does nothing). */
    pause() { this.paused = true; return this; }

    /** Resumes after pause(). */
    resume() { this.paused = false; return this; }

    /** Stops the rAF loop and removes this instance from the registry. */
    stop() {
        this._running = false;
        if (this._rafHandle) cancelAnimationFrame(this._rafHandle);
        this._rafHandle = null;
        if (this._bgTimer) this._bgTimer.stop();
        this._bgTimer = null;
        if (this.resizeToWindow) {
            window.removeEventListener('resize', this.resizeToWindow);
            if (window.visualViewport) window.visualViewport.removeEventListener('resize', this.resizeToWindow);
        }
        this._resizeWatched = false;
        if (this._unscroll) window.removeEventListener('scroll', this._unscroll);
        this._unscroll = null;
        if (this._dprWatch) this._dprWatch();
        this._dprWatch = null;
        if (this._zoomKeys) {
            window.removeEventListener('keydown', this._zoomKeys, { capture: true });
            window.removeEventListener('wheel', this._zoomWheel, { capture: true });
            for (const g of ['gesturestart', 'gesturechange']) window.removeEventListener(g, this._zoomGesture, { capture: true });
            this._zoomKeys = this._zoomWheel = this._zoomGesture = null;
        }

        if (World._instances) {
            const idx = World._instances.indexOf(this);
            if (idx > -1) World._instances.splice(idx, 1);
        }
        if (World.active === this) {
            World.active = (World._instances && World._instances[0]) ? World._instances[0] : null;
        }
        if (typeof MALOnline !== 'undefined') MALOnline.worldStopped(this);
        return this;
    }

    // ==================== ONLINE SERVICES ====================

    /**
     * Connects this world to Supabase through MALOnline (male/onlineServices.js):
     *   world.connectOnline({ url, key, game: 'world_of_theaya' })
     * Options it leaves out come from world.defaults.online. Returns the MALOnline
     * client, which is world.online from then on. Its events run on this world's ticks.
     */
    connectOnline(options = {}) {
        if (typeof MALOnline === 'undefined') throw new worldError('male/onlineServices.js is not loaded');
        return MALOnline.connect(Object.assign({}, this.defaults.online, options, { world: this }));
    }

    /** The MALOnline client of this world (connectOnline / MALOnline.connect), or null. */
    get online() {
        return typeof MALOnline !== 'undefined' ? MALOnline.of(this) : null;
    }

    /** Makes this the active world (used by the static proxies). */
    activate() {
        World.active = this;
        window.mouse = this.mouse;
        window.keyboard = this.keyboard;
        window.controller = this.controller;
        window.gestures = this.gestures;
        return this;
    }

    /** World.device / orientation / aspectRatio / display, from the instance. */
    get device() { return World.device; }
    get isMobile() { return World.device === 'mobile'; }
    get orientation() { return World.orientation; }
    get aspectRatio() { return World.aspectRatio; }
    get display() { return World.display; }

    /**
     * Ping measurement, using this instance's startTime/currentTime.
     */
    getPing() {
        if (!this.started) return -1;
        this.ping = Math.floor(performance.now() - (this.currentTime + this.startTime));
        if (performance.now() - refresher.last > 200) {
            refresher.ping = this.ping;
            refresher.last = performance.now();
        }
        if (this.stats && this.stats.ping) {
            this.stats.ping.current = this.ping;
            let stats = this.stats.ping;
            if (this.ping > stats.max) stats.max = this.ping;
            if (this.ping < stats.min && this.ping > 0) stats.min = this.ping;

            if (this.ping > 125) stats.color = "red";
            else if (this.ping > 75) stats.color = "yellow";
            else if (this.ping >= 0) stats.color = "green";
        }
        return refresher.ping;
    }

    setFPS(n) {
        this.stats.standardFPS = n > 0 ? n : 60;
        frameRate(n > 0 ? n : 60);
        return this;
    }

    setTickLength(ms) {
        if (!this.started || !(ms > 0)) return this;
        this.tickLength = ms;
        this.tickRate = 1000 / ms;
        this._tickDeltaSeconds = ms / 1000;
        this.stats.tickRate = this.tickRate;
        if (this._bgTimer && this._bgTimer.retime) this._bgTimer.retime(ms);
        console.debug(`Tick length changed to ${ms}ms (${this.tickRate} ticks/sec)`);
        return this;
    }

    /**
     * Convenience: read a bind from this instance's defaults.
     * (Matches the old `World.defaults.getBind`, but scoped.)
     */
    getBind(b) {
        const bind = this.defaults.binds[b];
        if (!bind) return false;
        return bind[this.defaults.input.device];
    }

    /**
     * Define (or redefine) the default binds of a game's actions:
     *   world.defineBinds({ jump: { keyboard: 'key@space', controller: 'button@select' }, ... }, { replace: true })
     * Each bind is { keyboard, controller, mobile } (one input string or a list each; bare key
     * names like 'a' mean 'key@a'). Read them with getInput('default@jump') or getBind('jump').
     * Action names are case-insensitive in getInput, so use lower case.
     * replace: true drops the engine's built-in example binds (left / right / up / down /
     * interact / use) so only the game's actions are left.
     */
    defineBinds(map, { replace = false } = {}) {
        if (replace) this.defaults.binds = {};
        for (const [action, bind] of Object.entries(map || {})) {
            const old = this.defaults.binds[action];
            this.defaults.binds[action] = typeof bind === 'string' ? { keyboard: bind }
                : Object.assign({}, old && typeof old === 'object' ? old : {}, bind);
        }
        return this;
    }

    /**
     * Adds mobile binds (getInput strings of the mobile domain, see mobile_gestures):
     *   world.addMobileBinds({ jump: 'mobile@swipe:up', wheel: ['mobile@hold', 'mobile@doubletap'] })
     * They're added to the action's mobile binds (a new action is created); { replace: true } puts them
     * in place of the old ones. They work on a mobile device (World.device) next to the other device's.
     */
    addMobileBinds(map, { replace = false } = {}) {
        for (const [action, input] of Object.entries(map || {})) {
            let b = this.defaults.binds[action];
            if (!b || typeof b !== 'object' || Array.isArray(b)) b = this.defaults.binds[action] = b == null ? {} : { keyboard: b };
            const add = (Array.isArray(input) ? input : [input]).filter(s => typeof s === 'string' && s.length);
            const old = replace || b.mobile == null ? [] : Array.isArray(b.mobile) ? b.mobile : [b.mobile];
            const list = old.concat(add.filter(s => !old.includes(s)));
            b.mobile = list.length === 1 ? list[0] : list;
        }
        return this;
    }

    /** Change one device's bind of an action (creating the action if needed). */
    setBind(action, input, device = this.defaults.input.device) {
        const b = this.defaults.binds[action] || (this.defaults.binds[action] = {});
        b[device] = input;
        return this;
    }


    // ==================== LANGUAGE / DIALOG ====================

    /**
     * The language text is shown in: the first of defaults.lang.user that is in
     * defaults.lang.system.supported, otherwise defaults.lang.system.default.
     */
    get language() {
        const lang = this.defaults.lang;
        const supported = lang.system.supported.map(l => World.languageName(l));
        for (const l of lang.user) {
            const n = World.languageName(l);
            if (supported.includes(n)) return n;
        }
        return World.languageName(lang.system.default);
    }

    /** Declares the languages the game has text for: world.setSupportedLanguages('english', 'es'). */
    setSupportedLanguages(...langs) {
        this.defaults.lang.system.supported = langs.flat().map(l => World.languageName(l));
        return this;
    }

    /**
     * Makes `name` the player's first choice (e.g. from a settings menu). If the game
     * doesn't support it, world.language keeps falling back as usual.
     */
    setLanguage(name) {
        const n = World.languageName(name);
        if (!n) return this;
        const user = this.defaults.lang.user;
        const i = user.indexOf(n);
        if (i > -1) user.splice(i, 1);
        user.unshift(n);
        if (!this.defaults.lang.system.supported.map(l => World.languageName(l)).includes(n)) {
            console.warn(`Language "${n}" isn't in defaults.lang.system.supported; using "${this.language}".`);
        }
        return this;
    }

    /**
     * Adds dialog entries, keyed by language name or code:
     *   world.addDialog('greet', { english: 'Hello, {name}!', es: '¡Hola, {name}!' })
     *   world.addDialog({ greet: {...}, bye: {...} })
     * Adding to an existing key merges the languages.
     */
    addDialog(key, entries) {
        if (key && typeof key === 'object') {
            for (const k in key) this.addDialog(k, key[k]);
            return this;
        }
        const target = this.dialog[key] || (this.dialog[key] = {});
        if (typeof entries === 'string') entries = { [this.defaults.lang.system.default]: entries };
        for (const l in entries) target[World.languageName(l)] = entries[l];
        return this;
    }

    /**
     * The text for the current language. `entry` is a dialog key, or an inline
     * { english: ..., spanish: ... } object. Falls back to the default language,
     * then to any language the entry has. An unknown key returns the key itself,
     * so missing text shows up on screen instead of vanishing.
     * `vars` fills {placeholders}: world.getText('greet', { name: 'Theaya' }).
     */
    getText(entry, vars) {
        let table = entry;
        if (typeof entry === 'string') {
            table = this.dialog[entry];
            if (table == null) return World._fillText(entry, vars);
        }
        if (table == null) return '';
        if (typeof table !== 'object') return World._fillText(String(table), vars);

        const want = this.language;
        const def = World.languageName(this.defaults.lang.system.default);
        let fallback;
        let found;
        for (const k in table) {
            const n = World.languageName(k);
            if (n === want) { found = table[k]; break; }
            if (n === def && fallback === undefined) fallback = table[k];
        }
        if (found === undefined) found = fallback;
        if (found === undefined) found = Object.values(table)[0];
        return World._fillText(found == null ? '' : String(found), vars);
    }

    static _fillText(str, vars) {
        if (!vars) return str;
        return str.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
    }

    writeBind(type,obj){
        const bs = World.defaults.binds;
        if(bs[type]){
            bs[type].keyboard = obj.keyboard??bs[type].keyboard;
            bs[type].controller = obj.controller??bs[type].controller;
            bs[type].mobile = obj.mobile??bs[type].mobile;
        }
    }

}

// Common codes -> engine language names. Other codes use Intl.DisplayNames when available.
World._LANG_NAMES = {
    en: 'english', es: 'spanish', fr: 'french', de: 'german', it: 'italian',
    pt: 'portuguese', nl: 'dutch', ru: 'russian', uk: 'ukrainian', pl: 'polish',
    ja: 'japanese', zh: 'chinese', ko: 'korean', ar: 'arabic', hi: 'hindi',
    tr: 'turkish', sv: 'swedish', no: 'norwegian', nb: 'norwegian', da: 'danish',
    fi: 'finnish', el: 'greek', he: 'hebrew', id: 'indonesian', th: 'thai',
    vi: 'vietnamese', tl: 'tagalog', fil: 'filipino', haw: 'hawaiian',
};

/**
 * Faster fill() / stroke() on a 2D canvas (the sketch's and every p5.Graphics'). For every call p5 makes a new
 * p5.Color (a CSS string read with regular expressions, numbers scaled by the colorMode's maxes) and then a new CSS
 * string from it, though the same colours come up thousands of times a frame. This keeps the CSS string each list of
 * arguments made and gives the canvas that again: exactly what p5 would have given it. Numbers are kept per colour
 * mode and its maxes (colorMode changes the maxes in place, so they're read every call); a CSS string's colour doesn't
 * depend on them. Only plain arguments are kept: 1..4 numbers, one CSS string, one array of 1..4 numbers; a p5.Color,
 * or a page with p5's accessible outputs on, goes the usual way. Each table starts again past World.colorCacheMax
 * colours (colours worked out every frame, like fades, would otherwise pile up). World.colorCache = false turns it off.
 */
World.colorCache = true;
World.colorCacheMax = 4096;
(function cacheColors(){
    if (typeof p5 === 'undefined' || !p5.Renderer2D || !p5.Renderer2D.prototype) return;
    const R = p5.Renderer2D.prototype;
    if (R._colorCached) return;
    const plainFill = R.fill, plainStroke = R.stroke;
    const strings = new Map(), byMode = new Map();   // CSS string -> its CSS; 'rgb|255|255|255|255' -> (numbers -> CSS)
    let last = null;   // the last colour mode's table, with the maxes it was for
    const table = p => {
        const mode = p._colorMode, mx = p._colorMaxes && p._colorMaxes[mode];
        if (!mx) return null;
        if (last && last.mode === mode && last.m0 === mx[0] && last.m1 === mx[1] && last.m2 === mx[2] && last.m3 === mx[3]) return last.map;
        const id = mode + '|' + mx.join('|');
        let map = byMode.get(id);
        if (!map) byMode.set(id, map = new Map());
        last = { mode, m0: mx[0], m1: mx[1], m2: mx[2], m3: mx[3], map };
        return map;
    };
    // the CSS string p5 makes for these arguments, or null: not plain ones (they go the usual way)
    const css = (r, args) => {
        const p = r._pInst, n = args.length;
        if (!World.colorCache || !n || n > 4 || !p || (typeof p._addAccsOutput === 'function' && p._addAccsOutput())) return null;
        let map, key;
        if (n === 1 && typeof args[0] === 'string') { map = strings; key = args[0]; }
        else {
            const list = n === 1 && Array.isArray(args[0]) ? args[0] : args;
            if (!list.length || list.length > 4) return null;
            for (let i = 0; i < list.length; i++) if (typeof list[i] !== 'number') return null;
            map = table(p);
            if (!map) return null;
            key = Array.prototype.join.call(list, ',');   // (fill(1, 2, 3) and fill([1, 2, 3]) are the same colour)
        }
        let s = map.get(key);
        if (s === undefined) {
            s = p.color.apply(p, args).toString();
            if (map.size >= World.colorCacheMax) map.clear();
            map.set(key, s);
        }
        return s;
    };
    R.fill = function () { const s = css(this, arguments); if (s === null) return plainFill.apply(this, arguments); this._setFill(s); };
    R.stroke = function () { const s = css(this, arguments); if (s === null) return plainStroke.apply(this, arguments); this._setStroke(s); };
    R._colorCached = true;
})();