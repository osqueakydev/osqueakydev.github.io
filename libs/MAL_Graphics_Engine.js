// ============================================================
// MALEngine.js  -  v1.7.3
// ------------------------------------------------------------
// A small, dependency-free graphics + audio asset library.
//
//   * Works ON ITS OWN (plain Canvas 2D, no p5.js needed)
//   * Works WITH p5.js (global mode, instance mode, or p5.Graphics)
//   * Works from a web server AND straight from disk (file://)
//   * Has no link to the MALE engine files - the engine can use it,
//     but nothing in here reads or requires the engine.
//
// EVERYTHING IS GLOBAL. Loading this file puts the classes and helper
// functions straight on `window`, so you never type a library prefix:
//
//   classes : ImageObject, SpriteObject, SoundObject, SoundVoice, graphicsError
//   helpers : newImage, newSprite, newSound, loadAssets, assetsReady, ...
//   (full list at the bottom of this file, and in README.md)
//
// BUILT-IN HELP. In the browser console type  help()  for the overview, or
//   help('newImage')  help('ImageObject.draw')  help('audio')  help(myImage)
// for the details of any feature and what each parameter does.
//
// REGISTRY. The library creates window.libraries if it does not exist and adds
// itself:  window.libraries.MALEngine_graphics = MALEngine
//
// A global is only created if that name is free - if something else already
// owns the name, the library skips it and warns once in the console (the same
// function is always still available as MALEngine.<name>).
//
// What it makes:
//   ImageObject  - a drawable image (position, angle, scale, anchor,
//                  alpha, flip, hit-test, crop, tint)
//   SpriteObject - an ImageObject cut into frames with named animations
//   SoundObject  - a sound (multi-voice pool, loop, fade, volume groups,
//                  autoplay-unlock handling, stereo pan, and sounds placed in
//                  the world that get quieter with distance and come from
//                  their direction: left / right, and muffled from behind:
//                  help('proximity')), or a sound made in
//                  the page from waves and noise instead of a file:
//                  new SoundObject('synth', { layers: [...] })  (help('synth'))
//
// Quick start:
//   const img  = newImage('ship.png', { x: 100, y: 100 });
//   const coin = newSprite('coin.png', { frameWidth: 32, frameHeight: 32,
//                  animations: { spin: { from: 0, to: 3, fps: 8 } }, play: 'spin' });
//   const boom = newSound('boom.wav');
//   ...later, every frame:   img.draw();   coin.draw();
//   ...on an event:          boom.play();
//
// Angles are in DEGREES everywhere in this library.
//
// Why it is file:// safe:
//   - images load through <img> (never fetch / XHR)
//   - audio plays through <audio> elements (never fetch + decodeAudioData)
//   - a sound is only routed through Web Audio (createMediaElementSource)
//     to pan it, and only where that can't mute it: browsers silence a
//     routed file:// audio file, so on a page opened from disk only blob: /
//     data: sounds pan (the rest play centred, as before: help('proximity'))
//   - `crossOrigin` is NOT set unless you ask for it (setting it breaks
//     loading on file://)
//   Limitation: browsers mark a canvas "tainted" once a file:// image is
//   drawn onto it, so reading pixels back (getPixel, toDataURL) returns
//   null there. Drawing, cropping and tinting are unaffected.
// ============================================================
(function (root) {
    'use strict';

    // ============================================
    // CONSTANTS / ENVIRONMENT
    // ============================================
    const VERSION  = '1.7.3';
    const HAS_DOM  = typeof document !== 'undefined';
    const IS_FILE  = HAS_DOM && !!root.location && root.location.protocol === 'file:';
    const DEG2RAD  = Math.PI / 180;
    // Web Audio, only used to pan sounds (see MAL._route)
    const AUDIO_CTX = HAS_DOM ? (root.AudioContext || root.webkitAudioContext || null) : null;
    const PAN_GLIDE = 0.02;     // seconds: how smoothly a playing sound's direction follows changes
    // A sound behind the listener (`rear`; the listener faces up the screen, so behind = below it) is muffled, the way
    // ears hear a sound from behind: a high shelf turns its treble (above about REAR_SHELF_HZ) down, by REAR_DB at
    // rear 1. At rear 0 the shelf is flat (0 dB), so a sound in front or to the side is exactly as it was.
    const REAR_SHELF_HZ = 1600, REAR_DB = 24;
    // The hearing settings a placed sound can be given (play({ x, y, range, ... }), voice.moveTo, soundProximity)
    const HEARING = ['range', 'near', 'curve', 'width', 'maxPan', 'maxRear'];
    const hearingOf = (o) => { const h = {}; if (o) for (const k of HEARING) if (o[k] != null) h[k] = o[k]; return h; };

    // Extension -> mime, used to pick the first playable source of a list.
    const EXT_MIME = {
        mp3: 'audio/mpeg', ogg: 'audio/ogg; codecs="vorbis"', oga: 'audio/ogg',
        opus: 'audio/ogg; codecs="opus"', wav: 'audio/wav', m4a: 'audio/mp4',
        aac: 'audio/aac', flac: 'audio/flac', webm: 'audio/webm'
    };

    // ============================================
    // ERROR CLASS + LOGGING
    // ============================================
    // Same idea as the engine's error classes: a named error so the
    // console shows which subsystem failed.
    class graphicsError extends Error {
        constructor(msg) { super(msg); this.name = 'MALEngine'; }
    }

    // Default logger writes to the console. Swap it with setAssetLogger(fn)
    // (for example to forward messages into an engine's message log).
    let logger = (level, ...args) => (console[level] || console.log).call(console, '[MALEngine]', ...args);
    const log = (level, ...args) => { try { logger(level, ...args); } catch (e) { /* never let logging break a game */ } };
    const warned = new Set();
    function warnOnce(key, ...args) { if (warned.has(key)) return; warned.add(key); log('warn', ...args); }

    // ============================================
    // SMALL HELPERS
    // ============================================
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const now   = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

    /** Turns a user path into a loadable URL (embedded name, absolute URL, or basePath + path). */
    function resolveSrc(src) {
        if (typeof src !== 'string') return src;
        if (Object.prototype.hasOwnProperty.call(MAL.embedded, src)) return MAL.embedded[src];
        if (/^(data:|blob:|https?:|file:|\/\/)/i.test(src)) return src;
        return MAL.basePath + src;
    }

    /** Linear value tween with setInterval (no render loop required). Returns a cancel function. */
    function tween(from, to, seconds, onUpdate, onDone) {
        if (!(seconds > 0)) { onUpdate(to); if (onDone) onDone(); return () => {}; }
        const start = now();
        const id = setInterval(() => {
            const t = Math.min(1, (now() - start) / (seconds * 1000));
            onUpdate(from + (to - from) * t);
            if (t >= 1) { clearInterval(id); if (onDone) onDone(); }
        }, 25);
        return () => clearInterval(id);
    }

    const isCanvas = (o) => !!o && ((typeof HTMLCanvasElement !== 'undefined' && o instanceof HTMLCanvasElement) ||
                                    (typeof OffscreenCanvas   !== 'undefined' && o instanceof OffscreenCanvas));
    const isCtx2d  = (o) => !!o && typeof o.drawImage === 'function' && typeof o.save === 'function';

    function makeCanvas(w, h) {
        if (HAS_DOM) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
        if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
        throw new graphicsError('No canvas available in this environment.');
    }

    // ---- tint helper ----
    // Tinting draws the image onto one shared scratch canvas, colours it there, then draws the
    // scratch onto the real target. (Only used when a tint is set, so normal draws are untouched.)
    let scratchCanvas = null;
    function getScratch(w, h) {
        if (!scratchCanvas) scratchCanvas = makeCanvas(Math.max(w, 64), Math.max(h, 64));
        if (scratchCanvas.width < w || scratchCanvas.height < h) {
            scratchCanvas.width  = Math.max(scratchCanvas.width,  w);
            scratchCanvas.height = Math.max(scratchCanvas.height, h);
        }
        return scratchCanvas;
    }
    const NO_OVERRIDE = Object.freeze({});
    // CSS colour strings (and p5.Color objects) that mean "no change" for a multiply tint.
    function isWhite(c) {
        const t = String(c).replace(/\s+/g, '').toLowerCase();
        return t === 'white' || t === '#fff' || t === '#ffffff' || t === '#ffffffff' || t === 'rgb(255,255,255)' || t === 'rgba(255,255,255,1)';
    }

    // ============================================
    // ImageObject
    // ============================================
    /**
     * A drawable image object.
     *
     * `source` can be: a URL / path / data-URI / embedded name, an <img>,
     * a <canvas>, an ImageBitmap, or a p5.Image.
     *
     * opts: name, x, y, width, height, angle(deg), scale | scaleX/scaleY,
     *       anchorX, anchorY (0..1, 0.5 = centre), alpha (0..1), flipX, flipY,
     *       smoothing (false = crisp pixel art), visible, crossOrigin,
     *       onload(img), onerror(img, err)
     *
     * Use `await img.ready` (or assetsReady()) to wait for loading. `ready`
     * never rejects - check `img.failed` instead.
     */
    class ImageObject {
        constructor(source, opts = {}) {
            // ---- transform / look (all public, change them any time) ----
            this.name      = opts.name || null;
            this.x         = opts.x || 0;
            this.y         = opts.y || 0;
            this.angle     = opts.angle || 0;                       // degrees
            this.scaleX    = opts.scaleX != null ? opts.scaleX : (opts.scale != null ? opts.scale : 1);
            this.scaleY    = opts.scaleY != null ? opts.scaleY : (opts.scale != null ? opts.scale : 1);
            this.anchorX   = opts.anchorX != null ? opts.anchorX : 0;
            this.anchorY   = opts.anchorY != null ? opts.anchorY : 0;
            this.alpha     = opts.alpha != null ? opts.alpha : 1;
            this.flipX     = !!opts.flipX;
            this.flipY     = !!opts.flipY;
            this.smoothing = opts.smoothing !== false;
            this.visible   = opts.visible !== false;
            this.tint         = opts.tint || null;                         // CSS colour laid over the image (null = none)
            this.tintStrength = opts.tintStrength != null ? opts.tintStrength : 1;   // 0..1
            this.tintMode     = opts.tintMode || 'multiply';               // 'multiply' (white = unchanged) | 'overlay' (colour covers the pixels)

            // ---- load state ----
            this.src       = typeof source === 'string' ? source : null;
            this.element   = null;     // the drawable (<img>, <canvas>, ImageBitmap)
            this.loaded    = false;
            this.failed    = false;
            this.error     = null;
            this._w        = opts.width  != null ? opts.width  : null;   // null -> natural size
            this._h        = opts.height != null ? opts.height : null;
            this._p5Cache  = null;
            this._opts     = opts;
            this.ready     = new Promise((res) => { this._resolve = res; });

            this._init(source, opts);
            MAL._track(this);
        }

        // ---- loading ----
        _init(source, opts) {
            if (typeof source === 'string') {
                const img = new Image();
                if (opts.crossOrigin) img.crossOrigin = opts.crossOrigin;   // intentionally NOT defaulted (breaks file://)
                img.onload  = () => this._finish(true);
                img.onerror = () => this._finish(false, new graphicsError('Could not load image "' + source + '"'));
                this.element = img;
                img.src = resolveSrc(source);
            } else if (HAS_DOM && source instanceof HTMLImageElement) {
                this.element = source;
                this.src = source.currentSrc || source.src || null;
                if (source.complete && source.naturalWidth > 0) this._finish(true);
                else {
                    source.addEventListener('load',  () => this._finish(true),  { once: true });
                    source.addEventListener('error', () => this._finish(false, new graphicsError('Image element failed to load')), { once: true });
                }
            } else if (source && source.canvas && isCanvas(source.canvas)) {   // p5.Image / p5.Graphics
                this.element = source.canvas;
                this._finish(true);
            } else if (isCanvas(source) || (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap)) {
                this.element = source;
                this._finish(true);
            } else {
                this._finish(false, new graphicsError('ImageObject: unsupported source type.'));
            }
        }

        _finish(ok, err) {
            if (this._done) return;
            this._done = true;
            this.loaded = ok;
            this.failed = !ok;
            this.error  = err || null;
            if (!ok) log('error', err ? err.message : 'image failed');
            try {
                if (ok && this._opts.onload)    this._opts.onload(this);
                if (!ok && this._opts.onerror)  this._opts.onerror(this, err);
            } catch (e) { log('error', e); }
            this._resolve(this);
        }

        // ---- size ----
        get naturalWidth()  { const e = this.element; return e ? (e.naturalWidth  || e.width  || 0) : 0; }
        get naturalHeight() { const e = this.element; return e ? (e.naturalHeight || e.height || 0) : 0; }
        /** The part of the source image that gets drawn (whole image here; one frame for sprites). */
        _frameRect() { return { sx: 0, sy: 0, sw: this.naturalWidth, sh: this.naturalHeight }; }
        get width()      { return this._w != null ? this._w : this._frameRect().sw; }
        set width(v)     { this._w = v; }
        get height()     { return this._h != null ? this._h : this._frameRect().sh; }
        set height(v)    { this._h = v; }
        /** Width/height after scale (what you see on screen, ignoring rotation). */
        get drawnWidth()  { return this.width  * Math.abs(this.scaleX); }
        get drawnHeight() { return this.height * Math.abs(this.scaleY); }

        // ---- convenience setters (chainable) ----
        setPosition(x, y)  { this.x = x; this.y = y; return this; }
        setAnchor(ax, ay)  { this.anchorX = ax; this.anchorY = ay != null ? ay : ax; return this; }
        setScale(sx, sy)   { this.scaleX = sx; this.scaleY = sy != null ? sy : sx; return this; }
        setSize(w, h)      { this._w = w; this._h = h; return this; }
        setAngle(deg)      { this.angle = deg; return this; }
        center()           { return this.setAnchor(0.5, 0.5); }

        // ---- drawing ----
        _beforeRender() { /* sprites advance their animation here */ }

        /**
         * Draw using this object's own x/y/angle/scale/etc.
         * `target` is optional: a canvas, a 2D context, a p5 instance or a
         * p5.Graphics. Left out, the library draws to the current context
         * (see setDrawTarget / newCanvas / the running p5 canvas).
         */
        draw(target) {
            return this._render(target, this.x, this.y, this.width, this.height);
        }

        /**
         * Draw once with some properties overridden - the object itself is not changed, so one
         * image can be drawn by many owners at once (the game engine does this for textures).
         * over: any of x, y, width, height, angle, scaleX, scaleY, anchorX, anchorY, alpha,
         *       flipX, flipY, tint, tintStrength, tintMode. Anything left out uses the object's own value.
         */
        drawWith(over = {}, target) {
            return this._render(target,
                over.x != null ? over.x : this.x, over.y != null ? over.y : this.y,
                over.width != null ? over.width : this.width, over.height != null ? over.height : this.height, over);
        }

        /** Draw at a one-off position (and optional size) without changing the object. */
        drawAt(x, y, w, h, target) {
            return this._render(target, x, y, w != null ? w : this.width, h != null ? h : this.height);
        }

        /** Draw a rectangle of the source image (ignores angle/scale/anchor, keeps alpha). */
        drawRegion(sx, sy, sw, sh, dx, dy, dw, dh, target) {
            const t = MAL._resolveTarget(target);
            if (!t || !this.loaded) return this;
            if (t.kind === '2d') {
                const c = t.ctx;
                c.save();
                c.globalAlpha *= this.alpha;
                c.imageSmoothingEnabled = this.smoothing;
                c.drawImage(this.element, sx, sy, sw, sh, dx, dy, dw != null ? dw : sw, dh != null ? dh : sh);
                c.restore();
            } else {
                const p = t.p, pi = this.toP5Image(p);
                if (!pi) return this;
                p.push(); p.imageMode(p.CORNER); p.tint(255, this.alpha * 255);
                p.image(pi, dx, dy, dw != null ? dw : sw, dh != null ? dh : sh, sx, sy, sw, sh);
                p.pop();
            }
            return this;
        }

        _render(target, x, y, w, h, over) {
            const o = over || NO_OVERRIDE;
            if (!(o.visible != null ? o.visible : this.visible)) return this;
            const t = MAL._resolveTarget(target);
            if (!t) { warnOnce('no-target', 'No drawing target found. Call setDrawTarget(ctx), newCanvas(), or create a p5 canvas first.'); return this; }

            // Not usable yet: draw a missing-image marker for failures (so you notice), nothing while loading.
            if (!this.loaded) {
                if (this.failed && MAL.showMissing) this._drawMissing(t, x, y, w || 32, h || 32, o);
                return this;
            }
            this._beforeRender();
            const fr = this._frameRect();
            if (t.kind === '2d') this._render2d(t.ctx, x, y, w, h, fr, o);
            else                 this._renderP5(t.p, x, y, w, h, fr, o);
            return this;
        }

        // Reads a property from the override object first, then from this object.
        _pick(o, k) { return o[k] != null ? o[k] : this[k]; }

        _render2d(c, x, y, w, h, fr, o = NO_OVERRIDE) {
            const angle = this._pick(o, 'angle'), ax = this._pick(o, 'anchorX'), ay = this._pick(o, 'anchorY');
            const flipX = o.flipX != null ? o.flipX : this.flipX, flipY = o.flipY != null ? o.flipY : this.flipY;
            let src = this.element, sx = fr.sx, sy = fr.sy, sw = fr.sw, sh = fr.sh;

            // Tint: colour the image on the scratch canvas, then draw the scratch instead.
            const tint = o.tint !== undefined ? o.tint : this.tint;
            const strength = o.tintStrength != null ? o.tintStrength : this.tintStrength;
            if (tint && strength > 0 && !(isWhite(tint) && (o.tintMode || this.tintMode) === 'multiply')) {
                const mode = o.tintMode || this.tintMode;
                const sc = getScratch(sw, sh), g = sc.getContext('2d');
                g.setTransform(1, 0, 0, 1, 0, 0);
                g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
                g.clearRect(0, 0, sw, sh);
                g.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
                g.globalAlpha = clamp(strength, 0, 1);
                g.fillStyle = String(tint);
                if (mode === 'overlay') {
                    g.globalCompositeOperation = 'source-atop';
                    g.fillRect(0, 0, sw, sh);
                } else {
                    g.globalCompositeOperation = 'multiply';
                    g.fillRect(0, 0, sw, sh);
                    g.globalCompositeOperation = 'destination-in';     // multiply paints transparent pixels too: cut them back out
                    g.globalAlpha = 1;
                    g.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
                }
                g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
                src = sc; sx = 0; sy = 0;
            }

            c.save();
            c.translate(x, y);
            if (angle) c.rotate(angle * DEG2RAD);
            c.scale(this._pick(o, 'scaleX') * (flipX ? -1 : 1), this._pick(o, 'scaleY') * (flipY ? -1 : 1));
            c.globalAlpha *= this._pick(o, 'alpha');
            c.imageSmoothingEnabled = o.smoothing != null ? o.smoothing : this.smoothing;
            c.drawImage(src, sx, sy, sw, sh, -ax * w, -ay * h, w, h);
            c.restore();
        }

        // p5 WEBGL fallback (2D p5 canvases take the fast Canvas path above). Tint here uses p5's own tint().
        _renderP5(p, x, y, w, h, fr, o = NO_OVERRIDE) {
            const pi = this.toP5Image(p);
            if (!pi) return;
            const angle = this._pick(o, 'angle'), ax = this._pick(o, 'anchorX'), ay = this._pick(o, 'anchorY');
            const flipX = o.flipX != null ? o.flipX : this.flipX, flipY = o.flipY != null ? o.flipY : this.flipY;
            const tint = o.tint !== undefined ? o.tint : this.tint;
            const prevAngleMode = p._angleMode;
            p.push();
            p.angleMode(p.RADIANS || 'radians');
            p.translate(x, y);
            if (angle) p.rotate(angle * DEG2RAD);
            p.scale(this._pick(o, 'scaleX') * (flipX ? -1 : 1), this._pick(o, 'scaleY') * (flipY ? -1 : 1));
            p.imageMode(p.CORNER);
            if (tint) { const c = p.color(String(tint)); p.tint(p.red(c), p.green(c), p.blue(c), this._pick(o, 'alpha') * 255); }
            else p.tint(255, this._pick(o, 'alpha') * 255);
            p.image(pi, -ax * w, -ay * h, w, h, fr.sx, fr.sy, fr.sw, fr.sh);
            p.pop();
            if (prevAngleMode) p.angleMode(prevAngleMode);
        }

        _drawMissing(t, x, y, w, h, o = NO_OVERRIDE) {
            if (t.kind !== '2d') return;
            const c = t.ctx, ax = this._pick(o, 'anchorX'), ay = this._pick(o, 'anchorY'), angle = this._pick(o, 'angle');
            c.save();
            c.translate(x, y);
            if (angle) c.rotate(angle * DEG2RAD);
            c.fillStyle = '#ff00ff'; c.fillRect(-ax * w, -ay * h, w, h);
            c.fillStyle = '#000';
            c.fillRect(-ax * w, -ay * h, w / 2, h / 2);
            c.fillRect(-ax * w + w / 2, -ay * h + h / 2, w / 2, h / 2);
            c.restore();
        }

        // ---- geometry helpers ----
        /** The four corners (world space) after anchor, scale, flip and rotation. */
        corners() {
            const w = this.width, h = this.height, a = this.angle * DEG2RAD;
            const cos = Math.cos(a), sin = Math.sin(a);
            const fx = this.scaleX * (this.flipX ? -1 : 1), fy = this.scaleY * (this.flipY ? -1 : 1);
            return [[0, 0], [w, 0], [w, h], [0, h]].map(([px, py]) => {
                const lx = (px - this.anchorX * w) * fx, ly = (py - this.anchorY * h) * fy;
                return { x: this.x + lx * cos - ly * sin, y: this.y + lx * sin + ly * cos };
            });
        }

        /** Axis-aligned bounding box of the drawn image: { x, y, w, h }. */
        bounds() {
            const c = this.corners();
            const xs = c.map(p => p.x), ys = c.map(p => p.y);
            const x = Math.min(...xs), y = Math.min(...ys);
            return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
        }

        /** True when the world point (px, py) is inside the drawn (rotated) image. */
        contains(px, py) {
            const a = -this.angle * DEG2RAD, cos = Math.cos(a), sin = Math.sin(a);
            const dx = px - this.x, dy = py - this.y;
            const fx = this.scaleX * (this.flipX ? -1 : 1), fy = this.scaleY * (this.flipY ? -1 : 1);
            if (!fx || !fy) return false;
            const lx = (dx * cos - dy * sin) / fx, ly = (dx * sin + dy * cos) / fy;
            const w = this.width, h = this.height;
            return lx >= -this.anchorX * w && lx <= (1 - this.anchorX) * w &&
                   ly >= -this.anchorY * h && ly <= (1 - this.anchorY) * h;
        }

        // ---- making new images from this one (call after `await img.ready`) ----
        /** An independent object that shares the same pixels. */
        clone(overrides = {}) {
            const c = new this.constructor(this.element, Object.assign({}, this._cloneOpts(), overrides, { name: overrides.name || null }));
            return c;
        }
        _cloneOpts() {
            return { x: this.x, y: this.y, angle: this.angle, scaleX: this.scaleX, scaleY: this.scaleY,
                     anchorX: this.anchorX, anchorY: this.anchorY, alpha: this.alpha, flipX: this.flipX,
                     flipY: this.flipY, smoothing: this.smoothing, visible: this.visible,
                     tint: this.tint, tintStrength: this.tintStrength, tintMode: this.tintMode,
                     width: this._w, height: this._h };
        }

        /** A new image holding just a rectangle of this one. */
        crop(x, y, w, h, opts = {}) {
            if (!this.loaded) { warnOnce('crop-early', 'crop() called before the image finished loading. Use `await img.ready` first.'); return null; }
            const cv = makeCanvas(w, h);
            cv.getContext('2d').drawImage(this.element, x, y, w, h, 0, 0, w, h);
            return new ImageObject(cv, opts);
        }

        /** A new image with a colour laid over the non-transparent pixels. strength 0..1. */
        tinted(color, strength = 1, opts = {}) {
            if (!this.loaded) { warnOnce('tint-early', 'tinted() called before the image finished loading. Use `await img.ready` first.'); return null; }
            const fr = this._frameRect();
            const cv = makeCanvas(fr.sw, fr.sh), c = cv.getContext('2d');
            c.drawImage(this.element, fr.sx, fr.sy, fr.sw, fr.sh, 0, 0, fr.sw, fr.sh);
            c.globalCompositeOperation = 'source-atop';
            c.globalAlpha = clamp(strength, 0, 1);
            c.fillStyle = color;
            c.fillRect(0, 0, fr.sw, fr.sh);
            return new ImageObject(cv, opts);
        }

        // ---- pixel access / export (null when the canvas is tainted, e.g. on file://) ----
        toCanvas() {
            if (!this.loaded) return null;
            const fr = this._frameRect();
            const cv = makeCanvas(fr.sw, fr.sh);
            cv.getContext('2d').drawImage(this.element, fr.sx, fr.sy, fr.sw, fr.sh, 0, 0, fr.sw, fr.sh);
            return cv;
        }
        getPixel(x, y) {
            const cv = this.toCanvas();
            if (!cv) return null;
            try { return Array.from(cv.getContext('2d').getImageData(x | 0, y | 0, 1, 1).data); }
            catch (e) { warnOnce('tainted', 'Pixel reads are blocked by the browser here (images from file:// taint the canvas). Run from a local server to use getPixel/toDataURL.'); return null; }
        }
        toDataURL(type) {
            const cv = this.toCanvas();
            if (!cv || !cv.toDataURL) return null;
            try { return cv.toDataURL(type); }
            catch (e) { warnOnce('tainted', 'toDataURL is blocked by the browser here (images from file:// taint the canvas).'); return null; }
        }

        /** Converts to a p5.Image (cached). Needs p5; pass a p5 instance in instance mode. */
        toP5Image(p) {
            const api = MAL._p5api(p);
            if (!api || !this.loaded) return null;
            if (this._p5Cache) return this._p5Cache;
            const fr = this._frameRect();
            const pi = api.createImage(fr.sw, fr.sh);
            pi.drawingContext.drawImage(this.element, fr.sx, fr.sy, fr.sw, fr.sh, 0, 0, fr.sw, fr.sh);
            if (pi.setModified) pi.setModified(true);
            this._p5Cache = pi;
            return pi;
        }
    }

    // ============================================
    // SpriteObject  (image + frames + animations)
    // ============================================
    /**
     * A ImageObject cut into equal frames (a sprite sheet) with named animations.
     *
     * opts (on top of ImageObject's): frameWidth, frameHeight, spacing, frames (count),
     *   frame (start index), fps (default 10), autoUpdate (default true),
     *   animations: { name: [0,1,2] | { frames:[..] | from,to, fps, loop, next } },
     *   play: 'animationName', onAnimationEnd(name, sprite)
     *
     * With autoUpdate the animation advances by real time each time you draw().
     * Set autoUpdate:false and call sprite.update(dtSeconds) yourself if you
     * want to drive it from a fixed-timestep loop.
     */
    class SpriteObject extends ImageObject {
        constructor(source, opts = {}) {
            super(source, opts);
            this.frameWidth   = opts.frameWidth  || null;   // null -> whole image width
            this.frameHeight  = opts.frameHeight || null;
            this.spacing      = opts.spacing || 0;
            this.frameLimit   = opts.frames || null;        // cap on frame count (partial last row)
            this.fps          = opts.fps || 10;
            this.speed        = 1;                          // playback multiplier
            this.frame        = opts.frame || 0;
            this.autoUpdate   = opts.autoUpdate !== false;
            this.animations   = {};
            this.current      = null;
            this.playing      = false;
            this.onAnimationEnd = opts.onAnimationEnd || null;
            this._t = 0;
            this._last = null;
            if (opts.animations) for (const k of Object.keys(opts.animations)) this.addAnimation(k, opts.animations[k]);
            if (typeof opts.play === 'string') this.play(opts.play);
        }

        // ---- layout (computed lazily, so it works however/whenever the image loads) ----
        get columns() { const fw = this.frameWidth  || this.naturalWidth;  return Math.max(1, Math.floor((this.naturalWidth  + this.spacing) / (fw + this.spacing))); }
        get rows()    { const fh = this.frameHeight || this.naturalHeight; return Math.max(1, Math.floor((this.naturalHeight + this.spacing) / (fh + this.spacing))); }
        get frameCount() { const n = this.columns * this.rows; return this.frameLimit ? Math.min(this.frameLimit, n) : n; }

        _frameRect() {
            const fw = this.frameWidth || this.naturalWidth, fh = this.frameHeight || this.naturalHeight;
            if (!this.loaded) return { sx: 0, sy: 0, sw: fw, sh: fh };
            const f = clamp(this.frame | 0, 0, Math.max(0, this.frameCount - 1));
            const col = f % this.columns, row = Math.floor(f / this.columns);
            return { sx: col * (fw + this.spacing), sy: row * (fh + this.spacing), sw: fw, sh: fh };
        }

        // ---- animations ----
        /** Define an animation: addAnimation('run', { from: 0, to: 5, fps: 12 }) or addAnimation('idle', [0, 1]). */
        addAnimation(name, def) {
            if (Array.isArray(def)) def = { frames: def };
            let frames = def.frames;
            if (!Array.isArray(frames) && def.from != null && def.to != null) {
                frames = [];
                const step = def.to >= def.from ? 1 : -1;
                for (let i = def.from; step > 0 ? i <= def.to : i >= def.to; i += step) frames.push(i);
            }
            this.animations[name] = { frames: frames || [0], fps: def.fps || this.fps, loop: def.loop !== false, next: def.next || null };
            return this;
        }

        /** Start an animation. Calling play() with the one already running keeps it going (pass {restart:true} to restart). */
        play(name, o = {}) {
            const a = this.animations[name];
            if (!a) { log('warn', 'Unknown animation "' + name + '"' + (this.name ? ' on sprite "' + this.name + '"' : '')); return this; }
            if (this.current === name && this.playing && !o.restart) return this;
            this.current = name; this.playing = true; this._t = 0; this._last = null;
            this.frame = a.frames[0];
            return this;
        }
        pause()  { this.playing = false; return this; }
        resume() { if (this.current) { this.playing = true; this._last = null; } return this; }
        stop()   { this.playing = false; this.current = null; this._t = 0; return this; }
        setFrame(i) { this.frame = i; this.playing = false; return this; }

        /** Advance the animation by `dt` seconds. */
        update(dt) {
            if (!this.playing || !this.current) return this;
            const a = this.animations[this.current];
            const len = a.frames.length;
            if (!len) return this;
            this._t += dt * a.fps * this.speed;
            if (this._t >= len) {
                if (a.loop) this._t = this._t % len;
                else {
                    this._t = len - 0.0001;
                    this.playing = false;
                    this.frame = a.frames[len - 1];
                    const finished = this.current;
                    if (this.onAnimationEnd) { try { this.onAnimationEnd(finished, this); } catch (e) { log('error', e); } }
                    if (a.next && this.animations[a.next]) this.play(a.next);
                    return this;
                }
            }
            this.frame = a.frames[Math.floor(this._t)];
            return this;
        }

        _beforeRender() {
            if (!this.autoUpdate || !this.playing) { this._last = null; return; }
            const t = now();
            if (this._last != null) this.update(Math.min(0.1, (t - this._last) / 1000));
            this._last = t;
        }

        _cloneOpts() {
            return Object.assign(super._cloneOpts(), {
                frameWidth: this.frameWidth, frameHeight: this.frameHeight, spacing: this.spacing,
                frames: this.frameLimit, fps: this.fps, frame: this.frame, autoUpdate: this.autoUpdate,
                animations: Object.assign({}, this.animations)
            });
        }
    }

    // ============================================
    // SYNTHESIZED SOUNDS  (new SoundObject('synth', { layers: [...] }), help('synth'))
    // ============================================
    // A synth spec is layers of waves / noise that play together. It is rendered once, in plain synchronous JS
    // (no Web Audio, so it also runs in Node and on file://), into a 16-bit mono WAV held in memory (a blob: URL),
    // which then plays through an <audio> element like any file. Being a blob: URL, it also pans on file://.
    //   spec:  { layers: [layer, ...], vary 0..1, variants, length (s), seed }
    //   layer: { wave: 'sine'|'triangle'|'square'|'saw'|'noise', freq: Hz | [from, to], glide: 'exp'|'linear',
    //            duty 0..1 (square), volume 0..1, delay, attack, hold, decay (s),
    //            filter: { type: 'lowpass'|'highpass'|'bandpass', freq: Hz | [from, to], q } }
    const SYNTH_WAVES     = ['sine', 'triangle', 'square', 'saw', 'noise'];
    const SYNTH_FILTERS   = ['lowpass', 'highpass', 'bandpass'];
    const SYNTH_RATE      = 44100;
    const SYNTH_SPEC_KEYS = ['layers', 'vary', 'variants', 'length', 'seed'];
    const num = (v, d) => (v == null ? d : Number(v));

    /** A seeded random 0..1 (mulberry32), so a synth sounds the same every time. */
    function synthRandom(seed) {
        let a = seed >>> 0;
        return () => {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = Math.imul(a ^ (a >>> 15), a | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    /** 440 -> [440, 440]; [380, 120] -> [380, 120] */
    const synthPair  = (v) => Array.isArray(v) ? [Number(v[0]), Number(num(v[1], v[0]))] : [Number(v), Number(v)];
    /** A value sliding from a to b as x goes 0..1: evenly to the ear ('exp') or in a straight line. */
    const synthSlide = (a, b, x, exp) => exp && a > 0 && b > 0 ? a * Math.pow(b / a, x) : a + (b - a) * x;

    /** A layer's timing in seconds: { delay, attack, hold, decay, end }. */
    function synthTimes(L) {
        const n = (v, d) => { v = num(v, d); return isFinite(v) && v > 0 ? v : 0; };
        const delay = n(L.delay, 0), attack = n(L.attack, 0.005), hold = n(L.hold, 0), decay = Math.max(0.001, n(L.decay, 0.2));
        return { delay, attack, hold, decay, end: delay + attack + hold + decay };
    }

    /** A biquad filter (lowpass / highpass / bandpass) whose frequency can slide; returns f(sample, progress 0..1). */
    function synthFilter(F, rate, pitch) {
        const type = SYNTH_FILTERS.includes(F.type) ? F.type : 'lowpass';
        const c = synthPair(F.freq != null ? F.freq : 1000).map((f) => f * pitch), q = Math.max(0.05, Number(F.q) || 0.707);
        let b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0, k = 0;
        const tune = (fc) => {
            fc = clamp(fc, 10, rate * 0.45);
            const w = 2 * Math.PI * fc / rate, cs = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
            let B0, B1, B2;
            if (type === 'highpass') { B0 = (1 + cs) / 2; B1 = -(1 + cs); B2 = (1 + cs) / 2; }
            else if (type === 'bandpass') { B0 = al; B1 = 0; B2 = -al; }
            else { B0 = (1 - cs) / 2; B1 = 1 - cs; B2 = (1 - cs) / 2; }
            b0 = B0 / a0; b1 = B1 / a0; b2 = B2 / a0; a1 = -2 * cs / a0; a2 = (1 - al) / a0;
        };
        return (x, p) => {
            if (k++ % 16 === 0) tune(synthSlide(c[0], c[1], p, true));
            const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
            x2 = x1; x1 = x; y2 = y1; y1 = y;
            return y;
        };
    }

    const SYNTH = {
        WAVES: SYNTH_WAVES, FILTERS: SYNTH_FILTERS, SAMPLE_RATE: SYNTH_RATE,

        /** The synth spec in a sound's options: opts.synth, or the spec fields (layers, vary ...) written in opts itself. */
        specOf(opts) {
            if (opts && opts.synth && typeof opts.synth === 'object') return opts.synth;
            const spec = {};
            if (opts) for (const k of SYNTH_SPEC_KEYS) if (opts[k] != null) spec[k] = opts[k];
            return spec;
        },

        /** How many versions a spec makes: `variants` (1..16), else 4 when it has `vary`, else 1. */
        variants(spec) {
            const v = Number(spec && spec.variants);
            return v >= 1 ? Math.min(16, Math.round(v)) : (spec && Number(spec.vary) > 0 ? 4 : 1);
        },

        /** Problems with a spec, as messages ([] = fine). */
        problems(spec) {
            if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return ['synth should be an object { layers:[...] }'];
            if (!Array.isArray(spec.layers) || !spec.layers.length) return ['synth needs a `layers` list with at least one layer'];
            const out = [];
            spec.layers.forEach((L, i) => {
                if (!L || typeof L !== 'object') { out.push('synth layer ' + i + ' should be an object'); return; }
                if (L.wave != null && !SYNTH_WAVES.includes(L.wave)) out.push('synth layer ' + i + ": wave '" + L.wave + "' should be one of " + SYNTH_WAVES.join(', '));
                if (L.wave !== 'noise' && L.freq != null && !synthPair(L.freq).every((f) => f > 0)) out.push('synth layer ' + i + ': freq should be Hz above 0, or [from, to]');
                if (L.filter != null && (typeof L.filter !== 'object' || (L.filter.type != null && !SYNTH_FILTERS.includes(L.filter.type))))
                    out.push('synth layer ' + i + ': filter should be { type: ' + SYNTH_FILTERS.join(' | ') + ', freq }');
                for (const k of ['volume', 'delay', 'attack', 'hold', 'decay'])
                    if (L[k] != null && !(Number(L[k]) >= 0)) out.push('synth layer ' + i + ': ' + k + ' should be a number 0 or more');
            });
            return out;
        },

        /**
         * Renders a spec into samples: { samples: Float32Array (-1..1), rate }. Version 0 is the sound exactly as
         * written; versions 1, 2 ... are shifted in pitch by up to `vary` and get their own noise.
         */
        render(spec, variant = 0) {
            const rate = SYNTH_RATE, layers = (spec && Array.isArray(spec.layers)) ? spec.layers.filter((L) => L && typeof L === 'object') : [];
            const times = layers.map(synthTimes);
            const length = Number(spec && spec.length) > 0 ? Number(spec.length) : Math.max.apply(null, [0.01].concat(times.map((t) => t.end)));
            const n = Math.ceil(length * rate), out = new Float32Array(n);
            const rnd = synthRandom(1 + (Number(spec && spec.seed) | 0) * 104729 + variant * 7919);
            const vary = clamp(Number(spec && spec.vary) || 0, 0, 1);
            const pitch = variant > 0 ? 1 + vary * (rnd() * 2 - 1) : 1;
            layers.forEach((L, li) => {
                const tm = times[li], wave = SYNTH_WAVES.includes(L.wave) ? L.wave : 'sine';
                const vol = Math.max(0, Number(num(L.volume, 1)) || 0), duty = clamp(Number(num(L.duty, 0.5)) || 0.5, 0.01, 0.99);
                const f = synthPair(L.freq != null ? L.freq : 440).map((v) => (v > 0 ? v : 0) * pitch);
                const exp = L.glide !== 'linear', span = tm.end - tm.delay;
                const filter = L.filter && typeof L.filter === 'object' ? synthFilter(L.filter, rate, pitch) : null;
                const from = Math.floor(tm.delay * rate), to = Math.min(n, Math.ceil(tm.end * rate));
                let phase = 0;
                for (let i = from; i < to; i++) {
                    const t = i / rate - tm.delay, x = Math.min(1, t / span);
                    phase = (phase + synthSlide(f[0], f[1], x, exp) / rate) % 1;
                    let v;
                    switch (wave) {
                        case 'square':   v = phase < duty ? 1 : -1; break;
                        case 'saw':      v = 2 * phase - 1; break;
                        case 'triangle': v = 1 - 4 * Math.abs(phase - 0.5); break;
                        case 'noise':    v = rnd() * 2 - 1; break;
                        default:         v = Math.sin(2 * Math.PI * phase);
                    }
                    if (filter) v = filter(v, x);
                    // volume over time: fade in (attack), stay (hold), then fade out to exactly 0 (decay)
                    let g;
                    if (t < tm.attack) g = t / tm.attack;
                    else if (t < tm.attack + tm.hold) g = 1;
                    else { const d = Math.min(1, (t - tm.attack - tm.hold) / tm.decay); g = Math.exp(-4 * d) * (1 - d); }
                    out[i] += v * g * vol;
                }
            });
            let peak = 0;
            for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
            if (peak > 0.98) for (let i = 0; i < n; i++) out[i] *= 0.98 / peak;   // layers adding up past full: turn it down, never clip
            return { samples: out, rate };
        },

        /** A spec rendered as the bytes of a 16-bit mono .wav file (Uint8Array). */
        wav(spec, variant = 0) {
            const r = SYNTH.render(spec, variant), samples = r.samples, rate = r.rate, n = samples.length;
            const bytes = new Uint8Array(44 + n * 2), dv = new DataView(bytes.buffer);
            const text = (at, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(at + i, s.charCodeAt(i)); };
            text(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); text(8, 'WAVE');
            text(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
            dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
            text(36, 'data'); dv.setUint32(40, n * 2, true);
            for (let i = 0; i < n; i++) dv.setInt16(44 + i * 2, Math.round(clamp(samples[i], -1, 1) * 32767), true);
            return bytes;
        },

        /** A spec version as a playable URL: a blob: URL (free it with synth.free), or a data: URI where blobs aren't there. */
        url(spec, variant = 0) {
            const bytes = SYNTH.wav(spec, variant);
            if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL)
                return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
            let s = '';
            for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
            return 'data:audio/wav;base64,' + (typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'binary').toString('base64'));
        },

        /** Frees URLs made by url() (data: URIs need nothing). */
        free(urls) { for (const u of [].concat(urls || [])) if (typeof u === 'string' && u.startsWith('blob:')) { try { URL.revokeObjectURL(u); } catch (e) { /* ignore */ } } }
    };

    // ============================================
    // SoundVoice  (one playing instance of a SoundObject)
    // ============================================
    /** Returned by `sound.play()`. Lets you stop / fade / change just that playback. */
    class SoundVoice {
        constructor(owner, el, opts) {
            this.owner   = owner;
            this.element = el;
            this._volume = clamp(opts.volume != null ? opts.volume : 1, 0, 1);
            this._loop   = opts.loop != null ? !!opts.loop : null;      // null = follow the sound's own setting, live
            this._rate   = opts.rate != null ? opts.rate : null;        // null = follow the sound's own setting, live
            this._pitch  = Number(opts.pitch) > 0 ? Number(opts.pitch) : 1;   // 1 = its own pitch (see get pitch)
            this._pan    = opts.pan != null ? clamp(+opts.pan || 0, -1, 1) : null;   // null = follow the sound's own pan, live
            this._rear   = opts.rear != null ? clamp(+opts.rear || 0, 0, 1) : null;  // null = follow the sound's own rear, live
            // placed in the world (play({ x, y })): volume and direction then come from where it is (proximity)
            this._at     = opts.x != null && opts.y != null ? { x: +opts.x || 0, y: +opts.y || 0, hearing: hearingOf(opts) } : null;
            this.onend   = opts.onend || null;
            this.state   = 'idle';            // idle | playing | paused | ended
            this._opts   = opts;
            this._cancelFade = null;
        }

        // volume / loop / rate / pan / rear update the audio instantly - the playback is never restarted.
        // loop, rate, pan and rear follow the owning sound until you set them on the voice itself.
        get volume() { return this._volume; }
        set volume(v) { this._volume = clamp(v, 0, 1); this._apply(); }
        get loop() { return this._loop != null ? this._loop : this.owner.loop; }
        set loop(b) { this._loop = !!b; this._apply(); }
        get rate() { return this._rate != null ? this._rate : this.owner.rate; }
        set rate(r) { this._rate = r; this._apply(); }
        // Pitch, as a factor: 1 = as recorded, 1.1 = 10% higher. An <audio> element can't move the pitch on its own, so
        // the speed moves with it (like a tape played faster): it plays at rate x pitch. With pitch 1, `rate` changes
        // only the speed and keeps the pitch (the browser's preservesPitch).
        get pitch() { return this._pitch; }
        set pitch(p) { this._pitch = Number(p) > 0 ? Number(p) : 1; this._apply(); }
        // -1 = all the way left, 0 = centre, 1 = all the way right (a placed voice gets it from its direction instead)
        get pan() { return this._pan != null ? this._pan : this.owner.pan; }
        set pan(p) { this._pan = clamp(+p || 0, -1, 1); this._apply(); }
        // 0 = in front of the listener or beside it, 1 = straight behind it, as muffled as it gets (a placed voice gets
        // it from its direction instead)
        get rear() { return this._rear != null ? this._rear : this.owner.rear; }
        set rear(r) { this._rear = clamp(+r || 0, 0, 1); this._apply(); }

        // ---- placed in the world: its volume and direction follow from where it is and where the listener is ----
        get placed() { return !!this._at; }
        get x() { return this._at ? this._at.x : null; }
        get y() { return this._at ? this._at.y : null; }
        /**
         * Places this playback at (x, y) in the world, or moves it there (call it as the thing making the sound
         * moves); moveTo(null) takes it out of the world again. `hearing` (optional): range, near, curve, width,
         * maxPan, maxRear - see soundProximity(). The listener is set with setSoundListener(x, y).
         */
        moveTo(x, y, hearing) {
            if (x == null || y == null) this._at = null;
            else this._at = { x: +x || 0, y: +y || 0, hearing: hearing ? hearingOf(hearing) : (this._at ? this._at.hearing : {}) };
            this._apply();
            return this;
        }

        get isPlaying()   { return this.state === 'playing'; }
        get duration()    { return this.element.duration; }

        // Position in seconds. Assign it to jump: voice.currentTime = 12.5 (same as seek).
        get currentTime() { return this.element.currentTime; }
        set currentTime(t) { this.seek(t); }
        // Position as a fraction of the whole sound, 0..1 (assignable).
        get progress() { const d = this.element.duration; return d > 0 && isFinite(d) ? this.element.currentTime / d : 0; }
        set progress(f) { const d = this.element.duration; if (d > 0 && isFinite(d)) this.seek(clamp(f, 0, 1) * d); }

        // Pushes every live setting (volume, mute, loop, speed, pan, rear) to the <audio> element. A placed voice's
        // volume, pan and rear also follow its distance and direction from the listener. `instant`: set the direction
        // at once (a new playback on this element) instead of gliding there from wherever the element's last playback was.
        _apply(instant) {
            const el = this.element;
            let vol = this._volume * this.owner.volume * MAL._volumeFor(this.owner.group), pan = this.pan, rear = this.rear;
            if (this._at) { const p = MAL.proximity(this._at.x, this._at.y, this._at.hearing); vol *= p.volume; pan = p.pan; rear = p.rear; }
            el.volume = clamp(vol, 0, 1);
            el.muted  = !!(this.owner.muted || MAL.muted);
            const lp = this.loop, keep = this._pitch === 1, rt = this.rate * this._pitch;
            if (el.loop !== lp) el.loop = lp;
            // set every time: the pool's elements are shared, and the voice before may have changed it
            if (el.preservesPitch !== keep) { el.preservesPitch = keep; el.mozPreservesPitch = keep; el.webkitPreservesPitch = keep; }
            if (el.playbackRate !== rt) el.playbackRate = rt;
            if (pan || rear || this._at || MAL._routes.has(el)) MAL._panElement(el, pan, rear, instant, !!this._at);
        }

        _start() {
            const el = this.element, o = this._opts;
            this.state = 'playing';
            MAL._voices.add(this);
            this.owner._claims.set(el, this);
            try { el.currentTime = o.start || 0; } catch (e) { /* metadata not ready yet; plays from 0 */ }
            this._apply(true);
            el.onended = () => this._end(true);
            let p;
            try { p = el.play(); } catch (e) { this._end(false); return; }
            if (p && p.catch) p.catch((err) => {
                if (err && err.name === 'NotAllowedError') {
                    // Browser blocks sound until the player interacts. Looping sounds (music)
                    // and play({queue:true}) wait and start on the first click / key / touch.
                    if (this.loop || o.queue) MAL._pending.add(this);
                    else this._end(false);
                } else this._end(false);
            });
        }

        _end(natural) {
            if (this.state === 'ended') return;
            this.state = 'ended';
            if (this._cancelFade) this._cancelFade();
            MAL._voices.delete(this);
            MAL._pending.delete(this);
            if (this.owner._claims.get(this.element) === this) this.owner._claims.delete(this.element);
            if (natural && this.onend) { try { this.onend(this); } catch (e) { log('error', e); } }
        }

        pause()  { if (this.state === 'playing') { this.element.pause(); this.state = 'paused'; } return this; }
        resume() { if (this.state === 'paused')  { this.state = 'playing'; const p = this.element.play(); if (p && p.catch) p.catch(() => {}); } return this; }
        stop()   {
            if (this.state === 'ended') return this;
            this.element.pause();
            try { this.element.currentTime = 0; } catch (e) { /* ignore */ }
            this._end(false);
            return this;
        }
        /**
         * Jump to a position (seconds). Playback carries on from there - nothing restarts.
         * Out-of-range times are handled for you: a looping voice wraps around, anything else is clamped to 0..duration
         * (seeking to the very end of a non-looping voice ends it).
         */
        seek(t) {
            if (this.state === 'ended') return this;      // its <audio> element may already belong to another playback
            t = +t;
            if (isNaN(t)) return this;
            const el = this.element, d = el.duration;
            if (d > 0 && isFinite(d)) t = this.loop ? ((t % d) + d) % d : clamp(t, 0, d);
            else t = Math.max(0, t);                      // length not known yet
            try { el.currentTime = t; } catch (e) { /* ignore */ }
            return this;
        }
        /** Fast-forward (positive) or rewind (negative) by `seconds` from where it is now. */
        skip(seconds) { return this.seek(this.element.currentTime + (+seconds || 0)); }
        setVolume(v)  { this.volume = v; return this; }
        setRate(r)    { this.rate = r; return this; }
        setPitch(p)   { this.pitch = p; return this; }
        setLoop(b)    { this.loop = b; return this; }
        setPan(p)     { this.pan = p; return this; }
        setRear(r)    { this.rear = r; return this; }

        /** Change several settings at once, live: { volume, rate, pitch, loop, pan, rear, x, y (+ hearing), onend }. The playback keeps going from where it is. */
        adjust(o = {}) {
            if (o.volume != null) this._volume = clamp(o.volume, 0, 1);
            if (o.rate   != null) this._rate = o.rate;
            if (o.pitch  != null) this._pitch = Number(o.pitch) > 0 ? Number(o.pitch) : 1;
            if (o.loop   != null) this._loop = !!o.loop;
            if (o.pan    != null) this._pan = clamp(+o.pan || 0, -1, 1);
            if (o.rear   != null) this._rear = clamp(+o.rear || 0, 0, 1);
            if (o.x != null && o.y != null) this._at = { x: +o.x || 0, y: +o.y || 0, hearing: Object.assign({}, this._at ? this._at.hearing : {}, hearingOf(o)) };
            if (o.onend  !== undefined) this.onend = o.onend;
            this._apply();
            return this;
        }

        /** Fade this voice's volume to `v` over `seconds`; optionally stop when done. */
        fadeTo(v, seconds, stopAtEnd = false) {
            if (this._cancelFade) this._cancelFade();
            this._cancelFade = tween(this._volume, v, seconds,
                (x) => { this.volume = x; },
                () => { this._cancelFade = null; if (stopAtEnd) this.stop(); });
            return this;
        }
    }

    // ============================================
    // SoundObject
    // ============================================
    /**
     * A sound object.
     *
     * `src` is one URL or an array of fallbacks: ['boom.ogg', 'boom.mp3'] - the
     * first format this browser can play is used.
     *
     * `src` 'synth' makes the sound in the page instead of loading a file (help('synth')):
     *   new SoundObject('synth', { layers: [{ wave: 'sine', freq: [600, 200], decay: 0.3 }], vary: 0.1, volume: 0.5 })
     * The spec fields (layers, vary, variants, length, seed) go in opts with the other options, or as opts.synth.
     * With several versions (`vary` / `variants`), each play() picks one at random (play({ variant: i }) picks one).
     *
     * opts: name, volume (0..1), loop, rate, pan (-1 left .. 1 right), rear (0 in front .. 1 behind: muffled),
     *       group ('sfx' default, 'music' ...),
     *       pool (max overlapping plays; default 4, music default 1),
     *       onBusy ('steal' = restart the oldest voice [default] | 'ignore'),
     *       livePlayer (true = one playback only: play() while it is playing never stacks or
     *                   restarts it - it just applies the new settings live),
     *       crossOrigin, onload(snd), onerror(snd, err)
     *
     * play() returns a SoundVoice (or null if it could not start).
     */
    class SoundObject {
        constructor(src, opts = {}) {
            this._elements = [];          // pooled <audio> elements
            this._claims  = new Map();    // element -> SoundVoice currently using it
            this.name     = opts.name || null;
            this._group   = opts.group || 'sfx';
            this._volume  = clamp(opts.volume != null ? opts.volume : 1, 0, 1);
            this._loop    = !!opts.loop;
            this._rate    = opts.rate != null ? opts.rate : 1;
            this._pan     = clamp(+opts.pan || 0, -1, 1);
            this._rear    = clamp(+opts.rear || 0, 0, 1);
            this._muted   = false;
            this._live    = !!opts.livePlayer;
            this.poolSize = opts.pool != null ? opts.pool : (this._group === 'music' ? 1 : 4);
            this.onBusy   = opts.onBusy || 'steal';
            this.synth    = null;         // the synth spec, for a sound made with src 'synth'
            this._synthUrls = [];         // one in-memory WAV per version of the synth
            this._synthError = null;
            if (src === 'synth') {
                this.synth = SYNTH.specOf(opts);
                this._renderSynth();
                this.sources = this._synthUrls.slice();
                this.url     = this._synthUrls[0] || null;
            } else {
                this.sources = [].concat(src);
                this.url     = this._pickSource();
            }
            this.loaded   = false;
            this.failed   = false;
            this.unverified = false;      // true if the browser never confirmed loading (e.g. iOS before a tap)
            this.error    = null;
            this._opts    = opts;
            this._cancelFade = null;
            this.ready    = new Promise((res) => { this._resolve = res; });

            this._init();
            MAL._track(this);
        }

        _pickSource() {
            const probe = HAS_DOM ? document.createElement('audio') : null;
            let first = null;
            for (const s of this.sources) {
                const u = resolveSrc(s);
                if (first == null) first = u;
                if (!probe || typeof u !== 'string') return u;
                let mime = '';
                const dm = /^data:([^;,]+)/i.exec(u);
                if (dm) mime = dm[1];
                else mime = EXT_MIME[(u.split(/[?#]/)[0].split('.').pop() || '').toLowerCase()] || '';
                if (!mime || probe.canPlayType(mime)) return u;
            }
            return first;
        }

        // Renders this.synth into one in-memory WAV per version (this._synthUrls); a bad spec sets _synthError instead.
        _renderSynth() {
            const bad = SYNTH.problems(this.synth);
            if (bad.length) { this._synthError = new graphicsError('Bad synth' + (this.name ? ' "' + this.name + '"' : '') + ': ' + bad.join('; ')); this._synthUrls = []; return false; }
            this._synthError = null;
            const urls = [];
            for (let i = 0; i < SYNTH.variants(this.synth); i++) urls.push(SYNTH.url(this.synth, i));
            this._synthUrls = urls;
            return true;
        }

        _makeElement() {
            const a = new Audio();
            a.preload = 'auto';
            if (this._opts.crossOrigin) a.crossOrigin = this._opts.crossOrigin;   // intentionally NOT defaulted (breaks file://)
            a.src = this.url;
            a._malSrc = this.url;         // which version of a synth it holds (src reads back resolved, so keep our own)
            return a;
        }

        _init() {
            if (this._synthError) { this._finish(false, this._synthError); return; }
            if (!HAS_DOM || typeof Audio === 'undefined') { this._finish(false, new graphicsError('Audio is not available in this environment.')); return; }
            const a = this._makeElement();
            this._elements.push(a);
            const ok  = () => this._finish(true);
            a.addEventListener('canplaythrough', ok, { once: true });
            a.addEventListener('loadeddata',     ok, { once: true });
            a.addEventListener('error', () => this._finish(false, new graphicsError('Could not load audio "' + this.sources.join(', ') + '"')), { once: true });
            // Some mobile browsers do not preload until a tap: don't hang assetsReady() forever.
            setTimeout(() => { if (!this._done) { this.unverified = true; this._finish(true); } }, 8000);
        }

        _finish(ok, err) {
            if (this._done) return;
            this._done = true;
            this.loaded = ok; this.failed = !ok; this.error = err || null;
            if (!ok) log('error', err ? err.message : 'audio failed');
            try {
                if (ok && this._opts.onload)   this._opts.onload(this);
                if (!ok && this._opts.onerror) this._opts.onerror(this, err);
            } catch (e) { log('error', e); }
            this._resolve(this);
        }

        // volume / rate / pan / rear / loop / muted / group / livePlayer can be assigned at any time:
        // playing voices pick the change up instantly and keep playing (nothing restarts).
        get volume() { return this._volume; }
        set volume(v) { this._volume = clamp(v, 0, 1); this._refresh(); }
        get rate() { return this._rate; }
        set rate(r) { this._rate = r; this._refresh(); }
        get pan() { return this._pan; }
        set pan(p) { this._pan = clamp(+p || 0, -1, 1); this._refresh(); }
        get rear() { return this._rear; }
        set rear(r) { this._rear = clamp(+r || 0, 0, 1); this._refresh(); }
        get loop() { return this._loop; }
        set loop(b) { this._loop = !!b; this._refresh(); }
        get muted() { return this._muted; }
        set muted(b) { this._muted = !!b; this._refresh(); }
        get group() { return this._group; }
        set group(g) { this._group = g || 'sfx'; this._refresh(); }
        get livePlayer() { return this._live; }
        set livePlayer(b) { this._live = !!b; }

        _refresh() { if (this._claims) for (const v of this._claims.values()) v._apply(); }

        // Position of the current playback in seconds. Assign it to jump (fast-forward / rewind).
        // With no playback running, the value is remembered and the NEXT play() starts from there.
        get currentTime() { const v = this.voice; return v ? v.currentTime : (this._startAt || 0); }
        set currentTime(t) { this.seek(t); }
        // Position as a fraction of the sound's length, 0..1 (assignable).
        get progress() { const v = this.voice; return v ? v.progress : 0; }
        set progress(f) {
            const vs = this.voices;
            if (vs.length) for (const v of vs) v.progress = f;
            else if (this.duration > 0 && isFinite(this.duration)) this._startAt = clamp(f, 0, 1) * this.duration;
        }

        /** Jump every playing copy to `t` seconds (or, if nothing is playing, set where the next play() starts). Playback carries on - no restart. */
        seek(t) {
            const vs = this.voices;
            if (vs.length) for (const v of vs) v.seek(t);
            else if (!isNaN(+t)) this._startAt = Math.max(0, +t);
            return this;
        }
        /** Fast-forward (positive) or rewind (negative) by `seconds`. */
        skip(seconds) {
            const vs = this.voices;
            if (vs.length) for (const v of vs) v.skip(seconds);
            else this._startAt = Math.max(0, (this._startAt || 0) + (+seconds || 0));
            return this;
        }

        /** The current playback (playing or paused), or null. With livePlayer this is THE playback. */
        get voice() { return this._claims.values().next().value || null; }

        get element()   { return this._elements[0] || null; }
        get duration()  { return this.element ? this.element.duration : 0; }
        get isPlaying() { for (const v of this._claims.values()) if (v.isPlaying) return true; return false; }
        get voices()    { return Array.from(this._claims.values()); }

        /** How many versions this sound has: a synth's `variants` (each play() picks one), 1 for a file. */
        get variants() { return this._synthUrls.length || 1; }

        // Find an <audio> element that is not in use (or make/steal one). `want`: a free one already holding that
        // synth version is preferred.
        _acquire(want) {
            let el = (want && this._elements.find((e) => !this._claims.has(e) && e._malSrc === want)) || this._elements.find((e) => !this._claims.has(e));
            if (el) return el;
            if (this._live && this._elements.length >= 1) {          // livePlayer after other voices were already running: never add more copies
                const oldest = this._claims.values().next().value;
                if (!oldest) return null;
                const stolen = oldest.element;
                oldest.stop();
                return stolen;
            }
            if (this._elements.length < this.poolSize) {
                el = this._makeElement();
                this._elements.push(el);
                return el;
            }
            if (this.onBusy === 'ignore') return null;
            const oldest = this._claims.values().next().value;     // Map keeps insertion order
            if (!oldest) return null;
            const stolen = oldest.element;
            oldest.stop();
            return stolen;
        }

        /**
         * Play the sound. opts: volume, loop, rate, start (seconds), onend, queue (wait for first user gesture),
         * restart (livePlayer only: jump back to the start instead of carrying on).
         *
         * livePlayer sounds never stack: if the sound is already playing (or paused) play() does NOT start a
         * second copy and does NOT restart it - the existing playback keeps going, any volume / rate / loop /
         * onend you pass is applied to it live, a paused playback is resumed, and that same SoundVoice is returned.
         */
        play(opts = {}) {
            if (this.failed) return null;
            if (this._live) {
                const live = this.voice;
                if (live && live.state !== 'ended') {
                    live.adjust(opts);
                    if (opts.restart) live.seek(opts.start || 0);
                    if (live.state === 'paused') live.resume();
                    return live;
                }
            }
            // a synth with several versions: pick one (opts.variant, else at random) and load it into the element
            const n = this._synthUrls.length;
            const want = n > 1 ? this._synthUrls[opts.variant != null ? clamp(opts.variant | 0, 0, n - 1) : Math.floor(Math.random() * n)] : null;
            const el = this._acquire(want);
            if (!el) return null;
            if (want && el._malSrc !== want) { el.src = want; el._malSrc = want; }
            if (opts.start == null && this._startAt) { opts = Object.assign({}, opts, { start: this._startAt }); }   // seek() before play()
            this._startAt = 0;
            const voice = new SoundVoice(this, el, opts);
            voice._start();
            return voice;
        }

        stop()   { for (const v of this.voices) v.stop();   return this; }
        pause()  { for (const v of this.voices) v.pause();  return this; }
        resume() { for (const v of this.voices) v.resume(); return this; }

        /** Change this sound's base volume (playing voices update instantly). */
        setVolume(v) { this.volume = v; return this; }
        /** Change the playback speed (playing voices update instantly, no restart). */
        setRate(r)   { this.rate = r; return this; }
        /** Change the stereo pan, -1 (left) .. 1 (right); playing voices follow it live (unless given their own pan). */
        setPan(p)    { this.pan = p; return this; }
        /** Change how far behind the listener it sounds, 0 (in front) .. 1 (straight behind: muffled); voices follow it live. */
        setRear(r)   { this.rear = r; return this; }
        /** Turn looping on or off (a playing voice carries on and starts/stops repeating at its next end). */
        setLoop(b)   { this.loop = b; return this; }
        mute()   { this.muted = true;  return this; }
        unmute() { this.muted = false; return this; }

        /** Change several settings at once, live: { volume, rate, pan, rear, loop, muted, group, livePlayer }. Nothing restarts. */
        adjust(o = {}) {
            if (o.volume     != null) this._volume = clamp(o.volume, 0, 1);
            if (o.rate       != null) this._rate = o.rate;
            if (o.pan        != null) this._pan = clamp(+o.pan || 0, -1, 1);
            if (o.rear       != null) this._rear = clamp(+o.rear || 0, 0, 1);
            if (o.loop       != null) this._loop = !!o.loop;
            if (o.muted      != null) this._muted = !!o.muted;
            if (o.group      != null) this._group = o.group;
            if (o.livePlayer != null) this._live = !!o.livePlayer;
            this._refresh();
            return this;
        }

        /** Fade the whole sound (all voices) to volume `v`. Handy for music. */
        fadeTo(v, seconds, stopAtEnd = false) {
            if (this._cancelFade) this._cancelFade();
            this._cancelFade = tween(this.volume, v, seconds,
                (x) => this.setVolume(x),
                () => { this._cancelFade = null; if (stopAtEnd) this.stop(); });
            return this;
        }

        clone(overrides = {}) {
            const o = Object.assign({}, this._opts, { volume: this.volume, loop: this.loop, rate: this.rate, pan: this.pan, rear: this.rear, group: this.group, livePlayer: this._live, name: null });
            if (this.synth) o.synth = this.synth;      // a synth renders its own copy (dispose() frees each one's WAVs)
            return new SoundObject(this.synth ? 'synth' : this.sources, Object.assign(o, overrides));
        }

        /**
         * A synth sound only: renders it again, from a new spec or (with none) from this.synth after you changed it.
         * Playing copies stop; the next play() uses the new sound. A spec with problems is refused (a warning says
         * why) and the old sound stays. Returns this.
         */
        setSynth(spec) {
            if (!this.synth) { log('warn', 'setSynth() only works on a sound made with new SoundObject("synth", ...)'); return this; }
            const oldSpec = this.synth, oldUrls = this._synthUrls;
            if (spec) this.synth = spec;
            if (!this._renderSynth()) {
                log('warn', this._synthError.message + ' (the old sound is kept)');
                this.synth = oldSpec; this._synthUrls = oldUrls; this._synthError = null;
                return this;
            }
            this.stop();
            this.sources = this._synthUrls.slice();
            this.url = this._synthUrls[0];
            for (const e of this._elements) { e.src = this.url; e._malSrc = this.url; }
            if (this.failed || !this._elements.length) {               // it was a bad spec before: load it now
                this._done = false; this.failed = false; this.error = null;
                this._init();
            }
            SYNTH.free(oldUrls);
            return this;
        }

        /** Stop and release the audio elements (and a synth's in-memory WAVs). */
        dispose() {
            this.stop();
            for (const e of this._elements) { e.removeAttribute('src'); try { e.load(); } catch (err) { /* ignore */ } }
            this._elements = [];
            SYNTH.free(this._synthUrls);
            this._synthUrls = [];
        }
    }

    // ============================================
    // THE LIBRARY OBJECT  (also reachable as MALEngine)
    // ============================================
    const MAL = {
        VERSION,
        isFileProtocol: IS_FILE,     // true when the page was opened straight from disk

        // ---- classes ----
        Image: ImageObject, Sprite: SpriteObject, Audio: SoundObject, Voice: SoundVoice, Error: graphicsError,

        // ---- synthesized sounds (help('synth')): render / wav / url / free / problems / variants / specOf ----
        synth: SYNTH,

        // ---- settings ----
        basePath: '',                // prefix for relative asset paths, e.g. 'assets/'
        embedded: {},                // name -> data-URI (assets baked into a .js file; see embed())
        showMissing: true,           // draw a magenta/black marker for images that failed to load
        muted: false,                // global mute
        fileAudioAccess: false,      // true = this page may pan file:// audio files too (an app with file access)
        listener: { x: 0, y: 0 },    // where placed sounds are heard from (setSoundListener)
        spatial: { range: 800, near: 0, curve: null, width: null, maxPan: 0.8, maxRear: 0.6 },   // hearing defaults (soundProximity)

        // ---- registries (named assets are filed here automatically) ----
        images: {}, sprites: {}, sounds: {},

        // ---- internal state ----
        _ctx: null, _p5: null,
        _voices: new Set(), _pending: new Set(),
        _audio: undefined,           // the AudioContext that pans sounds (made on first use; null = none here)
        _wantsPan: false,            // a sound wanted to pan before the first click: make the context on it
        _routes: new WeakMap(),      // <audio> element -> { ctx, shelf, panner, gain, pan, rear } once routed to be panned
        _unroutable: new WeakSet(),  // elements that couldn't be routed (they keep playing straight out)
        _vol: { master: 1, groups: {} },
        _total: 0, _done: 0, _all: new Set(),
        _unlocked: false,

        // ------------------------------------------------
        // setup
        // ------------------------------------------------
        /** Prefix added to every relative asset path. */
        setBasePath(p) { MAL.basePath = p ? (p.endsWith('/') ? p : p + '/') : ''; return MAL; },

        /**
         * Register assets that are baked into a script as data-URIs, so a page
         * can run from disk with no loose files:  embedAsset('coin', 'data:image/png;base64,...')
         * Then newImage('coin') uses it.  Accepts (name, dataURI) or an object of them.
         */
        embed(name, data) {
            if (typeof name === 'object') for (const k of Object.keys(name)) MAL.embedded[k] = name[k];
            else MAL.embedded[name] = data;
            return MAL;
        },

        /** Replace where messages go: setAssetLogger((level, ...args) => ...). level = 'log' | 'warn' | 'error'. */
        setLogger(fn) { if (typeof fn === 'function') logger = fn; return MAL; },

        /** Pick the drawing target used when draw() is called without one: a canvas, 2D context, p5 instance or p5.Graphics. */
        setContext(target) {
            if (isCanvas(target)) MAL._ctx = target.getContext('2d');
            else if (target && target.drawingContext && !isCtx2d(target)) { MAL._ctx = null; MAL._p5 = target; }   // p5 instance
            else MAL._ctx = target || null;
            return MAL;
        },

        /** For p5 instance mode:  new p5((p) => { useP5(p); ... }). Global mode needs nothing. */
        attachP5(p) { MAL._p5 = p; return MAL; },

        /** Standalone helper: makes a <canvas>, adds it to `parent` (element or selector, default <body>) and uses it. */
        createCanvas(w = 640, h = 360, parent) {
            const cv = makeCanvas(w, h);
            const add = () => {
                const host = typeof parent === 'string' ? document.querySelector(parent) : (parent || document.body);
                if (host) host.appendChild(cv);
            };
            if (document.body || parent) add(); else document.addEventListener('DOMContentLoaded', add, { once: true });
            MAL.setContext(cv);
            return cv;
        },

        // ------------------------------------------------
        // creating assets
        // ------------------------------------------------
        /** Make a ImageObject. */
        image(src, opts = {}) { return MAL._register(new ImageObject(src, opts), 'images'); },
        /** Make a SpriteObject (sprite sheet + animations). */
        sprite(src, opts = {}) { return MAL._register(new SpriteObject(src, opts), 'sprites'); },
        /** Make a SoundObject. */
        sound(src, opts = {}) { return MAL._register(new SoundObject(src, opts), 'sounds'); },

        /**
         * Load a whole set at once and get a Promise back.
         *   await loadAssets({
         *     images:  { ship: 'ship.png', bg: { src: 'bg.png', smoothing: false } },
         *     sprites: { coin: { src: 'coin.png', frameWidth: 32, frameHeight: 32, animations: {...} } },
         *     sounds:  { boom: 'boom.wav', theme: { src: ['t.ogg','t.mp3'], loop: true, group: 'music' } }
         *   }, { onProgress: (done, total, name) => {} });
         * Resolves to { images, sprites, sounds }; also reachable as imageAssets.ship, soundAssets.boom, etc.
         * Assets that fail to load are reported in the console and flagged `.failed`.
         */
        load(manifest = {}, opts = {}) {
            const out = { images: {}, sprites: {}, sounds: {} };
            const all = [];
            const build = (key, outKey, make) => {
                const group = manifest[key];
                if (!group) return;
                for (const name of Object.keys(group)) {
                    const def = group[name];
                    const o = (typeof def === 'string' || Array.isArray(def)) ? { src: def } : Object.assign({}, def);
                    const asset = make(o.src, Object.assign({}, o, { name }));
                    out[outKey][name] = asset;
                    all.push(asset);
                }
            };
            build('images',  'images',  MAL.image);
            build('sprites', 'sprites', MAL.sprite);
            build('sounds',  'sounds',  MAL.sound);
            build('audio',   'sounds',  MAL.sound);

            let done = 0;
            return Promise.all(all.map((a) => a.ready.then(() => { done++; if (opts.onProgress) opts.onProgress(done, all.length, a.name); })))
                .then(() => {
                    const bad = all.filter((a) => a.failed).map((a) => a.name);
                    if (bad.length) log('warn', 'Failed to load: ' + bad.join(', '));
                    return out;
                });
        },

        /** Promise that resolves when every asset created so far has finished loading (or failed). */
        ready() { return Promise.all(Array.from(MAL._all).map((a) => a.ready)).then(() => MAL); },
        /** Loading progress of everything created so far, 0..1. */
        get progress() { return MAL._total ? MAL._done / MAL._total : 1; },

        /** Look up a named asset (image, sprite or sound). */
        get(name) { return MAL.images[name] || MAL.sprites[name] || MAL.sounds[name] || null; },

        /** Remove a named asset from the registry (sounds are stopped and released). */
        remove(name) {
            for (const reg of ['images', 'sprites', 'sounds']) {
                const a = MAL[reg][name];
                if (!a) continue;
                if (a.dispose) a.dispose();
                delete MAL[reg][name];
                MAL._all.delete(a);
            }
            return MAL;
        },

        // ------------------------------------------------
        // audio controls (all sounds)
        // ------------------------------------------------
        /** setVolume('master', 0.5) or setVolume('music', 0.3). Affects playing sounds immediately. */
        setVolume(which, v) {
            v = clamp(v, 0, 1);
            if (which === 'master') MAL._vol.master = v; else MAL._vol.groups[which] = v;
            for (const voice of MAL._voices) voice._apply();
            return MAL;
        },
        getVolume(which) { return which === 'master' ? MAL._vol.master : (MAL._vol.groups[which] != null ? MAL._vol.groups[which] : 1); },
        _volumeFor(group) { return MAL._vol.master * (MAL._vol.groups[group] != null ? MAL._vol.groups[group] : 1); },

        mute()   { MAL.muted = true;  for (const v of MAL._voices) v._apply(); return MAL; },
        unmute() { MAL.muted = false; for (const v of MAL._voices) v._apply(); return MAL; },
        toggleMute() { return MAL.muted ? MAL.unmute() : MAL.mute(); },
        stopAllSounds()   { for (const v of Array.from(MAL._voices)) v.stop();   return MAL; },
        pauseAllSounds()  { for (const v of Array.from(MAL._voices)) v.pause();  return MAL; },
        resumeAllSounds() { for (const v of Array.from(MAL._voices)) v.resume(); return MAL; },

        // ------------------------------------------------
        // direction and proximity (help('proximity'))
        // ------------------------------------------------
        /** Where the listener is (the player, the camera...): placed sounds are heard from here. Placed voices update at once. */
        setListener(x, y) {
            MAL.listener.x = +x || 0; MAL.listener.y = +y || 0;
            for (const v of MAL._voices) if (v._at) v._apply();
            return MAL;
        },
        getListener() { return { x: MAL.listener.x, y: MAL.listener.y }; },

        /**
         * How a sound at (x, y) is heard by the listener: { distance, volume 0..1, pan -1..1, rear 0..1 }.
         * hearing (each optional; the defaults are MALEngine.spatial):
         *   range     distance from which it can't be heard (0: heard everywhere at full volume)
         *   near      distance up to which it's at full volume; from there it fades in a straight line to `range`
         *   curve     function(distance, range) -> 0..1: replaces the straight fade inside the range
         *   width     how far away a sound must be to get its full direction; nearer ones lean less, so a sound
         *             right where the listener is is in both ears and not muffled (default range / 4)
         *   maxPan    how far to one side a sound can go, 0..1 (default 0.8: the far ear still hears a little)
         *   maxRear   how muffled a sound straight behind the listener gets, 0..1 (default 0.6; 1 = its treble 24 dB
         *             quieter, 0 = never muffled: left / right only)
         *   listener  { x, y } to measure from instead of the listener
         * Direction: the listener faces up the screen (y grows down it, as on a canvas). A sound to its left or right
         * is heard on that side (pan); one below it is behind it and sounds muffled (rear); one above it is in front:
         * centred and clear. Anywhere in between mixes the two (down and to the left: left ear, a little muffled).
         */
        proximity(x, y, hearing = {}) {
            const s = MAL.spatial, L = hearing.listener || MAL.listener;
            const pick = (k) => (hearing[k] != null ? hearing[k] : s[k]);
            const range = +pick('range') || 0, near = Math.max(0, +pick('near') || 0), curve = pick('curve');
            const width = pick('width') != null ? +pick('width') : range / 4, maxPan = clamp(+pick('maxPan') || 0, 0, 1);
            const maxRear = clamp(+pick('maxRear') || 0, 0, 1);
            const dx = (+x || 0) - L.x, dy = (+y || 0) - L.y, distance = Math.hypot(dx, dy);
            let volume = 1;
            if (range > 0) {
                if (distance > range) volume = 0;
                else if (typeof curve === 'function') volume = clamp(+curve(distance, range) || 0, 0, 1);
                else volume = distance <= near ? 1 : clamp(1 - (distance - near) / Math.max(1e-9, range - near), 0, 1);
            }
            const lean = width > 0 ? Math.min(1, distance / width) : 1;
            const pan = distance > 0 ? clamp((dx / distance) * lean * maxPan, -1, 1) : 0;
            const rear = distance > 0 && dy > 0 ? clamp((dy / distance) * lean * maxRear, 0, 1) : 0;
            return { distance, volume, pan, rear };
        },

        /** Can this sound (a SoundObject, a SoundVoice or a path) be panned here? If not, it plays centred. */
        canPan(target) {
            if (target instanceof SoundVoice) return MAL._routes.has(target.element) || (!MAL._unroutable.has(target.element) && MAL._routable(target.element.src, target.element.crossOrigin, true));
            const url = target instanceof SoundObject ? target.url : typeof target === 'string' ? resolveSrc(target) : null;
            return MAL._routable(url, target instanceof SoundObject ? target._opts.crossOrigin : null, true);
        },

        // Would routing this audio through Web Audio keep its sound? Browsers output silence for a routed sound they
        // count as cross-origin: every audio file on a page opened from disk (file://, unless the page has file
        // access: fileAudioAccess), and another site's file loaded without CORS (the crossOrigin option).
        _routable(url, cors, quiet) {
            if (!AUDIO_CTX || typeof url !== 'string' || !url) return false;
            if (/^(blob:|data:)/i.test(url)) return true;
            let u;
            try { u = new URL(url, root.location ? root.location.href : undefined); } catch (e) { return false; }
            if (u.protocol === 'file:') {
                if (MAL.fileAudioAccess) return true;
                if (!quiet) warnOnce('pan-file', 'Audio files are not panned on this page: it was opened from disk (file://), and browsers mute an audio file from disk when it is panned, so they play centred. Serve the page over http (any local server) to hear where they come from; sounds made in the page (blob: / data:) still pan.');
                return false;
            }
            if (root.location && u.origin === root.location.origin) return true;
            return !!cors;
        },

        // The AudioContext that pans sounds. Made the first time one pans once the player has clicked / pressed a
        // key / touched the page (so it may start), or on that first click if a sound wanted to pan before it;
        // null until then, and where there's no Web Audio.
        _audioContext() {
            if (MAL._audio === undefined) {
                if (!MAL._unlocked) { MAL._wantsPan = true; return null; }
                try { MAL._audio = AUDIO_CTX ? new AUDIO_CTX() : null; } catch (e) { MAL._audio = null; }
            }
            if (MAL._audio && MAL._audio.state !== 'running') MAL._resumeAudio();
            return MAL._audio;
        },
        // Starts the AudioContext again when the browser has paused it; if it may only do that on a click / key /
        // touch, it tries again on the next one.
        _resumeAudio() {
            const ctx = MAL._audio;
            if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;
            const t = now();
            if (t - (MAL._resumedAt || -1e9) > 500) {
                MAL._resumedAt = t;
                try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* not allowed yet */ }
            }
            if (!MAL._resumeArmed && HAS_DOM) {
                MAL._resumeArmed = true;
                const again = () => {
                    MAL._resumeArmed = false; MAL._resumedAt = -1e9;
                    for (const ev of UNLOCK_EVENTS) document.removeEventListener(ev, again, true);
                    MAL._resumeAudio();
                };
                for (const ev of UNLOCK_EVENTS) document.addEventListener(ev, again, true);
            }
        },
        // Routes an <audio> element through Web Audio, once, so it can be panned: element -> high shelf (muffles it
        // when it's behind the listener: rear) -> StereoPanner -> gain -> speakers. Both work on the sound made mono (a
        // sound in the world comes from one point). Null when it can't be: it keeps playing straight out, centred.
        _route(el) {
            const have = MAL._routes.get(el);
            if (have) return have;
            if (MAL._unroutable.has(el)) return null;
            if (!MAL._routable(el.src, el.crossOrigin)) { MAL._unroutable.add(el); return null; }   // it never will be, on this page
            const ctx = MAL._audioContext();
            // Not here, or not yet: a new context says "running" a moment (up to a second) before any sound comes
            // out of it, so until its clock moves the element keeps playing straight out, centred, and nothing is lost.
            if (!ctx || ctx.state !== 'running' || !(ctx.currentTime > 0) || typeof ctx.createStereoPanner !== 'function') return null;
            try {
                const source = ctx.createMediaElementSource(el), panner = ctx.createStereoPanner(), gain = ctx.createGain();
                const shelf = typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;   // (without one it still pans)
                panner.channelCount = 1; panner.channelCountMode = 'explicit';
                if (shelf) {
                    shelf.type = 'highshelf'; shelf.frequency.value = REAR_SHELF_HZ; shelf.gain.value = 0;   // 0 dB: flat
                    shelf.channelCount = 1; shelf.channelCountMode = 'explicit';
                    source.connect(shelf); shelf.connect(panner);
                } else source.connect(panner);
                panner.connect(gain); gain.connect(ctx.destination);
                const r = { ctx, shelf, panner, gain, pan: 0, rear: 0 };
                MAL._routes.set(el, r);
                return r;
            } catch (e) {
                MAL._unroutable.add(el);
                warnOnce('pan-route', 'A sound could not be panned, so it plays centred:', e && e.message ? e.message : e);
                return null;
            }
        },
        // Points a routed element's sound. Equal-power pan, with the gain set so the nearer ear keeps the sound's own
        // volume: centred it is exactly as loud as a sound that was never panned, and panning never makes it louder.
        // `rear` 0..1 turns its treble down for being behind the listener (the shelf: REAR_DB at 1, flat at 0).
        // `force`: route it even while it's centred (a placed sound: it will move). `instant`: no glide.
        _panElement(el, pan, rear, instant, force) {
            pan = clamp(+pan || 0, -1, 1); rear = clamp(+rear || 0, 0, 1);
            let r = MAL._routes.get(el);
            if (!r) {
                if (!pan && !rear && !force) return;  // centred, in front and never routed: plays straight out, as always
                r = MAL._route(el);
                if (!r) return;                        // can't pan here (see _routable): plays centred
                instant = true;
            }
            if (r.ctx.state !== 'running') MAL._resumeAudio();
            if (!instant && Math.abs(r.pan - pan) < 0.002 && Math.abs(r.rear - rear) < 0.002) return;
            r.pan = pan; r.rear = rear;
            const th = (pan + 1) * Math.PI / 4, gain = 1 / Math.max(Math.cos(th), Math.sin(th)), t = r.ctx.currentTime;
            const params = [[r.panner.pan, pan], [r.gain.gain, gain]];
            if (r.shelf) params.push([r.shelf.gain, -REAR_DB * rear]);
            for (const [param, v] of params) {
                try {
                    if (instant) { param.cancelScheduledValues(t); param.setValueAtTime(v, t); }
                    else param.setTargetAtTime(v, t, PAN_GLIDE);
                } catch (e) { param.value = v; }
            }
        },

        /** True once the player has interacted with the page (browsers block sound before that). */
        get audioUnlocked() { return MAL._unlocked; },

        // Called on the first click / key / touch: starts any sound that was waiting.
        _unlock() {
            if (MAL._unlocked) return;
            MAL._unlocked = true;
            if (MAL._audio) MAL._resumeAudio();
            else if (MAL._wantsPan) MAL._audioContext();   // a sound wanted to pan already: start the context now, in the click
            for (const ev of UNLOCK_EVENTS) document.removeEventListener(ev, MAL._unlock, true);
            for (const v of Array.from(MAL._pending)) {
                MAL._pending.delete(v);
                if (v.state !== 'playing') continue;
                const p = v.element.play();
                if (p && p.catch) p.catch(() => v._end(false));
            }
        },

        // ------------------------------------------------
        // standalone render loop (no p5 needed)
        // ------------------------------------------------
        /**
         * A tiny game loop for using the library on its own:
         *   const app = runApp({
         *     width: 640, height: 360, background: '#111',
         *     setup(ctx, canvas) { ... create assets ... },
         *     update(dt)         { ... dt in seconds ... },
         *     draw(ctx, dt)      { ... img.draw(); ... }
         *   });
         *   app.stop();   // end the loop
         * The loop starts after the assets created in setup() finish loading
         * (set waitForAssets:false to start immediately).
         */
        run(cfg = {}) {
            const canvas = cfg.canvas || MAL.createCanvas(cfg.width || 640, cfg.height || 360, cfg.parent);
            const ctx = canvas.getContext('2d');
            MAL.setContext(ctx);
            let running = true, raf = null, last = now();

            const frame = (t) => {
                if (!running) return;
                const dt = Math.min(0.1, (t - last) / 1000);
                last = t;
                if (cfg.background) { ctx.fillStyle = cfg.background; ctx.fillRect(0, 0, canvas.width, canvas.height); }
                else ctx.clearRect(0, 0, canvas.width, canvas.height);
                if (cfg.update) cfg.update(dt);
                if (cfg.draw)   cfg.draw(ctx, dt);
                raf = requestAnimationFrame(frame);
            };
            const start = () => { if (!running) return; last = now(); raf = requestAnimationFrame(frame); };
            const go = () => {
                if (cfg.setup) cfg.setup(ctx, canvas);
                if (cfg.waitForAssets === false) start(); else MAL.ready().then(start);
            };
            if (HAS_DOM && document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go, { once: true }); else go();

            return { canvas, ctx, stop() { running = false; if (raf) cancelAnimationFrame(raf); } };
        },

        // ------------------------------------------------
        // p5.js helpers
        // ------------------------------------------------
        /**
         * p5 1.x: keeps p5 from calling setup() until every asset created so far has loaded.
         * Call it at the END of preload():
         *     function preload() { ship = newImage('ship.png'); holdP5Preload(); }
         * (p5 2.x has no preload - use `async function setup() { await assetsReady(); ... }`.)
         * Returns a release() function, or null if the hook isn't available.
         */
        holdP5() {
            const api = MAL._p5api();
            if (!api || typeof api._incrementPreload !== 'function' || typeof api._decrementPreload !== 'function') {
                warnOnce('hold-p5', 'holdP5() needs p5 1.x global/instance mode. Use `await assetsReady()` in an async setup() instead.');
                return null;
            }
            api._incrementPreload();
            let released = false;
            const release = () => { if (!released) { released = true; api._decrementPreload(); } };
            MAL.ready().then(release, release);
            return release;
        },

        _p5api(p) {
            if (p && typeof p.image === 'function' && typeof p.push === 'function') return p;
            if (MAL._p5) return MAL._p5;
            if (typeof root.image === 'function' && typeof root.push === 'function' && typeof root.createImage === 'function') return root;
            return null;
        },

        // ------------------------------------------------
        // internals
        // ------------------------------------------------
        _register(asset, reg) {
            if (asset.name) {
                if (MAL[reg][asset.name] && MAL[reg][asset.name] !== asset) log('warn', 'Replacing existing ' + reg.slice(0, -1) + ' "' + asset.name + '"');
                MAL[reg][asset.name] = asset;
            }
            return asset;
        },

        _track(asset) {
            MAL._all.add(asset);
            MAL._total++;
            asset.ready.then(() => { MAL._done++; });
        },

        // Works out what to draw on: { kind:'2d', ctx } or { kind:'p5', p }.
        _resolveTarget(target) {
            const fromContext = (ctx, p) => {
                if (isCtx2d(ctx)) return { kind: '2d', ctx };
                const api = MAL._p5api(p);                 // WEBGL p5 canvas -> go through p5's image()
                return api ? { kind: 'p5', p: api } : null;
            };
            if (target) {
                if (isCtx2d(target)) return { kind: '2d', ctx: target };
                if (isCanvas(target)) { const c = target.getContext('2d'); return c ? { kind: '2d', ctx: c } : null; }
                if (target.drawingContext) return fromContext(target.drawingContext, target);    // p5 / p5.Graphics
                return null;
            }
            if (MAL._ctx) return { kind: '2d', ctx: MAL._ctx };
            if (MAL._p5 && MAL._p5.drawingContext) return fromContext(MAL._p5.drawingContext, MAL._p5);
            if (root.drawingContext) return fromContext(root.drawingContext, null);              // p5 global mode
            if (HAS_DOM) {
                const cv = document.querySelector('canvas');
                const c = cv && cv.getContext && cv.getContext('2d');
                if (c) return { kind: '2d', ctx: c };
            }
            return null;
        }
    };

    // First-interaction listeners that let blocked audio start.
    const UNLOCK_EVENTS = ['pointerdown', 'mousedown', 'keydown', 'touchend'];
    if (HAS_DOM) for (const ev of UNLOCK_EVENTS) document.addEventListener(ev, MAL._unlock, true);

    // ============================================
    // BUILT-IN HELP  (help('newImage'), help('ImageObject.draw'), help('audio') ...)
    // ============================================
    // The documentation below is plain data. help() looks things up in it and prints
    // them to the console; helpText() returns the same text as a string.
    const par = (n, t, d, x) => ({ n, t, d, x });          // parameter: name, type, default (undefined = required), description
    const mth = (sig, sum, params, ret, ex) => ({ kind: 'method', sig, sum, params: params || [], ret, ex });
    const prp = (n, t, x) => ({ n, t, x });                 // property: name, type, description

    // ---- option lists shared by several entries ----
    const IMAGE_OPTS = [
        par('name', 'string', 'null', 'Files the object in imageAssets / spriteAssets / soundAssets under this name (loadAssets sets it for you).'),
        par('x', 'number', '0', 'Draw position, horizontal.'),
        par('y', 'number', '0', 'Draw position, vertical.'),
        par('width', 'number', 'natural width', 'Display width before scale. For sprites: the width of one frame.'),
        par('height', 'number', 'natural height', 'Display height before scale. For sprites: the height of one frame.'),
        par('angle', 'number', '0', 'Rotation in DEGREES (clockwise on screen) around the anchor point.'),
        par('scale', 'number', '1', 'Uniform scale. scaleX / scaleY override it per axis.'),
        par('scaleX', 'number', 'scale', 'Horizontal scale. Negative values mirror the image.'),
        par('scaleY', 'number', 'scale', 'Vertical scale. Negative values mirror the image.'),
        par('anchorX', 'number 0..1', '0', 'Which point of the image sits on x/y: 0 = left edge, 0.5 = centre, 1 = right edge. Rotation and scale happen around it.'),
        par('anchorY', 'number 0..1', '0', 'Same, vertically: 0 = top, 0.5 = centre, 1 = bottom.'),
        par('alpha', 'number 0..1', '1', 'Opacity. Multiplied with whatever alpha the target is already using.'),
        par('flipX', 'boolean', 'false', 'Mirror horizontally (around the anchor).'),
        par('flipY', 'boolean', 'false', 'Mirror vertically (around the anchor).'),
        par('smoothing', 'boolean', 'true', 'false = crisp, unblurred scaling (pixel art).'),
        par('visible', 'boolean', 'true', 'false = draw() does nothing.'),
        par('tint', 'string', 'none', 'CSS colour laid over the image, e.g. "red" or "#ff8800". With the default tintMode "multiply", white means unchanged. Works on every draw, so it can change each frame (damage flashes, hover colours).'),
        par('tintStrength', 'number 0..1', '1', 'How strongly the tint applies.'),
        par('tintMode', '"multiply" | "overlay"', '"multiply"', '"multiply" darkens/colours the image like p5\'s tint(); "overlay" paints the colour over the non-transparent pixels.'),
        par('crossOrigin', 'string', 'not set', 'Only for images hosted on another site: "anonymous". Leave it out on file:// - setting it stops images loading there.'),
        par('onload', 'function(image)', 'none', 'Called once when loading succeeds.'),
        par('onerror', 'function(image, error)', 'none', 'Called once if loading fails.')
    ];
    const SPRITE_OPTS = [
        par('frameWidth', 'number', 'whole image width', 'Width of one frame in the sheet.'),
        par('frameHeight', 'number', 'whole image height', 'Height of one frame in the sheet.'),
        par('spacing', 'number', '0', 'Gap in pixels between frames in the sheet.'),
        par('frames', 'number', 'columns x rows', 'Total frame count, if the last row is only partly filled.'),
        par('frame', 'number', '0', 'Frame shown before any animation starts. Frames count left-to-right, then top-to-bottom, from 0.'),
        par('fps', 'number', '10', 'Default animation speed (frames per second) for animations that do not set their own.'),
        par('autoUpdate', 'boolean', 'true', 'true = the animation advances by real time every time you draw(). false = you call update(dt) yourself.'),
        par('animations', 'object', 'none', 'Named animations, e.g. { run: { from: 0, to: 5, fps: 12 }, idle: [0, 1] }. See help("SpriteObject.addAnimation").'),
        par('play', 'string', 'none', 'Name of an animation to start right away.'),
        par('onAnimationEnd', 'function(name, sprite)', 'none', 'Called when a non-looping animation finishes.')
    ];
    const SOUND_OPTS = [
        par('name', 'string', 'null', 'Files the sound in soundAssets under this name.'),
        par('volume', 'number 0..1', '1', 'Base volume of this sound (multiplied with its group and master volume).'),
        par('loop', 'boolean', 'false', 'Repeat forever when played.'),
        par('rate', 'number', '1', 'Playback speed: 1 = normal, 2 = double speed (the pitch stays the same; play({ pitch }) changes it).'),
        par('pan', 'number -1..1', '0', 'Stereo direction: -1 = left, 0 = centre, 1 = right. See help("proximity").'),
        par('rear', 'number 0..1', '0', 'How far behind the listener it comes from: 0 = in front or beside it, 1 = straight behind (muffled: its treble turned down). See help("proximity").'),
        par('group', 'string', '"sfx"', 'Volume group. Use any name; "music" is the usual second group. See setGroupVolume.'),
        par('pool', 'number', '4 (music group: 1)', 'How many copies may play at once. Each play() uses a free copy.'),
        par('onBusy', '"steal" | "ignore"', '"steal"', 'When every copy in the pool is busy: "steal" restarts the oldest one, "ignore" skips the new play().'),
        par('livePlayer', 'boolean', 'false', 'true = this sound plays as ONE live playback: play() while it is already playing does not stack a second copy and does not restart it - it carries on and just applies any new volume / rate / loop live. See help("livePlayer").'),
        par('crossOrigin', 'string', 'not set', 'Only for audio hosted on another site. Leave it out on file://.'),
        par('onload', 'function(sound)', 'none', 'Called once when loading succeeds.'),
        par('onerror', 'function(sound, error)', 'none', 'Called once if loading fails.')
    ];
    const PLAY_OPTS = [
        par('volume', 'number 0..1', '1', 'Volume of this one playback (multiplied with sound, group and master volume).'),
        par('loop', 'boolean', 'the sound\'s loop', 'Repeat this playback forever.'),
        par('rate', 'number', 'the sound\'s rate', 'Playback speed for this playback.'),
        par('pitch', 'number', '1', 'Pitch of this playback as a factor (1.1 = 10% higher). The speed moves with it, like a tape played faster: it plays at rate x pitch. Live: voice.pitch / setPitch(p).'),
        par('pan', 'number -1..1', 'the sound\'s pan', 'Stereo direction of this playback (-1 left, 1 right).'),
        par('rear', 'number 0..1', 'the sound\'s rear', 'How far behind the listener this playback comes from (0 in front, 1 straight behind: muffled).'),
        par('x, y', 'number', 'none', 'Places this playback in the world: it gets quieter with its distance from the listener (setSoundListener) and comes from its direction (left / right, and muffled when it is below the listener: behind it). Move it with voice.moveTo(x, y). See help("proximity").'),
        par('range, near, curve, width, maxPan, maxRear', 'see soundProximity', 'MALEngine.spatial', 'How a placed playback is heard (its hearing settings).'),
        par('start', 'number', '0 (or the position set by sound.seek() before play)', 'Start position in seconds.'),
        par('onend', 'function(voice)', 'none', 'Called when the sound reaches its natural end (not when stopped).'),
        par('restart', 'boolean', 'false', 'livePlayer sounds only: jump back to "start" (default 0) instead of carrying on from where it is.'),
        par('queue', 'boolean', 'false', 'If the browser blocks sound (no click/key/touch yet), wait and start on the first interaction instead of dropping it. Looping sounds always wait.'),
        par('variant', 'number', 'random', 'Synth sounds with several versions only: which version to play (0 = exactly as written). See help("synth").')
    ];
    // the spec of a synth sound: new SoundObject('synth', { ...these, ...any sound option })
    const SYNTH_OPTS = [
        par('layers', 'object[]', undefined, 'One or more layers that play together (the fields are listed under "A layer" below).'),
        par('vary', 'number 0..1', '0', 'Each version is up to this much higher or lower in pitch (0.08 = 8%), so repeats don\'t sound identical.'),
        par('variants', 'number 1..16', '4 with vary, else 1', 'How many versions to make. Each play() picks one at random.'),
        par('length', 'number (seconds)', 'until the last layer ends', 'Length of the sound.'),
        par('seed', 'number', '0', 'Changes the random noise and pitch picks (the same seed always sounds the same).'),
        par('synth', 'object', 'none', 'The spec as one object instead: new SoundObject("synth", { synth: spec, volume: 0.5 }). Keeps your object, so you can change it and call sound.setSynth().')
    ];
    const SYNTH_LAYER = [
        par('wave', '"sine" | "triangle" | "square" | "saw" | "noise"', '"sine"', 'sine = pure, triangle = soft, square = buzzy, saw = bright, noise = hiss / hits / thumps.'),
        par('freq', 'number | [from, to]', '440', 'Pitch in Hz (440 = the A above middle C), or two to slide from one to the other.'),
        par('glide', '"exp" | "linear"', '"exp"', 'How freq slides: exp sounds even to the ear.'),
        par('duty', 'number 0..1', '0.5', 'square only: the share of each wave that is up (0.1 = thin and nasal).'),
        par('volume', 'number 0..1', '1', 'Loudness of this layer.'),
        par('delay', 'number (seconds)', '0', 'Wait this long after the sound starts before this layer starts.'),
        par('attack', 'number (seconds)', '0.005', 'Fade in.'),
        par('hold', 'number (seconds)', '0', 'Stay at full volume after the attack.'),
        par('decay', 'number (seconds)', '0.2', 'Fade out to silence.'),
        par('filter', '{ type, freq, q }', 'none', 'type "lowpass" (muffles: keeps what is below freq), "highpass" (thins: keeps above) or "bandpass" (keeps around freq); freq in Hz or [from, to]; q = sharpness (0.707).')
    ];
    const SRC_IMG = 'string | HTMLImageElement | canvas | ImageBitmap | p5.Image';

    // ---- the documentation ----
    const DOCS = {
        // ============ guides ============
        'getting-started': { kind: 'guide', sig: 'getting-started', sum: 'The 60-second tour.', body: [
            '1. Add the script after p5 (or on its own):  <script src="libs/MALEngine/MALEngine.js"></script>',
            '2. Make things:      const ship = newImage("ship.png", { x: 100, y: 100, anchorX: 0.5, anchorY: 0.5 });',
            '                     const boom = newSound("boom.wav");',
            '3. Use them:         ship.draw();   boom.play();',
            '',
            'Everything is a global (no library prefix). Angles are in DEGREES.',
            'Files load in the background: draw() simply does nothing until the image is ready.',
            'To wait for loading: await ship.ready, await assetsReady(), or await loadAssets({...}).',
            'Next: help("loading"), help("drawing"), help("sprites"), help("audio"), help("p5"), help("standalone"), help("file").'] },
        loading: { kind: 'guide', sig: 'loading', sum: 'How assets load and how to wait for them.', body: [
            'newImage / newSprite / newSound start loading immediately and return the object at once.',
            'Every object has .loaded, .failed, .error and .ready (a Promise that never rejects - check .failed).',
            'Load a batch with names:   const a = await loadAssets({ images: { ship: "ship.png" }, sounds: { boom: "boom.wav" } });',
            'Named assets are filed in imageAssets / spriteAssets / soundAssets, so later:  imageAssets.ship.draw();',
            'Wait for everything created so far:  await assetsReady();   Progress 0..1:  assetProgress()',
            'Folder prefix for relative paths:  setAssetPath("assets/");',
            'A failed image draws a magenta/black marker (showMissingImages(false) turns it off); a failed sound just returns null from play().',
            'See also: loadAssets, assetsReady, setAssetPath, embedAsset.'] },
        drawing: { kind: 'guide', sig: 'drawing', sum: 'Where images get drawn (the draw target).', body: [
            'img.draw() draws onto the "current target", found in this order:',
            '  1. a target you pass:  img.draw(ctx)  (canvas, 2D context, p5 instance, p5.Graphics)',
            '  2. one you set once:   setDrawTarget(canvasOrCtx)  or  newCanvas(w, h)',
            '  3. the p5 canvas (global mode, or after useP5(p))',
            '  4. the first <canvas> on the page',
            'Transform order per draw: translate(x, y) -> rotate(angle) -> scale -> offset by anchor. alpha multiplies the target\'s own alpha.',
            'Hit testing and collisions: img.contains(x, y), img.bounds(), img.corners() all respect angle, scale, flip and anchor.',
            'See also: ImageObject.draw, ImageObject.drawAt, ImageObject.drawRegion, setDrawTarget.'] },
        sprites: { kind: 'guide', sig: 'sprites', sum: 'Sprite sheets and animations.', body: [
            'A sprite sheet is one image of equal-sized frames, numbered left-to-right then top-to-bottom from 0.',
            '  const coin = newSprite("coin.png", { frameWidth: 32, frameHeight: 32,',
            '      animations: { spin: { from: 0, to: 3, fps: 8 }, pop: { frames: [4,5,6], loop: false, next: "spin" } },',
            '      play: "spin" });',
            '  coin.draw();          // animation advances by real time',
            '  coin.play("pop");     // switch animation',
            'Own timing: newSprite(..., { autoUpdate: false }) then call coin.update(dtSeconds) in your loop.',
            'A SpriteObject is also an ImageObject: every ImageObject method works on it.',
            'See also: SpriteObject, SpriteObject.addAnimation, SpriteObject.play.'] },
        audio: { kind: 'guide', sig: 'audio', sum: 'Playing sound, volume groups and the autoplay rule.', body: [
            'newSound() makes a SoundObject; sound.play() starts one playback and returns a SoundVoice you can stop or fade.',
            'Overlap: a sound has a pool of copies (opts.pool). Playing again while all are busy restarts the oldest (onBusy:"steal") or is skipped ("ignore"). For a sound that must never overlap or restart, use livePlayer: help("livePlayer").',
            'Volume = voice volume x sound volume x group volume x master volume. Set groups with setGroupVolume("music", 0.4); everything with setMasterVolume(v).',
            'Browsers block sound until the player clicks, presses a key or touches the page. Looping sounds (music) and play({ queue: true }) wait and start by themselves on that first interaction; other one-shot sounds are dropped. soundsUnlocked() tells you whether it has happened.',
            'Formats: pass a list of fallbacks, newSound(["a.ogg", "a.mp3"]); the first one the browser can play is used.',
            'Fades: sound.fadeTo(0.2, 2)   voice.fadeTo(0, 1, true)  (true = stop at the end).',
            'Fast-forward / rewind / jump: sound.skip(10)  sound.skip(-10)  sound.currentTime = 45  sound.progress = 0.5  (works on a playing sound without restarting it; set before play() to choose where it starts).',
            'Direction: boom.play({ pan: -0.5, rear: 0.3 }), or place sounds in the world: setSoundListener(px, py); growl.play({ x, y, range: 500 }). See help("proximity").',
            'Works from file:// (plain <audio> elements; no Web Audio decoding is used). The one exception is panning audio files: help("proximity").',
            'Made-up sounds with no file: new SoundObject("synth", { layers: [...] }). See help("synth").',
            'See also: newSound, SoundObject, SoundVoice, synth, livePlayer, proximity, setMasterVolume, setGroupVolume, muteAll.'] },
        proximity: { kind: 'guide', sig: 'proximity', sum: 'Direction (left / right, and behind) and sounds placed in the world.', body: [
            'Pan a sound left or right:  boom.play({ pan: -0.6 })   voice.pan = 0.3   sound.pan = 1   (-1 left, 0 centre, 1 right; live).',
            'Put it behind the listener:  boom.play({ rear: 0.5 })   voice.rear = 1   (0 in front or beside it, 1 straight behind; live). Behind = muffled, the way ears hear a sound from behind.',
            'Or place sounds in the world and let the library work out how they sound from where the listener is:',
            '  setSoundListener(cam.x, cam.y);                                  // whenever the listener moves (the middle of the view, the player...)',
            '  const v = growl.play({ x: wolf.x, y: wolf.y, range: 500 });      // quieter with distance, from its direction',
            '  v.moveTo(wolf.x, wolf.y);                                        // as the wolf moves',
            'Doing your own volume? Ask for the numbers:  const h = soundProximity(x, y, { range: 500 });  voice.adjust({ volume: h.volume, pan: h.pan, rear: h.rear });',
            'Hearing settings (play options, voice.moveTo(x, y, hearing), soundProximity): range, near, curve(distance, range), width, maxPan, maxRear. Defaults: MALEngine.spatial.',
            'Every direction: the listener faces up the screen (y grows down it). A sound to its left or right is heard on that side, up to maxPan; one below it is behind it and muffled, up to maxRear; one above it is in front: centred and clear. In between, both: down-left = left ear, a little muffled. A sound right where the listener is is in both ears; the farther from it, the more it leans and muffles, in full from `width` away.',
            'How: a sound is routed through Web Audio (a high shelf for behind, then a StereoPanner) the first time it pans. Centred and in front it is exactly as it was, and panning never makes it louder.',
            'Browser limit: a page opened from disk (file://) cannot pan audio FILES (the browser would mute them), so they play centred and a one-time console note says so. Sounds made in the page (blob: / data: URIs, embedAsset) pan anywhere, and everything pans over http (any local server). An app that does have file access can set MALEngine.fileAudioAccess = true.',
            'canPanSound(sound) tells you whether a sound will pan here.',
            'See also: setSoundListener, soundProximity, canPanSound, SoundVoice.moveTo, audio.'] },
        synth: { kind: 'guide', sig: 'synth', sum: 'Sounds made in the page from waves and noise (no audio file).', params: SYNTH_OPTS, body: [
            'Give "synth" instead of a file and describe the sound as layers that play together:',
            '  const zap = new SoundObject("synth", {',
            '    layers: [',
            '      { wave: "square", freq: [900, 200], decay: 0.25, volume: 0.6, filter: { type: "lowpass", freq: 2000 } },',
            '      { wave: "noise", decay: 0.05, volume: 0.3 }',
            '    ],',
            '    vary: 0.1,         // 4 versions, each up to 10% higher or lower: repeats don\'t sound the same',
            '    volume: 0.5        // every newSound option works too (group, pool, loop, rate, pan, livePlayer ...)',
            '  });',
            '  zap.play();                          // a random version;  zap.play({ variant: 0 }) = exactly as written',
            'newSound("synth", {...}) and loadAssets({ sounds: { zap: { src: "synth", layers: [...] } } }) work the same way.',
            'It is rendered once, when made, into a WAV in memory, then plays like any file: volume, rate, loop, fades, pan and placed sounds (play({ x, y })) all work, and it pans even on file://.',
            'A layer (each entry of `layers`):',
            ...SYNTH_LAYER.map((p) => '  ' + p.n + '  (' + p.t + ', default ' + p.d + ')  ' + p.x),
            'Change it live: edit zap.synth (or pass a new spec) and call zap.setSynth() - playing copies stop, the next play() uses the new sound.',
            'Lower level: MALEngine.synth.render(spec, i) -> { samples, rate }, .wav(spec, i) -> Uint8Array, .url(spec, i) -> blob: URL, .problems(spec) -> messages, .variants(spec).',
            'See also: newSound, SoundObject.setSynth, audio.'] },
        livePlayer: { kind: 'guide', sig: 'livePlayer', sum: 'Sounds that play as one live, never-stacking playback.', body: [
            'A normal sound can overlap itself: every play() starts another copy. A livePlayer sound cannot:',
            '  const hum = newSound("engine.wav", { livePlayer: true, loop: true });',
            '  hum.play();                       // starts',
            '  hum.play({ volume: 0.4 });        // already playing: NO second copy, NO restart - volume just changes live',
            '  hum.volume = 0.8;  hum.rate = 1.3;  hum.loop = false;   // all instant, playback never resets',
            '  hum.adjust({ volume: 0.2, rate: 0.9 });                  // several at once',
            'What counts as "playing": playing or paused. play() on a paused livePlayer resumes it where it stopped. Once it has ended (or stop() was called) the next play() starts it fresh.',
            'To jump back to the start deliberately:  hum.play({ restart: true })   or   hum.seek(0).  Fast-forward / rewind: hum.skip(10), hum.skip(-10), hum.currentTime = 30.',
            'Everything live: volume, rate, loop, muted, group and the master / group volumes (setMasterVolume, setGroupVolume) change a playing sound instantly - for ALL sounds, not just livePlayer ones.',
            'The one playback is available as  hum.voice  (a SoundVoice), so you can also fade it: hum.fadeTo(0, 2, true).',
            'Turn it on or off later with  hum.livePlayer = true / false  (voices already playing finish normally).',
            'Good for: music, engine/ambience loops, charge-up hums, UI sounds that should not machine-gun.',
            'See also: newSound, SoundObject, audio.'] },
        p5: { kind: 'guide', sig: 'p5', sum: 'Using the library with p5.js.', body: [
            'Global mode: nothing to set up - images draw on p5\'s canvas, and p5\'s own push/translate/scale still apply.',
            '  function preload() { ship = newImage("ship.png"); holdP5Preload(); }   // p5 waits for loading (p5 1.x)',
            '  p5 2.x has no preload:  async function setup() { await assetsReady(); createCanvas(...); }',
            'Instance mode: new p5((p) => { useP5(p); ... });',
            'p5.Graphics: img.draw(myGraphics).',
            'p5 images: img.toP5Image() gives a p5.Image; newImage(somep5Image) wraps one.',
            'WEBGL canvases work through p5\'s image(), but only over http - browsers do not allow file:// images as WebGL textures.',
            'Angles stay in degrees regardless of p5\'s angleMode().'] },
        standalone: { kind: 'guide', sig: 'standalone', sum: 'Using the library without p5.js.', body: [
            '  const app = runApp({ width: 640, height: 360, background: "#111",',
            '      setup(ctx, canvas) { ship = newImage("ship.png", { x: 100, y: 100 }); },',
            '      update(dt) { ship.angle += 90 * dt; },',
            '      draw(ctx, dt) { ship.draw(); } });',
            '  app.stop();   // ends the loop',
            'Or use your own canvas: setDrawTarget(canvas) / newCanvas(w, h), and call draw() from your own requestAnimationFrame loop.'] },
        file: { kind: 'guide', sig: 'file', sum: 'Running from disk (file://).', body: [
            'Open index.html straight from a folder and everything still loads: images use <img>, audio uses <audio>, never fetch().',
            'Browser limits that apply on file:// (not library bugs):',
            '  - getPixel() and toDataURL() return null (the canvas is "tainted"); a one-time console warning says so.',
            '  - p5 WEBGL cannot use image textures. Canvas 2D (the p5 default) is fine.',
            '  - audio files cannot be panned, so they play centred (sounds made in the page still pan): help("proximity").',
            'No loose files at all: embedAsset("coin", "data:image/png;base64,...") then newImage("coin").',
            'runningFromDisk() tells you which case you are in.'] },
        libraries: { kind: 'guide', sig: 'libraries', sum: 'The window.libraries registry.', body: [
            'On load the library creates window.libraries if it does not exist, then adds itself:',
            '  window.libraries.MALEngine_graphics = MALEngine;',
            'Other libraries can do the same, so tools can list what is loaded:  Object.keys(libraries)',
            'Each registered library may offer a .help(topic) function; this one does:  libraries.MALEngine_graphics.help("newImage")',
            'If window.libraries exists but is not an object, or the key is already taken by something else, the library leaves it alone and warns once.'] },

        // ============ creating ============
        newImage: { kind: 'function', group: 'Creating', sig: 'newImage(src, opts = {})', sum: 'Creates an ImageObject from an image file (or an <img>, canvas, ImageBitmap or p5.Image). Loading starts at once; draw() does nothing until it finishes.',
            params: [par('src', SRC_IMG, undefined, 'Path / URL / data-URI / name from embedAsset, or an already-loaded image-like object. Relative paths get the setAssetPath prefix.')].concat(IMAGE_OPTS.map((o) => Object.assign({}, o, { n: 'opts.' + o.n }))),
            ret: 'ImageObject', ex: 'const ship = newImage("ship.png", { x: 100, y: 100, anchorX: 0.5, anchorY: 0.5, scale: 2 });\nship.draw();',
            see: ['ImageObject', 'loadAssets', 'setAssetPath'] },
        newSprite: { kind: 'function', group: 'Creating', sig: 'newSprite(src, opts = {})', sum: 'Creates a SpriteObject: an image cut into equal frames with named animations. Accepts every newImage option plus the frame options below.',
            params: [par('src', SRC_IMG, undefined, 'The sprite sheet.')].concat(IMAGE_OPTS.map((o) => Object.assign({}, o, { n: 'opts.' + o.n })), SPRITE_OPTS.map((o) => Object.assign({}, o, { n: 'opts.' + o.n }))),
            ret: 'SpriteObject', ex: 'const coin = newSprite("coin.png", { frameWidth: 32, frameHeight: 32,\n  animations: { spin: { from: 0, to: 3, fps: 8 } }, play: "spin" });\ncoin.draw();',
            see: ['SpriteObject', 'sprites'] },
        newSound: { kind: 'function', group: 'Creating', sig: 'newSound(src, opts = {})', sum: 'Creates a SoundObject from an audio file (loading starts at once), or makes one from waves and noise with src "synth".',
            params: [par('src', 'string | string[]', undefined, 'Path / URL / data-URI / embedAsset name, or a list of fallbacks such as ["a.ogg", "a.mp3"] (the first playable format is used). "synth" = no file: the sound is made from opts.layers (see help("synth")).')].concat(SOUND_OPTS.map((o) => Object.assign({}, o, { n: 'opts.' + o.n }))),
            ret: 'SoundObject', ex: 'const boom = newSound("boom.wav", { volume: 0.8 });\nconst theme = newSound(["theme.ogg", "theme.mp3"], { loop: true, group: "music" });\nboom.play();',
            see: ['SoundObject', 'audio'] },

        // ============ loading / registries ============
        loadAssets: { kind: 'function', group: 'Loading', sig: 'loadAssets(manifest, opts = {})', sum: 'Creates and loads a whole set of named assets, and returns a Promise that resolves when all have finished (successfully or not).',
            params: [
                par('manifest', 'object', undefined, 'Up to three groups: { images: {...}, sprites: {...}, sounds: {...} } ("audio" is accepted as another name for "sounds"). In each group the key is the asset name and the value is a path, a list of fallback paths (sounds), or an options object containing src plus any newImage / newSprite / newSound option.'),
                par('opts.onProgress', 'function(done, total, name)', 'none', 'Called each time one asset finishes.')],
            ret: 'Promise<{ images, sprites, sounds }> - objects keyed by name. Failed assets are logged as a warning and have .failed = true.',
            ex: 'const a = await loadAssets({\n  images:  { ship: "ship.png", bg: { src: "bg.png", smoothing: false } },\n  sprites: { coin: { src: "coin.png", frameWidth: 32, frameHeight: 32 } },\n  sounds:  { boom: "boom.wav", theme: { src: ["t.ogg", "t.mp3"], loop: true, group: "music" } }\n}, { onProgress: (d, t, name) => console.log(d + "/" + t, name) });\nimageAssets.ship.draw();',
            see: ['loading', 'imageAssets', 'assetsReady'] },
        assetsReady: { kind: 'function', group: 'Loading', sig: 'assetsReady()', sum: 'Promise that resolves when every asset created so far has finished loading (or failed). Assets created later are not included.', params: [], ret: 'Promise<MALEngine>', ex: 'newImage("a.png"); newSound("b.wav");\nawait assetsReady();', see: ['loadAssets', 'assetProgress'] },
        assetProgress: { kind: 'function', group: 'Loading', sig: 'assetProgress()', sum: 'Loading progress of everything created so far.', params: [], ret: 'number 0..1 (1 when nothing is loading)', ex: 'rect(0, 0, width * assetProgress(), 10);', see: ['assetsReady'] },
        getAsset: { kind: 'function', group: 'Loading', sig: 'getAsset(name)', sum: 'Looks up a named asset in the image, sprite and sound registries (in that order).', params: [par('name', 'string', undefined, 'The name given in opts.name or in a loadAssets manifest.')], ret: 'ImageObject | SpriteObject | SoundObject | null', ex: 'getAsset("boom").play();', see: ['imageAssets', 'removeAsset'] },
        removeAsset: { kind: 'function', group: 'Loading', sig: 'removeAsset(name)', sum: 'Removes a named asset from the registries. Sounds are stopped and their audio elements released.', params: [par('name', 'string', undefined, 'The asset name.')], ret: 'MALEngine (chainable)', ex: 'removeAsset("theme");', see: ['getAsset'] },
        setAssetPath: { kind: 'function', group: 'Loading', sig: 'setAssetPath(path)', sum: 'Sets a prefix added to every relative asset path. A missing trailing "/" is added. Absolute URLs, data: and blob: URIs are never prefixed.', params: [par('path', 'string', undefined, 'e.g. "assets/" or "img/sprites/". Empty string clears it.')], ret: 'MALEngine (chainable)', ex: 'setAssetPath("assets/");\nnewImage("ship.png");   // loads assets/ship.png', see: ['embedAsset', 'file'] },
        embedAsset: { kind: 'function', group: 'Loading', sig: 'embedAsset(name, dataURI)  |  embedAsset({ name: dataURI, ... })', sum: 'Registers assets that live inside a script as data-URIs. Afterwards the name works as a path in newImage / newSound. Lets a page run from disk with no loose files.', params: [par('name', 'string | object', undefined, 'The name to use as the path - or an object of name -> dataURI pairs.'), par('dataURI', 'string', undefined, 'A data: URI, e.g. "data:image/png;base64,....". Not used when name is an object.')], ret: 'MALEngine (chainable)', ex: 'embedAsset("coin", "data:image/png;base64,iVBOR...");\nconst c = newImage("coin");', see: ['file'] },
        setAssetLogger: { kind: 'function', group: 'Loading', sig: 'setAssetLogger(fn)', sum: 'Replaces where the library\'s messages (load errors, warnings) go. Default is the browser console, prefixed with [MALEngine].', params: [par('fn', 'function(level, ...args)', undefined, 'level is "log", "warn" or "error".')], ret: 'MALEngine (chainable)', ex: 'setAssetLogger((level, ...args) => new Message(args.join(" ")));' },
        showMissingImages: { kind: 'function', group: 'Loading', sig: 'showMissingImages(on)', sum: 'Turns the magenta/black "missing image" marker on or off. The marker is what an ImageObject draws when its file failed to load.', params: [par('on', 'boolean', undefined, 'true = draw the marker (default), false = draw nothing.')], ret: 'undefined', ex: 'showMissingImages(false);' },
        runningFromDisk: { kind: 'function', group: 'Loading', sig: 'runningFromDisk()', sum: 'Tells you whether the page was opened straight from disk (file://).', params: [], ret: 'boolean', ex: 'if (runningFromDisk()) console.log("local file mode");', see: ['file'] },
        imageAssets: { kind: 'object', group: 'Loading', sig: 'imageAssets', sum: 'Live registry of named ImageObjects (name -> object). Filled automatically by opts.name and loadAssets.', ex: 'imageAssets.ship.draw();', see: ['spriteAssets', 'soundAssets', 'getAsset'] },
        spriteAssets: { kind: 'object', group: 'Loading', sig: 'spriteAssets', sum: 'Live registry of named SpriteObjects (name -> object).', ex: 'spriteAssets.coin.play("spin");', see: ['imageAssets'] },
        soundAssets: { kind: 'object', group: 'Loading', sig: 'soundAssets', sum: 'Live registry of named SoundObjects (name -> object).', ex: 'soundAssets.boom.play();', see: ['imageAssets'] },

        // ============ drawing target / standalone ============
        setDrawTarget: { kind: 'function', group: 'Drawing', sig: 'setDrawTarget(target)', sum: 'Chooses what draw() paints on when you do not pass a target. Not needed with p5 global mode.', params: [par('target', 'canvas | 2D context | p5 instance | p5.Graphics | null', undefined, 'null clears the choice (the library falls back to the p5 canvas, then the first <canvas> on the page).')], ret: 'MALEngine (chainable)', ex: 'setDrawTarget(document.getElementById("game"));', see: ['drawing', 'newCanvas'] },
        newCanvas: { kind: 'function', group: 'Drawing', sig: 'newCanvas(w = 640, h = 360, parent)', sum: 'Creates a <canvas>, adds it to the page and makes it the draw target. For use without p5.', params: [par('w', 'number', '640', 'Canvas width in pixels.'), par('h', 'number', '360', 'Canvas height in pixels.'), par('parent', 'Element | string', 'document.body', 'Element (or CSS selector) to append the canvas to.')], ret: 'HTMLCanvasElement', ex: 'const cv = newCanvas(800, 600, "#game");', see: ['runApp', 'setDrawTarget'] },
        runApp: { kind: 'function', group: 'Drawing', sig: 'runApp(cfg = {})', sum: 'A tiny game loop for using the library without p5. Makes (or uses) a canvas, waits for assets, then calls update() and draw() every frame.',
            params: [par('cfg.canvas', 'HTMLCanvasElement', 'a new canvas', 'Use an existing canvas instead of making one.'), par('cfg.width', 'number', '640', 'Width of the new canvas.'), par('cfg.height', 'number', '360', 'Height of the new canvas.'), par('cfg.parent', 'Element | string', 'document.body', 'Where to put the new canvas.'),
                par('cfg.background', 'string', 'none', 'CSS colour painted each frame. Without it the canvas is cleared to transparent.'), par('cfg.setup', 'function(ctx, canvas)', 'none', 'Runs once - create your assets here.'),
                par('cfg.update', 'function(dt)', 'none', 'Every frame; dt is seconds since the last frame (capped at 0.1).'), par('cfg.draw', 'function(ctx, dt)', 'none', 'Every frame, after update.'),
                par('cfg.waitForAssets', 'boolean', 'true', 'true = the loop starts after the assets made in setup() finish loading.')],
            ret: '{ canvas, ctx, stop() }', ex: 'let ship;\nconst app = runApp({ background: "#111",\n  setup() { ship = newImage("ship.png", { x: 100, y: 100 }); },\n  update(dt) { ship.angle += 90 * dt; },\n  draw() { ship.draw(); } });', see: ['standalone', 'newCanvas'] },

        // ============ p5 ============
        useP5: { kind: 'function', group: 'p5.js', sig: 'useP5(p)', sum: 'Tells the library which p5 instance to draw on. Only needed in p5 INSTANCE mode (global mode is found automatically).', params: [par('p', 'p5', undefined, 'The p5 instance.')], ret: 'MALEngine (chainable)', ex: 'new p5((p) => {\n  useP5(p);\n  p.setup = () => p.createCanvas(400, 300);\n});', see: ['p5'] },
        holdP5Preload: { kind: 'function', group: 'p5.js', sig: 'holdP5Preload()', sum: 'Call at the END of preload(): p5 will not run setup() until every asset created so far has loaded. p5 1.x only (p5 2.x has no preload - use an async setup with assetsReady()).', params: [], ret: 'function release() - or null if the p5 preload hook is not available (a warning explains)', ex: 'function preload() {\n  ship = newImage("ship.png");\n  boom = newSound("boom.wav");\n  holdP5Preload();\n}', see: ['p5', 'assetsReady'] },

        // ============ audio controls ============
        setMasterVolume: { kind: 'function', group: 'Audio', sig: 'setMasterVolume(v)', sum: 'Sets the volume of ALL sounds (multiplied with each group, sound and voice volume). Applies to sounds that are already playing.', params: [par('v', 'number 0..1', undefined, '0 = silent, 1 = full.')], ret: 'MALEngine (chainable)', ex: 'setMasterVolume(0.5);', see: ['setGroupVolume', 'muteAll'] },
        setGroupVolume: { kind: 'function', group: 'Audio', sig: 'setGroupVolume(group, v)', sum: 'Sets the volume of one sound group (the "group" option of newSound). "master" is accepted as the group name too. Applies to sounds that are already playing.', params: [par('group', 'string', undefined, 'e.g. "sfx", "music", or "master".'), par('v', 'number 0..1', undefined, '0 = silent, 1 = full.')], ret: 'MALEngine (chainable)', ex: 'setGroupVolume("music", 0.3);', see: ['getSoundVolume', 'setMasterVolume'] },
        getSoundVolume: { kind: 'function', group: 'Audio', sig: 'getSoundVolume(group)', sum: 'Reads a group volume.', params: [par('group', 'string', undefined, 'A group name or "master". Unknown groups report 1.')], ret: 'number 0..1', ex: 'getSoundVolume("music");', see: ['setGroupVolume'] },
        muteAll: { kind: 'function', group: 'Audio', sig: 'muteAll()', sum: 'Mutes every sound (playback continues silently). Reverse with unmuteAll().', params: [], ret: 'MALEngine (chainable)', ex: 'muteAll();', see: ['unmuteAll', 'toggleMuteAll'] },
        unmuteAll: { kind: 'function', group: 'Audio', sig: 'unmuteAll()', sum: 'Reverses muteAll().', params: [], ret: 'MALEngine (chainable)', ex: 'unmuteAll();', see: ['muteAll'] },
        toggleMuteAll: { kind: 'function', group: 'Audio', sig: 'toggleMuteAll()', sum: 'Switches between muteAll() and unmuteAll().', params: [], ret: 'MALEngine (chainable)', ex: 'if (key === "m") toggleMuteAll();', see: ['muteAll'] },
        stopAllSounds: { kind: 'function', group: 'Audio', sig: 'stopAllSounds()', sum: 'Stops every playing sound and rewinds them.', params: [], ret: 'MALEngine (chainable)', ex: 'stopAllSounds();', see: ['pauseAllSounds'] },
        pauseAllSounds: { kind: 'function', group: 'Audio', sig: 'pauseAllSounds()', sum: 'Pauses every playing sound where it is.', params: [], ret: 'MALEngine (chainable)', ex: 'pauseAllSounds();', see: ['resumeAllSounds'] },
        resumeAllSounds: { kind: 'function', group: 'Audio', sig: 'resumeAllSounds()', sum: 'Resumes sounds paused with pauseAllSounds() (or voice.pause()).', params: [], ret: 'MALEngine (chainable)', ex: 'resumeAllSounds();', see: ['pauseAllSounds'] },
        soundsUnlocked: { kind: 'function', group: 'Audio', sig: 'soundsUnlocked()', sum: 'True once the player has clicked, pressed a key or touched the page - browsers refuse to play sound before that.', params: [], ret: 'boolean', ex: 'if (!soundsUnlocked()) text("click to enable sound", 20, 20);', see: ['audio'] },
        setSoundListener: { kind: 'function', group: 'Audio', sig: 'setSoundListener(x, y)', sum: 'Sets where placed sounds are heard from (the player, the camera...). Placed voices update at once.', params: [par('x', 'number', undefined, 'World position, horizontal.'), par('y', 'number', undefined, 'World position, vertical.')], ret: 'MALEngine (chainable)', ex: 'setSoundListener(player.x, player.y);', see: ['proximity', 'soundProximity'] },
        getSoundListener: { kind: 'function', group: 'Audio', sig: 'getSoundListener()', sum: 'Where the listener is.', params: [], ret: '{ x, y }', ex: 'const ears = getSoundListener();', see: ['setSoundListener'] },
        soundProximity: { kind: 'function', group: 'Audio', sig: 'soundProximity(x, y, hearing = {})', sum: 'How a sound at (x, y) is heard from the listener: its distance, volume and direction. Placed voices use it; call it yourself to drive your own volume.',
            params: [par('x', 'number', undefined, 'Where the sound is, horizontal.'), par('y', 'number', undefined, 'Where the sound is, vertical (down the screen = behind the listener).'),
                par('hearing.range', 'number', 'MALEngine.spatial.range (800)', 'Distance from which it cannot be heard; 0 = heard everywhere at full volume.'), par('hearing.near', 'number', '0', 'Full volume up to this distance, then a straight fade to range.'),
                par('hearing.curve', 'function(distance, range) -> 0..1', 'none', 'Your own fade inside the range (beyond it the volume is still 0).'), par('hearing.width', 'number', 'range / 4', 'How far away a sound must be for its full direction; nearer sounds lean and muffle less.'),
                par('hearing.maxPan', 'number 0..1', '0.8', 'How far to one side a sound can go.'), par('hearing.maxRear', 'number 0..1', '0.6', 'How muffled a sound straight behind (below) the listener gets: 1 = its treble 24 dB quieter, 0 = never (left / right only).'),
                par('hearing.listener', '{ x, y }', 'the listener', 'Measure from here instead.')],
            ret: '{ distance, volume 0..1, pan -1..1, rear 0..1 }', ex: 'const h = soundProximity(wolf.x, wolf.y, { range: 500 });\nvoice.adjust({ volume: h.volume, pan: h.pan, rear: h.rear });', see: ['proximity', 'setSoundListener'] },
        canPanSound: { kind: 'function', group: 'Audio', sig: 'canPanSound(sound)', sum: 'Whether a sound really pans on this page (if not, it plays centred). False for audio files on a page opened from disk (file://).', params: [par('sound', 'SoundObject | SoundVoice | string', undefined, 'A sound, one playback of it, or a path.')], ret: 'boolean', ex: 'if (!canPanSound(growl)) console.log("growl plays centred here");', see: ['proximity'] },

        // ============ help ============
        help: { kind: 'function', group: 'Help', sig: 'help(topic?)', sum: 'Prints documentation to the console. With no argument it prints the overview.', params: [par('topic', 'string | function | class | object', 'none', 'A name ("newImage"), a class member ("ImageObject.draw" or just "draw"), a guide ("audio"), a search word ("volume"), or the thing itself: help(newImage), help(myImage).')], ret: 'undefined (use helpText() to get the text instead)', ex: 'help();\nhelp("newSprite");\nhelp("SpriteObject.play");\nhelp(myImage);   // docs for the class of this object', see: ['helpText', 'libraries'] },
        helpText: { kind: 'function', group: 'Help', sig: 'MALEngine.helpText(topic?)', sum: 'Same as help() but returns the text as a string instead of printing it. Only on the MALEngine object (not a global).', params: [par('topic', 'string | function | class | object', 'none', 'Same as help().')], ret: 'string' },

        // ============ the namespace object ============
        MALEngine: { kind: 'object', group: 'Help', sig: 'MALEngine', sum: 'The library object (also at libraries.MALEngine_graphics). Every global lives here too, under a shorter name, and it holds a few settings.',
            props: [prp('VERSION', 'string', 'Library version.'), prp('libraryName', 'string', 'The key used in window.libraries: "MALEngine_graphics".'), prp('isFileProtocol', 'boolean', 'Same as runningFromDisk().'),
                prp('basePath', 'string', 'The asset path prefix (set it with setAssetPath()).'), prp('embedded', 'object', 'name -> data-URI table filled by embedAsset().'), prp('showMissing', 'boolean', 'Missing-image marker on/off (showMissingImages()).'),
                prp('muted', 'boolean', 'Global mute flag (muteAll()).'), prp('images / sprites / sounds', 'object', 'The registries (imageAssets / spriteAssets / soundAssets).'),
                prp('listener', '{ x, y }', 'Where placed sounds are heard from (setSoundListener()).'), prp('spatial', 'object', 'Hearing defaults for placed sounds: { range: 800, near: 0, curve: null, width: null (= range / 4), maxPan: 0.8, maxRear: 0.6 }. Edit it to change them.'),
                prp('fileAudioAccess', 'boolean', 'false. Set true only where a page opened from disk may route its audio files (an app with file access), so they pan too. See help("proximity").'),
                prp('names', 'string[]', 'Names of every global the library offers.'), prp('globals', 'object', 'name -> value of every global, even ones that could not be put on window because the name was taken.'),
                prp('Image / Sprite / Audio / Voice / Error', 'class', 'ImageObject / SpriteObject / SoundObject / SoundVoice / graphicsError.'),
                prp('synth', 'object', 'Synthesized sound helpers: render(spec, i) -> { samples, rate }, wav(spec, i) -> Uint8Array, url(spec, i) -> blob: URL, free(urls), problems(spec) -> messages, variants(spec), WAVES, FILTERS. See help("synth").'), prp('help(topic) / helpText(topic)', 'function', 'The help system.')],
            body: ['Short names on the object, for anyone who prefers a namespace:',
                '  image=newImage  sprite=newSprite  sound=newSound  load=loadAssets  ready=assetsReady  progress=assetProgress()  get=getAsset  remove=removeAsset',
                '  setBasePath=setAssetPath  embed=embedAsset  setLogger=setAssetLogger  setContext=setDrawTarget  createCanvas=newCanvas  run=runApp',
                '  attachP5=useP5  holdP5=holdP5Preload  setVolume(group,v)=setGroupVolume (accepts "master")  getVolume=getSoundVolume',
                '  mute  unmute  toggleMute  stopAllSounds  pauseAllSounds  resumeAllSounds = the *All versions   audioUnlocked=soundsUnlocked()',
                '  setListener=setSoundListener  getListener=getSoundListener  proximity=soundProximity  canPan=canPanSound'],
            see: ['libraries'] },

        // ============ classes ============
        ImageObject: { kind: 'class', group: 'Classes', sig: 'ImageObject', sum: 'A drawable image with its own position, rotation, scale, anchor and opacity. Made by newImage().',
            params: IMAGE_OPTS, ctor: 'new ImageObject(src, opts) - normally made with newImage(src, opts)',
            props: [prp('name', 'string | null', 'Registry name.'), prp('x', 'number', 'Draw position, horizontal.'), prp('y', 'number', 'Draw position, vertical.'), prp('angle', 'number', 'Rotation in degrees.'),
                prp('scaleX', 'number', 'Horizontal scale (negative mirrors).'), prp('scaleY', 'number', 'Vertical scale (negative mirrors).'), prp('anchorX', 'number 0..1', 'Horizontal anchor (0 left, 0.5 centre, 1 right).'), prp('anchorY', 'number 0..1', 'Vertical anchor.'),
                prp('alpha', 'number 0..1', 'Opacity.'), prp('flipX', 'boolean', 'Mirror horizontally.'), prp('flipY', 'boolean', 'Mirror vertically.'), prp('smoothing', 'boolean', 'false = crisp pixel scaling.'), prp('visible', 'boolean', 'false = draw() does nothing.'),
                prp('tint', 'string | null', 'CSS colour laid over the image (null = none). Safe to change every frame.'), prp('tintStrength', 'number 0..1', 'How strongly the tint applies.'), prp('tintMode', '"multiply" | "overlay"', 'How the tint colour is combined with the image.'),
                prp('src', 'string | null', 'The path the image was created from (null for canvas / bitmap sources).'), prp('element', 'HTMLImageElement | canvas | ImageBitmap', 'The underlying drawable.'),
                prp('loaded', 'boolean', 'true once the image is ready to draw.'), prp('failed', 'boolean', 'true if loading failed.'), prp('error', 'graphicsError | null', 'The load error, if any.'),
                prp('ready', 'Promise', 'Resolves (never rejects) when loading has finished - check .failed afterwards.'),
                prp('width', 'number', 'Display width before scale (settable; default is the natural width, or one frame for sprites).'), prp('height', 'number', 'Display height before scale (settable).'),
                prp('naturalWidth', 'number', 'Width of the source image in pixels (read-only).'), prp('naturalHeight', 'number', 'Height of the source image in pixels (read-only).'),
                prp('drawnWidth', 'number', 'width x |scaleX| - the size on screen ignoring rotation (read-only).'), prp('drawnHeight', 'number', 'height x |scaleY| (read-only).')],
            methods: {
                draw: mth('draw(target?)', 'Draws the image using its own x, y, angle, scale, anchor, alpha and flips. Does nothing while loading or if visible is false; a failed image draws the missing marker.', [par('target', 'canvas | 2D context | p5 | p5.Graphics', 'the current draw target', 'Where to draw. See help("drawing").')], 'this', 'ship.draw();'),
                drawAt: mth('drawAt(x, y, w?, h?, target?)', 'Draws once at a different position (and size) without changing the object. Keeps angle, scale, anchor, alpha and flips.', [par('x', 'number', undefined, 'Position, horizontal.'), par('y', 'number', undefined, 'Position, vertical.'), par('w', 'number', 'this.width', 'Width before scale.'), par('h', 'number', 'this.height', 'Height before scale.'), par('target', 'canvas | 2D context | p5 | p5.Graphics', 'the current draw target', 'Where to draw.')], 'this', 'for (let i = 0; i < 5; i++) tile.drawAt(i * 32, 0);'),
                drawWith: mth('drawWith(over, target?)', 'Draws once with some properties overridden, without changing the object - so one image can be drawn by many owners with different positions, angles or tints. Used by the game engine to draw textures.', [par('over', 'object', '{}', 'Any of x, y, width, height, angle, scaleX, scaleY, anchorX, anchorY, alpha, flipX, flipY, tint, tintStrength, tintMode, smoothing, visible. Anything left out uses the object\'s own value.'), par('target', 'canvas | 2D context | p5 | p5.Graphics', 'the current draw target', 'Where to draw.')], 'this', 'tile.drawWith({ x: 100, y: 50, angle: 30, tint: "red", tintStrength: 0.5 });'),
                drawRegion: mth('drawRegion(sx, sy, sw, sh, dx, dy, dw?, dh?, target?)', 'Draws one rectangle of the source image. Ignores angle, scale, anchor and flips; keeps alpha and smoothing. Good for tilesets.', [par('sx', 'number', undefined, 'Source rectangle x (pixels in the image).'), par('sy', 'number', undefined, 'Source rectangle y.'), par('sw', 'number', undefined, 'Source rectangle width.'), par('sh', 'number', undefined, 'Source rectangle height.'), par('dx', 'number', undefined, 'Destination x.'), par('dy', 'number', undefined, 'Destination y.'), par('dw', 'number', 'sw', 'Destination width.'), par('dh', 'number', 'sh', 'Destination height.'), par('target', 'canvas | 2D context | p5 | p5.Graphics', 'the current draw target', 'Where to draw.')], 'this', 'tiles.drawRegion(32, 0, 16, 16, 100, 100, 32, 32);'),
                setPosition: mth('setPosition(x, y)', 'Sets x and y.', [par('x', 'number', undefined, 'New x.'), par('y', 'number', undefined, 'New y.')], 'this (chainable)', 'ship.setPosition(mouseX, mouseY).draw();'),
                setAnchor: mth('setAnchor(ax, ay = ax)', 'Sets the anchor point (0..1 on each axis).', [par('ax', 'number 0..1', undefined, 'Horizontal anchor.'), par('ay', 'number 0..1', 'ax', 'Vertical anchor.')], 'this (chainable)', 'ship.setAnchor(0.5);   // centre'),
                setScale: mth('setScale(sx, sy = sx)', 'Sets scaleX and scaleY.', [par('sx', 'number', undefined, 'Horizontal scale.'), par('sy', 'number', 'sx', 'Vertical scale.')], 'this (chainable)', 'ship.setScale(2);'),
                setSize: mth('setSize(w, h)', 'Sets the display width and height (before scale).', [par('w', 'number', undefined, 'Width.'), par('h', 'number', undefined, 'Height.')], 'this (chainable)', 'bg.setSize(width, height);'),
                setAngle: mth('setAngle(deg)', 'Sets the rotation in degrees.', [par('deg', 'number', undefined, 'Angle in degrees.')], 'this (chainable)', 'ship.setAngle(45);'),
                center: mth('center()', 'Shortcut for setAnchor(0.5, 0.5).', [], 'this (chainable)', 'ship.center();'),
                corners: mth('corners()', 'The four corners in world coordinates after anchor, scale, flip and rotation. Order: top-left, top-right, bottom-right, bottom-left of the unrotated image.', [], 'Array of 4 { x, y }', 'for (const c of ship.corners()) circle(c.x, c.y, 4);'),
                bounds: mth('bounds()', 'Axis-aligned bounding box of the drawn (rotated) image.', [], '{ x, y, w, h }', 'const b = ship.bounds();'),
                contains: mth('contains(px, py)', 'Is the world point inside the drawn image? Respects angle, scale, flips and anchor (uses the rectangle, not transparent pixels).', [par('px', 'number', undefined, 'Point x.'), par('py', 'number', undefined, 'Point y.')], 'boolean', 'if (button.contains(mouseX, mouseY)) { ... }'),
                clone: mth('clone(overrides = {})', 'Makes an independent object that shares the same pixels. Any option can be overridden. The registry name is not copied unless you pass name.', [par('overrides', 'object', '{}', 'Any ImageObject option, e.g. { x: 200, alpha: 0.5 }.')], 'ImageObject (SpriteObject for sprites)', 'const ghost = ship.clone({ alpha: 0.4 });'),
                crop: mth('crop(x, y, w, h, opts = {})', 'Makes a new ImageObject from a rectangle of the source image (pixel coordinates in the whole image). Wait for loading first.', [par('x', 'number', undefined, 'Source x.'), par('y', 'number', undefined, 'Source y.'), par('w', 'number', undefined, 'Width.'), par('h', 'number', undefined, 'Height.'), par('opts', 'object', '{}', 'ImageObject options for the new object.')], 'ImageObject | null (null if not loaded yet - a warning is logged)', 'await sheet.ready;\nconst icon = sheet.crop(0, 0, 16, 16, { x: 10, y: 10 });'),
                tinted: mth('tinted(color, strength = 1, opts = {})', 'Makes a NEW ImageObject with a colour painted permanently over the non-transparent pixels (for a live colour change use the tint property instead). For sprites, the current frame only. Wait for loading first.', [par('color', 'string', undefined, 'Any CSS colour: "#f00", "rgb(255,0,0)", "red".'), par('strength', 'number 0..1', '1', 'How strongly the colour covers the original.'), par('opts', 'object', '{}', 'ImageObject options for the new object.')], 'ImageObject | null', 'const hurt = ship.tinted("red", 0.6);'),
                toCanvas: mth('toCanvas()', 'Copies the image (the current frame for sprites) onto a new canvas.', [], 'canvas | null', 'document.body.appendChild(ship.toCanvas());'),
                getPixel: mth('getPixel(x, y)', 'Reads one pixel of the image (the current frame for sprites).', [par('x', 'number', undefined, 'Pixel x.'), par('y', 'number', undefined, 'Pixel y.')], '[r, g, b, a] (0-255) | null. Returns null on file:// (the browser blocks reading) - see help("file").', 'const [r, g, b, a] = ship.getPixel(10, 10) || [];'),
                toDataURL: mth('toDataURL(type?)', 'Exports the image as a data-URI string.', [par('type', 'string', '"image/png"', 'Image mime type.')], 'string | null (null on file://)', 'const url = ship.toDataURL();'),
                toP5Image: mth('toP5Image(p?)', 'Converts to a p5.Image (cached). Needs p5.', [par('p', 'p5', 'global p5 / useP5 instance', 'p5 instance, for instance mode.')], 'p5.Image | null', 'image(ship.toP5Image(), 0, 0);')
            }, see: ['newImage', 'SpriteObject', 'drawing'] },

        SpriteObject: { kind: 'class', group: 'Classes', sig: 'SpriteObject', inherits: 'ImageObject', sum: 'An ImageObject cut into equal frames with named animations. Made by newSprite(). Every ImageObject property and method also works here (draw, contains, clone ...).',
            params: IMAGE_OPTS.concat(SPRITE_OPTS), ctor: 'new SpriteObject(src, opts) - normally made with newSprite(src, opts)',
            props: [prp('frameWidth', 'number | null', 'Width of one frame.'), prp('frameHeight', 'number | null', 'Height of one frame.'), prp('spacing', 'number', 'Gap between frames in the sheet.'), prp('frameLimit', 'number | null', 'Cap on the number of frames.'),
                prp('fps', 'number', 'Default animation speed.'), prp('speed', 'number', 'Playback multiplier: 1 = normal, 2 = double, 0.5 = half.'), prp('frame', 'number', 'Frame currently shown (settable).'),
                prp('autoUpdate', 'boolean', 'true = advances by real time on every draw().'), prp('animations', 'object', 'The defined animations (name -> { frames, fps, loop, next }).'), prp('current', 'string | null', 'Name of the current animation.'), prp('playing', 'boolean', 'Is an animation running.'),
                prp('onAnimationEnd', 'function | null', 'Called as (name, sprite) when a non-looping animation ends.'), prp('columns', 'number', 'Frames per row in the sheet (read-only).'), prp('rows', 'number', 'Rows in the sheet (read-only).'), prp('frameCount', 'number', 'Total frames (read-only).')],
            methods: {
                addAnimation: mth('addAnimation(name, def)', 'Defines an animation.', [par('name', 'string', undefined, 'Animation name.'), par('def', 'array | object', undefined, 'A frame list [0, 1, 2], or { frames: [..] } or { from, to } (from > to plays backwards), plus optional fps (default: sprite fps), loop (default true) and next (name of an animation to start when a non-looping one ends).')], 'this (chainable)', 'coin.addAnimation("pop", { frames: [4, 5, 6], fps: 12, loop: false, next: "spin" });'),
                play: mth('play(name, opts = {})', 'Starts an animation from its first frame. Calling play() with the animation that is already running does nothing, so it is safe to call every frame.', [par('name', 'string', undefined, 'Animation name (unknown names log a warning).'), par('opts.restart', 'boolean', 'false', 'true = restart even if it is already playing.')], 'this (chainable)', 'player.play(onGround ? "run" : "jump");'),
                pause: mth('pause()', 'Freezes the animation on the current frame.', [], 'this (chainable)', 'coin.pause();'),
                resume: mth('resume()', 'Continues a paused animation.', [], 'this (chainable)', 'coin.resume();'),
                stop: mth('stop()', 'Stops and forgets the current animation (the frame stays).', [], 'this (chainable)', 'coin.stop();'),
                setFrame: mth('setFrame(i)', 'Shows a specific frame and stops animating.', [par('i', 'number', undefined, 'Frame index (0 = first).')], 'this (chainable)', 'icon.setFrame(3);'),
                update: mth('update(dt)', 'Advances the animation by dt seconds. Only needed when autoUpdate is false.', [par('dt', 'number', undefined, 'Seconds since the last update.')], 'this (chainable)', 'coin.update(deltaTime / 1000);')
            }, see: ['newSprite', 'ImageObject', 'sprites'] },

        SoundObject: { kind: 'class', group: 'Classes', sig: 'SoundObject', sum: 'A sound with a pool of copies so it can overlap itself. Made by newSound().',
            params: SOUND_OPTS, ctor: 'new SoundObject(src, opts) - normally made with newSound(src, opts)',
            props: [prp('name', 'string | null', 'Registry name.'), prp('group', 'string', 'Volume group (assign any time - playing voices update instantly).'), prp('volume', 'number 0..1', 'Base volume. Assign any time: playing voices update instantly and keep playing.'), prp('loop', 'boolean', 'Looping. Assign any time: a playing voice follows it live (unless that voice was given its own loop).'), prp('rate', 'number', 'Playback speed. Assign any time: playing voices update instantly, no restart.'),
                prp('pan', 'number -1..1', 'Stereo direction (-1 left, 0 centre, 1 right). Assign any time: playing voices follow it live (unless given their own pan, or placed in the world). See help("proximity").'),
                prp('rear', 'number 0..1', 'How far behind the listener it comes from (0 in front or beside it, 1 straight behind: muffled). Assign any time: playing voices follow it live (unless given their own rear, or placed in the world). See help("proximity").'),
                prp('muted', 'boolean', 'This sound is muted (assign, or mute() / unmute()).'), prp('livePlayer', 'boolean', 'true = one never-stacking playback (see help("livePlayer")). Assign any time.'), prp('voice', 'SoundVoice | null', 'The current playback (playing or paused), or null. With livePlayer this is THE playback (read-only).'), prp('poolSize', 'number', 'Max overlapping copies.'), prp('onBusy', '"steal" | "ignore"', 'What to do when the pool is full.'), prp('sources', 'string[]', 'The paths given.'), prp('url', 'string', 'The path actually used (first playable format).'),
                prp('loaded', 'boolean', 'true once the browser has loaded enough to play.'), prp('failed', 'boolean', 'true if loading failed.'), prp('unverified', 'boolean', 'true if the browser never confirmed loading (some phones wait for a tap) - it will still try to play.'),
                prp('error', 'graphicsError | null', 'The load error, if any.'), prp('ready', 'Promise', 'Resolves (never rejects) when loading has finished.'), prp('element', 'HTMLAudioElement', 'The first underlying <audio> element.'),
                prp('duration', 'number', 'Length in seconds (read-only).'), prp('currentTime', 'number', 'Position of the current playback in seconds. ASSIGN it to fast-forward / rewind: sound.currentTime = 30. With nothing playing it sets where the next play() starts.'), prp('progress', 'number 0..1', 'Position as a fraction of the length (assignable): sound.progress = 0.5 jumps to the middle.'), prp('isPlaying', 'boolean', 'Is any copy playing (read-only).'), prp('voices', 'SoundVoice[]', 'Currently playing or paused voices (read-only).'),
                prp('synth', 'object | null', 'A synth sound\'s spec (null for a file). Change it, then call setSynth() to hear the change. See help("synth").'), prp('variants', 'number', 'How many versions it has (a synth\'s `variants`; 1 for a file). Each play() picks one at random (read-only).')],
            methods: {
                play: mth('play(opts = {})', 'Starts one playback and returns it. If sound is blocked by the browser, looping sounds and queue:true wait for the first click / key / touch. On a livePlayer sound that is already playing (or paused) nothing new starts: the existing playback keeps going, opts.volume / rate / loop / onend are applied to it live, a paused one resumes, and the same SoundVoice is returned (opts.restart:true rewinds it).', PLAY_OPTS, 'SoundVoice | null (null if the sound failed to load, or onBusy is "ignore" and the pool is full)', 'const v = boom.play({ volume: 0.6, rate: 1.2 });'),
                stop: mth('stop()', 'Stops every playing copy and rewinds.', [], 'this (chainable)', 'theme.stop();'),
                pause: mth('pause()', 'Pauses every playing copy.', [], 'this (chainable)', 'theme.pause();'),
                resume: mth('resume()', 'Resumes paused copies.', [], 'this (chainable)', 'theme.resume();'),
                seek: mth('seek(t)', 'Jumps to a position. Every playing copy moves there and carries on playing - nothing restarts. With nothing playing, remembers t as the start position of the next play(). Out-of-range times are clamped (a looping sound wraps around instead).', [par('t', 'number', undefined, 'Position in seconds from the start.')], 'this (chainable)', 'song.seek(45);          // jump to 0:45\nsong.currentTime = 45;  // same thing'),
                skip: mth('skip(seconds)', 'Fast-forwards (positive) or rewinds (negative) by an amount from the current position. Playback carries on.', [par('seconds', 'number', undefined, 'How far to move. Negative = rewind.')], 'this (chainable)', 'if (keyIsDown(RIGHT_ARROW)) song.skip(5);   // +5s\nif (keyIsDown(LEFT_ARROW))  song.skip(-5);  // -5s'),
                setVolume: mth('setVolume(v)', 'Sets the base volume; playing voices update immediately (same as assigning sound.volume).', [par('v', 'number 0..1', undefined, 'New volume.')], 'this (chainable)', 'theme.setVolume(0.3);'),
                setRate: mth('setRate(r)', 'Sets the playback speed; playing voices update immediately without restarting (same as assigning sound.rate).', [par('r', 'number', undefined, '1 = normal, 2 = double speed.')], 'this (chainable)', 'engine.setRate(1 + speed / 100);'),
                setPan: mth('setPan(p)', 'Sets the stereo direction; playing voices follow it live (same as assigning sound.pan).', [par('p', 'number -1..1', undefined, '-1 = left, 0 = centre, 1 = right.')], 'this (chainable)', 'engine.setPan(-0.4);'),
                setRear: mth('setRear(r)', 'Sets how far behind the listener it sounds; playing voices follow it live (same as assigning sound.rear).', [par('r', 'number 0..1', undefined, '0 = in front or beside it, 1 = straight behind (muffled).')], 'this (chainable)', 'engine.setRear(0.5);'),
                setLoop: mth('setLoop(b)', 'Turns looping on or off live. A playing voice carries on and repeats (or stops repeating) at its next end.', [par('b', 'boolean', undefined, 'true = repeat.')], 'this (chainable)', 'theme.setLoop(false);'),
                adjust: mth('adjust(settings)', 'Changes several settings at once, live, without restarting anything.', [par('settings.volume', 'number 0..1', 'unchanged', 'Base volume.'), par('settings.rate', 'number', 'unchanged', 'Playback speed.'), par('settings.pan', 'number -1..1', 'unchanged', 'Stereo direction.'), par('settings.rear', 'number 0..1', 'unchanged', 'How far behind the listener (muffled).'), par('settings.loop', 'boolean', 'unchanged', 'Looping.'), par('settings.muted', 'boolean', 'unchanged', 'Mute this sound.'), par('settings.group', 'string', 'unchanged', 'Volume group.'), par('settings.livePlayer', 'boolean', 'unchanged', 'Turn livePlayer mode on or off.')], 'this (chainable)', 'hum.adjust({ volume: 0.3, rate: 1.2 });'),
                mute: mth('mute()', 'Mutes this sound only.', [], 'this (chainable)', 'boom.mute();'),
                unmute: mth('unmute()', 'Reverses mute().', [], 'this (chainable)', 'boom.unmute();'),
                fadeTo: mth('fadeTo(v, seconds, stopAtEnd = false)', 'Gradually changes the base volume (all copies).', [par('v', 'number 0..1', undefined, 'Target volume.'), par('seconds', 'number', undefined, 'How long the fade takes.'), par('stopAtEnd', 'boolean', 'false', 'true = stop the sound when the fade finishes (fade-out).')], 'this (chainable)', 'theme.fadeTo(0, 2, true);   // fade out over 2s, then stop'),
                clone: mth('clone(overrides = {})', 'Makes a new SoundObject from the same file (or synth) with the same settings.', [par('overrides', 'object', '{}', 'Any newSound option.')], 'SoundObject', 'const quiet = boom.clone({ volume: 0.2 });'),
                setSynth: mth('setSynth(spec?)', 'Synth sounds only: renders the sound again, from a new spec or (with none) from sound.synth after you changed it. Playing copies stop; the next play() uses the new sound. A spec with problems is refused with a warning and the old sound stays.', [par('spec', 'object', 'sound.synth', 'A new synth spec: { layers, vary, variants, length, seed }.')], 'this (chainable)', 'zap.synth.layers[0].freq = [1200, 300];\nzap.setSynth().play();'),
                dispose: mth('dispose()', 'Stops the sound and releases its audio elements. The object cannot be played afterwards.', [], 'undefined', 'theme.dispose();')
            }, see: ['newSound', 'SoundVoice', 'audio'] },

        SoundVoice: { kind: 'class', group: 'Classes', sig: 'SoundVoice', sum: 'One playback of a SoundObject, returned by sound.play(). Lets you stop, pause, seek or fade just that playback.',
            ctor: 'Made by SoundObject.play() - not created directly.',
            props: [prp('owner', 'SoundObject', 'The sound this playback belongs to.'), prp('element', 'HTMLAudioElement', 'The <audio> element playing it.'), prp('volume', 'number 0..1', 'Volume of this playback. Assign any time - updates instantly, playback continues.'), prp('loop', 'boolean', 'Repeats forever. Follows the sound\'s loop until you set it on the voice; assign any time.'), prp('rate', 'number', 'Playback speed. Follows the sound\'s rate until you set it on the voice; assign any time.'),
                prp('pan', 'number -1..1', 'Stereo direction of this playback. Follows the sound\'s pan until you set it on the voice; assign any time. A placed voice gets it from its direction instead.'),
                prp('rear', 'number 0..1', 'How far behind the listener this playback comes from (0 in front or beside it, 1 straight behind: muffled). Follows the sound\'s rear until you set it on the voice; assign any time. A placed voice gets it from its direction instead.'),
                prp('placed', 'boolean', 'Placed in the world (play({ x, y }) or moveTo): its volume and direction follow from the listener (read-only).'), prp('x / y', 'number | null', 'Where a placed voice is (read-only: move it with moveTo).'),
                prp('onend', 'function | null', 'Called as (voice) at the natural end.'), prp('state', '"playing" | "paused" | "ended"', 'Current state.'), prp('isPlaying', 'boolean', 'state is "playing" (read-only).'), prp('currentTime', 'number', 'Position in seconds. Assign it to fast-forward / rewind: voice.currentTime = 12.5.'), prp('progress', 'number 0..1', 'Position as a fraction of the length (assignable).'), prp('duration', 'number', 'Length in seconds (read-only).')],
            methods: {
                pause: mth('pause()', 'Pauses this playback.', [], 'this', 'v.pause();'),
                resume: mth('resume()', 'Continues a paused playback.', [], 'this', 'v.resume();'),
                stop: mth('stop()', 'Stops and rewinds this playback and frees its pool slot. (onend does not fire for manual stops.)', [], 'this', 'v.stop();'),
                seek: mth('seek(t)', 'Jumps this playback to a position and carries on from there (nothing restarts). A looping voice wraps out-of-range times around; otherwise they are clamped to 0..duration (seeking to the very end of a non-looping voice ends it). Does nothing once the voice has ended.', [par('t', 'number', undefined, 'Seconds from the start.')], 'this', 'v.seek(1.5);'),
                skip: mth('skip(seconds)', 'Fast-forwards (positive) or rewinds (negative) from the current position.', [par('seconds', 'number', undefined, 'How far to move. Negative = rewind.')], 'this', 'v.skip(-10);   // back 10 seconds'),
                setVolume: mth('setVolume(v)', 'Sets this playback\'s volume live (no restart).', [par('v', 'number 0..1', undefined, 'New volume.')], 'this', 'v.setVolume(0.5);'),
                setRate: mth('setRate(r)', 'Sets this playback\'s speed live (no restart).', [par('r', 'number', undefined, '1 = normal.')], 'this', 'v.setRate(0.8);'),
                setLoop: mth('setLoop(b)', 'Turns looping of this playback on or off live.', [par('b', 'boolean', undefined, 'true = repeat.')], 'this', 'v.setLoop(true);'),
                setPan: mth('setPan(p)', 'Sets this playback\'s stereo direction live.', [par('p', 'number -1..1', undefined, '-1 = left, 0 = centre, 1 = right.')], 'this', 'v.setPan(0.5);'),
                setRear: mth('setRear(r)', 'Sets how far behind the listener this playback sounds, live.', [par('r', 'number 0..1', undefined, '0 = in front or beside it, 1 = straight behind (muffled).')], 'this', 'v.setRear(1);'),
                moveTo: mth('moveTo(x, y, hearing)', 'Places this playback in the world at (x, y), or moves it there: its volume and direction then follow from where the listener is (setSoundListener), live. Call it as the thing making the sound moves. moveTo(null) takes it out of the world again.', [par('x', 'number | null', undefined, 'World position, horizontal (null = not placed any more).'), par('y', 'number', undefined, 'World position, vertical.'), par('hearing', 'object', 'unchanged', 'range, near, curve, width, maxPan, maxRear - see soundProximity().')], 'this', 'v.moveTo(wolf.x, wolf.y);'),
                adjust: mth('adjust(settings)', 'Changes several settings of this playback at once, live. The playback keeps going from where it is.', [par('settings.volume', 'number 0..1', 'unchanged', 'Volume of this playback.'), par('settings.rate', 'number', 'unchanged', 'Playback speed.'), par('settings.loop', 'boolean', 'unchanged', 'Looping.'), par('settings.pan', 'number -1..1', 'unchanged', 'Stereo direction.'), par('settings.rear', 'number 0..1', 'unchanged', 'How far behind the listener (muffled).'), par('settings.x / settings.y', 'number', 'unchanged', 'Place / move it in the world (with any hearing settings).'), par('settings.onend', 'function(voice)', 'unchanged', 'Replace the natural-end callback (null removes it).')], 'this', 'v.adjust({ volume: 0.4, rate: 1.1 });'),
                fadeTo: mth('fadeTo(v, seconds, stopAtEnd = false)', 'Gradually changes this playback\'s volume.', [par('v', 'number 0..1', undefined, 'Target volume.'), par('seconds', 'number', undefined, 'Duration.'), par('stopAtEnd', 'boolean', 'false', 'true = stop when the fade finishes.')], 'this', 'v.fadeTo(0, 1, true);')
            }, see: ['SoundObject', 'audio'] },

        graphicsError: { kind: 'class', group: 'Classes', sig: 'graphicsError', inherits: 'Error', sum: 'Error type the library uses for load failures (name "MALEngine"). Found in image.error / sound.error. The library logs errors instead of throwing them.', ctor: 'new graphicsError(message)',
            props: [], methods: {}, see: ['loading'] }
    };

    // ---- help lookup ----
    const GROUP_ORDER = ['Classes', 'Creating', 'Loading', 'Drawing', 'p5.js', 'Audio', 'Help'];
    const GUIDES = ['getting-started', 'loading', 'drawing', 'sprites', 'audio', 'livePlayer', 'proximity', 'p5', 'standalone', 'file', 'libraries'];
    let helpIndex = null;

    function buildHelpIndex() {
        const idx = new Map();
        for (const name of Object.keys(DOCS)) {
            const e = DOCS[name];
            idx.set(name.toLowerCase(), { title: name, e });
            if (e.methods) for (const m of Object.keys(e.methods)) idx.set((name + '.' + m).toLowerCase(), { title: name + '.' + m, e: e.methods[m] });
            if (e.props) for (const pr of e.props) if (/^\w+$/.test(pr.n)) idx.set((name + '.' + pr.n).toLowerCase(), { title: name + '.' + pr.n, e: { kind: 'property', sig: name + '.' + pr.n, sum: pr.x, type: pr.t } });
        }
        return idx;
    }

    function wrap(text, indent, width) {
        const pad = ' '.repeat(indent), out = [];
        for (const para of String(text).split('\n')) {
            let line = '';
            for (const word of para.split(' ')) {
                if (line && (pad + line + ' ' + word).length > width) { out.push(pad + line); line = word; }
                else line = line ? line + ' ' + word : word;
            }
            out.push(pad + line);
        }
        return out.join('\n');
    }

    function fmtParams(list, heading) {
        const L = ['', heading + ':'];
        for (const q of list) {
            L.push('  ' + q.n + '   (' + q.t + (q.d === undefined ? ', required' : ', default: ' + q.d) + ')');
            L.push(wrap(q.x, 6, 96));
        }
        return L;
    }

    function formatEntry(title, e, idx) {
        const L = [];
        L.push(e.sig + (e.kind ? '    [' + e.kind + (e.inherits ? ', extends ' + e.inherits : '') + ']' : ''));
        if (e.type) L.push('type: ' + e.type);
        if (e.sum) L.push('', wrap(e.sum, 2, 96));
        if (e.ctor) L.push('', wrap(e.ctor, 2, 96));
        if (e.body) { L.push(''); for (const b of e.body) L.push('  ' + b); }
        if (e.kind === 'class') {
            if (e.params && e.params.length) L.push(...fmtParams(e.params, 'Options (constructor / factory)'));
            if (e.props && e.props.length) { L.push('', 'Properties:'); for (const q of e.props) L.push('  ' + q.n + '  (' + q.t + ')  - ' + q.x); }
            if (e.methods && Object.keys(e.methods).length) { L.push('', 'Methods (help("' + title + '.<name>") for details):'); for (const k of Object.keys(e.methods)) L.push('  ' + e.methods[k].sig + '  - ' + e.methods[k].sum.split('. ')[0].replace(/\.$/, '')); }
            if (e.inherits && DOCS[e.inherits]) L.push('', 'Also has everything from ' + e.inherits + ' - see help("' + e.inherits + '").');
        } else {
            if (e.props && e.props.length) { L.push('', 'Contents:'); for (const q of e.props) L.push('  ' + q.n + '  (' + q.t + ')  - ' + q.x); }
            if (e.params && e.params.length) L.push(...fmtParams(e.params, 'Parameters'));
            else if (e.kind === 'function' || e.kind === 'method') L.push('', 'Parameters: none');
        }
        if (e.ret) L.push('', 'Returns: ' + e.ret);
        if (e.ex) { L.push('', 'Example:'); for (const l of e.ex.split('\n')) L.push('  ' + l); }
        if (e.see && e.see.length) L.push('', 'See also: ' + e.see.join(', '));
        return L.join('\n');
    }

    function overview() {
        const L = ['MALEngine v' + VERSION + '  -  images, sprites and sound for canvas and p5.js  (window.libraries.MALEngine_graphics)',
            '',
            'Ask for details with  help("name")  -  e.g. help("newImage"), help("ImageObject.draw"), help("audio"), help("volume"), or help(yourObject).',
            'Everything below is a global; angles are in degrees.', ''];
        for (const g of GROUP_ORDER) {
            const items = Object.keys(DOCS).filter((n) => DOCS[n].group === g && n !== 'MALEngine');
            if (!items.length) continue;
            L.push(g + ':');
            for (const n of items) L.push('  ' + n.padEnd(18) + (DOCS[n].sum || '').split('. ')[0].replace(/\.$/, ''));
            L.push('');
        }
        L.push('Guides:  ' + GUIDES.map((g) => 'help("' + g + '")').join('  '));
        L.push('Also:    help("MALEngine") for the library object and its short names.');
        return L.join('\n');
    }

    // Works out which topic a help() argument means. Returns text.
    function helpText(topic) {
        if (!helpIndex) helpIndex = buildHelpIndex();
        if (topic === undefined || topic === null || topic === '') return overview();

        // an actual value: a global function / class / object, or an instance of a class
        if (typeof topic !== 'string') {
            if (topic === MAL) topic = 'MALEngine';
            else {
                const g = MAL.globals || {};
                const hit = Object.keys(g).find((k) => g[k] === topic);
                if (hit) topic = hit;
                else if (topic instanceof SoundVoice) topic = 'SoundVoice';
                else if (topic instanceof SpriteObject) topic = 'SpriteObject';
                else if (topic instanceof ImageObject) topic = 'ImageObject';
                else if (topic instanceof SoundObject) topic = 'SoundObject';
                else if (topic instanceof graphicsError) topic = 'graphicsError';
                else return 'No help for that value. Try help() for the overview.';
            }
        }

        let key = String(topic).trim().replace(/\(\)?$/, '').replace(/^(window\.)?(MALEngine\.|libraries\.MALEngine_graphics\.)(?=\w)/i, '').toLowerCase();
        if (helpIndex.has(key)) { const h = helpIndex.get(key); return formatEntry(h.title, h.e); }

        // inherited member: SpriteObject.draw -> ImageObject.draw
        const dot = key.indexOf('.');
        if (dot > 0) {
            const cls = Object.keys(DOCS).find((n) => n.toLowerCase() === key.slice(0, dot));
            if (cls && DOCS[cls].inherits) {
                const alt = DOCS[cls].inherits.toLowerCase() + key.slice(dot);
                if (helpIndex.has(alt)) { const h = helpIndex.get(alt); return formatEntry(h.title, h.e) + '\n\n(' + cls + ' inherits this from ' + DOCS[cls].inherits + ')'; }
            }
        }

        // a bare member name: draw, play, fadeTo ...
        const members = [];
        for (const [k, h] of helpIndex) if (k.includes('.') && k.split('.')[1] === key && h.e.kind === 'method') members.push(h);
        if (members.length === 1) return formatEntry(members[0].title, members[0].e);
        if (members.length > 1) return members.map((h) => formatEntry(h.title, h.e)).join('\n\n----------------------------------------\n\n');

        // search words
        const hits = [];
        for (const [k, h] of helpIndex) {
            if (h.e.kind === 'property') continue;
            const text = (k + ' ' + (h.e.sum || '') + ' ' + (h.e.body ? h.e.body.join(' ') : '')).toLowerCase();
            if (text.includes(key)) hits.push(h);
        }
        if (hits.length) {
            const L = ['No topic named "' + topic + '" - but these mention it:', ''];
            for (const h of hits.slice(0, 25)) L.push('  ' + h.title.padEnd(26) + (h.e.sum || '').split('. ')[0].replace(/\.$/, ''));
            if (hits.length > 25) L.push('  ... and ' + (hits.length - 25) + ' more');
            return L.join('\n');
        }
        return 'No help found for "' + topic + '". Try help() for the full list.';
    }

    /** Prints documentation to the console. help() = overview; help('newImage'); help('ImageObject.draw'); help('audio'); help(myImage). */
    function help(topic) { console.log(helpText(topic)); }

    MAL.help = help;
    MAL.helpText = helpText;
    MAL.libraryName = 'MALEngine_graphics';

    // ============================================
    // EXPORTS  (everything lands on window)
    // ============================================
    // Helper functions are bound to the library object, so they can be passed
    // around freely:  const make = newImage;  make('a.png');
    const bind = (fn) => fn.bind(MAL);

    const GLOBALS = {
        // ---- classes ----
        ImageObject, SpriteObject, SoundObject, SoundVoice, graphicsError,

        // ---- creating assets ----
        newImage:   bind(MAL.image),        // newImage(src, opts)  -> ImageObject
        newSprite:  bind(MAL.sprite),       // newSprite(src, opts) -> SpriteObject
        newSound:   bind(MAL.sound),        // newSound(src, opts)  -> SoundObject

        // ---- loading / registries ----
        loadAssets:    bind(MAL.load),      // loadAssets({images, sprites, sounds}, {onProgress}) -> Promise
        assetsReady:   bind(MAL.ready),     // assetsReady() -> Promise (all assets created so far)
        assetProgress: () => MAL.progress,  // assetProgress() -> 0..1
        getAsset:      bind(MAL.get),       // getAsset(name)
        removeAsset:   bind(MAL.remove),    // removeAsset(name)
        setAssetPath:  bind(MAL.setBasePath),   // setAssetPath('assets/')
        embedAsset:    bind(MAL.embed),     // embedAsset(name, dataURI) or embedAsset({name: dataURI})
        setAssetLogger: bind(MAL.setLogger),    // setAssetLogger((level, ...args) => {})
        showMissingImages: (on) => { MAL.showMissing = !!on; },
        runningFromDisk: () => IS_FILE,
        imageAssets:  MAL.images,           // live registries of named assets
        spriteAssets: MAL.sprites,
        soundAssets:  MAL.sounds,

        // ---- drawing target / standalone loop ----
        setDrawTarget: bind(MAL.setContext),    // setDrawTarget(canvas | ctx | p5 | p5.Graphics)
        newCanvas:     bind(MAL.createCanvas),  // newCanvas(w, h, parent) - standalone canvas
        runApp:        bind(MAL.run),           // runApp({width, height, setup, update, draw})

        // ---- p5 helpers ----
        useP5:          bind(MAL.attachP5),     // useP5(p) - p5 instance mode only
        holdP5Preload:  bind(MAL.holdP5),       // call at the end of preload() (p5 1.x)

        // ---- audio controls ----
        setMasterVolume: (v) => MAL.setVolume('master', v),
        setGroupVolume:  bind(MAL.setVolume),   // setGroupVolume('music', 0.4)
        getSoundVolume:  bind(MAL.getVolume),
        muteAll:         bind(MAL.mute),
        unmuteAll:       bind(MAL.unmute),
        toggleMuteAll:   bind(MAL.toggleMute),
        stopAllSounds:   bind(MAL.stopAllSounds),
        pauseAllSounds:  bind(MAL.pauseAllSounds),
        resumeAllSounds: bind(MAL.resumeAllSounds),
        soundsUnlocked:  () => MAL.audioUnlocked,

        // ---- direction and proximity ----
        setSoundListener: bind(MAL.setListener),    // setSoundListener(x, y): where placed sounds are heard from
        getSoundListener: bind(MAL.getListener),    // -> { x, y }
        soundProximity:   bind(MAL.proximity),      // soundProximity(x, y, hearing) -> { distance, volume, pan, rear }
        canPanSound:      bind(MAL.canPan),         // canPanSound(sound) -> does it really pan on this page?

        // ---- help ----
        help                                    // help('newImage'), help('ImageObject.draw'), help() = overview
    };

    // Also reachable through the namespace object (handy for the rare name clash).
    Object.assign(MAL, { names: Object.keys(GLOBALS) });

    root.MALEngine = MAL;
    if (HAS_DOM || typeof window !== 'undefined') {
        for (const name of Object.keys(GLOBALS)) {
            if (name in root && root[name] !== GLOBALS[name]) {
                warnOnce('clash-' + name, 'Global "' + name + '" already exists, so the library did not overwrite it. Use MALEngine.globals.' + name + ' instead.');
                continue;
            }
            root[name] = GLOBALS[name];
        }
    }
    MAL.globals = GLOBALS;

    // ---- window.libraries registry ----
    // Creates window.libraries if it does not exist, then adds this library under
    // the key MALEngine_graphics:  window.libraries = { MALEngine_graphics: MALEngine }
    try {
        if (root.libraries === undefined || root.libraries === null) root.libraries = {};
        if (typeof root.libraries === 'object' || typeof root.libraries === 'function') {
            const existing = root.libraries[MAL.libraryName];
            if (existing && existing !== MAL) warnOnce('libraries-key', 'libraries.' + MAL.libraryName + ' is already taken by something else, so it was left alone.');
            else root.libraries[MAL.libraryName] = MAL;
        } else {
            warnOnce('libraries-type', 'window.libraries exists but is not an object, so MALEngine was not added to it.');
        }
    } catch (e) {
        warnOnce('libraries-fail', 'Could not add MALEngine to window.libraries: ' + e.message);
    }
    if (typeof module !== 'undefined' && module.exports) module.exports = MAL;

})(typeof window !== 'undefined' ? window : globalThis);