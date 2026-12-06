# MALE: a browser 2D game engine

MALE is a 2D game engine in plain JavaScript on top of [p5.js](https://p5js.org/). There is no build step, no bundler and no module system: every file is a classic `<script>` that declares globals. Pages run straight from disk (`file://`) as well as over http, and the home page is the GitHub Pages landing page.

**Games in this repo**

| Game | Page | Entry file |
|---|---|---|
| Shooter demo | `shooter_demo.html` | `shooterGameDemo.js` |
| World of Theaya | `world_of_theaya.html` | `world_of_theaya.js` |

`index.html` is the home page and game picker. Each game's pause menu has a "Return to Home Page" button. To add a game, copy a game page, change its last `<script>` tag and add a card to `index.html`.

---

# Engine

## What is in it

| File | What it does |
|---|---|
| `male/Global.js` | `World`: the game loop (fixed-timestep ticks plus a render every frame), settings, language system, error classes |
| `male/scene.js` | `Scene`: scripts, pause, scene clock, draw order |
| `male/objects.js` | `shell` → `geometryObject` → `Hitbox`, `gameObject`, `Entity`, `Player`, and the UI classes (`UI`, `uiButton`, `uiTextBox`, `dropDown`) |
| `male/item.js` | `Item`, built from components (`Durability`, `Attack`, `Mining`, `Firearm`, …), and `Inventory` |
| `male/inputs.js` | `getInput('key@r')`, `mouse@left`, `stick@left:x`, virtual `KeyboardStick`, rebindable default binds |
| `male/Camera.js`, `male/helperFunctions.js` | camera and collision math |
| `male/MALEngine_Encryption.js` | sealed `.malengine` data files |
| `male/onlineServices.js` + `onlineServices.sql` | `MALOnline`: accounts and cloud data on Supabase |
| `male/avatars.js` | `MALAvatars`: preset profile pictures |
| `male/zeawend.js` | `Zeawend`: the custom MAL script (font and language), drawn through `textFont('zeawend')` |
| `male/devConsole.js`, `male/yaml.js`, `male/unitTests.js` | in-game developer console, YAML reader, unit tests |
| `libs/MAL_Graphics_Engine.js` | stand-alone image, sprite and audio library (docs: [libs/MAL_Graphics_Engine_README.md](libs/MAL_Graphics_Engine_README.md)) |

Script load order matters: `libs/p5.js` → `libs/MAL_Graphics_Engine.js` → `male/Global.js` → `helperFunctions.js` → `inputs.js` → `Camera.js` → `item.js` → `objects.js` → `scene.js` → (`MALEngine_Encryption.js`, `libs/supabase.js`, `onlineServices.js`, `onlineConfig.js`, `avatars.js` on pages that use them) → `zeawend.js` → `yaml.js` → `devFiles.js` → `devConsole.js` → `unitTests.js` → the game file. `CLAUDE.md` has the full architecture notes.

## Engine updates

### 1.7.3: sounds from every direction
- **Behind the listener** (`libs/MAL_Graphics_Engine.js`): besides `pan` (left / right), a sound has `rear` (0 in front, 1 straight behind), which muffles it the way ears hear a sound from behind (a high shelf turns its treble down by up to 24 dB; at 0 the sound is untouched). It works like `pan`: `play({ rear })`, `voice.rear`, `sound.rear`, `adjust({ rear })`, `setRear(r)`.
- **Placed sounds** hear every direction: the listener faces up the screen, so a sound below it comes from behind (muffled, up to the new `maxRear` hearing setting, default 0.6), one above it from in front (centred and clear), and one to the side pans as before. `soundProximity(x, y, hearing)` now returns `{ distance, volume, pan, rear }`.
- **World of Theaya** hears from the camera: the listener is the middle of `World.camera`'s view (`TheayaAudio.ears`), so a sound comes from where it is on the screen: left / right, north (in front) or south (behind).
- `libs/MAL_Graphics_Engine.js` is now v1.7.3.

### 1.7.2: camera zoom, render range, page zoom and UI scale
- **Camera zoom** (`male/Camera.js`): `camera.zoom` zooms the world like a page zoom (1 = 100%). `setZoom(v)` eases there at `zoomSpeed`, `zoomIn()` / `zoomOut()` step through the browser's 25%..500% levels, `zoomBy(factor)` and `resetZoom()`, all clamped to `minZoom` / `maxZoom`. Convert points with `camera.toWorld(sx, sy)` / `toScreen(wx, wy)`, and enter the world frame after `resetMatrix()` with `camera.applyTransform()`.
- **Fixed field of view**: `camera.fixView(w, h, { fit, min, max, units })` sets how much of the world shows at zoom 1, whatever the window's size. Measured in the screen's own pixels by default, so the browser's page zoom can't change it.
- **Render range**: `camera.renderMargin`, `camera.renderBounds()` / `inRenderRange(x, y, r)`. `Scene.render` skips game objects outside it (`gameObject.inRenderRange`, `renderRadius`, `alwaysRender`, `scene.cull = false`); their updates still run.
- **Page zoom and window fit** (`male/Global.js`): `world.lockZoom(true)` stops the browser's page zoom from changing the page, `world.fitPage(true)` (on by default) makes the page just the canvas with no scroll bars, and the canvas always has one backing pixel per screen pixel (`World.pageSize()`, `World.pageZoom`).
- **UI scale**: `world.setUiScale(s)` makes everything drawn in screen space (HUD, menus, text) bigger or smaller without changing the world.
- **Mouse**: `mouse.rawX` / `rawY` are canvas pixels and `mouse.x` / `y` the world point under the pointer, zoom included. Convert client coordinates with `World.clientToCanvas(cx, cy)` and place DOM elements with `World.canvasToClient` / `World.canvasCssScale`. The UI classes and the dev console use them.
- `libs/MAL_Graphics_Engine.js` is now v1.7.2.

### 1.7.1: the Zeawend script (new)
- **`Zeawend`** (`male/zeawend.js`): the custom MAL alphabet as a font and a language. Text is written in its Latin spelling (`zeawend`) and drawn as Zeawend glyphs. Like the other standalone files, it has no engine dependency and also runs in Node.
- **As a font**: once the file is loaded, `textFont('zeawend')` (or a UI's `format.text.font = 'zeawend'`) draws any p5 `text()` call in glyphs. Without p5, use `Zeawend.draw(ctx, text, x, y, opts)` or `Zeawend.render(ctx, { text, font: 'zeawend', size }, x, y)`. `Zeawend.inline(text)` marks part of any string so only that part is drawn in glyphs, whatever the font.
- **As a language**: every letter has its manuscript word, IPA and readings. `Zeawend.read(text, lang)` gives a Japanese (katakana: `zeawend` → ジウェンド), English or Dutch respelling, the IPA, or the Latin spelling. `Zeawend.plain(s, lang)` turns marked text into readings.
- **Glyph editor**: `tools/zeawend_sheet.html` shows every glyph and lets you trace new ones with the mouse. `Zeawend.setGlyph(id, spec)` changes a glyph at run time.
- Both game pages load it. The unit tests now cover it.
- `libs/MAL_Graphics_Engine.js` is now v1.7.1.

### Accounts and cloud data (new)
- **`MALOnline`** (`male/onlineServices.js`): one account system for every game on the site. Sign up, sign in, password reset, profiles, account and per-game settings, **cloud saves**, statistics and leaderboards, play-time tracking, **friends** and **online status**, and **roles with permissions** (user, moderator, admin). Built on Supabase Auth, PostgreSQL with Row Level Security and Storage. Run `male/onlineServices.sql` once in a Supabase project to build the database.
- `world.connectOnline({ url, key, game })` gives a World its client. Events run on the world's ticks, and every failure is an `onlineError` with a `code`.
- `onlineConfig.js` holds the project URL and the public anon key. While it is empty, accounts are off and games keep their saves in the browser.
- The **home page now has a sign-in screen** shared by every game; players can also play as a guest.
- **`MALAvatars`** (`male/avatars.js`): preset profile pictures, drawn by name on any 2D canvas.

### Sealed save files (new)
- **`MALEngine_Encryption`** (`male/MALEngine_Encryption.js`): turns any JSON value or bytes into a `.malengine` file that is compressed (LZ77), encrypted (ChaCha20) and sealed with HMAC-SHA-256. An edited file throws `MALEncryptionError` instead of loading. Plain synchronous JS, so it works on `file://` and also in Node.

### Input
- Default binds are an `action -> { keyboard, controller, mobile }` table: `world.defineBinds({...})`, `world.setBind(action, input)`, read with `getInput('default@<action>')`.

### UI
- `uiTextBox`: a typed text field (a hidden `<input>` does the editing, so native shortcuts and IME work). `dropDown`: a drop-down list.

### World loop
- `world.whenHidden` / `world.whenUnfocused` (`'run'` or `'pause'`), a background timer so hidden tabs keep ticking, and `onHidden` / `onShown` / `onFocusLost` / `onFocusGained` hooks.
- A language system (`world.addDialog`) used by World of Theaya for English, Japanese and Dutch.

### Tests
- Browser unit tests in `male/unitTests.js` (`runUnitTests()` in the devtools console) now also cover the encryption, binds and online modules.

---

# World of Theaya

A survival and crafting game in a hex world: gather, build, farm, cook, fight, level up skills. Languages: English, Japanese (日本語) and Dutch (Nederlands).

## 1.1.6 "Food for the Journey"

- **Fermentation Barrel** (workbench: 3 iron ingots + 16 ash planks). It ages food: 8 slots (2 rows of 4), up to 10 items each, and every slot has its own clock. Changing a slot's stack starts its clock over. It has a water slot: a canteen or bucket pours into it, up to 1000 (40 water units).
  - **Dairy:** milk in a bottle → butter (3 min) → cream (3 min) → yogurt (5 min) → sour cream (2 min) → cheese (5 min). Take it out at the stage you want. The empty bottles come back in the barrel's bottle slots.
  - **Fermented ingredients** (they use water): yeast starter → yeast (koji, 麹), soy mash → soy sauce, miso mash → miso. The mashes are mixed at the kitchen table.
  - The last stage of every line spoils if it's left in 1.5× as long as it took to make (cheese after 7.5 min).
- **Bottle** (workbench: 2 glass + 1 ash plank → 2). Use one on a cow to bottle milk. A recipe that uses up a bottle of milk gives the empty bottle back.
- **Salt:** mining stone sometimes gives a lump of salt.
- **Beans:** a new crop. It's found wild in plains and forests and keeps producing pods.
- **Over 60 new foods:** breads and desserts, soups and stews, meat and fish dishes, noodles and pasta, potato dishes, salads, platters, snacks, ice cream, and dried berries from the drying rack. Bigger dishes heal and regenerate more.
- **Recipes use real ingredients now:** breads that rise need yeast (bread, milk bread, sweet berry bread, pizza dough), and dishes made with dairy in real life need it. Garlic bread, cookies, cakes, muffins and fruit pies take butter; pancakes, crepes, cornbread, biscuits and corn chowder take milk; quiche takes cream and cheese; the no-bake cake is a cheesecake; and the pumpkin pie is filled with custard. Bread, pizza, pancakes, quiche and garlic bread make 2 now.
- **Pizza dough** (kitchen table: 3 flour + yeast + water). Pizza is the dough, tomatoes, cooked meat and cheese, cooked in the pot (it only holds 4 kinds of ingredients).
- **Salted versions** of fries, popcorn and onigiri give more.
- **Doors are hexagons** that fill their cell, with a door knob (planks on a wooden door, stone courses on a stone one), and stand open while you are in them.
- **Double-click a stack** in your inventory or a container to quick move it, like Shift+click.
- **Settings > Walking and combat:** turn off **auto-pathing**, so clicking a creature that is out of reach no longer walks you to it (you hit it once it is in reach), and turn the **path preview** on or off. While it is on, hovering a cell shows the path a click there would walk before you click (light blue dots, with a ring where you would stop), as well as the path you are walking (white dots). Both are on by default.
- **You can't see into a cave from outside.** A cave you're not in is almost black, a little lighter at its mouth. Only your own light (wider with a torch in hand) shows the cave cells right next to you. Torches, ore hearts and lit stations inside don't light it up, zombie eyes in there don't glow through, and the cursor doesn't name what's hidden. Walking in lifts the cover and walking out lays it back, the reverse of the outside fading while you're deep in a cave.
- **Foundations look only like themselves.** Nothing of the floor a foundation was laid on shows through it: one laid on a cave floor has no cave darkness and isn't hidden by the cave cover. Weather leaves no puddles, snow or mud on a foundation, and rain no longer floods one laid on a lakebed a drought dried out.
- **Smoother walking.** Walking straight up or down now zig-zags evenly, the same way in both directions, and cuts the corners so you walk an almost straight line instead of swaying left and right. Slanted walks spread their side steps out instead of doing them all first. Paths are never longer than before.
- **Sound pauses as soon as you leave the game.** Switching tabs or clicking another window used to pause the sound only after you came back.
- **Old saves keep working.** 1.1.53 and older saves load in 1.1.6.

## 1.1.53 "It comes to Life"

- **A fixed field of view.** The screen always shows about the same part of the world (1920 × 1080 world pixels), whatever the window's size. The browser's page zoom no longer changes the world or the HUD.
- **UI scale.** Settings > UI scale (50%..200%) makes the HUD, the menus and their text bigger or smaller without changing the world. The new size takes effect when you let go of the slider.
- **Faster drawing.** Only what is on screen, plus a small margin, is drawn: terrain, creatures, lights and effects. Everything else keeps running as usual.
- **Old saves keep working.** 1.1.52 and older saves load in 1.1.53.

## 1.1.51 "It comes to Life"

- **Fuel Workstation's burning audio was fixed / added.** A lit station that burns fuel now plays its burning sound, and a station's own sounds (such as the cooking pot's) take priority over it.
- **Zeawend names.** Names can be written in the Zeawend script, and the recipe search finds them by their spelling and reading. A Zeawend tester is available for development.
- **Old saves keep working.** 1.1.5 and older saves load in 1.1.51.

## 1.1.5 "It comes to Life"

- **Two online save slots.** Pause menu > Game Data now has Save to Client, Online Save Slots, Download Data and Load Save. Pick Slot 1 or Slot 2 and the game keeps that slot up to date as it auto-saves. It asks before replacing another save, and stops using a slot that was changed on another device. The same two slots are used on the website and on copies run from your computer.
- **Saves in this browser** are kept apart for the website and for local copies, and an older version of the game no longer writes over a newer save. The game auto-saves at every in-game midnight and when you leave.
- **Save lists show where each save came from** (website or local copy) and its game version. A save from a newer version can't be loaded, and its Load button says why.
- **Sounds come from their direction**: left or right of the player, as well as quieter with distance. Some sounds, such as the player being hurt, are now made by the game itself instead of played from a file.
- **Audio settings**: Settings > Audio has a volume slider for each kind of sound.
- **Footsteps** follow how far a creature walks, one cell at a time.
- **Old saves keep working.** 1.1.0, 1.0.x and 0.5.x saves load in 1.1.5.

## 1.1.0 "It comes to Life"

- **Sounds.** Footsteps, fights, creatures, blocks, the weather and the menus can be heard, from where they happen (`THEAYA_SOUNDS`, see `wot_audio_commands.txt`).
- **Admin console** for accounts with the admin role: press Enter during a game and type commands in the same language as the sound triggers, such as `weather.set[rain]`, `weather[rain].end`, `player.inventory.append[iron_pickaxe, 1]`, `zombie.spawn[3]@mouse` or `time.set[noon]`. Tab completes, ↑ ↓ bring back earlier lines, and `help` lists every command. The full guide is `wot_console_commands.txt`.
- **Gamerules** (`WOT_GAMERULES`): how fast time flows (`time.speed[2]`), whether weather and lightning come, monster spawning, creature limits for all creatures or one type (`zombie.max[30]`), hunger, thirst and damage, the death penalty, crop growth, xp and drops. Each world keeps its own rules in its save.
- **Game numbers** (`WOT_GAME_NUMBERS`): each world counts kills (per creature type), deaths, blocks mined and placed, crafting, farming, fishing, cells walked, damage and play time. They are saved with the world, and the console can read and change them.
- **Old saves keep working.** 1.0.x saves load in 1.1.0 with the default gamerules and their numbers starting at zero, and 0.5.x saves still load too.

## 1.0.0 "Uploaded To the Clouds"

- **Cloud saves.** Sign in on the home page and the game auto-saves to your account, so you can carry on from any device. Saving and loading `.malengine` files still works as before.
- **Accounts, friends and online status** through the new `MALOnline`, with preset avatars.
- **Old saves keep working.** Every 0.5.x save loads in 1.0.0 and is brought up to date.
- The version shown in the menu now includes the release name.

## 0.5.x

- **Saved games**: pause menu > Game Data > Download Data downloads a sealed `.malengine` file; load from the start menu, the pause menu, or by dropping a file on the page. Saves are stamped with the game version and upgraded across patches.
- **Difficulty**: easy / normal / hard / brutal, chosen on New Game or in Settings. It changes drop and loot luck, storms, food poisoning, creature AI and hostile structures.
- **Controls**: every action can be rebound, with a page each for keyboard and controller. A controller moves an on-screen cursor and navigates menus; **Settings > Input device** picks auto, keyboard or controller.
- **Mouse cursors** that change with what is under the pointer.
- **Goblin camps**: structures built at world generation that respawn if wiped out. Goblins fight as a group (calling for help, mustering, surrounding, archers, falling back to heal).
- **Smarter creatures**: AI levels dumb, smart and genius (genius creatures size up a fight, wait for an opening, or retreat and recover). Creatures of the dark burn in the sun and stay in caves by day, except under rain clouds. Chickens lay eggs you pick up by hand.
- **Food and drink**: a kitchen table for dishes that need no heat, a cooking pot for heated ones, thirst, drinks (smoothies, juices, teas, milk) and `fine_food` dishes with instant health or regeneration.
- **Search bar** in every station's recipe list. Japanese names can be searched by their reading (斧 / おの / `ono`).
- **Stations with their own menu** (the heart stone), and machines with input, output and fuel slots.
- **Dutch** (Nederlands) added as the third language. Thank you Tom, I owe you one.

## 0.2.0

- First public version of World of Theaya: procedural world, items, blocks, crops, creatures, skills, crafting and weather, with an English / Japanese text system.

---

# Running and testing

- Open `index.html` (or any game page) in a browser, from disk or over http.
- While editing `.yaml` files, run `node tools/syncDevFiles.js --watch`. It rewrites `male/devFiles.js`, which is generated, so never edit it by hand.
- Tests run in the browser: `runUnitTests()` in the devtools console, or `UnitTests.run()` for the structured result.
