// ============================================================
// Camera.js
// ------------------------------------------------------------
// The camera is a RECTANGLE in world space, sized by
// viewportWidth x viewportHeight (world units, before zoom).
//
//   camera.x, camera.y          = top-left corner of that rect
//   camera.alignment            = where the rect anchors on screen
//                                 ['left'|'center'|'right',
//                                  'top' |'center'|'bottom']
//   camera.zoom                 = scale factor applied to the rect
//
// Screen mapping (per axis):
//   With alignment 'left'  : camera.x appears at screen x = 0
//   With alignment 'center': camera.x appears at screen x = W/2
//   With alignment 'right' : camera.x appears at screen x = W
// (and analogous for y / 'top' / 'center' / 'bottom')
//
// So with alignment ['left','top'] (the default), camera (0,0)
// is the TOP-LEFT of the screen. With ['center','center'], the
// old behaviour, (0,0) is the middle of the screen.
//
// Rendering resets the p5 transform each frame before applying
// the camera. p5's translate()/scale() are RELATIVE and persist
// across frames unless resetMatrix() is called.
// ============================================================

// class Camera {
//     static init() {
//         if (Camera.started) return;
//         Camera.instances = [];
//         Camera.started = true;
//         Camera.main = null;
//     }

//     constructor(x = 0, y = 0, options = {}) {
//         Camera.init();

//         // ---- World-space top-left of the camera rectangle ----
//         this.x = x;
//         this.y = y;

//         // ---- Viewport size in world units ----
//         // The camera rectangle is this big (before zoom).
//         this.viewportWidth  = options.width  ?? (window.MALC ? window.MALC.width  : 1080);
//         this.viewportHeight = options.height ?? (window.MALC ? window.MALC.height : 720);

//         // Legacy aliases so old code that reads camera.width/height
//         // keeps working. They map to the viewport dimensions.
//         Object.defineProperty(this, 'width', {
//             get: () => this.viewportWidth,
//             set: (v) => { this.viewportWidth = v; },
//             configurable: true,
//         });
//         Object.defineProperty(this, 'height', {
//             get: () => this.viewportHeight,
//             set: (v) => { this.viewportHeight = v; },
//             configurable: true,
//         });

        

//         // ---- Screen anchor ----
//         // 'left'|'center'|'right' horizontally, 'top'|'center'|'bottom'
//         // vertically. Like textAlign(), this is where the camera rect's
//         // (x,y) corner lands on screen.
//         this.alignment = Array.isArray(options.alignment)
//             ? [...options.alignment]
//             : ['left', 'top'];

//         // ---- Zoom ----
//         this.zoom = options.zoom || 1;
//         this.targetZoom = this.zoom;
//         this.minZoom = options.minZoom || 0.1;
//         this.maxZoom = options.maxZoom || 10;
//         this.zoomSpeed = options.zoomSpeed || 5;

//         // ---- Follow system ----
//         this.linkedObject = null;
//         this.followMode = options.followMode || "hard";
//         this.followOffset = options.followOffset || { x: 0, y: 0 };
//         this.followSpeed = options.followSpeed || 5;
//         this.followDelay = options.followDelay || 0;
//         this.followHistory = [];
//         this.historyLength = options.historyLength || 10;
//         this.velocity = { x: 0, y: 0 };
//         this.customFollowFunction = null;

//         // ---- Shake ----
//         this.shakeIntensity = 0;
//         this.shakeDecay = options.shakeDecay || 0.9;
//         this.shakeOffset = { x: 0, y: 0 };
//         this.shakeTimer = 0;
//         this.shakeDuration = 0;

//         // ---- World-space bounds (clamped in applyBounds) ----
//         this.bounds = {
//             minX: options.minX ?? -Infinity,
//             maxX: options.maxX ??  Infinity,
//             minY: options.minY ?? -Infinity,
//             maxY: options.maxY ??  Infinity,
//         };

//         // ---- Debug ----
//         this.debug = options.debug || false;
//         this.debugColor = options.debugColor || [255, 0, 0, 100];

//         Camera.instances.push(this);
//         if (!Camera.main) Camera.main = this;
//     }

    

//     // ============================================================
//     // MAIN UPDATE
//     // ============================================================
//     update(deltaTime = 1 / 60) {
//         if (Math.abs(this.zoom - this.targetZoom) > 0.001) {
//             this.zoom += (this.targetZoom - this.zoom) * Math.min(this.zoomSpeed * deltaTime * 60, 1);
//         } else {
//             this.zoom = this.targetZoom;
//         }

//         if (this.linkedObject) this.updateFollow(deltaTime);
//         this.updateShake(deltaTime);
//         this.applyBounds();

//         return this;
//     }

//     // ============================================================
//     // RENDER TRANSFORM
//     // ============================================================
//     // Applies the p5 transform so world coordinates map to screen
//     // coordinates as described in the file header.
//     //
//     //   screenX = anchorX + (worldX - camera.x) * zoom + shakeX
//     //   screenY = anchorY + (worldY - camera.y) * zoom + shakeY
//     //
//     // The p5 transform sequence is:
//     //   1. resetMatrix()                - kill last frame's transforms
//     //   2. translate(anchorX, anchorY)  - move origin to the screen anchor
//     //   3. scale(zoom)                  - scale around that anchor
//     //   4. translate(-camera.x, -camera.y) - move world (camera.x,camera.y)
//     //                                       to the origin we just set
//     render() {
//         const canvasW = World.canvas ? World.canvas.width  : this.viewportWidth;
//         const canvasH = World.canvas ? World.canvas.height : this.viewportHeight;

//         const ax = this.anchorScreenX(canvasW);
//         const ay = this.anchorScreenY(canvasH);

//         const shakeX = this.shakeOffset.x || 0;
//         const shakeY = this.shakeOffset.y || 0;

//         resetMatrix();
//         translate(ax + shakeX, ay + shakeY);
//         scale(this.zoom);
//         translate(-this.x, -this.y);
//     }

//     // ============================================================
//     // SCREEN ANCHOR
//     // ============================================================
//     anchorScreenX(canvasW) {
//         switch (this.alignment[0]) {
//             case 'left':   return 0;
//             case 'right':  return canvasW;
//             case 'center':
//             default:       return canvasW / 2;
//         }
//     }

//     anchorScreenY(canvasH) {
//         switch (this.alignment[1]) {
//             case 'top':    return 0;
//             case 'bottom': return canvasH;
//             case 'center':
//             default:       return canvasH / 2;
//         }
//     }

//     /**
//      * Changes the screen anchor. Accepts a 2-element array
//      * like ['center','center'] or a string for shorthand:
//      * 'top-left', 'center', 'bottom-right', etc.
//      */
//     setAlignment(a, v) {
//         if (Array.isArray(a)) {
//             this.alignment = [
//                 this._normalizeH(a[0]),
//                 this._normalizeV(a[1]),
//             ];
//             return this;
//         }
//         if (typeof a === 'string' && v === undefined) {
//             // Shorthand: "top-left", "center", "bottom-right"
//             const [h, vv] = a.toLowerCase().split('-');
//             this.alignment = [
//                 this._normalizeH(h),
//                 this._normalizeV(vv || h),
//             ];
//             return this;
//         }
//         // (h, v) pair
//         this.alignment = [this._normalizeH(a), this._normalizeV(v)];
//         return this;
//     }

//     _normalizeH(h) {
//         h = String(h || 'center').toLowerCase();
//         if (h === 'left' || h === 'center' || h === 'right') return h;
//         return 'center';
//     }

//     _normalizeV(v) {
//         v = String(v || 'center').toLowerCase();
//         if (v === 'top' || v === 'center' || v === 'bottom') return v;
//         return 'center';
//     }

//     // ============================================================
//     // COORDINATE CONVERSION
//     // ============================================================
//     screenToWorld(screenX, screenY) {
//         let sx = screenX, sy = screenY;
//         if (window.MALC) {
//             sx = (screenX - window.MALC.offsetX) / window.MALC.scale;
//             sy = (screenY - window.MALC.offsetY) / window.MALC.scale;
//         }

//         const canvasW = World.canvas ? World.canvas.width  : this.viewportWidth;
//         const canvasH = World.canvas ? World.canvas.height : this.viewportHeight;

//         const ax = this.anchorScreenX(canvasW) + (this.shakeOffset.x || 0);
//         const ay = this.anchorScreenY(canvasH) + (this.shakeOffset.y || 0);

//         return {
//             x: (sx - ax) / this.zoom + this.x,
//             y: (sy - ay) / this.zoom + this.y,
//         };
//     }

//     worldToScreen(worldX, worldY) {
//         const canvasW = World.canvas ? World.canvas.width  : this.viewportWidth;
//         const canvasH = World.canvas ? World.canvas.height : this.viewportHeight;

//         const ax = this.anchorScreenX(canvasW) + (this.shakeOffset.x || 0);
//         const ay = this.anchorScreenY(canvasH) + (this.shakeOffset.y || 0);

//         let sx = ax + (worldX - this.x) * this.zoom;
//         let sy = ay + (worldY - this.y) * this.zoom;

//         if (window.MALC) {
//             sx = sx * window.MALC.scale + window.MALC.offsetX;
//             sy = sy * window.MALC.scale + window.MALC.offsetY;
//         }
//         return { x: sx, y: sy };
//     }

//     /**
//      * The world-space rectangle the camera currently sees,
//      * accounting for zoom. Returned as {left,right,top,bottom}.
//      */
//     getWorldBounds() {
//         const w = this.viewportWidth  / this.zoom;
//         const h = this.viewportHeight / this.zoom;
//         return {
//             left:   this.x,
//             right:  this.x + w,
//             top:    this.y,
//             bottom: this.y + h,
//         };
//     }

//     // ============================================================
//     // FOLLOW SYSTEM
//     // ============================================================
//     // Positions the camera so its CENTER lands on the target
//     // object (plus followOffset). This keeps the previous
//     // "camera looks at object" behaviour intact regardless of
//     // alignment.
//     updateFollow(deltaTime) {
//         if (!this.linkedObject) return;

//         const targetCenterX = (this.linkedObject.x ?? 0) + this.followOffset.x;
//         const targetCenterY = (this.linkedObject.y ?? 0) + this.followOffset.y;

//         // Camera top-left that puts its center on the target.
//         const halfW = this.viewportWidth  / (2 * this.zoom);
//         const halfH = this.viewportHeight / (2 * this.zoom);
//         let targetX = targetCenterX - halfW;
//         let targetY = targetCenterY - halfH;

//         if (this.customFollowFunction) {
//             const result = this.customFollowFunction(this.linkedObject, targetX, targetY, this);
//             if (result && typeof result.x === 'number' && typeof result.y === 'number') {
//                 this.x = result.x;
//                 this.y = result.y;
//                 return;
//             }
//         }

//         switch (this.followMode) {
//             case "hard":
//                 this.x = targetX;
//                 this.y = targetY;
//                 break;

//             case "smooth": {
//                 const t = Math.min(this.followSpeed * deltaTime * 60, 1);
//                 this.x += (targetX - this.x) * t;
//                 this.y += (targetY - this.y) * t;
//                 break;
//             }

//             case "delayed": {
//                 this.followHistory.unshift({ x: targetX, y: targetY });
//                 if (this.followHistory.length > this.historyLength) this.followHistory.pop();

//                 const delayFrames = Math.floor(this.followDelay * 60);
//                 if (delayFrames < this.followHistory.length) {
//                     const delayed = this.followHistory[delayFrames];
//                     if (delayed) {
//                         this.x += (delayed.x - this.x) * 0.3;
//                         this.y += (delayed.y - this.y) * 0.3;
//                     }
//                 } else {
//                     this.x += (targetX - this.x) * 0.1;
//                     this.y += (targetY - this.y) * 0.1;
//                 }
//                 break;
//             }

//             case "platformer": {
//                 const lookAhead = (this.linkedObject.velocity?.x || 0) * 0.05;
//                 this.x += (targetX + lookAhead - this.x) * 0.1;
//                 this.y += (targetY - this.y) * 0.08;
//                 break;
//             }

//             case "elastic": {
//                 const dx = targetX - this.x;
//                 const dy = targetY - this.y;
//                 this.velocity.x += dx * 0.1;
//                 this.velocity.y += dy * 0.1;
//                 this.velocity.x *= 0.95;
//                 this.velocity.y *= 0.95;
//                 this.x += this.velocity.x;
//                 this.y += this.velocity.y;
//                 break;
//             }

//             default:
//                 this.x = targetX;
//                 this.y = targetY;
//                 break;
//         }
//     }

//     // ============================================================
//     // SHAKE
//     // ============================================================
//     updateShake(deltaTime) {
//         if (this.shakeIntensity > 0.01) {
//             if (this.shakeDuration > 0) {
//                 this.shakeDuration -= deltaTime;
//                 if (this.shakeDuration <= 0) {
//                     this.shakeIntensity = 0;
//                     this.shakeOffset = { x: 0, y: 0 };
//                     return;
//                 }
//             }

//             this.shakeOffset.x = (Math.random() - 0.5) * this.shakeIntensity * 2;
//             this.shakeOffset.y = (Math.random() - 0.5) * this.shakeIntensity * 2;
//             this.shakeIntensity *= Math.pow(this.shakeDecay, deltaTime * 60);
//         } else {
//             this.shakeIntensity = 0;
//             this.shakeOffset = { x: 0, y: 0 };
//         }
//     }

//     shake(intensity, duration = null, decay = null) {
//         this.shakeIntensity = intensity;
//         this.shakeOffset = { x: 0, y: 0 };

//         if (duration !== null) {
//             this.shakeDuration = duration;
//             this.shakeDecay = decay || Math.pow(0.01, 1 / (duration * 60));
//         } else if (decay !== null) {
//             this.shakeDecay = decay;
//             this.shakeDuration = 0;
//         } else {
//             this.shakeDecay = 0.9;
//             this.shakeDuration = 0;
//         }
//         return this;
//     }

//     stopShake() {
//         this.shakeIntensity = 0;
//         this.shakeOffset = { x: 0, y: 0 };
//         this.shakeDuration = 0;
//         return this;
//     }

//     // ============================================================
//     // BOUNDS
//     // ============================================================
//     // Clamps the camera rect so it doesn't scroll past the
//     // configured world limits. Uses the world rect's edges.
//     applyBounds() {
//         const w = this.viewportWidth  / this.zoom;
//         const h = this.viewportHeight / this.zoom;

//         this.x = Math.min(
//             this.bounds.maxX - w,
//             Math.max(this.bounds.minX, this.x)
//         );
//         this.y = Math.min(
//             this.bounds.maxY - h,
//             Math.max(this.bounds.minY, this.y)
//         );
//     }

//     setBounds(bounds) { this.bounds = { ...this.bounds, ...bounds }; return this; }
//     clearBounds() {
//         this.bounds = { minX: -Infinity, maxX: Infinity, minY: -Infinity, maxY: Infinity };
//         return this;
//     }

//     // ============================================================
//     // FOLLOW CONTROL
//     // ============================================================
//     link(obj, offsetX = 0, offsetY = 0, options = {}) {
//         if (!obj) { this.linkedObject = null; return this; }

//         this.linkedObject = obj;
//         this.followOffset = { x: offsetX, y: offsetY };

//         this.followMode    = options.mode || this.followMode;
//         this.followSpeed   = options.speed || this.followSpeed;
//         this.followDelay   = options.delay || this.followDelay;
//         this.historyLength = options.historyLength || this.historyLength;

//         if (options.setInitial !== false) {
//             const halfW = this.viewportWidth  / (2 * this.zoom);
//             const halfH = this.viewportHeight / (2 * this.zoom);
//             this.x = (obj.x ?? 0) + offsetX - halfW;
//             this.y = (obj.y ?? 0) + offsetY - halfH;
//         }
//         return this;
//     }

//     setFollowMode(mode, options = {}) {
//         this.followMode = mode;
//         if (options.speed !== undefined) this.followSpeed = options.speed;
//         if (options.delay !== undefined) this.followDelay = options.delay;
//         if (options.historyLength !== undefined) this.historyLength = options.historyLength;
//         this.followHistory = [];
//         return this;
//     }

//     setCustomFollow(followFunction) {
//         if (typeof followFunction === 'function') {
//             this.customFollowFunction = followFunction;
//             this.followMode = "custom";
//         }
//         return this;
//     }

//     // ============================================================
//     // ZOOM CONTROL
//     // ============================================================
//     setZoom(zoom, instant = false) {
//         this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, zoom));
//         if (instant) this.zoom = this.targetZoom;
//         return this;
//     }

//     zoomIn(amount = 0.2, instant = false) { return this.setZoom(this.targetZoom + amount, instant); }
//     zoomOut(amount = 0.2, instant = false) { return this.setZoom(this.targetZoom - amount, instant); }

//     zoomTo(target, amount = 0.1) {
//         const diff = target - this.zoom;
//         if (Math.abs(diff) > 0.001) this.zoom += diff * amount;
//         return this;
//     }

//     // ============================================================
//     // POSITION CONTROL
//     // ============================================================
//     // setPosition/centerOn now use WORLD-RECT-TOP-LEFT semantics,
//     // matching how camera.x/camera.y are documented.
//     setPosition(x, y) { this.x = x; this.y = y; return this; }

//     /** Places the camera so `x,y` (world) is at the rect's top-left. */
//     centerOn(x, y) {
//         this.x = x;
//         this.y = y;
//         return this;
//     }

//     /**
//      * Places `x,y` (world) at the camera's CENTER, regardless of
//      * screen alignment. This is what most "look at this point"
//      * code wants.
//      */
//     lookAt(x, y) {
//         const halfW = this.viewportWidth  / (2 * this.zoom);
//         const halfH = this.viewportHeight / (2 * this.zoom);
//         this.x = x - halfW;
//         this.y = y - halfH;
//         return this;
//     }

//     move(dx, dy) { this.x += dx; this.y += dy; return this; }

//     // ============================================================
//     // VISIBILITY
//     // ============================================================
//     isVisible(worldX, worldY, margin = 0) {
//         const b = this.getWorldBounds();
//         return worldX >= b.left - margin && worldX <= b.right + margin &&
//                worldY >= b.top  - margin && worldY <= b.bottom + margin;
//     }

//     isRectVisible(rect, margin = 0) {
//         const b = this.getWorldBounds();
//         return rect.x + rect.w > b.left - margin &&
//                rect.x < b.right + margin &&
//                rect.y + rect.h > b.top - margin &&
//                rect.y < b.bottom + margin;
//     }

//     isHitboxVisible(hitbox, margin = 0) {
//         const hb = hitbox.bounds();
//         const b = this.getWorldBounds();
//         return hb.right > b.left - margin &&
//                hb.left < b.right + margin &&
//                hb.bottom > b.top - margin &&
//                hb.top < b.bottom + margin;
//     }

//     // ============================================================
//     // UTILITY
//     // ============================================================
//     setViewport(width, height) {
//         this.viewportWidth = width;
//         this.viewportHeight = height;
//         return this;
//     }

//     getTransform() {
//         return {
//             x: this.x, y: this.y,
//             zoom: this.zoom,
//             alignment: [...this.alignment],
//             shakeX: this.shakeOffset.x || 0,
//             shakeY: this.shakeOffset.y || 0,
//         };
//     }

//     getOrientation() {
//         const b = this.getWorldBounds();
//         return [b.left, b.top];
//     }

//     reset() {
//         this.x = 0;
//         this.y = 0;
//         this.zoom = 1;
//         this.targetZoom = 1;
//         this.alignment = ['left', 'top'];
//         this.shakeIntensity = 0;
//         this.shakeOffset = { x: 0, y: 0 };
//         this.shakeDuration = 0;
//         this.linkedObject = null;
//         this.followMode = "hard";
//         this.followHistory = [];
//         this.velocity = { x: 0, y: 0 };
//         return this;
//     }

//     // ============================================================
//     // DEBUG
//     // ============================================================
//     drawDebug() {
//         if (!this.debug) return;

//         const b = this.getWorldBounds();
//         const tl = this.worldToScreen(b.left, b.top);
//         const br = this.worldToScreen(b.right, b.bottom);
//         const anchor = this.worldToScreen(this.x, this.y);

//         push();
//         noFill();
//         stroke(this.debugColor[0], this.debugColor[1], this.debugColor[2], this.debugColor[3]);
//         strokeWeight(2);

//         // Camera rect as drawn on screen.
//         rect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);

//         // Anchor cross.
//         stroke(255, 0, 0, 150);
//         line(anchor.x - 10, anchor.y, anchor.x + 10, anchor.y);
//         line(anchor.x, anchor.y - 10, anchor.x, anchor.y + 10);

//         // World bounds if set.
//         if (isFinite(this.bounds.minX) || isFinite(this.bounds.maxX) ||
//             isFinite(this.bounds.minY) || isFinite(this.bounds.maxY)) {
//             const bMin = this.worldToScreen(this.bounds.minX, this.bounds.minY);
//             const bMax = this.worldToScreen(this.bounds.maxX, this.bounds.maxY);
//             stroke(0, 255, 0, 100);
//             rect(bMin.x, bMin.y, bMax.x - bMin.x, bMax.y - bMin.y);
//         }

//         pop();
//     }

//     // ============================================================
//     // STATIC
//     // ============================================================
//     static getMain() { return Camera.main; }
//     static setMain(camera) {
//         if (camera instanceof Camera) Camera.main = camera;
//         return Camera.main;
//     }
//     static getInstances() { return Camera.instances; }
//     static clearInstances() { Camera.instances = []; Camera.main = null; }
// }


// ZOOM, FIXED VIEW AND RENDER RANGE
//   camera.zoom   the camera's own zoom, like a page zoom: 1 = 100%, 2 = everything twice as
//                 big (half as much world across), 0.5 = half as big (twice as much across).
//                 Set it (camera.zoom = 1.5, instant) or ease to it (setZoom, zoomIn / zoomOut,
//                 zoomBy, resetZoom), between minZoom and maxZoom. See "Zoom" below.
//   camera.fit    what fixView works out for the window (1 without fixView).
//   camera.scale  canvas pixels per world unit: fit x zoom. Everything the camera measures in
//                 the world (width / height, getBounds, superPosition, the link and origin
//                 points) is in world units; screenWidth / screenHeight are the canvas in pixels.
//                 screen = (world - superPosition) * scale.
//   camera.fixView(w, h, opts)  keeps the amount of world on screen (at zoom 1) the same whatever
//                 the window's size or the browser's zoom (zooming a page out makes its window
//                 bigger in CSS pixels, which would otherwise show more of the world): `fit` is
//                 worked out on every update() from the window measured in the screen's own
//                 pixels, which the page zoom can't change. See fixView.
//   camera.toWorld(sx, sy) / toScreen(wx, wy)  convert a point between the two.
//   camera.renderMargin  world units drawn past the view's edges. renderBounds() /
//                 inRenderRange(x, y, r) say what's worth drawing: Scene.render skips game
//                 objects outside it (they still update), and games cull their own drawing with it.
class Camera {
    /**
     * new Camera(x, y, { zoom, minZoom, maxZoom, zoomSpeed, zoomLevels })
     * (the World makes its own: world.camera)
     */
    constructor(x = 0, y = 0, options = {}){
        options = options || {};
        this.x = +x || 0;
        this.y = +y || 0;
        this.view = null;          // fixView's settings, or null (fit stays 1)
        this.renderMargin = 64;    // world units drawn past the view's edges (see renderBounds)
        this.alignment = [CENTER,CENTER];
        this.origin = [LEFT,TOP];
        this.superPosition = {x:0,y:0};
        // Link state, see link(). null = camera is not following anything.
        this.linked = null;
        // Zoom (see "Zoom" below)
        this.minZoom = options.minZoom ?? 0.25;
        this.maxZoom = options.maxZoom ?? 5;
        this.zoomSpeed = options.zoomSpeed ?? 12;   // how fast setZoom / zoomIn / zoomOut ease (per second; 0 = instant)
        this.zoomLevels = (options.zoomLevels || Camera.zoomLevels).slice();   // the steps zoomIn / zoomOut go through
        this._fit = 1;             // fixView's scale (canvas px per world unit at zoom 1)
        this._zoomNow = 1;         // the zoom shown now
        this._zoomTo = 1;          // the zoom it's easing to
        this._zoomAt = null;       // the canvas point that stays on the same world point while zooming (null: the middle)
        this._zoomShown = 1;       // the zoom x / y were last kept steady for (see _keepZoomAnchor)
        this._zoomClock = null;
        this._frameScale = 1;      // the scale of the last update(): what toWorld / toScreen / applyTransform use
        if(options.zoom != null) this.setZoom(options.zoom, true);
    }
    /** The canvas size in pixels. */
    get screenWidth(){ const w = World.active; return w && w.canvas ? w.canvas.width : (typeof width === 'number' ? width : 0); }
    get screenHeight(){ const w = World.active; return w && w.canvas ? w.canvas.height : (typeof height === 'number' ? height : 0); }
    /** How much of the world the camera shows, in world units (the canvas size / scale). */
    get width(){ return this.screenWidth / this.scale; }
    get height(){ return this.screenHeight / this.scale; }
    /** fixView's scale for the window: canvas px per world unit at zoom 1 (1 without fixView). */
    get fit(){ return this._fit; }
    /** Canvas px per world unit: fit x zoom. */
    get scale(){ const s = this._fit * this._zoomNow; return s > 0 && isFinite(s) ? s : 1; }

    // ============================================================
    // ZOOM
    // ============================================================
    // Works like a page zoom, on the world only: camera.zoom 2 draws the world twice as big, so
    // the view shows half as much of it across; 0.5 shows twice as much. It multiplies whatever
    // fixView worked out, so with a fixed view, zoom 1 is that view. minZoom / maxZoom keep it in
    // range (setting it outside clamps it).
    //   camera.zoom = 1.5                 instant
    //   camera.setZoom(2)                 eases there (zoomSpeed); setZoom(2, true) is instant
    //   camera.setZoom(2, { at: { x: mouse.rawX, y: mouse.rawY } })   zooms toward that canvas point
    //   camera.zoomIn() / zoomOut()       the next step up / down zoomLevels, like a browser's
    //                                     Ctrl + / Ctrl -; zoomIn(0.2) adds 0.2 instead
    //   camera.zoomBy(1.1)                times 1.1 (a mouse wheel notch)
    //   camera.resetZoom()                back to 1 (Ctrl 0)
    // Each takes the same options as setZoom ({ instant, at }). camera.targetZoom is where an
    // easing zoom is heading. An unlinked camera keeps the world point under `at` (or under the
    // view's middle) where it is on screen; a linked camera keeps its object at the alignment
    // point, so it zooms around it. The render range (renderBounds) follows the zoom.

    /** The zoom shown now (1 = 100%). Setting it is instant, clamped to minZoom..maxZoom. */
    get zoom(){ return this._zoomNow; }
    set zoom(v){ this.setZoom(v, true); }
    /** Where an easing zoom is heading (the zoom itself once it got there). Setting it eases there. */
    get targetZoom(){ return this._zoomTo; }
    set targetZoom(v){ this.setZoom(v); }

    /**
     * Zooms to z (clamped to minZoom..maxZoom). Eases there at zoomSpeed, or right away with
     * setZoom(z, true) / { instant: true }. { at: { x, y } } is a canvas point (say
     * { x: mouse.rawX, y: mouse.rawY }) that stays over the same world point while it zooms.
     */
    setZoom(z, opts = {}){
        if(typeof opts === 'boolean') opts = { instant: opts };
        opts = opts || {};
        const v = this._clampZoom(z, this._zoomTo);
        this._zoomTo = v;
        this._zoomAt = opts.at && isFinite(opts.at.x) && isFinite(opts.at.y) ? { x: +opts.at.x, y: +opts.at.y } : null;
        if(opts.instant || !(this.zoomSpeed > 0)) this._zoomNow = v;
        return this;
    }
    /** The next step up zoomLevels (or the zoom + `step` when it's a number), like a browser's Ctrl +. */
    zoomIn(step, opts){
        if(step && typeof step === 'object'){ opts = step; step = opts.step; }
        const t = this._zoomTo;
        const next = typeof step === 'number' ? t + step
            : (this.zoomLevels.find(l => l > t * 1.001 && l <= this.maxZoom) ?? this.maxZoom);
        return this.setZoom(next, opts);
    }
    /** The next step down zoomLevels (or the zoom - `step` when it's a number), like a browser's Ctrl -. */
    zoomOut(step, opts){
        if(step && typeof step === 'object'){ opts = step; step = opts.step; }
        const t = this._zoomTo;
        const next = typeof step === 'number' ? t - step
            : (this.zoomLevels.slice().reverse().find(l => l < t / 1.001 && l >= this.minZoom) ?? this.minZoom);
        return this.setZoom(next, opts);
    }
    /** The zoom times `factor` (1.1 = 10% closer, 1 / 1.1 = 10% further). */
    zoomBy(factor, opts){ return this.setZoom(this._zoomTo * factor, opts); }
    /** Back to zoom 1 (100%). */
    resetZoom(opts){ return this.setZoom(1, opts); }

    _clampZoom(v, fallback = 1){
        v = +v;
        if(!(v > 0) || !isFinite(v)) return fallback;
        const lo = this.minZoom > 0 ? this.minZoom : 0, hi = this.maxZoom > 0 ? this.maxZoom : Infinity;
        return Math.max(lo, Math.min(hi, v));
    }
    /** Eases the zoom toward targetZoom (in steps that look even: on a log scale). Called by update(). */
    _stepZoom(){
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const dt = this._zoomClock == null ? 0 : Math.min(0.1, Math.max(0, (now - this._zoomClock) / 1000));
        this._zoomClock = now;
        this._zoomTo = this._clampZoom(this._zoomTo, 1);   // (minZoom / maxZoom may have changed)
        const z = this._zoomNow, t = this._zoomTo;
        if(z === t) return;
        if(!(this.zoomSpeed > 0) || !(z > 0)){ this._zoomNow = t; return; }
        const k = 1 - Math.exp(-this.zoomSpeed * dt);
        const next = Math.exp(Math.log(z) + (Math.log(t) - Math.log(z)) * k);
        this._zoomNow = Math.abs(next / t - 1) < 0.001 ? t : next;
    }
    /**
     * After the zoom changed: an unlinked camera moves x / y so the world point under the zoom's
     * anchor (setZoom's `at`, else the view's middle) stays where it is on screen. A linked camera
     * doesn't need it: the link puts its object back at the alignment point.
     */
    _keepZoomAnchor(){
        const z1 = this._zoomNow, z0 = this._zoomShown;
        this._zoomShown = z1;
        if(z1 === z0 || this.linked) return;
        const s0 = this._fit * z0, s1 = this._fit * z1;
        if(!(s0 > 0 && s1 > 0)) return;
        const a = this._zoomAt || { x: this.screenWidth / 2, y: this.screenHeight / 2 };
        const o0 = this._originAt(s0), o1 = this._originAt(s1);
        const wx = this.x - o0.x + a.x / s0, wy = this.y - o0.y + a.y / s0;   // the world point under the anchor
        this.x = wx - a.x / s1 + o1.x;
        this.y = wy - a.y / s1 + o1.y;
    }
    /** The origin point (where camera.x / y sits), in world units from the view's top-left, at scale s. */
    _originAt(s){
        const W = this.screenWidth / s, H = this.screenHeight / s;
        return {
            x: this.origin[0] === CENTER ? W / 2 : this.origin[0] === RIGHT  ? W : 0,
            y: this.origin[1] === CENTER ? H / 2 : this.origin[1] === BOTTOM ? H : 0,
        };
    }

    /**
     * Fixes how much of the world is on screen, whatever the window's size or the browser's zoom.
     *   camera.fixView(1920, 1080)                       // shows at most 1920 x 1080 world units
     *   camera.fixView(1920, 1080, { min: 1 })           // ...and never draws a world unit smaller than 1 screen pixel
     *   camera.fixView(1920, 1080, { fit: 'contain' })   // shows at least 1920 x 1080 instead
     *   camera.fixView(null)                             // back to 1 world unit per canvas pixel
     * That's the view at camera.zoom 1; the camera's own zoom (see "Zoom") goes on top of it.
     * fit 'cover' (default): the world fills the canvas and one side shows exactly w (or h), the
     *   other no more than its own value; a bigger window draws the world bigger, not more of it.
     * fit 'contain': one side shows exactly w (or h), the other at least its own value.
     * units 'device' (default): the window is measured in the screen's own pixels (CSS size x
     *   devicePixelRatio). Zooming the page in or out changes the CSS size and devicePixelRatio
     *   the opposite ways, so the field of view never depends on the page zoom: only on the
     *   screen's real resolution (and the window's size on it). units 'canvas' measures canvas
     *   pixels instead, where a page zoom (or the OS's display scaling) shows less or more.
     * min / max clamp the fit (not camera.zoom), in screen pixels per world unit with 'device'
     *   units (min: 1 means a screen with fewer pixels than w x h sees less, at 1:1).
     */
    fixView(w, h, opts = {}){
        if(w == null || w === false){ this.view = null; this._fit = 1; return this; }
        this.view = {
            width: Math.max(1, +w), height: Math.max(1, +(h ?? w)),
            fit: opts.fit === 'contain' ? 'contain' : 'cover',
            units: opts.units === 'canvas' ? 'canvas' : 'device',
            min: opts.min ?? 0, max: opts.max ?? Infinity,
        };
        this._fitView();
        return this;
    }
    /**
     * Screen (device) pixels per canvas pixel: devicePixelRatio times the canvas's CSS size over
     * its p5 size (they differ while World.lockZoom makes up for a page zoom). Canvas size x this
     * = the window in the screen's own pixels, which the page zoom doesn't change.
     */
    get deviceScale(){
        const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
        const c = World.active && World.active.canvas, el = c && c.elt;
        const cw = el && el.getBoundingClientRect ? el.getBoundingClientRect().width : 0;   // (its CSS size can be fractional)
        return c && c.width > 0 && cw > 0 ? dpr * cw / c.width : dpr;
    }
    /** fixView's fit for the canvas's current size. */
    _fitView(){
        const v = this.view;
        if(!v) return;
        const k = v.units === 'device' ? this.deviceScale : 1;   // screen px per canvas px
        const sw = this.screenWidth * k, sh = this.screenHeight * k;
        if(!(sw > 0 && sh > 0)) return;
        const kx = sw / v.width, ky = sh / v.height;
        const z = v.fit === 'contain' ? Math.min(kx, ky) : Math.max(kx, ky);
        this._fit = Math.max(v.min, Math.min(v.max, z)) / k;     // (worked out in screen px per world unit, kept in canvas px per world unit)
    }

    /** A canvas pixel -> the world point drawn there (as of the last update()). */
    toWorld(sx, sy){
        const s = this._frameScale, sp = this.superPosition;
        return { x: sx / s + sp.x, y: sy / s + sp.y };
    }
    /** A world point -> the canvas pixel it's drawn at (as of the last update()). */
    toScreen(wx, wy){
        const s = this._frameScale, sp = this.superPosition;
        return { x: (wx - sp.x) * s, y: (wy - sp.y) * s };
    }

    /** getBounds plus renderMargin (+ extra): the part of the world worth drawing this frame. */
    renderBounds(extra = 0){ return this.getBounds(this.renderMargin + extra); }
    /** Is a world point, or a circle of radius r around it, inside the render range (renderBounds)? */
    inRenderRange(x, y, r = 0){
        const b = this.renderBounds(r);
        return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
    }

    // origin    = which point of the canvas camera.x / camera.y is (LEFT/TOP: the
    //             top-left corner, CENTER: the canvas center, RIGHT/BOTTOM: the far corner).
    // superPosition = the world point at the canvas's top-left, i.e. x/y minus
    //             that origin point. render() scales by `scale` and translates by -superPosition.
    update(){
        this._fitView();
        this._stepZoom();
        this._keepZoomAnchor();
        this._frameScale = this.scale;
        // Follow the linked object first, so superPosition below is built from
        // the camera x/y that puts the object where `alignment` says.
        if(this.linked) this._applyLink();
        this.superPosition = {x:this.x,y:this.y};

        switch(this.origin[0]){
            case CENTER:
                this.superPosition.x = this.x-this.width/2;
            break;
            case LEFT:
                this.superPosition.x = this.x;
            break;
            case RIGHT:
                this.superPosition.x = this.x-this.width;
            break;
            default:
                this.superPosition.x = this.x;
                this.origin[0] = LEFT;
        }
        switch(this.origin[1]){
            case CENTER:
                this.superPosition.y = this.y-this.height/2;
            break;
            case TOP:
                this.superPosition.y = this.y;
            break;
            case BOTTOM:
                this.superPosition.y = this.y-this.height;
            break;
            default:
                this.superPosition.y = this.y;
                this.origin[1] = TOP;
        }
        if(World)
        if(World.mouse){
            const m = this.toWorld(World.mouse.rawX, World.mouse.rawY);
            World.mouse.x = m.x;
            World.mouse.y = m.y;
        }
    }
    render(...calls){
        resetMatrix();
        calls.forEach(e => {
            //pre-camera transform rendering
            if(typeof e == 'function')
                e(this);
        });
        resetMatrix();
        this.applyTransform();
    }
    /** Applies the camera (its scale, then -superPosition) on top of the current transform; call resetMatrix() first for the plain world frame. */
    applyTransform(){
        const s = this._frameScale;
        if(s !== 1) scale(s);   // (p5's scale(): the camera's own `scale` is a property)
        translate(-this.superPosition.x,-this.superPosition.y);
    }
    // ============================================================
    // LINKING (follow an object)
    // ============================================================
    /**
     * Links the camera to an object so it follows that object's position.
     *
     *   camera.link(player);              // keep the player at the alignment point
     *   camera.link(player, 0, -40);      // aim 40 units above the player
     *   camera.link(null);                // same as unlink()
     *
     * `origin` = which point of the canvas the camera's position (camera.x /
     *   camera.y) is: [LEFT,TOP] the top-left corner, [CENTER,CENTER] the
     *   canvas center, [RIGHT,BOTTOM] the bottom-right corner.
     * `alignment` = where on the canvas we WANT the object to be:
     *   [CENTER,CENTER] (default) -> canvas center, [LEFT,TOP] -> top-left corner,
     *   [RIGHT,BOTTOM] -> bottom-right corner, etc.
     * link() moves camera.x / camera.y by the difference between those two
     * canvas points, so the object lands on the alignment point whatever the
     * origin is (origin only changes what camera.x / camera.y read as).
     *
     * The camera snaps to the object right away, then re-snaps every update().
     * The object's own transform.position is followed (not effectivePosition),
     * so linking to an `ignoreCamera` object would feed back on itself - don't.
     * offsetX / offsetY are world units added to the object's position.
     */
    // 'set:50' => camera.x = 50, 50 => camera.x = obj.x + 50
    link(obj, offsetX = 0, offsetY = 0, mode){
        if(!obj){ return this.unlink(); }
        var _x = typeof offsetX == 'string' && (Number(offsetX) == NaN) ? offsetX.split(':') : offsetX;
        var _y = typeof offsetY == 'string' && (Number(offsetY) == NaN) ? offsetX.split(':') : offsetY;
        
        this.linked = { 
            object: obj, 
            offset: { 
                x: typeof offsetX == 'object' ? Number(offsetX[1])??0 : offsetX, 
                y: typeof offsetY == 'object' ? Number(offsetY[1])??0 : offsetY 
            },
            mode: {
                x:offsetX[0]?true:false,
                y:offsetY[0]?true:false
            },
        };
        this._applyLink();
        this.update();   // refresh superPosition now so this frame is already correct
        return this;
    }

    /** Stops following. The camera stays where it is. */
    unlink(){
        this.linked = null;
        return this;
    }

    /** The linked object's world position (raw transform.position), or null. */
    static _targetPosition(obj){
        if(obj.transform && obj.transform.position) return obj.transform.position;
        if(isFinite(obj.x) && isFinite(obj.y)) return { x: obj.x, y: obj.y };
        return null;
    }

    /** The canvas point (pixels from the top-left) that this.origin names - where camera.x/y sits on the canvas. */
    _originOffset(){
        const ox = this.origin[0] === CENTER ? this.width / 2 : this.origin[0] === RIGHT  ? this.width  : 0;
        const oy = this.origin[1] === CENTER ? this.height / 2 : this.origin[1] === BOTTOM ? this.height : 0;
        return { x: ox, y: oy };
    }

    /** The screen point (canvas pixels) that `alignment` names. Unknown values count as CENTER. */
    _alignmentPoint(){
        const ax = this.alignment[0], ay = this.alignment[1];
        return {
            x: ax === LEFT ? 0 : ax === RIGHT ? this.width  : this.width  / 2,
            y: ay === TOP  ? 0 : ay === BOTTOM ? this.height : this.height / 2,
        };
    }

    /**
     * Sets x/y so the linked object (+ offset) is drawn at the alignment point.
     * After update(): superPosition = x - originPoint, render() translates by
     * -superPosition, so screen = target - superPosition = alignment point when
     *   x = target - alignmentPoint + originPoint.
     */
    _applyLink(){
        const link = this.linked;
        if(!link) return;
        const obj = link.object;
        if(!obj || obj.deleted){ this.linked = null; return; }   // target is gone: stay put
        const p = Camera._targetPosition(obj);
        if(!p) return;
        const screen = this._alignmentPoint();
        const origin = this._originOffset();
        this.x = link.mode.x ? 0 : p.x + link.offset.x - screen.x + origin.x;
        this.y = link.mode.y ? 0 : p.y + link.offset.y - screen.y + origin.y;
    }

    getBounds(err = 0){
        const o = this._originOffset();        // where camera.x/y sits on the canvas
        const left = this.x - o.x;             // world point at the canvas's top-left
        const top  = this.y - o.y;
        return {
            left:   left - err,
            right:  left + this.width + err,
            top:    top - err,
            bottom: top + this.height + err,
        };
    }

}
/** The steps zoomIn / zoomOut go through by default: a browser's page zoom levels (25% .. 500%). */
Camera.zoomLevels = [0.25, 1 / 3, 0.5, 2 / 3, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];



// ============================================================
// _cameraProto
// ------------------------------------------------------------
// Legacy scratch implementation kept for reference. Not wired
// into the engine; unused by Scene.render().
// ============================================================
class _cameraProto {
    constructor(x, y, z) {
        this.x = x;
        this.y = y;
        this.zoom = z;

        this.linkedObject = null;
        let c = World.canvas;
        this.bounds = {
            left: c.width / 2,
            right: -c.width / 2,
            top: -c.height / 2,
            bottom: c.height / 2,
            horazontal: c.width / 2,
            vertical: c.height / 2
        };
        this.alignment = ['center', 'center'];
        this._align = 'center';
        this.previousPosition = { x, y };
        this.velocity = { x: 0, y: 0, decay: 0.5 };

        this.linked = {
            object: null,
            offset: { x: 0, y: 0 },
            mode: 'set',
            delay: 0.2,
            speed: 1,
        };
    }

    update() {
        const validAlign = {
            h: { center: 'center', left: 'left', right: 'right' },
            v: { center: 'center', top: 'top', bottom: 'bottom' }
        };
        this.previousPosition = { x: this.x, y: this.y };
        this._align = [
            validAlign.h[this.alignment[0] ?? 'center'],
            validAlign.v[this.alignment[1] ?? 'center']
        ];
        this.alignment = this._align;

        if (this.linked.object instanceof geometryObject) {
            this.mode = ['set', 'delayed', 'elastic'].includes(this.mode) ? this.mode : 'set';
        }
    }

    render() {
        // Scratch stub - intentionally empty.
        push();
        pop();
    }
}