// ============================================================
// inputs.js
// ------------------------------------------------------------
// Mouse, Keyboard, _Controller, mobile_gestures input containers
// plus the getInput() string-based input resolver and KeyboardStick.
// All polling methods are tick-gated (see World.updateTick).
// ============================================================

// ============================================
// MOUSE
// ============================================
// Tracks raw position, pressed buttons, drag deltas, wheel
// deltas, and click/double-click state. Polling methods only
// report during a game tick.
class Mouse {
    static init() {
        if (Mouse.started) return;
        Mouse.started = true;
        Mouse.mice = 0;
    }

    constructor() {
        Mouse.init();
        if (Mouse.mice >= 1) {
            new Message("MouseError: Can only create 1 mouse container!");
            return;
        }
        Mouse.mice += 1;

        this.x = 0;
        this.y = 0;
        this.rawX = 0;
        this.rawY = 0;
        this.pressed = false;
        this.button = null;
        this.clicked = false;
        this.doubleClicked = false;
        this.lastClickTime = 0;
        this.clickCount = 0;
        this.pressedButtons = new Set();
        this.dragStart = { x: 0, y: 0, active: false };
        this.dragDelta = { dx: 0, dy: 0 };
        this.wheelDeltaX = 0;
        this.wheelDeltaY = 0;
        this.wheelDeltaZ = 0;
        this.insideCanvas = false;
        this.prevX = 0;
        this.prevY = 0;
        this.velocityX = 0;
        this.velocityY = 0;

        this.history = [];
        this.historyLength = 100;

        this.buttonMap = { 0: "left", 1: "middle", 2: "right" };

        this.offsetX = 0;
        this.offsetY = 0;

        // What made the last press: 'mouse', 'touch' or 'pen' (PointerEvent.pointerType).
        this.pointerType = "mouse";
        // Presses since the last tick (see beginTick): a tap whose down and up both land
        // between two ticks still reads as pressed for one tick.
        this._downSinceTick = new Set();
        this.tickPressed = new Set();
        this._lastTouchAt = -1e9;   // performance.now() of the last touch / pen pointer event

        this.setupEventListeners();
    }

    /**
     * Touch and pen go through Pointer Events: they fire the moment a finger lands or moves.
     * The mouse* events a browser makes up for a touch come only after the finger lifts (and,
     * on a page without a viewport meta tag, after its double-tap-zoom wait), which is where
     * the old delay between a tap and the mouse moving came from. Those made-up events are
     * skipped (_fromTouch). A real mouse keeps its mouse* events (they're never delayed, and
     * they report every button, which pointerdown doesn't while another button is held).
     */
    setupEventListeners() {
        window.addEventListener("mousemove", (e) => this.handleMouseMove(e));
        window.addEventListener("mousedown", (e) => this.handleMouseDown(e));
        window.addEventListener("mouseup", (e) => this.handleMouseUp(e));
        window.addEventListener("click", (e) => this.handleClick(e));
        window.addEventListener("dblclick", (e) => this.handleDoubleClick(e));
        window.addEventListener("contextmenu", (e) => e.preventDefault());
        window.addEventListener("wheel", (e) => this.handleWheel(e), { passive: false });
        window.addEventListener("mouseenter", (e) => this.handleMouseEnter(e));
        window.addEventListener("mouseleave", (e) => this.handleMouseLeave(e));
        if (typeof window.PointerEvent !== "undefined") {
            window.addEventListener("pointerdown", (e) => this.handlePointerDown(e));
            window.addEventListener("pointermove", (e) => this.handlePointerMove(e), { passive: true });
            window.addEventListener("pointerup", (e) => this.handlePointerUp(e));
            window.addEventListener("pointercancel", (e) => this.handlePointerUp(e));
        }
    }

    /** A mouse* event the browser made up for a touch (it comes late, after the touch already moved the mouse). */
    _fromTouch(e) {
        if (e && e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return true;
        return performance.now() - this._lastTouchAt < 1000;
    }

    /** Move the pointer to page (client) coordinates: rawX / rawY in canvas pixels, x / y in the world. */
    _moveTo(clientX, clientY) {
        // rawX / rawY: canvas pixels (p5's width / height), so they line up whatever the canvas's place or CSS size
        // (World.lockZoom, world.setUiScale); clientX / clientY: where it is on the page, so a resize can work them out again
        this.clientX = clientX;
        this.clientY = clientY;
        const c = typeof World !== "undefined" && World.clientToCanvas ? World.clientToCanvas(clientX, clientY) : { x: clientX, y: clientY };
        this.rawX = c.x;
        this.rawY = c.y;
        this.refresh();

        if (this.pressed) {
            this.dragStart.active = true;
            this.dragDelta = { dx: this.x - this.dragStart.x, dy: this.y - this.dragStart.y };
        }

        if (this.prevX !== 0 || this.prevY !== 0) {
            this.velocityX = this.x - this.prevX;
            this.velocityY = this.y - this.prevY;
        } else {
            this.velocityX = 0;
            this.velocityY = 0;
        }

        this.prevX = this.x;
        this.prevY = this.y;

        const cv = typeof World !== "undefined" ? World.canvas : null;
        this.insideCanvas = !!cv && this.rawX >= 0 && this.rawX <= cv.width && this.rawY >= 0 && this.rawY <= cv.height;
    }

    /** Works out x / y (the world point under the pointer, zoom included) again from rawX / rawY: the camera may have moved. */
    refresh() {
        const cam = typeof World !== "undefined" ? World.camera : null;
        if (cam && typeof cam.toWorld === "function") {
            const w = cam.toWorld(this.rawX, this.rawY);
            this.x = w.x;
            this.y = w.y;
        } else {
            this.x = this.rawX + (cam ? cam.x || 0 : 0);
            this.y = this.rawY + (cam ? cam.y || 0 : 0);
        }
    }

    _press(button) {
        this.pressed = true;
        this.button = button;
        this.pressedButtons.add(button);
        this._downSinceTick.add(button);
        let _mouseObject = {
            button: button,
            pressed: new Date().getTime(),
            released: -1,
        };
        _mouseObject.getHeld = () => {
            return _mouseObject.released - _mouseObject.pressed;
        };
        this.history.push(_mouseObject);
        if (this.history.length > this.historyLength) this.history.splice(0, this.history.length - this.historyLength);
        this.dragStart = { x: this.x, y: this.y, active: false };
        this.dragDelta = { dx: 0, dy: 0 };
    }

    _release(button) {
        this.pressedButtons.delete(button);
        this.pressed = this.pressedButtons.size > 0;
        const index = this.history.findIndex(g => g.button == button && g.released < 0);
        if (index >= 0) this.history[index].released = new Date().getTime();
        if (this.dragStart.active) this.dragStart.active = false;
    }

    /** Called by the World at the start of every tick: the presses since the last tick become this tick's. */
    beginTick() {
        this.tickPressed = this._downSinceTick;
        this._downSinceTick = new Set();
    }

    /** A button is down now, or was pressed since the last tick (a tap shorter than a tick). */
    isDown(button) {
        return this.pressedButtons.has(button) || this.tickPressed.has(button);
    }

    handleMouseMove(e) {
        if (!this._fromTouch(e)) this._moveTo(e.clientX, e.clientY);
        if (window.p5 && p5.instance) p5.instance._onmousemove(e);
    }

    handleMouseDown(e) {
        if (!this._fromTouch(e)) {
            this.pointerType = "mouse";
            this._moveTo(e.clientX, e.clientY);   // (where it was pressed, even if no mousemove came first)
            this._press(e.button);
        }
        if (window.p5 && p5.instance) p5.instance._onmousedown(e);
    }

    handleMouseUp(e) {
        if (!this._fromTouch(e)) this._release(e.button);
        if (window.p5 && p5.instance) p5.instance._onmouseup(e);
    }

    // ---- Touch / pen (Pointer Events). Only the first finger moves the mouse; mobile_gestures sees every finger. ----

    _touchPointer(e) {
        if (!e || e.pointerType === "mouse") return false;
        this._lastTouchAt = performance.now();
        return e.isPrimary !== false;
    }

    handlePointerDown(e) {
        if (!this._touchPointer(e)) return;
        this.pointerType = e.pointerType || "touch";
        this._moveTo(e.clientX, e.clientY);   // a touch has no move before it lands: the position comes with the press
        this._press(e.button > 0 ? e.button : 0);
    }

    handlePointerMove(e) {
        if (!this._touchPointer(e)) return;
        this._moveTo(e.clientX, e.clientY);
    }

    handlePointerUp(e) {
        if (!this._touchPointer(e)) return;
        if (e.type === "pointerup") this._moveTo(e.clientX, e.clientY);
        this._release(e.button > 0 ? e.button : 0);
    }

    handleClick(e) {
        this.clicked = true;
        this.clickCount++;

        const currentTime = Date.now();
        if (currentTime - this.lastClickTime < 300) this.doubleClicked = true;
        this.lastClickTime = currentTime;

        setTimeout(() => {
            this.clicked = false;
            this.doubleClicked = false;
        }, 100);

        if (window.p5 && p5.instance) p5.instance._onclick(e);
    }

    handleDoubleClick(e) {
        this.doubleClicked = true;
        if (window.p5 && p5.instance) p5.instance._ondblclick(e);
    }

    handleWheel(e) {
        this.wheelDeltaX = e.deltaX;
        this.wheelDeltaY = e.deltaY;
        this.wheelDeltaZ = e.deltaZ;
        e.preventDefault();
        if (window.p5 && p5.instance) p5.instance._onwheel(e);
    }

    handleMouseEnter(e) { this.insideCanvas = true; }

    handleMouseLeave(e) {
        this.insideCanvas = false;
        if (this.dragStart.active) {
            this.dragStart.active = false;
            this.dragDelta = { dx: 0, dy: 0 };
        }
    }

    isPressed(button = null) {
        // Tick-gated: only report during a tick.
        if (!World.updateTick) return false;
        if (button !== null) {
            if (typeof button === "string") return this.isDown(this.getButtonIndex(button));
            return this.isDown(button);
        }
        return this.pressed || this.tickPressed.size > 0;
    }

    getPressedButton() {
        if (this.button !== null) {
            return { index: this.button, name: this.buttonMap[this.button] || "unknown" };
        }
        return null;
    }

    getPressedButtons() {
        const buttons = [];
        this.pressedButtons.forEach((buttonIndex) => {
            buttons.push({ index: buttonIndex, name: this.buttonMap[buttonIndex] || "unknown" });
        });
        return buttons;
    }

    wasClicked() { return this.clicked; }
    wasDoubleClicked() { return this.doubleClicked; }
    getClickCount() { return this.clickCount; }
    isDragging() { return this.dragStart.active && this.pressed; }
    getDragDelta() { return { ...this.dragDelta }; }

    getDragStartPosition() {
        if (this.dragStart.active) return { x: this.dragStart.x, y: this.dragStart.y };
        return null;
    }

    getWheelDelta() {
        return { deltaX: this.wheelDeltaX, deltaY: this.wheelDeltaY, deltaZ: this.wheelDeltaZ };
    }

    wasWheelScrolled() {
        return this.wheelDeltaY !== 0 || this.wheelDeltaX !== 0 || this.wheelDeltaZ !== 0;
    }

    getWheelDirection() {
        if (this.wheelDeltaY > 0) return "down";
        if (this.wheelDeltaY < 0) return "up";
        if (this.wheelDeltaX > 0) return "right";
        if (this.wheelDeltaX < 0) return "left";
        return "none";
    }

    getVelocity() { return { vx: this.velocityX || 0, vy: this.velocityY || 0 }; }

    getButtonIndex(buttonName) {
        const buttonMap = { left: 0, middle: 1, right: 2, back: 3, forward: 4 };
        return buttonMap[buttonName.toLowerCase()] ?? -1;
    }

    reset() {
        this.pressed = false;
        this.button = null;
        this.clicked = false;
        this.doubleClicked = false;
        this.pressedButtons.clear();
        this._downSinceTick.clear();
        this.tickPressed = new Set();
        this.dragStart.active = false;
        this.dragDelta = { dx: 0, dy: 0 };
        this.wheelDeltaX = 0;
        this.wheelDeltaY = 0;
        this.wheelDeltaZ = 0;
    }

    instanceClick(condition, fn, btn = 'left'){
        let b = this.buttonMap.includes(btn);
        let fail = false;
        //Make sure parameters are valid 
        if(!b){
            new Message(`Button "${btn}" isn't valid!`);
            fail = true;
        }
        //testing if the condition parameter is a function makes it return false, even tho its true

        // if(typeof condition != 'funcion'){
        //     new Message(`Condition parameter isn't a function: ${typeof condition}`);
        //     fail = true;
        // }else if(typeof condition() == 'boolean'){
        //     new Message(`Condition callback doesn't return a boolean`);
        //     fail = true;
        // }
        if(typeof fn != 'function'){
            new Message(`callback parameter isn't a function`);
            fail = true;
        }
        if(fail)return null;



        let toggled = true;
        let time = -1;
        
        return (...args)=>{
            const ermm = condition();
            //is mouse button pressed?
            const pressed = this.getPressedButtons().filter(e => e.index == b).length > 0;
            
            //when pressed and condition isn't met, dont set time and toggle off
            if(pressed && !ermm){
                toggled = false;
            }else
            //when condition is met and mouse isnt pressed
            if(!pressed && ermm){
                if(!toggled)
                    time = new Date().getTime();
                
                toggled = true;
                
            }
            //mouse button history of the wanted button
            const history = this.history.filter(e => e.button == b);
            if(history.length > 1){
                //if mouse pressed again, after inital press: run callback
                if(history[history.length-1].released > time && ermm){
                    return fn(...args);
                }
            }

        }
    }

}

// ============================================
// KEYBOARD
// ============================================
// Tracks per-key press/release timestamps + keyStates used by
// keyTyped() for OS-style key-repeat behavior.
class Keyboard {
    static init() {
        if (Keyboard.started) return;
        Keyboard.length = 0;
        Keyboard.started = true;
    }

    constructor() {
        this.keys = {};
        this.typedBuffer = "";
        this.nonTypingKeys = [
            'shift', 'control', 'alt', 'meta', 'escape', 'tab', 'capslock',
            'arrowup', 'arrowdown', 'arrowleft', 'arrowright',
            'enter', 'backspace', 'delete'
        ];

        this.keyStates = {};
        this.initialDelay = 300; // ms before key repeat starts
        this.repeatRate = 20;    // ms between repeats

        // Raw key events for text entry (the debug console). Every keydown
        // (including OS auto-repeat) and paste is queued here; drainEvents()
        // hands them over once per tick, so fast typing never drops chars.
        this.eventQueue = [];
        // While true, keys the page would normally act on (Tab, /, Backspace,
        // arrows...) are swallowed. Ctrl/Meta combos are left alone so paste works.
        this.capture = false;

        this.setupEventListeners();
    }

    _queueEvent(ev) {
        if (this.eventQueue.length >= 256) this.eventQueue.shift();
        this.eventQueue.push(ev);
    }

    /** Returns and clears the queued key events since the last call. */
    drainEvents() {
        const q = this.eventQueue;
        this.eventQueue = [];
        return q;
    }

    setupEventListeners() {
        window.addEventListener('keydown', (e) => this.handleKeyDown(e));
        window.addEventListener('keyup', (e) => this.handleKeyUp(e));
        window.addEventListener('blur', (e) => this.handleBlur(e));
        window.addEventListener('paste', (e) => {
            const t = e.clipboardData && e.clipboardData.getData('text');
            if (t) this._queueEvent({ type: 'paste', text: t });
            if (this.capture) e.preventDefault();
        });
    }

    handleKeyDown(e) {
        this._queueEvent({
            type: 'down', key: e.key, code: e.code, repeat: e.repeat,
            ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, meta: e.metaKey
        });
        if (this.capture && !e.ctrlKey && !e.metaKey && !/^F\d+$/.test(e.key)) e.preventDefault();

        const key = e.key == ' ' ? 'space' : e.key;
        const lowerKey = key.toLowerCase();
        let ck = this.keys[lowerKey];
        let keyObject;

        if (ck !== undefined) {
            if (!ck.pressed) {
                ck.timeStamp.pressed = new Date().getTime();
                this.keyStates[lowerKey] = {
                    hasOutputInitial: false,
                    lastOutputTime: new Date().getTime(),
                    phase: 'initial'
                };
            }
            ck.pressed = true;
            keyObject = ck;
        } else {
            keyObject = {
                key: lowerKey,
                originalKey: key,
                held: e.repeat,
                pressed: true,
                timeStamp: { pressed: new Date().getTime(), released: -1 },
            };
            keyObject.getHeld = function(){
                return (keyObject.timeStamp.released > keyObject.timeStamp.pressed ? keyObject.timeStamp.released : new Date().getTime()) - keyObject.timeStamp.pressed
            }
            keyObject.getClicked = function(time = 200){
                return keyObject.timeStamp.released + time >= new Date().getTime();
            }
            this.keyStates[lowerKey] = {
                hasOutputInitial: false,
                lastOutputTime: new Date().getTime(),
                phase: 'initial'
            };
        }
        this.keys[lowerKey] = keyObject;
    }

    handleKeyUp(e) {
        const lowerKey = e.key == ' ' ? 'space' : e.key.toLowerCase();
        let ck = this.keys[lowerKey];
        let keyObject;
        if (ck !== undefined) {
            if (ck.timeStamp.pressed > ck.timeStamp.released) ck.timeStamp.released = new Date().getTime();
            ck.pressed = false;
            keyObject = ck;
        } else {
            keyObject = {
                key: lowerKey,
                held: e.repeat,
                pressed: false,
                timeStamp: { pressed: -1, released: new Date().getTime() }
            };
        }
        this.keys[lowerKey] = keyObject;
        delete this.keyStates[lowerKey];
    }

    handleBlur(e) {
        for (let K in this.keys) {
            let k = this.keys[K];
            k.pressed = false;
            if(k.timeStamp.pressed > k.timeStamp.released)k.timeStamp.released = new Date().getTime();
            delete this.keyStates[K];
        }
    }

    keyPressed() {
        if (!World.updateTick) return false;
        if (arguments.length == 1) {
            return (this.keys[arguments[0]] != undefined) ? this.keys[arguments[0]].pressed : false;
        }
        return false;
    }

    keyReset(k) {
        try { this.keys[k].pressed = false; return true; }
        catch (e) { return false; }
    }

    keyFunction(k) {
        if (!World.updateTick) return k ? false : {};
        if (!k) {
            let list = {};
            this.nonTypingKeys.forEach(f => {
                let _k = this.keys[f];
                if (_k) list[f] = _k.pressed;
            });
            return list;
        } else if (typeof k == "string") {
            let r = this.keys[k] ? this.keys[k].pressed : false;
            this.keyReset(k);
            return r;
        }
        return false;
    }

    keyTyped() {
        if (!World.updateTick) return "";
        let currentTime = new Date().getTime();
        let shiftHeld = this.keyPressed('shift');

        let pressedKey = null;
        let pressedKeyName = null;
        for (let keyName in this.keys) {
            let k = this.keys[keyName];
            if (!k.pressed) continue;
            if (this.nonTypingKeys.includes(k.key)) continue;
            pressedKey = k;
            pressedKeyName = keyName;
            break;
        }

        if (pressedKey === null) return "";

        let char = pressedKey.key;
        if (shiftHeld) char = char.toUpperCase();

        let state = this.keyStates[pressedKeyName];
        if (!state) {
            this.keyStates[pressedKeyName] = {
                hasOutputInitial: false,
                lastOutputTime: currentTime,
                phase: 'initial'
            };
            state = this.keyStates[pressedKeyName];
        }

        let shouldOutput = false;
        if (!state.hasOutputInitial) {
            state.hasOutputInitial = true;
            state.lastOutputTime = currentTime;
            shouldOutput = true;
        } else {
            let timeSinceLastOutput = currentTime - state.lastOutputTime;
            if (state.phase === 'initial') {
                if (timeSinceLastOutput >= this.initialDelay) {
                    state.phase = 'repeating';
                    state.lastOutputTime = currentTime;
                    shouldOutput = true;
                }
            } else if (state.phase === 'repeating') {
                if (timeSinceLastOutput >= this.repeatRate) {
                    state.lastOutputTime = currentTime;
                    shouldOutput = true;
                }
            }
        }

        return shouldOutput ? char : "";
    }

    resetKeyState(keyName) { delete this.keyStates[keyName]; }
    getKey(k) { return this.keys[k] ? this.keys[k] : null; }

    held(k) {
        if (!this.keys[k]) return 0;
        let key = this.keys[k];
        if (key.timeStamp.pressed > key.timeStamp.released) {
            return (new Date().getTime() - key.timeStamp.pressed) / 1000;
        }
        return (key.timeStamp.released - key.timeStamp.pressed) / 1000;
    }
}

// ============================================
// CONTROLLER
// ============================================
// Wraps navigator.getGamepads() with a friendlier button/axis map.
class _Controller {
    constructor() {
        this.index = 0;
        this.buttons = [];
        this.axes = [];
        this.connected = false;
        this.id = "";
        this.axisMap = {
            left:  { horizontal: 0, vertical: 1 },
            right: { horizontal: 2, vertical: 3 }
        };
        this.buttonMap = {
            select: 0, back: 1, primary: 2, secondary: 3,
            leftbumber: 4, rightbumber: 5, lefttrigger: 6, righttrigger: 7,
            view: 8, menu: 9, leftstick: 10, rightstick: 11,
            up: 12, down: 13, left: 14, right: 15,
            bumber: { left: 4, right: 5 },
            stick:  { left: 10, right: 11 },
            trigger:{ left: 6, right: 7 },
            dPad:   { up: 12, down: 13, left: 14, right: 15 }
        };
        this.setupListeners();
    }

    setupListeners() {
        window.addEventListener("gamepadconnected", (e) => {
            console.debug("Controller connected!");
            this.updateController(e.gamepad);
        });
        window.addEventListener("gamepaddisconnected", (e) => {
            console.log("Controller disconnected");
            this.connected = false;
        });
    }

    update() {
        const gamepads = navigator.getGamepads();
        if (gamepads[this.index]) this.updateController(gamepads[this.index]);

        // Rebuild maps (in case we want to allow runtime remapping later).
        this.axisMap = {
            left:  { horizontal: 0, vertical: 1 },
            right: { horizontal: 2, vertical: 3 }
        };
        this.buttonMap = {
            select: 0, back: 1, primary: 2, secondary: 3,
            leftbumber: 4, rightbumber: 5, lefttrigger: 6, righttrigger: 7,
            view: 8, menu: 9, leftstick: 10, rightstick: 11,
            up: 12, down: 13, left: 14, right: 15,
            bumber: { left: 4, right: 5 },
            stick:  { left: 10, right: 11 },
            trigger:{ left: 6, right: 7 },
            dPad:   { up: 12, down: 13, left: 14, right: 15 }
        };
    }

    updateController(gp) {
        this.connected = true;
        this.id = gp.id;

        if (this.buttons.length <= 0) {
            this.buttons = gp.buttons.map((b) => ({
                pressed: b.pressed,
                value: b.value,
                _press: b.pressed,
                timeStamp: { pressed: -1, released: 0 }
            }));
        } else {
            for (let i in this.buttons) {
                let b = this.buttons[i];
                let rb = gp.buttons[i];
                b.pressed = rb.pressed;
                b.value = rb.value;
                if (b.pressed && !b._press) {
                    b._press = true;
                    b.timeStamp.pressed = World.currentTime;
                } else if (!b.pressed && b._press) {
                    b.timeStamp.released = World.currentTime;
                    b._press = false;
                }
            }
        }

        this.axes = [...gp.axes];
    }

    getButton(name) {
        const btnMap = {
            "select": 0, "back": 1, "primary": 2, "secondary": 3,
            "leftbumber": 4, "rightbumber": 5, "lefttrigger": 6, "righttrigger": 7,
            "view": 8, "menu": 9, "leftstick": 10, "rightstick": 11,
            "up": 12, "down": 13, "left": 14, "right": 15,
            "bumber": { "left": 4, "right": 5 },
            "stick":  { "left": 10, "right": 11 },
            "trigger":{ "left": 6, "right": 7 },
            "dpad":   { "up": 12, "down": 13, "left": 14, "right": 15 }
        };
        const list = name.split(":");
        let btn;

        if (list.length == 1) btn = btnMap[name.toLowerCase()];
        else if (list.length > 1) {
            btn = btnMap[list[0]];
            if (btn != undefined) btn = btn[list[1]];
        }

        if (btn !== undefined && this.buttons[btn]) return this.buttons[btn].pressed;
        return null;
    }

    getStick(axisIndex) {
        if (typeof axisIndex == "number") return this.axes[axisIndex] || 0;
        else if (typeof axisIndex == "string") {
            if (/left/gi.test(axisIndex))  return { x: this.axes[0], y: this.axes[1] };
            if (/right/gi.test(axisIndex)) return { x: this.axes[2], y: this.axes[3] };
        }
        return { x: 0, y: 0 };
    }

    getButtonValue(buttonIndex) { return this.buttons[buttonIndex]?.value || 0; }
    isButtonPressed(buttonIndex) { return this.buttons[buttonIndex]?.pressed || false; }
}

// ============================================
// MOBILE GESTURES
// ============================================
/**
 * mobile_gestures: what fingers do on a touch screen, through Pointer Events (touch and pen;
 * the mouse too with `includeMouse = true`, to try gestures on a computer). The World makes
 * one (world.gestures, also window.gestures) and calls beginTick() at the start of every tick.
 *
 * Events: each lasts for the one tick after it happened (gestures.events, event(type)):
 *   press       a finger landed                       release     a finger lifted
 *   tap         a quick touch that didn't move (every tap, even the first of a double tap)
 *   singletap   a tap with no second press right after it (comes doubleTapTime ms after the tap)
 *   doubletap   two taps close together               hold        held still for holdTime ms (a long press)
 *   swipe       a quick stroke: direction 'left' | 'right' | 'up' | 'down'
 *   dragstart / dragend   one finger started / stopped moving
 *   pinchstart / pinchend two fingers started / stopped
 * A double tap's second press has to start within doubleTapTime of the first tap's release, within doubleTapSlop of it;
 * the first tap's singletap waits while that press is down. Let go as a tap, it's a doubletap; if it moves, is held or
 * another finger joins, the first tap is dropped (no singletap: the finger is doing something else there now).
 * States (any time): touches (Map of fingers), count, primary, drag { active, dx, dy, ... },
 * pinch { active, scale, delta, x, y }, axis('x' | 'y').
 * Every event has x / y (canvas pixels, like mouse.rawX), wx / wy (the world point under it
 * when it happened, so a singletap still names the right spot after the camera moved) and time.
 * gestures.on('swipe', fn) also calls fn(event) the moment one happens.
 *
 * getInput reads them as "mobile@<gesture>[:<attribute>]" (see _resolveMobileInput):
 *   mobile@tap  mobile@singletap  mobile@doubletap  mobile@hold  mobile@press  mobile@release
 *   mobile@swipe  mobile@swipe:left / right / up / down
 *   mobile@touch (a finger is down)  mobile@touch:count  mobile@touch:held[5] (held 0.5 s)
 *   mobile@drag  mobile@drag:x / y (-1..1)  mobile@drag:left / right / up / down  mobile@drag:dist / delta / start
 *   mobile@pinch  mobile@pinch:scale  mobile@pinch:delta  mobile@pinch:in / out
 *   any event: :x  :y  :position  :world  :count; swipes also :direction  :dist  :speed
 * Distances are CSS pixels, so they feel the same on every screen, UI scale and page zoom.
 */
class mobile_gestures {
    static init() {
        if (mobile_gestures.started) return;
        mobile_gestures.started = true;
    }

    constructor(options = {}) {
        mobile_gestures.init();
        // ---- Thresholds (distances in CSS px, times in ms) ----
        this.tapSlop = 12;          // a finger that moves less than this is still a tap / hold
        this.holdTime = 450;        // held still this long: 'hold' (a long press)
        this.doubleTapTime = 250;   // a second press this soon after a tap is let go may make a 'doubletap'; without one, 'singletap' comes this long after the tap
                                    // (0: every tap is a singletap at once, and there are no double taps)
        this.doubleTapSlop = 40;    // ...and it lands this close to the first
        this.swipeDistance = 50;    // a swipe goes at least this far
        this.swipeTime = 350;       // ...in at most this long
        this.dragRadius = 80;       // drag:x / drag:y reach -1 / 1 this far from where the drag started
        this.dragDeadzone = 0.25;   // drag:left / right / up / down count past this share of dragRadius
        this.includeMouse = false;  // true: the mouse's left button counts as a finger
        this.filter = null;         // (x, y, event) => false: a touch that starts there (canvas px) is ignored, e.g. over a game's HUD
        Object.assign(this, options);

        this.touches = new Map();   // pointerId -> { id, type, x, y, startX, startY, cx, cy, startT, moved, held, multi }
        this.events = [];           // this tick's events
        this._pending = [];         // events since the last tick
        this._lastTap = null;       // a tap waiting to see if a second one comes
        this._listeners = {};
        this.drag = { active: false, id: null, startX: 0, startY: 0, x: 0, y: 0, dx: 0, dy: 0, cdx: 0, cdy: 0,
                      deltaX: 0, deltaY: 0, _tickX: 0, _tickY: 0, startCX: 0, startCY: 0 };
        this.pinch = { active: false, startDist: 1, scale: 1, delta: 1, _tickScale: 1, x: 0, y: 0 };
        if (typeof window !== 'undefined' && typeof window.PointerEvent !== 'undefined') this.setupEventListeners();
    }

    setupEventListeners() {
        window.addEventListener('pointerdown', (e) => this.handleDown(e));
        window.addEventListener('pointermove', (e) => this.handleMove(e), { passive: true });
        window.addEventListener('pointerup', (e) => this.handleUp(e));
        window.addEventListener('pointercancel', (e) => this.handleUp(e));
    }

    // ---------- reading ----------

    /** Fingers on the screen (the ones the filter let through). */
    get count() { return this.touches.size; }
    /** The first finger still down, or null. */
    get primary() { for (const t of this.touches.values()) return t; return null; }
    /** The last event of a type this tick, or null. */
    event(type) {
        for (let i = this.events.length - 1; i >= 0; i--) if (this.events[i].type === type) return this.events[i];
        return null;
    }
    /** Every event of a type this tick. */
    eventsOf(type) { return this.events.filter(e => e.type === type); }
    /** The drag as a stick: 'x' / 'y', -1..1 (dragRadius CSS px from where it started = 1; down is +y). */
    axis(which) {
        const d = this.drag;
        if (!d.active) return 0;
        const v = (which === 'y' ? d.cdy : d.cdx) / (this.dragRadius || 1);
        return Math.max(-1, Math.min(1, v));
    }
    /** Calls fn(event) the moment an event of this type happens (outside the tick). */
    on(type, fn) { (this._listeners[type] || (this._listeners[type] = [])).push(fn); return this; }
    off(type, fn) { const l = this._listeners[type]; if (l) { const i = l.indexOf(fn); if (i > -1) l.splice(i, 1); } return this; }

    /** Called by the World at the start of every tick: the events since the last tick become this tick's. */
    beginTick() {
        const now = performance.now();
        for (const t of this.touches.values()) {   // a long press: still, for holdTime
            if (!t.held && !t.moved && !t.multi && now - t.startT >= this.holdTime) {
                t.held = true;
                this._emit('hold', t, { duration: (now - t.startT) / 1000 });
            }
        }
        const last = this._lastTap;
        if (last) {
            const next = last.next != null ? this.touches.get(last.next) : null;   // a press that may be its second tap
            if (last.next != null && (!next || next.moved || next.held || next.multi)) this._lastTap = null;   // it became something else
            else if (!next && now - last.time > this.doubleTapTime) this._flushSingle();
        }
        this.events = this._pending;
        this._pending = [];
        const d = this.drag, p = this.pinch;
        d.deltaX = d.x - d._tickX; d.deltaY = d.y - d._tickY;
        d._tickX = d.x; d._tickY = d.y;
        p.delta = p._tickScale ? p.scale / p._tickScale : 1;
        p._tickScale = p.scale;
    }

    /** Forget every finger and event (e.g. when a menu takes over the screen). */
    reset() {
        this.touches.clear();
        this.events = []; this._pending = []; this._lastTap = null;
        this.drag.active = false; this.drag.id = null; this.drag.dx = this.drag.dy = this.drag.cdx = this.drag.cdy = 0;
        this.pinch.active = false; this.pinch.scale = 1; this.pinch._tickScale = 1; this.pinch.delta = 1;
    }

    // ---------- events ----------

    _accepts(e) {
        return e.pointerType === 'touch' || e.pointerType === 'pen' || (this.includeMouse && e.pointerType === 'mouse');
    }
    _canvas(cx, cy) {
        return (typeof World !== 'undefined' && World.clientToCanvas) ? World.clientToCanvas(cx, cy) : { x: cx, y: cy };
    }
    _world(x, y) {
        const cam = typeof World !== 'undefined' ? World.camera : null;
        return cam && typeof cam.toWorld === 'function' ? cam.toWorld(x, y) : { x, y };
    }
    _emit(type, at, extra) {
        const ev = { type, x: at.x, y: at.y, time: performance.now() };
        const w = this._world(ev.x, ev.y);
        ev.wx = w.x; ev.wy = w.y;
        if (extra) Object.assign(ev, extra);
        this._pending.push(ev);
        const l = this._listeners[type];
        if (l) l.slice().forEach(fn => { try { fn(ev); } catch (err) { console.error(err); } });
        return ev;
    }

    handleDown(e) {
        if (!this._accepts(e)) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const c = this._canvas(e.clientX, e.clientY);
        if (typeof this.filter === 'function' && this.filter(c.x, c.y, e) === false) return;
        const t = { id: e.pointerId, type: e.pointerType, startCX: e.clientX, startCY: e.clientY, cx: e.clientX, cy: e.clientY,
                    startX: c.x, startY: c.y, x: c.x, y: c.y, startT: performance.now(), moved: false, held: false, multi: false };
        this.touches.set(e.pointerId, t);
        const last = this._lastTap;   // soon after a tap and near it: maybe the second tap (the first one's singletap waits for it)
        if (last && last.next == null && this.doubleTapTime > 0 && t.startT - last.time <= this.doubleTapTime
            && Math.hypot(t.cx - last.cx, t.cy - last.cy) <= this.doubleTapSlop) last.next = t.id;
        if (this.touches.size > 1) {   // two fingers: a pinch, not a tap / hold / swipe / drag
            for (const o of this.touches.values()) o.multi = true;
            this._endDrag(null);
            this._startPinch();
        }
        this._emit('press', t, { count: this.touches.size });
    }

    handleMove(e) {
        const t = this.touches.get(e.pointerId);
        if (!t) return;
        t.cx = e.clientX; t.cy = e.clientY;
        const c = this._canvas(e.clientX, e.clientY);
        t.x = c.x; t.y = c.y;
        if (!t.moved && Math.hypot(t.cx - t.startCX, t.cy - t.startCY) > this.tapSlop) {
            t.moved = true;
            if (!t.multi && this.touches.size === 1) this._startDrag(t);
        }
        if (this.drag.active && this.drag.id === t.id) this._updateDrag(t);
        if (this.pinch.active) this._updatePinch();
    }

    handleUp(e) {
        const t = this.touches.get(e.pointerId);
        if (!t) return;
        this.touches.delete(e.pointerId);
        if (e.type === 'pointercancel') {   // the browser took the touch over: no tap, swipe or hold from it
            if (this.drag.id === t.id) this._endDrag(t);
            if (this.pinch.active && this.touches.size < 2) this._endPinch();
            return;
        }
        t.cx = e.clientX; t.cy = e.clientY;
        const c = this._canvas(e.clientX, e.clientY);
        t.x = c.x; t.y = c.y;
        const now = performance.now(), dur = now - t.startT;
        const dcx = t.cx - t.startCX, dcy = t.cy - t.startCY, dist = Math.hypot(dcx, dcy);
        if (!t.multi) {
            if (!t.moved && !t.held) this._tap(t, now);
            else if (t.moved && dur <= this.swipeTime && dist >= this.swipeDistance) {
                const direction = Math.abs(dcx) >= Math.abs(dcy) ? (dcx < 0 ? 'left' : 'right') : (dcy < 0 ? 'up' : 'down');
                this._emit('swipe', t, { direction, dx: t.x - t.startX, dy: t.y - t.startY, distance: dist, speed: dist / Math.max(1, dur) * 1000 });
            }
        }
        if (this.drag.active && this.drag.id === t.id) this._endDrag(t);
        if (this.pinch.active && this.touches.size < 2) this._endPinch();
        this._emit('release', t, { duration: dur / 1000, count: this.touches.size });
    }

    _tap(t, now) {
        this._emit('tap', t);
        const last = this._lastTap;
        if (last && last.next === t.id) {   // the second tap: it started in time and near the first one (handleDown)
            this._lastTap = null;
            this._emit('doubletap', t);
            return;
        }
        if (last) this._flushSingle();   // a tap somewhere else: the one waiting was a single tap
        if (!(this.doubleTapTime > 0)) { this._emit('singletap', t); return; }
        const w = this._world(t.x, t.y);   // where it was tapped in the world now, not when the wait is over
        this._lastTap = { x: t.x, y: t.y, cx: t.cx, cy: t.cy, wx: w.x, wy: w.y, time: now };
    }
    _flushSingle() {
        const l = this._lastTap;
        this._lastTap = null;
        if (l) this._emit('singletap', l, { wx: l.wx, wy: l.wy, tappedAt: l.time });
    }

    _startDrag(t) {
        const d = this.drag;
        Object.assign(d, { active: true, id: t.id, startX: t.startX, startY: t.startY, startCX: t.startCX, startCY: t.startCY, _tickX: t.startX, _tickY: t.startY });
        this._updateDrag(t);
        this._emit('dragstart', { x: t.startX, y: t.startY });
    }
    _updateDrag(t) {
        const d = this.drag;
        d.x = t.x; d.y = t.y;
        d.dx = t.x - d.startX; d.dy = t.y - d.startY;
        d.cdx = t.cx - d.startCX; d.cdy = t.cy - d.startCY;
    }
    _endDrag(t) {
        const d = this.drag;
        if (!d.active) return;
        d.active = false;
        if (t) this._emit('dragend', t, { dx: d.dx, dy: d.dy });
        d.id = null;
        d.dx = d.dy = d.cdx = d.cdy = 0;
    }

    _pair() {
        const a = [...this.touches.values()];
        return a.length >= 2 ? [a[0], a[1]] : null;
    }
    _startPinch() {
        const p = this._pair();
        if (!p) return;
        const dist = Math.hypot(p[0].cx - p[1].cx, p[0].cy - p[1].cy) || 1;
        Object.assign(this.pinch, { active: true, startDist: dist, scale: 1, _tickScale: 1, delta: 1 });
        this._updatePinch();
        this._emit('pinchstart', this.pinch);
    }
    _updatePinch() {
        const p = this._pair(), P = this.pinch;
        if (!p) return;
        P.scale = (Math.hypot(p[0].cx - p[1].cx, p[0].cy - p[1].cy) || 1) / P.startDist;
        P.x = (p[0].x + p[1].x) / 2; P.y = (p[0].y + p[1].y) / 2;
    }
    _endPinch() {
        const P = this.pinch;
        if (!P.active) return;
        P.active = false;
        this._emit('pinchend', P, { scale: P.scale });
        P.scale = 1; P._tickScale = 1;
    }

    // ---------- getInput ----------

    /** An event's field for getInput ("mobile@tap:x"); `ev` null gives the neutral value. */
    static _field(ev, name) {
        switch (name) {
            case 'x': return ev ? ev.x : 0;
            case 'y': return ev ? ev.y : 0;
            case 'position': return ev ? { x: ev.x, y: ev.y } : { x: 0, y: 0 };
            case 'world': return ev ? { x: ev.wx, y: ev.wy } : { x: 0, y: 0 };
            case 'dist': return ev ? { x: ev.dx || 0, y: ev.dy || 0 } : { x: 0, y: 0 };
            case 'direction': return ev ? ev.direction || null : null;
            case 'speed': return ev ? ev.speed || 0 : 0;
            case 'duration': return ev ? ev.duration || 0 : 0;
            case 'scale': return ev ? ev.scale || 1 : 1;
        }
        return null;
    }

    /** "mobile@<control>:<attr>" (attr parsed by _parseAttribute, or null). */
    read(control, attr) {
        const name = attr ? attr.name : null;
        const DIRS = ['left', 'right', 'up', 'down'];
        const EVENTS = ['tap', 'singletap', 'doubletap', 'hold', 'press', 'release', 'swipe', 'dragstart', 'dragend', 'pinchstart', 'pinchend'];
        if (EVENTS.includes(control)) {
            let list = this.eventsOf(control);
            if (control === 'swipe' && DIRS.includes(name)) return list.some(e => e.direction === name);
            if (!name || name === 'pressed') return list.length > 0;
            if (name === 'count') return list.length;
            return mobile_gestures._field(list[list.length - 1] || null, name);
        }
        if (control === 'touch') {
            const t = this.primary, n = this.count;
            if (!name) return n > 0;
            if (name === 'pressed' || name === 'held') {
                const held = t ? (performance.now() - t.startT) / 1000 : 0;
                return _resolvePressedHeld('mobile:touch', n > 0, attr, held);
            }
            if (name === 'count') return n;
            if (name === 'start') return t ? { x: t.startX, y: t.startY } : { x: 0, y: 0 };
            if (name === 'world') { if (!t) return { x: 0, y: 0 }; const w = this._world(t.x, t.y); return { x: w.x, y: w.y }; }
            return mobile_gestures._field(t, name);
        }
        if (control === 'drag') {
            const d = this.drag;
            if (!name || name === 'pressed') return d.active;
            if (name === 'x' || name === 'horizontal') return this.axis('x');
            if (name === 'y' || name === 'vertical') return this.axis('y');
            if (name === 'axis') return { x: this.axis('x'), y: this.axis('y') };
            if (name === 'dist') return d.active ? { x: d.dx, y: d.dy } : { x: 0, y: 0 };
            if (name === 'delta') return { x: d.deltaX, y: d.deltaY };
            if (name === 'start') return d.active ? { x: d.startX, y: d.startY } : { x: 0, y: 0 };
            if (name === 'position') return d.active ? { x: d.x, y: d.y } : { x: 0, y: 0 };
            if (DIRS.includes(name)) {
                const dz = this.dragDeadzone;
                return name === 'left' ? this.axis('x') < -dz : name === 'right' ? this.axis('x') > dz
                     : name === 'up' ? this.axis('y') < -dz : this.axis('y') > dz;
            }
            return null;
        }
        if (control === 'pinch') {
            const P = this.pinch;
            if (!name || name === 'pressed') return P.active;
            if (name === 'scale') return P.active ? P.scale : 1;
            if (name === 'delta') return P.delta;
            if (name === 'in') return P.active && P.delta < 0.999;    // the fingers are closing
            if (name === 'out') return P.active && P.delta > 1.001;   // ...or spreading
            if (name === 'x' || name === 'y' || name === 'position') return mobile_gestures._field(P.active ? P : null, name);
            return null;
        }
        return null;
    }
}

// ============================================
// getInput() — STRING-BASED INPUT RESOLVER
// ============================================
// Syntax: <domain>@<control>:<attribute>[<params>]
// Domains: mouse, key/keyboard, stick, trigger, bumper, dpad, button, mobile, default.
// mobile@<gesture>[:attr] reads touch gestures (mobile_gestures): mobile@tap, mobile@swipe:left, mobile@drag:x ...
// Attributes: pressed[count,time], held[time], x, y, horizontal, vertical, axis, start, dist.
//
// getInput keeps its own bookkeeping (per-input id -> press
// start / press history) because the Mouse class doesn't track
// per-button timestamps and no class tracks "pressed N times in
// the last M seconds". It updates on every query, so accuracy is
// tied to how often the script queries the same string - for a
// per-tick script that's once per tick.

getInput._pressStart = getInput._pressStart || {};
getInput._pressHistory = getInput._pressHistory || {};
getInput._wasPressed = getInput._wasPressed || {};

function _inputTrackEdge(id, isPressedNow) {
    const now = Date.now();
    const was = getInput._wasPressed[id] || false;
    if (isPressedNow && !was) {
        getInput._pressStart[id] = now;
        (getInput._pressHistory[id] || (getInput._pressHistory[id] = [])).push(now);
    } else if (!isPressedNow && was) {
        delete getInput._pressStart[id];
    }
    getInput._wasPressed[id] = isPressedNow;
}

function _inputHeldDuration(id, isPressedNow) {
    if (!isPressedNow || getInput._pressStart[id] === undefined) return 0;
    return (Date.now() - getInput._pressStart[id]) / 1000;
}

function _inputPressedCountWithin(id, count, windowSeconds) {
    const now = Date.now();
    console.log('found');
    let hist = (getInput._pressHistory[id] || []).filter((t) => now - t <= windowSeconds * 1000);
    getInput._pressHistory[id] = hist;
    return hist.length >= count;
}

function _resolvePressedHeld(id, isPressedNow, attr, heldDuration) {
    _inputTrackEdge(id, isPressedNow);
    if (attr.name === 'pressed') {
        if (attr.params.length >= 2) {
            return _inputPressedCountWithin(id, attr.params[0], attr.params[1] / 10);
        }
        return isPressedNow;
    }
    if (attr.name === 'held') {
        const duration = heldDuration !== undefined ? heldDuration : _inputHeldDuration(id, isPressedNow);
        if (attr.params.length >= 1) return duration >= (attr.params[0] / 10);
        return duration;
    }
    return null;
}

function _parseAttribute(attrRaw) {
    if (attrRaw === null || attrRaw === undefined) return null;
    let m = attrRaw.trim().match(/^([a-zA-Z]+)(?:\[([^\]]*)\])?$/);
    if (!m) return null;
    return {
        name: m[1].toLowerCase(),
        params: m[2] ? m[2].split(',').map((s) => parseFloat(s.trim())) : []
    };
}

const MOUSE_BUTTON_INDEX = { left: 0, middle: 1, right: 2 };

function _resolveMouseInput(control, attr) {
    if (control in MOUSE_BUTTON_INDEX) {
        if (!attr) return null;
        const index = MOUSE_BUTTON_INDEX[control];
        const isPressedNow = typeof mouse.isDown === 'function' ? mouse.isDown(index) : mouse.pressedButtons.has(index);
        return _resolvePressedHeld('mouse:' + index, isPressedNow, attr);
    }

    if (control === 'wheel') {
        if (!attr) return null;
        const w = mouse.getWheelDelta();
        if (attr.name === 'x') return w.deltaX;
        if (attr.name === 'y') return w.deltaY;
        if (attr.name === 'xy') return { x: w.deltaX, y: w.deltaY };
        return null;
    }

    if (control === 'position') {
        // mouse@position has no ":attribute" - always returns (x,y).
        return { x: mouse.x, y: mouse.y };
    }

    if (control === 'drag') {
        if (!attr) return null;
        if (attr.name === 'start') {
            const s = mouse.getDragStartPosition();
            return s || { x: 0, y: 0 };
        }
        if (attr.name === 'dist') {
            const d = mouse.getDragDelta();
            return { x: d.dx, y: d.dy };
        }
        return null;
    }

    return null;
}

function _resolveKeyInput(control, attr) {
    if (!control || !attr) return null;
    const keyName = control.toLowerCase();
    const isPressedNow = !!(keyboard.keys[keyName] && keyboard.keys[keyName].pressed);
    // Keyboard.held() reports the duration of the last hold even after
    // release - for held[...] here that must reset to 0 the moment the
    // key isn't actively down, or a previously-true held[...] stays true.
    const heldDuration = isPressedNow ? keyboard.held(keyName) : 0;
    return _resolvePressedHeld('key:' + keyName, isPressedNow, attr, heldDuration);
}

const STICK_DEADZONE = 0.2;

function _resolveStickInput(control, attr) {
    if (control !== 'left' && control !== 'right') return null;
    const stick = controller.getStick(control); // { x, y }
    if (!attr) return null;
    if (attr.name === 'x' || attr.name === 'horizontal') return stick.x || 0;
    if (attr.name === 'y' || attr.name === 'vertical') return stick.y || 0;
    if (attr.name === 'axis') return { x: stick.x || 0, y: stick.y || 0 };
    if (attr.name === 'pressed' || attr.name === 'held') {
        const magnitude = Math.hypot(stick.x || 0, stick.y || 0);
        const isPressedNow = magnitude > STICK_DEADZONE;
        return _resolvePressedHeld('stick:' + control, isPressedNow, attr);
    }
    return null;
}

const CONTROLLER_BUTTON_INDEX = {
    trigger: { left: 6, right: 7 },
    bumper:  { left: 4, right: 5 },
    dpad:    { up: 12, down: 13, left: 14, right: 15 },
    button: {
        select: 0, back: 1, primary: 2, secondary: 3,
        leftbumper: 4, rightbumper: 5, lefttrigger: 6, righttrigger: 7,
        view: 8, menu: 9, leftstick: 10, rightstick: 11,
        up: 12, down: 13, left: 14, right: 15
    }
};

function _resolveControllerButtonInput(domain, control, attr) {
    const map = CONTROLLER_BUTTON_INDEX[domain];
    const index = map ? map[control] : undefined;
    if (index === undefined || !attr) return null;

    const btn = controller.buttons ? controller.buttons[index] : null;
    const isPressedNow = !!(btn && btn.pressed);

    let heldDuration = 0;
    if (isPressedNow && btn.timeStamp && btn.timeStamp.pressed >= 0) {
        heldDuration = (World.currentTime - btn.timeStamp.pressed) / 1000;
    }

    return _resolvePressedHeld('controller:' + index, isPressedNow, attr, heldDuration);
}

/**
 * "default@<action>[:attr]": reads the action's bind from World defaults.binds.
 * A bind is an input string, or (the usual form) { keyboard, controller, mobile }
 * where the current device's entry (defaults.input.device) is used. An entry can
 * be one string or a list (any of them counts). Bare key names ('a', 'space') mean
 * 'key@<name>'. An attribute is passed on: default@jump:held -> key@space:held.
 */
function _bindInputs(bound, defaults) {
    if (bound == null) return [];
    if (typeof bound === 'object' && !Array.isArray(bound)) {
        const device = (defaults && defaults.input && defaults.input.device) || 'keyboard';
        const entry = bound[device];
        let list = entry == null ? [] : Array.isArray(entry) ? entry.slice() : [entry];
        // On a phone / tablet (World.device) the action's mobile binds work too, next to the chosen device's.
        if (device !== 'mobile' && bound.mobile != null && typeof World !== 'undefined' && World.device === 'mobile') {
            list = list.concat(Array.isArray(bound.mobile) ? bound.mobile : [bound.mobile]);
        }
        bound = list;
    }
    const list = Array.isArray(bound) ? bound : [bound];
    return list.filter(s => typeof s === 'string' && s.length)
               .map(s => s.indexOf('@') === -1 ? 'key@' + s : s);
}

/** "mobile@<gesture>[:attr]": the World's mobile_gestures (see the class for every gesture and attribute). */
function _resolveMobileInput(control, attr) {
    const g = (typeof World !== 'undefined' && World.active && World.active.gestures) || (typeof gestures !== 'undefined' ? gestures : null);
    if (!g || typeof g.read !== 'function') return null;
    return g.read(control, attr);
}
function _resolveDefaultInput(control, attrRaw = null) {
    const defaults = (typeof World !== 'undefined') && (World.defaults || World.defualts);
    const binds = defaults && defaults.binds;
    const inputs = _bindInputs(binds ? binds[control] : undefined, defaults);
    if (!inputs.length) return null;
    let result = null;
    for (const s of inputs) {
        // the bind's own attribute wins; otherwise the one asked for (if any)
        const str = attrRaw === null || s.indexOf(':', s.indexOf('@')) !== -1 ? s : s + ':' + attrRaw;
        const v = getInput(str);
        if (v === true) return true;                       // pressed / held on any of them
        if (typeof v === 'number' && Math.abs(v) > Math.abs(result || 0)) result = v;   // the strongest axis
        else if (result === null && v !== null && v !== undefined) result = v;
    }
    return result;
}

function _controlDefaultsToPressed(domain, control) {
    if (domain === 'mouse') return control in MOUSE_BUTTON_INDEX;
    if (domain === 'key' || domain === 'keyboard') return true;
    if (domain === 'stick') return control === 'left' || control === 'right';
    if (domain === 'trigger' || domain === 'bumper' || domain === 'dpad' || domain === 'button') {
        return !!(CONTROLLER_BUTTON_INDEX[domain] && control in CONTROLLER_BUTTON_INDEX[domain]);
    }
    return false;
}

/**
 * Reads an input string in the documented syntax and returns
 * whatever it currently evaluates to. Bare pressable controls
 * default to a ":pressed" check. Returns null for malformed or
 * unrecognized strings.
 */
function getInput(str) {
    if (typeof str !== "string" || str.length === 0) return null;

    const atIndex = str.indexOf('@');
    if (atIndex === -1) return null;

    const domain = str.slice(0, atIndex).trim().toLowerCase();
    const rest = str.slice(atIndex + 1);

    const colonIndex = rest.indexOf(':');
    let control, attrRaw;
    if (colonIndex === -1) {
        control = rest.trim();
        attrRaw = null;
    } else {
        control = rest.slice(0, colonIndex).trim();
        attrRaw = rest.slice(colonIndex + 1);
    }
    control = control.toLowerCase();

    let attr = _parseAttribute(attrRaw);
    if (attrRaw !== null && attr === null) return null;

    if (attr === null && _controlDefaultsToPressed(domain, control)) {
        attr = { name: 'pressed', params: [] };
    }

    // Tick-gated: off-tick, return neutral values instead of stale ones.
    // The debug console also hides keyboard input while it's open (and
    // mouse input while the pointer is over it) so the game doesn't react
    // to typing or clicks meant for the console.
    // A focused uiTextBox (objects.js) hides the keyboard the same way while the player types.
    const _hiddenByConsole = ((typeof DevConsole !== 'undefined') && DevConsole.blocksInput(domain))
        || ((typeof uiTextBox !== 'undefined') && uiTextBox.blocksInput(domain));
    if ((typeof World !== 'undefined' && !World.updateTick) || _hiddenByConsole) {
        if (control === 'position') return { x: mouse.x, y: mouse.y };
        if (!attr) return null;
        if (attr.name === 'pressed') return false;
        if (attr.name === 'held') return attr.params.length ? false : 0;
        if (['x', 'y', 'horizontal', 'vertical'].includes(attr.name)) return 0;
        if (['xy', 'axis', 'start', 'dist'].includes(attr.name)) return { x: 0, y: 0 };
        return null;
    }

    switch (domain) {
        case 'mouse': return _resolveMouseInput(control, attr);
        case 'key':
        case 'keyboard': return _resolveKeyInput(control, attr);
        case 'stick': return _resolveStickInput(control, attr);
        case 'trigger':
        case 'bumper':
        case 'dpad':
        case 'button': return _resolveControllerButtonInput(domain, control, attr);
        case 'mobile': return _resolveMobileInput(control, attr);
        case 'default': return _resolveDefaultInput(control, attrRaw);
        default: return null;
    }
}

// ============================================
// KEYBOARD STICK
// ============================================
// Simulates a virtual analog stick from 4 key binds. Moves
// toward full deflection while a key is held, springs back to
// 0 when neither (or both) of an axis's keys are held.
class KeyboardStick {
    constructor(binds = {}, options = {}) {
        this.binds = {
            left:  binds.left  || 'a',
            right: binds.right || 'd',
            up:    binds.up    || 'w',
            down:  binds.down  || 's',
        };

        this.turnSpeed   = options.turnSpeed   !== undefined ? options.turnSpeed   : 2.5;
        this.returnSpeed = options.returnSpeed !== undefined ? options.returnSpeed : this.turnSpeed;
        this.invertY     = options.invertY     !== undefined ? options.invertY     : true;

        this.x = 0;
        this.y = 0;
    }

    update(deltaTime) {
        if (deltaTime === undefined) {
            deltaTime = (typeof World !== 'undefined' && World._tickDeltaSeconds)
                ? World._tickDeltaSeconds
                : 1 / 60;
        }

        if (typeof World !== 'undefined' && !World.updateTick) {
            return { x: this.x, y: this.y };
        }

        const leftDown  = !!getInput('key@' + this.binds.left);
        const rightDown = !!getInput('key@' + this.binds.right);
        const upDown    = !!getInput('key@' + this.binds.up);
        const downDown  = !!getInput('key@' + this.binds.down);

        this.x = this._approachAxis(this.x, leftDown, rightDown, deltaTime);
        this.y = this.invertY
            ? this._approachAxis(this.y, upDown, downDown, deltaTime)
            : this._approachAxis(this.y, downDown, upDown, deltaTime);

        // Clamp combined vector to unit circle (diagonal held keys).
        const magnitude = Math.hypot(this.x, this.y);
        if (magnitude > 1) {
            const angle = Math.atan2(this.y, this.x);
            this.x = Math.cos(angle);
            this.y = Math.sin(angle);
        }

        return { x: this.x, y: this.y };
    }

    _approachAxis(current, negativeDown, positiveDown, deltaTime) {
        let target = 0;
        if (negativeDown && !positiveDown) target = -1;
        else if (positiveDown && !negativeDown) target = 1;

        const rate = (target === 0 ? this.returnSpeed : this.turnSpeed) * deltaTime;
        if (current < target) current = Math.min(target, current + rate);
        else if (current > target) current = Math.max(target, current - rate);
        return current;
    }

    reset() { this.x = 0; this.y = 0; }
}