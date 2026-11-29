/* =====================================================================
 *  avatars.js  -  MALAvatars: the preset profile pictures
 * ---------------------------------------------------------------------
 *  Players pick one of these instead of uploading an image. A profile
 *  stores only the preset's name (profiles.avatar, see onlineServices.sql),
 *  and code draws it by that name on any 2D canvas.
 *
 *  Standalone: no other engine file needed; works from file://.
 *
 *    MALAvatars.list()                          -> [{ id, name }] every preset, in picker order
 *    MALAvatars.has('fox')                      -> true / false
 *    MALAvatars.get('fox')                      -> { id, name, bg, draw } (unknown / null -> the default 'person')
 *    MALAvatars.draw(ctx, 'fox', x, y, size)    -> draws it in a circle, top-left at (x, y)
 *    MALAvatars.draw(drawingContext, ...)       -> (p5: its canvas context)
 *    MALAvatars.toDataURL('fox', 64)            -> a PNG data URL, for <img src>
 *
 *  Adding a preset: add an entry to PRESETS with a lowercase id (a-z, 0-9, _, up to 32
 *  characters: profiles.avatar accepts any such name) and a draw(c) that paints the
 *  unit square (0..1 on both axes) with the helpers below. Never rename or remove an
 *  id players may have picked: their profile would fall back to 'person'.
 * ===================================================================== */
const MALAvatars = (function () {
    'use strict';

    const DEFAULT = 'person';

    // ---- drawing helpers (unit-square coordinates) ----
    const circle = (c, x, y, r, fill) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); };
    const ellipse = (c, x, y, rx, ry, fill) => { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); };
    const poly = (c, pts, fill) => {
        c.beginPath(); c.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
        c.closePath(); c.fillStyle = fill; c.fill();
    };
    const rect = (c, x, y, w, h, r, fill) => {
        c.beginPath();
        if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h);
        c.fillStyle = fill; c.fill();
    };
    const line = (c, pts, color, width) => {
        c.beginPath(); c.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
        c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke();
    };
    const smile = (c, x, y, r, color, width) => {
        c.beginPath(); c.arc(x, y, r, Math.PI * 0.15, Math.PI * 0.85);
        c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.stroke();
    };
    const eyes = (c, y, dx, r, color = '#1b1b24', cx = 0.5) => { circle(c, cx - dx, y, r, color); circle(c, cx + dx, y, r, color); };
    const shine = (c, y, dx, r, cx = 0.5) => { circle(c, cx - dx + r * 0.9, y - r * 0.9, r * 0.45, '#ffffff'); circle(c, cx + dx + r * 0.9, y - r * 0.9, r * 0.45, '#ffffff'); };

    // ---- the presets (picker order) ----
    const PRESETS = [
        { id: 'person', name: 'Adventurer', bg: '#5b6378', draw(c) {
            circle(c, 0.5, 0.4, 0.18, '#e9d2b4');
            ellipse(c, 0.5, 0.98, 0.34, 0.3, '#3f7cc4');
            poly(c, [0.32, 0.36, 0.36, 0.2, 0.5, 0.16, 0.64, 0.2, 0.68, 0.36, 0.6, 0.27, 0.42, 0.27], '#6b4426');
            eyes(c, 0.42, 0.065, 0.022);
            smile(c, 0.5, 0.45, 0.06, '#7a4a32', 0.022);
        } },
        { id: 'fox', name: 'Fox', bg: '#2f4a5e', draw(c) {
            poly(c, [0.2, 0.18, 0.4, 0.34, 0.26, 0.48], '#e8742c');
            poly(c, [0.8, 0.18, 0.6, 0.34, 0.74, 0.48], '#e8742c');
            poly(c, [0.25, 0.27, 0.35, 0.36, 0.28, 0.42], '#2b1a14');
            poly(c, [0.75, 0.27, 0.65, 0.36, 0.72, 0.42], '#2b1a14');
            poly(c, [0.2, 0.42, 0.5, 0.3, 0.8, 0.42, 0.66, 0.68, 0.5, 0.82, 0.34, 0.68], '#e8742c');
            poly(c, [0.26, 0.5, 0.5, 0.62, 0.74, 0.5, 0.62, 0.7, 0.5, 0.82, 0.38, 0.7], '#fbeee0');
            eyes(c, 0.49, 0.12, 0.032);
            circle(c, 0.5, 0.75, 0.04, '#1b1b24');
        } },
        { id: 'cat', name: 'Cat', bg: '#6a5acd', draw(c) {
            poly(c, [0.24, 0.16, 0.42, 0.34, 0.22, 0.44], '#9aa0ad');
            poly(c, [0.76, 0.16, 0.58, 0.34, 0.78, 0.44], '#9aa0ad');
            poly(c, [0.27, 0.25, 0.36, 0.34, 0.26, 0.38], '#f2a7b8');
            poly(c, [0.73, 0.25, 0.64, 0.34, 0.74, 0.38], '#f2a7b8');
            ellipse(c, 0.5, 0.56, 0.3, 0.27, '#9aa0ad');
            ellipse(c, 0.39, 0.52, 0.05, 0.065, '#d8e85a');
            ellipse(c, 0.61, 0.52, 0.05, 0.065, '#d8e85a');
            ellipse(c, 0.39, 0.52, 0.018, 0.055, '#1b1b24');
            ellipse(c, 0.61, 0.52, 0.018, 0.055, '#1b1b24');
            poly(c, [0.47, 0.63, 0.53, 0.63, 0.5, 0.67], '#f2a7b8');
            line(c, [0.5, 0.67, 0.46, 0.71], '#4a4d58', 0.015); line(c, [0.5, 0.67, 0.54, 0.71], '#4a4d58', 0.015);
            line(c, [0.3, 0.62, 0.14, 0.58], '#e4e6ee', 0.012); line(c, [0.3, 0.66, 0.14, 0.68], '#e4e6ee', 0.012);
            line(c, [0.7, 0.62, 0.86, 0.58], '#e4e6ee', 0.012); line(c, [0.7, 0.66, 0.86, 0.68], '#e4e6ee', 0.012);
        } },
        { id: 'owl', name: 'Owl', bg: '#2f5f4f', draw(c) {
            poly(c, [0.24, 0.24, 0.36, 0.32, 0.26, 0.38], '#7a5232');
            poly(c, [0.76, 0.24, 0.64, 0.32, 0.74, 0.38], '#7a5232');
            ellipse(c, 0.5, 0.6, 0.3, 0.34, '#9a6b42');
            ellipse(c, 0.5, 0.72, 0.17, 0.2, '#e8d3b0');
            circle(c, 0.38, 0.47, 0.1, '#fff6dc'); circle(c, 0.62, 0.47, 0.1, '#fff6dc');
            circle(c, 0.38, 0.47, 0.05, '#1b1b24'); circle(c, 0.62, 0.47, 0.05, '#1b1b24');
            circle(c, 0.4, 0.45, 0.017, '#ffffff'); circle(c, 0.64, 0.45, 0.017, '#ffffff');
            poly(c, [0.46, 0.56, 0.54, 0.56, 0.5, 0.65], '#f2b33d');
        } },
        { id: 'frog', name: 'Frog', bg: '#2c5d7c', draw(c) {
            circle(c, 0.33, 0.36, 0.12, '#62b04a'); circle(c, 0.67, 0.36, 0.12, '#62b04a');
            ellipse(c, 0.5, 0.6, 0.34, 0.24, '#62b04a');
            circle(c, 0.33, 0.35, 0.075, '#fdfbe9'); circle(c, 0.67, 0.35, 0.075, '#fdfbe9');
            circle(c, 0.34, 0.36, 0.04, '#1b1b24'); circle(c, 0.66, 0.36, 0.04, '#1b1b24');
            smile(c, 0.5, 0.52, 0.18, '#2f6b24', 0.025);
            circle(c, 0.3, 0.62, 0.035, '#e98a9b'); circle(c, 0.7, 0.62, 0.035, '#e98a9b');
        } },
        { id: 'slime', name: 'Slime', bg: '#43304f', draw(c) {
            c.beginPath();
            c.moveTo(0.18, 0.78);
            c.bezierCurveTo(0.14, 0.5, 0.3, 0.24, 0.5, 0.24);
            c.bezierCurveTo(0.7, 0.24, 0.86, 0.5, 0.82, 0.78);
            c.closePath(); c.fillStyle = '#4fd6b0'; c.fill();
            ellipse(c, 0.36, 0.38, 0.06, 0.035, 'rgba(255,255,255,0.7)');
            eyes(c, 0.54, 0.1, 0.04);
            shine(c, 0.54, 0.1, 0.04);
            smile(c, 0.5, 0.6, 0.06, '#1f6e58', 0.02);
        } },
        { id: 'robot', name: 'Robot', bg: '#394150', draw(c) {
            line(c, [0.5, 0.26, 0.5, 0.16], '#aab2c0', 0.03); circle(c, 0.5, 0.15, 0.04, '#ff6b5e');
            rect(c, 0.24, 0.26, 0.52, 0.44, 0.08, '#aab2c0');
            rect(c, 0.16, 0.4, 0.08, 0.16, 0.03, '#7f8796'); rect(c, 0.76, 0.4, 0.08, 0.16, 0.03, '#7f8796');
            rect(c, 0.3, 0.34, 0.4, 0.18, 0.05, '#20252f');
            circle(c, 0.4, 0.43, 0.04, '#5ff0ff'); circle(c, 0.6, 0.43, 0.04, '#5ff0ff');
            rect(c, 0.38, 0.58, 0.24, 0.05, 0.02, '#20252f');
            rect(c, 0.3, 0.74, 0.4, 0.3, 0.06, '#7f8796');
        } },
        { id: 'ghost', name: 'Ghost', bg: '#2b2240', draw(c) {
            c.beginPath();
            c.moveTo(0.24, 0.84); c.lineTo(0.24, 0.48);
            c.arc(0.5, 0.48, 0.26, Math.PI, 0);
            c.lineTo(0.76, 0.84);
            c.lineTo(0.67, 0.77); c.lineTo(0.585, 0.84); c.lineTo(0.5, 0.77); c.lineTo(0.415, 0.84); c.lineTo(0.33, 0.77);
            c.closePath(); c.fillStyle = '#f1eefb'; c.fill();
            ellipse(c, 0.41, 0.48, 0.04, 0.06, '#2b2240'); ellipse(c, 0.59, 0.48, 0.04, 0.06, '#2b2240');
            ellipse(c, 0.5, 0.62, 0.035, 0.04, '#2b2240');
        } },
        { id: 'mushroom', name: 'Mushroom', bg: '#3f5a2e', draw(c) {
            rect(c, 0.36, 0.5, 0.28, 0.32, 0.08, '#f4e7cf');
            c.beginPath(); c.moveTo(0.14, 0.54); c.bezierCurveTo(0.14, 0.18, 0.86, 0.18, 0.86, 0.54); c.closePath();
            c.fillStyle = '#d8433b'; c.fill();
            circle(c, 0.34, 0.38, 0.05, '#fff6ec'); circle(c, 0.56, 0.3, 0.045, '#fff6ec'); circle(c, 0.7, 0.44, 0.04, '#fff6ec');
            eyes(c, 0.64, 0.055, 0.022);
            smile(c, 0.5, 0.67, 0.035, '#7a4a32', 0.016);
        } },
        { id: 'knight', name: 'Knight', bg: '#5a3d2b', draw(c) {
            poly(c, [0.5, 0.06, 0.56, 0.2, 0.44, 0.2], '#d8433b');
            c.beginPath(); c.moveTo(0.26, 0.82); c.lineTo(0.26, 0.44); c.arc(0.5, 0.44, 0.24, Math.PI, 0); c.lineTo(0.74, 0.82); c.closePath();
            c.fillStyle = '#b9c0cc'; c.fill();
            rect(c, 0.31, 0.42, 0.38, 0.06, 0.02, '#1b1b24');
            line(c, [0.5, 0.52, 0.5, 0.78], '#8b93a1', 0.025);
            for (let k = 0; k < 3; k++) { circle(c, 0.4, 0.58 + k * 0.08, 0.012, '#1b1b24'); circle(c, 0.6, 0.58 + k * 0.08, 0.012, '#1b1b24'); }
        } },
        { id: 'dragon', name: 'Dragon', bg: '#2a3c5e', draw(c) {
            poly(c, [0.28, 0.32, 0.22, 0.12, 0.38, 0.28], '#f0d47a');
            poly(c, [0.72, 0.32, 0.78, 0.12, 0.62, 0.28], '#f0d47a');
            ellipse(c, 0.5, 0.5, 0.28, 0.24, '#4f9e5b');
            ellipse(c, 0.5, 0.68, 0.2, 0.13, '#6fbf6c');
            circle(c, 0.44, 0.69, 0.018, '#1b1b24'); circle(c, 0.56, 0.69, 0.018, '#1b1b24');
            ellipse(c, 0.39, 0.45, 0.05, 0.04, '#f6e27a'); ellipse(c, 0.61, 0.45, 0.05, 0.04, '#f6e27a');
            ellipse(c, 0.39, 0.45, 0.014, 0.035, '#1b1b24'); ellipse(c, 0.61, 0.45, 0.014, 0.035, '#1b1b24');
        } },
        { id: 'star', name: 'Star', bg: '#1f2a4a', draw(c) {
            const pts = [];
            for (let k = 0; k < 10; k++) {
                const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 0.17 : 0.36;
                pts.push(0.5 + Math.cos(a) * r, 0.53 + Math.sin(a) * r);
            }
            poly(c, pts, '#ffd75e');
            eyes(c, 0.52, 0.06, 0.025);
            smile(c, 0.5, 0.56, 0.05, '#8a5a12', 0.018);
        } },
    ];
    const BY_ID = new Map(PRESETS.map(p => [p.id, p]));

    function get(id) { return BY_ID.get(id) || BY_ID.get(DEFAULT); }

    /** Draws preset `id` as a circle filling the size x size square whose top-left is (x, y). */
    function draw(ctx, id, x, y, size) {
        const p = get(id);
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(size, size);
        ctx.beginPath(); ctx.arc(0.5, 0.5, 0.5, 0, Math.PI * 2); ctx.closePath();
        ctx.fillStyle = p.bg; ctx.fill();
        ctx.clip();
        try { p.draw(ctx); } finally { ctx.restore(); }
    }

    const urls = new Map();
    /** A PNG data URL of preset `id` at `size` pixels (cached), for an <img>. */
    function toDataURL(id, size = 64) {
        const key = get(id).id + '@' + size;
        if (urls.has(key)) return urls.get(key);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        draw(canvas.getContext('2d'), id, 0, 0, size);
        const url = canvas.toDataURL('image/png');
        urls.set(key, url);
        return url;
    }

    return {
        DEFAULT,
        list() { return PRESETS.map(p => ({ id: p.id, name: p.name })); },
        has(id) { return BY_ID.has(id); },
        get,
        draw,
        toDataURL,
    };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MALAvatars;
