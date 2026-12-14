/* World of Theaya's sounds, in three parts: THEAYA_SOUNDS (every audio file and when it plays), the sound
 * trigger reader and helpers, and TheayaAudio (plays them in the game; the last part of this file).
 * world_of_theaya.html loads it before world_of_theaya.js.
 * How audio objects, triggers, trigger words and TheayaAudio work: wot_audio_commands.txt */

/*



*/

/**
 * The parts of a day, by the clock's hour: [from, to) (from <= hour < to; a part whose `from` is above its `to` runs on
 * past midnight). Triggers name them with time.phase[...]: time.phase[night], time.phase[dawn, day, dusk]. Parts may
 * overlap (each is checked on its own) and needn't cover every hour. The sun rises at 06:00 and sets at 22:00
 * (Clock.sunTime), and a game hour is 37.5 real seconds (a 15-minute day): dawn and dusk here last 75 s each.
 */
const SOUND_PHASES = {
    dawn:  [6, 8],
    day:   [8, 20],
    dusk:  [20, 22],
    night: [22, 6],
};
/** Is an hour (0..24, with its minutes: 21.5 = 21:30) inside a part of the day (SOUND_PHASES)? false for a name it doesn't have.
 *   soundPhaseHolds('night', 23) -> true    soundPhaseHolds('night', 5.9) -> true    soundPhaseHolds('night', 6) -> false */
function soundPhaseHolds(name, hour, phases = SOUND_PHASES){
    const p = phases && Object.prototype.hasOwnProperty.call(phases, name) ? phases[name] : null;
    if(!Array.isArray(p) || p.length !== 2) return false;
    const h = ((Number(hour) % 24) + 24) % 24, from = Number(p[0]), to = Number(p[1]);
    return from <= to ? h >= from && h < to : h >= from || h < to;
}

const THEAYA_SOUNDS = {
    '_extras (look at further)': {
        'Alarms Blip Beeps_k': {
            'Retro Beeep 20.wav': null,
            'Retro Blip 07.wav':  null,
        },
        Events_k: {
            'Retro Event Acute 08.wav':       null,
            'Retro Event Acute 11.wav':       null,
            'Retro Event StereoUP 02.wav':    null,
            'Retro Event UI 01.wav':          null,
            'Retro Event UI 13.wav':          null,
            'Retro Event UI StereoUP 01.wav': null,
            Wrong: {
                'Retro Event Wrong Simple 03.wav': {
                    loop:false,
                    trigger:'action[fail]', //action refers to when the player tries to select an invalid cell action (including not finding a path to a selected cell)
                    delay:0,
                    volume:0.2,
                    tag:'ui',
                },
            },
        },
        Music_k: {
            Success: {
                'Retro Success Melody 01 - sawtooth lead 1.wav': null,
                'Retro Success Melody 02 - choir soprano.wav':   null,
            },
        },
        'bulk_hit_place.wav':          null,
        'deny.wav':                    null,
        'door_sounds.wav':             null,
        'enemy_deaths.mp3':            null,
        'filling_water_with_sand.wav': null,
        'friend_request_recived.wav':  null,
        'ghost_breath.mp3':            null,
        'ghost_breath_2.mp3':          null,
        'place_invalid.wav':           null,
        'place_loose_soil.wav':        null,
        'pulse_hurt.wav':              null,
        'sand.wav':                    null,
        'selected_skill.wav':          null,
        'technology.wav':              null,
    },
    attack: {
        '#arrow_hit.mp3':  {
            loop:false,
            trigger:'#entity.damage@arrow', //when an entity takes damage from an arrow
            proxy:{ range: 8 },
            volume:0.5,
            tag:'combat',
        },
        '#arrow_shot.mp3': {
            loop:false,
            trigger:'#entity.hand[bow]@attack', //when an entity attacks using bow
            //audio is proximity based
            proxy:{
                range:7, //can be heard from 6 cells away
            },

            volume:0.5,
            tag:'combat',
        },
        '#fist.mp3': null,
        // {
        //     loop:false,
        //     trigger:'#entity.hand[!weapon]@attack', //when an entity attacks not using a weapon item in hand
        //     volume:0.5,
        //     tag:'combat',
        // },
        'fist':{
            '#fist_1': null,
            '#fist_2': null,
            '#fist_3': null,
            '#fist_4': null,
            atlas: [
                {
                    loop:false,
                    trigger:'#entity.hand[!weapon]@attack', //when an entity attacks not using a weapon item in hand
                    volume:0.35,
                    proxy: { range: 7 },
                    tag:'combat',
                    method:'random',
                },
                // {
                //     loop:false,
                //     trigger:'#entity.hand[#axe]@attack', //when an entity attacks not using a weapon item in hand
                //     volume:0.5,
                //     tag:'combat',
                //     method:'random',
                // }
            ],
        },
        '#club_hit.wav': {
            loop:false,
            trigger:'#entity.hand[club]@attack',
            volume:0.5,
            proxy: { range: 8 },
            tag:'combat',
        },
        '#club_heavy.wav': null,   // its audio object is commented out below
        /*
        '#club_heavy': {
            loop:false,
            trigger:'#entity.hand[club]@attack.special[stun]',
            volume:0.4,
            tag:'combat',
        },
        */
        '#axe': {
            loop:false,
            trigger:'#entity.hand[#axe]@attack',
            volume:0.35,
            proxy: { range: 7 },
            tag:'combat',
        },
        '#sword.mp3': null,
        '#sword_blood.mp3': {
            loop:false,
            trigger:'#entity.hand[#sword]@attack', //when an entity attacks with a sword type weapon
            volume:0.75,
            proxy: { range: 7 },
            tag:'combat',
        },
    },
    breaking: {
        '#crop.mp3': {
            loop:false,
            trigger:'player.break[#crop]', //player harvesting a crop (plant fiber is not a type of crop)
            volume:1,
            proxy:{ range: 5 },
            tag:'block',
        },
        '#soil.mp3': {
            loop:true,
            trigger:{
                start:'#entity.break[#soil]', //start audio when entity is breaking a soil type block (sand, dir, gravel)
                end:'!self.trigger.start', //stop audio when entity isn't breaking
            },
            rate:2,
            delay:0.25, //delay between loops, in seconds
            volume:0.5,
            proxy:{ range: 5 },
            tag:'block',
        },
        '#stone.mp3': {
            loop:true,
            trigger:{
                start:'#entity.break[#stone]', //start audio when entity is breaking a stone type block (stone, ores, stoney blocks)
                end:'!self.trigger.start', //stop audio when entity isn't breaking
            },
            rate:2, //audio speed / play back rate
            delay:0.25, //delay between loops, in seconds
            volume:0.8,
            proxy:{ range: 5 },
            tag:'block',
        },
        '#wood.mp3': null,
        // {
        //     loop:true,
        //     trigger:{
        //         start:'#entity.break[#wood]', //start audio when entity is breaking a wood type block (trees, planks, ect..)
        //         end:'!self.trigger.start', //stop audio when entity isn't breaking
        //     },
        //     delay:0, //delay between loops, in seconds
        //     rate:3,
        //     volume:0.75,
        //     tag:'block',
        // },
        'create_foundation.mp3': {
            loop:true,
            trigger:{
                start:'player.foundation', //start audio when player is creating foundation
                end:'!self.trigger.start', //stop audio when player stops/finishes creating foundation
            },
            delay:0, //delay between loops, in seconds
            volume:0.8,
            proxy:{ range: 5 },
            tag:'block',
        },
        'filling_water_with_sand.mp3': {
            loop:false,
            trigger:'player.fillWater',
            volume:0.8,
            proxy:{ range: 5 },
            tag:'block',
        },
        'glass.mp3': {
            loop:true,
            trigger:{
                start:'#entity.break[glass]', //start audio when entity is breaking glass
                end:'!self.trigger.start', //stop audio when entity isn't breaking
            },
            delay:0, //delay between loops, in seconds
            volume:0.8,
            proxy:{ range: 5 },
            tag:'block',
        },
        'goblin_camp_tent.mp3': {
            loop:true,
            trigger:{
                start:'#entity.break[goblin_tent]', 
                end:'!self.trigger.start', 
            },
            delay:0, //delay between loops, in seconds
            volume:0.8,
            proxy:{ range: 5 },
            tag:'block',
        },
        'goblin_camp_wall.mp3': {
            loop:true,
            trigger:{
                start:'#entity.break[goblin_palisade]', 
                end:'!self.trigger.start', 
            },
            delay:0, //delay between loops, in seconds
            volume:1,
            proxy:{ range: 5 },
            tag:'block',
        },
        'plant_fiber.mp3': {
            loop:false,
            trigger:'player.digCrop', //player action: dig up wild crop (gathering plant fibers counts as this player action)
            volume:1,
            proxy:{ range: 5 },
            tag:'block',
        },
        'till_soil.mp3': {
            loop:false,
            trigger:'player.till', //player action of tilling farmland
            volume:0.35,
            proxy:{ range: 5 },
            tag:'block',
        },
        wood: {
            'chop_1.mp3': 'chop_1.mp3',
            'chop_2.mp3': 'chop_2.mp3',
            'chop_3.mp3': 'chop_3.mp3',
            'chop_4.mp3': 'chop_4.mp3',
            'chop_5.mp3': 'chop_5.mp3',
            'chop_6.mp3': 'chop_6.mp3',
            
            atlas:[
                {
                    loop:true, //keep running till end trigger; chooses next audio file after the previous ends
                    trigger:{
                        start:'player.break[#torch]', //break a torch type item
                        end:'!self.trigger.start',
                    },
                    delay:0,
                    method:'random', //choose file from this folder using this method: random or order
                    volume:0.75,
                    proxy:{ range: 5 },
                    tag:'block',
                },
                {
                    loop:true, //keep running till end trigger; chooses next audio file after the previous ends
                    trigger:{
                        start:'player.break[#wood]', //break a torch type item
                        end:'!self.trigger.start',
                    },
                    delay:0,
                    rate:1.5,
                    method:'random', //choose file from this folder using this method: random or order
                    volume:0.8,
                    proxy:{ range: 5 },
                    tag:'block',
                }
            ],
        },
    },
    entity: {
        /*
            footstep_#stone.wav
            footstep_#stone_2.wav
            footstep_#soil_loose.mp3
            footstep_#soil_solid.mp3
            walk_#wood.mp3
            these audio file triggers use the '#entity' getter to look at all entities
            but this is only for entities that don't have a predetermined audio file assigned to them
        */
        Walking: {
            'footstep_#stone.wav': null,
            'footstep_#stone_2.wav': {
                loop:{ number:1, per:'cell' },   // 2 plays per cell walked (the file is 1 step): 2 footsteps per cell
                trigger:{
                    start:'#entity.walk[#stone]', //start audio when entity is walking and block is stone type
                    end:'!self.trigger.start', //stop audio when entity isn't walking
                },
                delay:0.05,
                proxy:{ range: 5 },
                volume:{
                    player:0.35,
                    '#passive':0.35,
                    default:0.45
                },   // every other creature: quieter
                tag:'footsteps',
            },
            'steps_#stone.mp3':       null,
            'steps_#wood.mp3':        null,
            'walk_#soil_solid_2.mp3': null,

            'walk_#soil_loose.mp3': {
                loop:{ number:1, per:'cell' },   // 2 plays per cell walked (the file is 1 step): 2 footsteps per cell
                trigger:{
                    start:'#entity.walk[sand]', //start audio when entity is walking and block is stone type
                    end:'!self.trigger.start', //stop audio when entity isn't walking
                },
                proxy: { range: 5},
                delay:0.05,
                volume:{ 
                    player:0.6,
                    '#passive':0.45,
                    default:0.7
                },   // every other creature: quieterproxy:{ range: 8 },
                tag:'footsteps',
            },
            
            'walk_#soil_solid.mp3': {
                loop:{ number:1, per:'cell' },   // 1 play per cell walked (the file holds 2 steps): 2 footsteps per cell
                trigger:{
                    start:'#entity.walk[grass]', //start audio when entity is walking and block is stone type
                    end:'!self.trigger.start', //stop audio when entity isn't walking
                },
                delay:0.05,
                volume:{ 
                    player:0.4,
                    '#passive':0.35,
                    default:0.5
                },   // every other creature: quieter
                proxy:{ range: 5 },
                tag:'footsteps',
            },
            wood_step: {
                'step_1': null,
                'step_2': null,
                'step_3': null,
                'step_4': null,
                atlas:[
                    {
                        loop:{ number:1, per:'cell' }, //keep running till end trigger; chooses next audio file after the previous ends
                        trigger:{
                            start:'#entity.walk[#wood]', //break a torch type item
                            end:'!self.trigger.start',
                        },
                        delay:0,
                        method:'random', //choose file from this folder using this method: random or order
                        volume:{
                            player:0.4,
                            '#passive':0.35,
                            default:0.5,
                        },
                        proxy:{ range: 5 },
                        tag:'footsteps',
                    },
                ],
            },
        },
        
        _others: {
            'beast_growl-die.mp3': null,
            'small_death.mp3':     null,
        },
        bear: {
            'growl.mp3': {
                loop:false,
                trigger:'bear.attack', //every time bear attacks
                proxy:{ range: 12 },
                volume:0.5,
                tag:'creature',
            },
            'step_grass.mp3': {
                loop:{ number:2, per:'cell' },   // 2 plays per cell walked (the file is 1 step): 2 footsteps per cell
                trigger:{
                    start:'bear.walk[grass]', //start audio when entity is walking and block is stone type
                    end:'!self.trigger.start', //stop audio when entity isn't walking
                },
                volume:0.45,
                proxy:{ range: 7 },
                tag:'footsteps',
            },
            'steps_sand.mp3': {
                loop:{ number:1, per:'cell' },   // 1 play per cell walked (the file holds 2 steps): 2 footsteps per cell
                trigger:{
                    start:'bear.walk[sand]', //start audio when entity is walking and block is stone type
                    end:'!self.trigger.start', //stop audio when entity isn't walking
                },
                volume:0.45,
                proxy:{ range: 7 },
                tag:'footsteps',
            },
            'steps_stone.mp3': {
                loop:{ number:1, per:'cell' },   // 1 play per cell walked (the file holds 2 steps): 2 footsteps per cell
                trigger:{
                    start:'bear.walk[#stone]', //start audio when entity is walking and block is stone type
                    end:'!self.trigger.start', //stop audio when entity isn't walking
                },
                volume:0.45,
                proxy:{ range: 7 },
                tag:'footsteps',
            },
        },
        bird: {
            'chirps.mp3':     null,
            'chirps_2.mp3': {
                loop:false,
                trigger:'bird@(time.random[5,15])',
                volume:0.45,
                proxy: { range: 7 },
                delay:0,
                tag:'creature',
            },
            'hurt_index.mp3': null,
            'linger.mp3':     null,
        },
        boar: {
            'die.mp3': {
                loop:false,
                trigger:'boar.die',
                volume:0.5,
                proxy: { range: 7 },
                delay:0,
                tag:'creature',
            },
            'attack.mp3': {
                loop:false,
                trigger:'boar.attack',
                volume:0.75,
                proxy: { range: 7 },
                delay:0,
                tag:'creature',
            },
            'idel.mp3': {
                
                loop:{
                    //number of times to run in loop
                    number:[1,3], //random number between
                    //delay between each loop of audio
                    delay:0.15,
                },
                trigger:'boar@(time.random[10,15])', //random time in seconds [a,b]
                volume:0.5,
                proxy:{ range: 7 },
                delay:-1, //-1 means to wait for previous instance of audio to end before starting another
                tag:'creature',
            },
        },
        chicken: {
            'die.mp3': {
                loop:false,
                trigger:'chicken.die',
                volume:0.5,
                proxy: { range: 7 },
                delay:0,
                tag:'creature',
            },
            'lay_egg.mp3': {
                loop:false,
                trigger:'chicken.lay',
                volume:0.6,
                proxy: { range: 4 },
                delay:0,
                tag:'creature',
            },
            hurt: {
                'bock_1.mp3': {
                    loop:false,
                    trigger:'chicken.damage',
                    volume:0.5,
                    proxy: { range: 7 },
                    delay:-1,
                    tag:'creature',
                },
            },
            idle: {
                'bock_1.mp3': null,
                'bock_2.mp3': null,
                atlas:[
                    {
                        loop:false, 
                        trigger:'chicken@(time.random[3,30])',
                        delay:-1,
                        method:'random', //choose file from this folder using this method: random or order
                        volume:0.15,
                        proxy:{ range: 8 },
                        tag:'creature',
                    }
                ]
            },
            run: {},   // empty folder
        },
        cow: {
            hurt: {
                'moo_hurt_1.mp3': null,
                'moo_hurt_2.mp3': null,
                'moo_hurt_3.mp3': null,
                atlas:[
                    {
                        loop:false, 
                        trigger:'cow.damage',
                        delay:0,
                        method:'random', //choose file from this folder using this method: random or order
                        volume:0.3,
                        rate:2,
                        proxy:{ range: 7 },
                        tag:'creature',
                    }
                ]
            },
            idle: {
                'moo_1.mp3': null,
                'moo_2.mp3': null,
                'moo_3.mp3': null,
                atlas:[
                    {
                        loop:false, 
                        trigger:'cow@(time.random[7,20])',
                        delay:-1,
                        method:'random', //choose file from this folder using this method: random or order
                        volume:0.15,
                        proxy:{ range: 7 },
                        tag:'creature',
                    }
                ]
            },
        },
        deer: {
            'hurt.mp3': {
                loop:false,
                trigger:'deer.damage',
                delay:0,
                volume:0.4,
                proxy: { range: 7 },
                tag: 'creature',
            },
        },
        ghost: {
            'whisper.mp3': {
                loop:false,
                trigger:'ghost.spawn | ghost.evolve', //when a ghost appears (ghosts don't spawn on their own: ghouls and skeletons evolve into them)
                delay:0,
                volume:0.4,
                proxy: { range: 11 },
                tag: 'creature',
            },
        },
        ghoul: {
            'die.mp3': {
                loop:false,
                trigger:'ghoul.die',
                delay:0,
                volume:0.4,
                proxy: { range: 8 },
                tag: 'creature',
            },
            'growl.mp3': {
                loop:false,
                trigger:'ghoul.attack',
                delay:0,
                volume:0.4,
                rate:1.5,
                proxy: { range: 8 },
                tag: 'creature',
            },
            'linger.mp3': {
                loop:false,
                trigger:'ghoul@(time.random[7,21])',
                delay:0,
                volume:0.4,
                proxy: { range: 11 },
                tag: 'creature',
            },
            'sounds_index_30s.mp3': null,
        },
        goblin: {
            'attack.mp3': {
                loop:false,
                trigger:'#goblin.attack', //when goblin attacks 
                volume:0.25,
                proxy:{ range: 7 },
                tag:'creature',
            },
            'chatter.mp3': {
                loop:false,
                /*
                    at random time and 
                    location is goblin_camp: amount of goblins > 2
                */
                trigger:'goblin@(time.random[30,45]&location[goblin_camp]@amount[goblin]>2)', 
                proxy:{ range: 10 },
                volume:0.15,
                delay:-1, 
                tag:'creature',
            },
            'dies.mp3': {
                loop:false,
                trigger:'goblin.die',
                volume:0.5,
                proxy:{ range: 7 },
                tag:'creature',
            },
            'disturbed.mp3': {
                /*
                    player's loction = goblin camp
                    and goblin with the 'chief' role, 
                    it's location = goblin camp
                */
                trigger:'player.location[goblin_camp]&goblin.role[chief].location[goblin_camp]', 
                proxy:{ range: 10 },
                volume:0.35,
                delay:30, //delay between playing audio again, in seconds
                tag:'creature',
            },
            'leader_scream.mp3': {
                loop:false,
                /*
                    if goblin with the chief role sees the player (canSee is the when the enemy spots the player)
                */
                trigger:'goblin.role[chief].canSee[player]&goblin.role[chief].location[goblin_camp]',
                delay:10,
                volume:0.35,
                proxy:{ range: 10 },
                tag:'creature',
            },
        },
        kobold: {
            'attack.mp3': {
                loop:false,
                trigger:'kobold.attack',
                delay:0,
                volume:0.2,
                rate:1.5,
                proxy: { range: 8 },
                tag: 'creature',
            },
            'growl.mp3': {
                loop:false,
                trigger:'kobold@(time.random[5,20])',
                delay:0,
                volume:0.25,
                proxy: { range: 11 },
                tag: 'creature',
            },
            'hurt.mp3': {
                loop:false,
                trigger:'kobold.damage',
                delay:0,
                volume:0.15,
                proxy: { range: 7 },
                tag: 'creature',
            },
        },
        orc: {
            'attack.mp3': null,
            'cry.mp3': {
                loop:false,
                trigger:'orc.spawn', //when orc spawns
                proxy:{ range: 10 },
                volume:0.75,
                tag:'creature',
            },
            'linger.mp3': {
                loop:false,
                trigger:'orc@(time.random[10,45])',
                delay:-1,
                volume:0.5,
                proxy:{ range: 10 },
                tag:'creature',
            },
            'die.mp3': {
                loop:false,
                trigger:'#orc.die',
                volume:0.5,
                proxy:{ range: 9 },
                tag:'creature',
            },
        },
        player: {
            'death.mp3': null,
            // {
            //     loop:false,
            //     trigger:'player.die',
            //     volume:0.8,
            //     tag:'player',
            // },
            'drink.wav': {
                loop:false,
                trigger:'player.use[#drink]', //player uses a drinkable item
                volume:0.5,
                proxy: { range: 7 },
                tag:'player',
            },
            'hurt.mp3': null,   // replaced by the synthesized 'hurt.synth' below
            // {
            //     loop:false,
            //     trigger:'player.damage.source![hunger,thirst,poison]',
            //     delay:0.25,
            //     volume:0.45,
            //     tag:'player',
            // },
            'eat.mp3': {
                loop:false,
                trigger:'player.eat', //instantce action
                volume:0.4,
                proxy: { range: 7 },
                tag:'player',
            },
            'eat_2.mp3': null,
            'hurt.synth': {
                loop:false,
                /*
                    player damaged
                    damage source not: hunger, thirst, or poison
                */
                trigger:'player.damage.source![hunger,thirst,poison]',
                delay:0.25,
                volume:0.4,
                proxy: { range: 7 },
                tag:'player',
                // made by the game, no file (see "Synthesized sounds" in wot_audio_commands.txt). Try changes from the
                // browser console: TheayaAudio.preview('entity/player/hurt.synth')
                synth:{
                    vary:0.08,      // each hit is up to 8% higher or lower in pitch
                    variants:4,     // 4 versions, picked at random
                    layers:[
                        // the "ugh": a tone dropping in pitch
                        { 
                            wave:'triangle', 
                            freq:[380, 120], 
                            attack:0.004, 
                            hold:0.02, 
                            decay:0.2, 
                            volume:0.7 
                        },
                        // grit on top of it, muffled
                        { 
                            wave:'square', 
                            freq:[190, 65], 
                            attack:0.004, 
                            decay:0.16, 
                            volume:0.18,
                            filter:{ 
                                type:'lowpass', 
                                freq:[1600, 400] 
                            } 
                        },
                        // the impact: a short thump of noise
                        { 
                            wave:'noise', 
                            attack:0.001, 
                            decay:0.07, 
                            volume:0.45,
                            filter:{ 
                                type:'lowpass', 
                                freq:[2500, 500] 
                            } 
                        },
                    ],
                },
            },
        },
        skeleton: {
            'bone_break.mp3': {
                loop:false,
                trigger:'skeleton.damage',
                delay:0,
                volume:0.4,
                proxy: { range: 9 },
                tag: 'creature',
            },
            'bones_rattle.mp3': {
                loop:false,
                trigger:'skeleton.walk',
                delay:-1,
                volume:0.6,
                proxy: { range: 9 },
                tag: 'creature',
            },
            'die.mp3': {
                loop:false,
                trigger:'skeleton.die',
                delay:0,
                volume:0.4,
                proxy: { range: 9 },
                tag: 'creature',
            },
            'hurt.mp3':         null,
        },
        slime: {
            'attack.mp3': {
                loop:false,
                trigger:'#slime.attack',
                delay:0,
                volume:0.3,
                proxy: { range: 9 },
                tag: 'creature',
            },
            'die.mp3': {
                loop:false,
                trigger:'#slime.die',
                delay:0,
                volume:0.2,
                rate:2,
                proxy: { range: 9 },
                tag: 'creature',
            },
            'gathering.mp3': null,
            'walk-jump.mp3': null,
            'walk.mp3': {
                loop:{ number:1, per:'cell' },   // 1 play per cell walked (a slime takes about 0.7 s a cell; the file is 0.6 s)
                trigger:{
                    start:'#slime.walk', //start audio when the slime is walking
                    end:'!self.trigger.start', //stop audio when it isn't walking
                },
                volume:0.4,
                proxy: { range: 9 },
                tag: 'creature',
            },
        },
        wolf:{
            'bark.mp3': null,
            // {
            //     loop:false,
            //     trigger:'wolf.attack',
            //     delay:0,
            //     volume:0.4,
            //     proxy: { range: 9 },
            //     tag: 'creature',
            // },
            'die.mp3': {
                loop:false,
                trigger:'wolf.die',
                delay:0,
                volume:0.3,
                proxy: { range: 9 },
                rate:2,
                tag: 'creature',
            }
        },
        wraith: {
            'die.mp3': {
                loop:false,
                trigger:'wraith.die',
                delay:0,
                volume:0.4,
                proxy: { range: 9 },
                tag: 'creature',
            },
            'low_linger.mp3': {
                loop:false,
                trigger:'wraith@(time.random[10,30])',
                delay:0,
                volume:0.4,
                proxy: { range: 9 },
                tag: 'creature',
            },
            'scream.mp3': {
                loop:false,
                trigger:'wraith.spawn',
                delay:0,
                volume:0.3,
                proxy: { range: 9 },
                tag: 'creature',
            },
            'wipple.mp3': {
                loop:false,
                trigger:'wraith.attack',
                delay:0,
                volume:0.4,
                rate:1.25,
                proxy: { range: 9 },
                tag: 'creature',
            },
        },
        zombie: {
            'dies.mp3': {
                loop:false,
                trigger:'zombie.die',
                volume:0.6,
                proxy: { range: 7 }, 
                tag:'creature',
                variants:5,
                vary:{
                    pitch:0.5,
                    rate:0.2,
                },
            },
            'groan.mp3': {
                loop:false,
                trigger:'zombie@(time.random[15,45])',
                delay:-1,
                proxy:{ range: 8 },
                volume:0.5,
                tag:'creature',
            },
        },
    },
    enviorment: {
        'golbin_camp_fire.mp3': {
            loop:true,
            trigger:{
                //the goblin_campfire block is placed down in the world
                start:'block[#campfire].placed',
                end:'!self.trigger.start',
            }, 
            proxy: { range: 15 },
            delay:-1,
            volume:0.3,
            tag:'ambient',
        },
        'new_day.mp3': {
            loop:false,
            trigger:'time.hour[0]',
            volume:0.7,
            delay:5, //wait time between trying to run audio again
            tag:'ambient',
        },
        'night_ambience.mp3': null,
        // {
        //     loop:false,
        //     trigger:'(22 <= time.hour < 6) & time.random[10,50]',
        //     delay:-1,
        //     volume:0.25,
        //     tag:'ambient'
        // },
        'night_ambience_2.mp3':       null,
        'night_ambience_silence.mp3': null,
        weather: {
            'rain_light.mp3': {
                loop:true,
                trigger:{
                    start:'weather[rain]',
                    end:'!self.trigger.start',
                },
                volume:0.35,
                tag:'weather',
                delay:0,
            },
            'rain.mp3': {
                loop:true,
                trigger:{
                    start:'weather[storm]',
                    end:'!self.trigger.start',
                },
                volume:0.25,
                tag:'weather',
                delay:0,
            },
            'lightning_strike.mp3': {
                loop:false,
                trigger:'weather.lightning', //when lightning strikes, instantce action
                volume:0.45,
                tag:'weather',
                delay:0,
            }
        }
    },
    event: {
        'level_up.wav': {
            loop:false,
            trigger:'player.levelup', //instantce action (can only happen once per moment, wont constantly return true once done. )
            delay:0,
            volume:0.65,
            tag:'ui',
        },
    },
    interaction: {
        block: {
            '#door_close.wav': {
                loop:false,
                trigger:'block[#door].close',
                delay:0,
                volume:0.7,
                proxy: { range: 7 },
                tag:'block',
            },
            '#door_open.wav': {
                loop:false,
                trigger:'block[#door].open',
                delay:0,
                volume:0.7,
                proxy: { range: 7 },
                tag:'block',
            },
            '#key_unlock_high.wav': null,
            '#key_unlock_low.wav':  null,
            'chest_close.mp3': {
                loop:false,
                trigger:'player.interaction[chest].exit', //instantce action
                delay:0,
                volume:0.4,
                proxy: { range: 7 },
                tag:'block',
            },
            'chest_open.mp3': {
                loop:false,
                trigger:'player.interaction[chest].open', //instantce action
                delay:0,
                volume:0.4,
                proxy: { range: 7 },
                tag:'block',
            },
        },
        item: {
            'fill_liquid.mp3': {
                loop:false,
                //the player fills water, or a cow is milked (into a bucket or a bottle: cow.milk[bucket] / cow.milk[bottle])
                trigger:'(player.interaction[fill_water]) | cow.milk',
                delay:0,
                volume:0.4,
                proxy: { range: 7 },
                rate:2,
                tag:'item',
            },
            'pour_water.mp3': {
                loop:false,
                trigger:'item[bucket].action[dump_water]', //the right click option in the inventory to dump bucket's water
                volume:0.4,
                proxy: { range: 7 },
                tag:'item',
            },
        },
    },
    music: {
        'day_ambient_chill.mp3':         null,
        'stress_ambient_background.mp3': null,
        'globe_ethereal.mp3':            null,
        'lofi_lobby.mp3':                null,
        day:{
            'going_day.mp3': null,
            'passive_day.mp3': null,
            atlas:[
                {
                    loop:true,
                    trigger:'time.phase[dawn, day, dusk]', //while the sun is up: 06:00 - 22:00 (SOUND_PHASES)
                    delay:[20, 60],         //a random silence between tracks, and before the first one once the night's music has faded out
                    fade:{ in:4, out:8 },   //seconds: every track fades in; when night comes, the one playing fades out
                    exclusive:'music',      //one music track at a time: the night's music waits for this one to fade out
                    method:'shuffle',       //every track once, in a random order, before any plays again
                    volume:0.2,
                    tag:'music'
                }
            ]
        },
        'passive_night.mp3': {
            loop:true,
            trigger:'time.phase[night]', //22:00 - 06:00 (SOUND_PHASES)
            delay:[20, 60],
            fade:{ in:4, out:8 },
            exclusive:'music',
            volume:0.2,
            tag:'music'
        },

        Medieval_unused: {
            'Medieval_1.mp3': null,
            'Medieval_2.mp3': null,
            'Medieval_3.mp3': null,
        },
    },
    place: {
        '#soil.mp3': {
            loop:false,
            trigger:'player.place[#soil]', //instantce action
            delay:0,
            volume:1,
            proxy: { range: 7 },
            tag:'block',
        },
        '#stone.mp3': {
            loop:false,
            trigger:'player.place[#stone]', //instantce action
            delay:0,
            volume:0.75,
            proxy: { range: 7 },
            tag:'block',
        },
        '#wood.mp3': {
            loop:false,
            trigger:'player.place[#wood]', //instantce action
            delay:0,
            volume:0.75,
            proxy: { range: 7 },
            tag:'block',
        },
        '#workbench.wav': null,
    },
    ui: {
        'click_keyboardPress.mp3': null,
        'flip_switch.mp3':         null,
        'important_click.mp3':     null,
        'fail.mp3': null,
        // {
        //     loop:false,
        //     trigger:'action[fail]', //action refers to when the player tries to select an invalid cell action (including not finding a path to a selected cell)
        //     delay:0,
        //     volume:0.2,
        //     tag:'ui',
        // },
        'inventory_close.mp3': {
            loop:false,
            trigger:'ui.inventory.exit', 
            delay:0,
            volume:0.35,
            tag:'ui',
        },
        'inventory_full.mp3': {
            loop:false,
            trigger:'ui.inventory.full', //inventory object has no space
            volume:0.5,
            tag:'ui',
        },
        'inventory_open.mp3':  {
            loop:false,
            trigger:'ui.inventory.open', 
            volume:0.5,
            tag:'ui',
        },
        'loading.mp3': null,
        // {
        //     loop:false,
        //     trigger:'game.screen[loading]', //loading screen
        //     volume:1,
        //     tag:'ui',
        // },
        'lofi_lobby.mp3':      null,
        'inventory_pickup.mp3': {
            loop:false,
            trigger:'ui.inventory.append', //when inventory append method is used (when player is given an item)
            volume:0.15,
            tag:'ui',
        },
    },
    worckbench_actions: {
        '#burn.mp3': {
            loop:true,
            trigger:{
                //a workbench-type block that has a fuel slot, while it's lit (burning)
                start:'block[#workbench & slot.fuel].lit',
                end:'!self.trigger.start'
            },
            proxy: { range: 5 },
            delay:0,
            volume:0.25,
            tag:'block',
        },
        cooking_pot: {
            //
            'cook.mp3': {
                loop:true,
                trigger:{
                    //if none of the food slots has a water type item and is cooking/smelting
                    start:'cooking_pot.slot.input[!#water] & cooking_pot.lit',
                    end:'!self.trigger.start'
                },
                proxy:{ range: 5 },
                delay:0,
                volume:0.25,
                tag:'block',
            },
            'water_boiling.wav': {
                loop:true,
                trigger:{
                    //if any food slots has a water type item and is cooking/smelting
                    start:'cooking_pot.slot.input[#water] & cooking_pot.lit',
                    //if the start trigger becomes false
                    end:'!self.trigger.start'
                },
                delay:0,
                proxy: { range: 5 },
                volume:0.25,
                tag:'block',
            },
        },
    },
};

/* ===== Sound triggers: the trigger language and every trigger word are in wot_audio_commands.txt ===== */

class soundTriggerError extends Error {
    constructor(message, source, pos){
        super(`${message} at character ${pos} in sound trigger "${source}"`);
        this.name = 'soundTriggerError';
        this.source = source;
        this.pos = pos;
    }
}

/** Splits a trigger string into tokens: { t, v, pos } (t is 'name', 'num', 'cmp' or the symbol itself). */
function _soundTriggerTokens(src){
    const out = [];
    let i = 0;
    while(i < src.length){
        const c = src[i];
        if(/\s/.test(c)){ i++; continue; }
        const two = src.slice(i, i + 2);
        if(two === '>=' || two === '<=' || two === '==' || two === '!='){ out.push({ t:'cmp', v:two, pos:i }); i += 2; continue; }
        if(c === '>' || c === '<'){ out.push({ t:'cmp', v:c, pos:i }); i++; continue; }
        if('#.[],!&|@()'.includes(c)){ out.push({ t:c, v:c, pos:i }); i++; continue; }
        const rest = src.slice(i);
        let m = /^\d+(?:\.\d+)?/.exec(rest);
        if(m){ out.push({ t:'num', v:Number(m[0]), pos:i }); i += m[0].length; continue; }
        m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(rest);
        if(m){ out.push({ t:'name', v:m[0], pos:i }); i += m[0].length; continue; }
        throw new soundTriggerError(`unexpected character '${c}'`, src, i);
    }
    return out;
}

/** Reads one trigger string into a tree (the trees are listed in wot_audio_commands.txt). Throws soundTriggerError when it can't. */
function _parseSoundTrigger(src){
    const tk = _soundTriggerTokens(src);
    let k = 0;
    const is = (t, ahead = 0) => !!tk[k + ahead] && tk[k + ahead].t === t;
    const fail = msg => { throw new soundTriggerError(msg, src, tk[k] ? tk[k].pos : src.length); };
    const expect = (t, what) => { if(!is(t)) fail(`expected ${what}`); return tk[k++]; };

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
    // A comparison: a value and a number either way round (time.hour >= 22, 22 <= time.hour), or a range of them
    // (22 <= time.hour < 6, 22 > time.hour >= 6), read as each pair together (&). A range whose two bounds go the
    // same way and are out of order wraps around: 22 <= time.hour < 6 is 22:00..06:00 (time.hour >= 22 | time.hour < 6).
    const FLIP = { '<':'>', '>':'<', '<=':'>=', '>=':'<=', '==':'==', '!=':'!=' };
    function compare(){
        const lead = is('num') && is('cmp', 1);   // (a number first: 22 <= time.hour)
        const items = [lead ? { num: tk[k++].v, pos: tk[k - 1].pos } : { node: primary() }];
        if(!is('cmp')) return items[0].node;
        const ops = [];
        while(is('cmp')){
            ops.push(tk[k++].v);
            items.push(is('num') ? { num: tk[k++].v, pos: tk[k - 1].pos } : { node: primary() });
        }
        const pairs = ops.map((op, i) => {
            const a = items[i], b = items[i + 1];
            if(a.node && b.node) throw new soundTriggerError(`'${op}' compares two values: one side must be a number`, src, tk[k - 1].pos);
            if(!a.node && !b.node) throw new soundTriggerError(`'${op}' compares two numbers: one side must be a value (time.hour)`, src, b.pos);
            return a.node ? { type:'compare', op, left: a.node, right: b.num } : { type:'compare', op: FLIP[op], left: b.node, right: a.num };
        });
        if(pairs.length === 1) return pairs[0];
        if(pairs.length === 2 && !items[0].node && items[1].node && !items[2].node){
            const up = ops.every(o => o === '<' || o === '<='), down = ops.every(o => o === '>' || o === '>=');
            const lo = up ? items[0].num : items[2].num, hi = up ? items[2].num : items[0].num;
            if((up || down) && lo > hi) return { type:'or', items: pairs, wraps: true };
        }
        return { type:'and', items: pairs };
    }
    let inFilter = 0;   // > 0 while reading a filter's items, where a bare number is allowed
    function primary(){
        if(is('(')){ k++; const n = or(); expect(')', "')'"); return n; }
        if(inFilter && is('num')) return { type:'number', value: tk[k++].v };
        const pos = tk[k] ? tk[k].pos : src.length;
        const steps = [step()];
        while(is('.')){ k++; steps.push(step()); }
        return { type:'chain', steps, pos };
    }
    function step(){
        const tag = is('#') ? (k++, true) : false;
        const name = expect('name', 'a name').v;
        let filter = null;
        if(is('!') && is('[', 1)){ k++; filter = { negate:true, items: filterItems() }; }
        else if(is('[')) filter = { negate:false, items: filterItems() };
        return { name, tag, filter };
    }
    // A filter item is a whole condition ([#workbench & slot.fuel], [fill_water|milk]). The common simple ones
    // stay flat: a name, #name, !name or a number -> { value, tag, not }; anything else -> { expr: tree }.
    const bare = n => n.type === 'chain' && n.steps.length === 1 && !n.steps[0].filter;
    function filterItem(n){
        if(n.type === 'number') return { value: n.value, tag: false, not: false };
        if(bare(n)) return { value: n.steps[0].name, tag: n.steps[0].tag, not: false };
        if(n.type === 'not' && bare(n.expr)) return { value: n.expr.steps[0].name, tag: n.expr.steps[0].tag, not: true };
        return { expr: n };
    }
    function filterItems(){
        expect('[', "'['");
        inFilter++;
        const items = [];
        for(;;){
            if(is(']')) fail('expected a filter item');
            items.push(filterItem(or()));
            if(!is(',')) break;
            k++;
        }
        inFilter--;
        expect(']', "']'");
        return items;
    }

    if(!tk.length) fail('empty trigger');
    const tree = or();
    if(k < tk.length) fail(`unexpected '${tk[k].v}'`);
    return tree;
}

const _soundTriggerCache = new Map();   // string -> its tree, as written (self references not yet replaced)
const _soundSpanCache = new WeakMap();  // { start, end } object -> its span, self references replaced
/** The tree of one trigger string, as written. */
function _soundTriggerTree(src){
    let tree = _soundTriggerCache.get(src);
    if(!tree){ tree = _parseSoundTrigger(src); _soundTriggerCache.set(src, tree); }
    return tree;
}

/**
 * Replaces each `self.<path>` chain in a tree with the tree it names: get(path, src, pos) returns it.
 * Only the parts that change are copied, so the cached trees stay as they are.
 */
function _resolveSelf(node, get, src){
    const again = n => _resolveSelf(n, get, src);
    switch(node.type){
        case 'chain': {
            const first = node.steps[0];
            if(first.name === 'self' && !first.tag){
                if(node.steps.some(s => s.filter)) throw new soundTriggerError("a 'self' reference can't have a filter", src, node.pos);
                return get(node.steps.slice(1).map(s => s.name).join('.'), src, node.pos);
            }
            let changed = false;
            const steps = node.steps.map(s => {
                if(!s.filter || !s.filter.items.some(it => it.expr)) return s;
                let mine = false;
                const items = s.filter.items.map(it => {
                    if(!it.expr) return it;
                    const e = again(it.expr);
                    if(e === it.expr) return it;
                    mine = true;
                    return { expr: e };
                });
                if(!mine) return s;
                changed = true;
                return Object.assign({}, s, { filter: { negate: s.filter.negate, items } });
            });
            return changed ? { type:'chain', steps, pos: node.pos } : node;
        }
        case 'at': {
            const target = again(node.target), context = again(node.context);
            return target === node.target && context === node.context ? node : { type:'at', target, context };
        }
        case 'compare': { const left = again(node.left); return left === node.left ? node : Object.assign({}, node, { left }); }
        case 'not':     { const expr = again(node.expr); return expr === node.expr ? node : { type:'not', expr }; }
        case 'and': case 'or': {
            const items = node.items.map(again);
            return items.every((n, i) => n === node.items[i]) ? node : { type: node.type, items };
        }
        default: return node;   // 'number'
    }
}

/**
 * Reads a trigger and replaces its `self` references.
 * `fields` = what `self.<path>` can name: { 'trigger.start': string, 'trigger.end': string } for a
 * { start, end } trigger, { trigger: string } for a string one. A field that names itself (directly or
 * through another field) is an error.
 */
function _readWithSelf(fields){
    const done = {};
    const get = (path, src, pos, stack) => {
        if(!(path in fields)) throw new soundTriggerError(`'self.${path}' isn't something a trigger can refer to (use self.trigger.start or self.trigger.end)`, src, pos);
        if(fields[path] == null) throw new soundTriggerError(`'self.${path}' is empty`, src, pos);
        if(stack.includes(path)) throw new soundTriggerError(`'self.${path}' refers back to itself`, src, pos);
        if(!(path in done)){
            const own = fields[path], next = [...stack, path];
            done[path] = _resolveSelf(_soundTriggerTree(own), (p, s, q) => get(p, s, q, next), own);
        }
        return done[path];
    };
    return path => fields[path] == null ? null : get(path, fields[path], 0, []);
}

/**
 * Reads an audio object's trigger: a string -> its tree, { start, end } -> { type:'span', start, end }.
 *   readSoundTrigger('!#entity.break')  ->  { type:'not', expr:{ type:'chain', steps:[ { name:'entity', tag:true, filter:null }, { name:'break', ... } ] } }
 * In a { start, end } trigger, `self.trigger.start` / `self.trigger.end` stand for the other condition:
 *   { start:'#entity.break[#wood]', end:'!self.trigger.start' }  ->  end = !#entity.break[#wood]
 */
function readSoundTrigger(trigger){
    if(trigger == null) return null;
    if(typeof trigger === 'string') return _readWithSelf({ trigger })('trigger');
    if(typeof trigger === 'object' && !Array.isArray(trigger)){
        let span = _soundSpanCache.get(trigger);
        if(!span){
            const read = _readWithSelf({ 'trigger.start': trigger.start, 'trigger.end': trigger.end });
            span = { type:'span', start: read('trigger.start'), end: read('trigger.end') };
            _soundSpanCache.set(trigger, span);
        }
        return span;
    }
    throw new soundTriggerError('a trigger must be a string or { start, end }', String(trigger), 0);
}

/**
 * Checks a trigger tree. The logic (!, &, |, comparisons) is handled here; the game questions go to
 * query(node, ev), which gets each 'chain' and 'at' node and returns a truthy value (or a number when the
 * node is the left side of a comparison). `ev(node)` evaluates a sub-tree, e.g. an 'at' node's context.
 * A 'span' has two conditions: check span.start and span.end separately.
 */
function evaluateSoundTrigger(tree, query){
    if(typeof tree === 'string' || (tree && !tree.type)) tree = readSoundTrigger(tree);
    if(!tree) return false;
    const ev = n => evaluateSoundTrigger(n, query);
    switch(tree.type){
        case 'not': return !ev(tree.expr);
        case 'and': return tree.items.every(ev);
        case 'or':  return tree.items.some(ev);
        case 'compare': {
            const v = Number(tree.left.type === 'chain' ? query(tree.left, ev, true) : ev(tree.left));   // (true: asked for a number, time.hour)
            switch(tree.op){
                case '>':  return v >  tree.right;
                case '<':  return v <  tree.right;
                case '>=': return v >= tree.right;
                case '<=': return v <= tree.right;
                case '==': return v === tree.right;
                case '!=': return v !== tree.right;
            }
            return false;
        }
        case 'number': return tree.value;   // (only inside a filter item's expr)
        case 'span': throw new soundTriggerError('a { start, end } trigger: evaluate its start and end separately (soundTriggerSpan)', '(span)', 0);
        default: return !!query(tree, ev);   // 'chain', 'at'
    }
}

/**
 * When a sound starts and stops, as two trees: { start, end }.
 *   { start, end } trigger   -> both as written (a missing `end` means "when `start` stops holding")
 *   a string trigger         -> start = the condition, end = not the condition
 * So a looping sound with a plain string trigger (enviorment/golbin_camp_fire.mp3) plays while the condition holds.
 * An instant event (player.levelup, ui.inventory.open: true only at the moment it happens) just starts a sound.
 */
function soundTriggerSpan(trigger){
    const t = readSoundTrigger(trigger);
    if(!t) return null;
    if(t.type !== 'span') return { start: t, end: { type:'not', expr: t } };
    return { start: t.start, end: t.end ?? (t.start ? { type:'not', expr: t.start } : null) };
}

const SOUND_FILE_EXT = /\.(mp3|wav|ogg|m4a|flac|aac|webm)$/i;
const _isSoundConfig = v => !!v && typeof v === 'object' && !Array.isArray(v) && ('trigger' in v || 'loop' in v);
/**
 * Calls fn(config, path, atlas) for every audio object in the tree: each audio file whose value is an object
 * (path = 'breaking/#wood.mp3', atlas = false) and each entry of a folder's `atlas` list (path = the folder,
 * 'breaking/wood', atlas = true). Paths are relative to the audio folder (Assets/world_of_theaya/audio).
 */
function eachSoundConfig(fn, tree = THEAYA_SOUNDS, path = ''){
    for(const [key, v] of Object.entries(tree)){
        const p = path ? path + '/' + key : key;
        if(key === 'atlas' && Array.isArray(v)){
            for(const cfg of v) if(_isSoundConfig(cfg)) fn(cfg, path, true);
            continue;
        }
        if(!v || typeof v !== 'object' || Array.isArray(v)) continue;
        if(SOUND_FILE_EXT.test(key) || _isSoundConfig(v)) fn(v, p, false);
        else eachSoundConfig(fn, v, p);
    }
}

/**
 * The files a folder's atlas picks from, as paths ('attack/fist/#fist_1'), in the folder's order: every file
 * whose value is null (the key is the file) or a string (the string names the file). Left out: `false`, files
 * with their own audio object (they play by themselves), sub-folders and the `atlas` list itself.
 * A name can leave out its extension ('#fist_1'); the game then looks for .mp3, .wav, .ogg.
 *   soundAtlasFiles('breaking/wood') -> ['breaking/wood/chop_1.mp3', ... 'breaking/wood/chop_6.mp3']
 */
function soundAtlasFiles(folder, tree = THEAYA_SOUNDS){
    let node = tree;
    for(const seg of String(folder).split('/')) node = node && node[seg];
    if(!node || typeof node !== 'object' || Array.isArray(node)) return [];
    const out = [];
    for(const [k, v] of Object.entries(node)){
        if(k === 'atlas') continue;
        if(v === null) out.push(folder + '/' + k);
        else if(typeof v === 'string' && v) out.push(folder + '/' + v);
    }
    return out;
}

/** Is a key of THEAYA_SOUNDS (with its value) a folder? Else it's an audio file, or its folder's `atlas` list (as eachSoundConfig reads them). */
function soundIsFolder(key, v){
    return key !== 'atlas' && !!v && typeof v === 'object' && !Array.isArray(v) && !SOUND_FILE_EXT.test(key) && !_isSoundConfig(v);
}
/**
 * What THEAYA_SOUNDS has at a path: a list of names (['entity', 'wolf', 'die.mp3']) or one string ('entity/wolf/die.mp3').
 * Each name is a key of the folder before it; a name that isn't one is taken for the one key that differs from it only
 * in case ('walking' -> 'Walking'). The last name can also be 'atlas' (its folder's atlas: the first entry) or 'atlas[n]'
 * (the n-th, from 1). The admin console's audio command finds what it plays with it. Returns null when nothing is there,
 * else one of:
 *   { kind:'folder', path, tree }      a folder ([] or '': the whole of THEAYA_SOUNDS, path '')
 *   { kind:'file', path, file, cfg }   an audio file: cfg = its audio object, or null for a file with none (null,
 *                                      false, or a string naming the file: then that file is `file`)
 *   { kind:'atlas', path, folder, cfg, n, of, files }   the n-th of the `of` entries of a folder's atlas, and the
 *                                      files it picks from (soundAtlasFiles)
 *   soundAt('entity/wolf/die.mp3')            -> { kind:'file', path:'entity/wolf/die.mp3', file:'entity/wolf/die.mp3', cfg:{ trigger:'wolf.die', ... } }
 *   soundAt(['breaking', 'wood', 'atlas[2]']) -> { kind:'atlas', path:'breaking/wood/atlas[2]', n:2, of:2, cfg:{ trigger:{ start:'player.break[#wood]', ... } }, ... }
 */
function soundAt(path, tree = THEAYA_SOUNDS){
    const names = Array.isArray(path) ? path.map(String) : String(path).split('/').filter(Boolean);
    let node = tree;
    const got = [];
    for(let i = 0; i < names.length; i++){
        const name = names[i], last = i === names.length - 1, folder = got.join('/');
        const atlas = last && /^atlas(?:\[(\d+)\])?$/i.exec(name);
        if(atlas){
            const list = Array.isArray(node.atlas) ? node.atlas.filter(_isSoundConfig) : [], n = atlas[1] ? Number(atlas[1]) : 1;
            if(!list[n - 1]) return null;
            return { kind:'atlas', path: (folder ? folder + '/' : '') + 'atlas' + (list.length > 1 ? `[${n}]` : ''), folder, cfg: list[n - 1], n, of: list.length, files: soundAtlasFiles(folder, tree) };
        }
        let key = name !== 'atlas' && Object.prototype.hasOwnProperty.call(node, name) ? name : null;
        if(key == null){
            const low = name.toLowerCase(), alike = Object.keys(node).filter(k => k !== 'atlas' && k.toLowerCase() === low);
            if(alike.length === 1) key = alike[0];
        }
        if(key == null) return null;
        const v = node[key];
        got.push(key);
        if(soundIsFolder(key, v)){ node = v; continue; }
        if(!last) return null;   // (nothing is under a file)
        const at = got.join('/');
        return { kind:'file', path: at, file: typeof v === 'string' && v ? (folder ? folder + '/' : '') + v : at, cfg: v && typeof v === 'object' && !Array.isArray(v) ? v : null };
    }
    return { kind:'folder', path: got.join('/'), tree: node };
}

/**
 * Defaults for audio objects:
 *   - a sound whose `loop` isn't false and that has no `delay` gets delay 0
 *   - a `loop: { number, delay }` without its own `delay` gets delay 0 (no pause between its plays); a per:'cell'
 *     loop doesn't: without a delay its plays go by the distance walked instead
 *   - an atlas entry without a `method` gets method 'random'
 *   - a { start } trigger without an `end` gets end '!self.trigger.start' (stops when start stops holding)
 */
function applySoundDefaults(tree = THEAYA_SOUNDS){
    eachSoundConfig((cfg, _path, atlas) => {
        if(!('delay' in cfg) && cfg.loop !== false) cfg.delay = 0;
        if(cfg.loop && typeof cfg.loop === 'object' && cfg.loop.per !== 'cell' && !('delay' in cfg.loop)) cfg.loop.delay = 0;
        if(atlas && !('method' in cfg)) cfg.method = 'random';
        const t = cfg.trigger;
        if(t && typeof t === 'object' && !Array.isArray(t) && t.start != null && t.end == null) t.end = '!self.trigger.start';
    }, tree);
}

/**
 * How loud a sound is for the player, 0..1, from its audio object's `proxy`:
 *   no proxy / proxy:false  -> 1: heard everywhere at full volume
 *   proxy:{ range }         -> proximity based: 1 where it happens, fading in a straight line with distance,
 *                              still heard (quietly) at exactly `range` cells, and 0 further away (don't play it)
 *   proxy:{ range, curve }  -> the same range, but curve(distance, range) gives the volume (0..1) inside it
 *                              instead of the straight line; beyond `range` it's still 0. (No sound uses one yet.)
 *                              e.g. curve: (d, range) => 1 - (d / range) ** 2   // loud for longer, then drops off
 * `distance` = cells between where the sound happens (the creature / block / entity) and the player.
 * A looping sound should be asked again as things move, so it fades in and out instead of cutting off.
 *   soundProxyVolume({ proxy:{ range:8 } }, 0)  -> 1
 *   soundProxyVolume({ proxy:{ range:8 } }, 4)  -> 0.56
 *   soundProxyVolume({ proxy:{ range:8 } }, 8)  -> 0.11
 *   soundProxyVolume({ proxy:{ range:8 } }, 9)  -> 0
 */
function soundProxyVolume(cfg, distance){
    const p = cfg && cfg.proxy;
    if(!p || typeof p !== 'object') return 1;
    const range = Number(p.range);
    if(!(range >= 0)) return 1;   // a broken range: checkSoundTriggers warns about it, play it normally
    const d = Math.max(0, Number(distance));
    if(!(d <= range)) return 0;   // further than the range (or no distance at all)
    if(typeof p.curve === 'function'){
        let v;
        try { v = Number(p.curve(d, range)); } catch(e){ v = NaN; }
        if(isFinite(v)) return Math.max(0, Math.min(1, v));   // a curve that fails or returns nothing falls back to the line
    }
    return 1 - d / (range + 1);
}

/**
 * An audio object's loudest volume, 0..1: its `volume`, or 1 when it has none (a broken value also counts as 1;
 * checkSoundTriggers warns about it). A volume by type ({ player:0.3, '#passive':0.2, default:0.15 }) gives the
 * one for `type`, the key for what makes the sound ('player', a creature's or block's id, or a '#' group: the
 * game picks it with TheayaAudio.volumeKey), else its `default` (else 1).
 *   soundMaxVolume({ volume:0.5 }) -> 0.5      soundMaxVolume({}) -> 1
 *   soundMaxVolume({ volume:{ player:0.3, default:0.15 } }, 'zombie') -> 0.15
 *   soundMaxVolume({ volume:{ '#passive':0.2, default:0.15 } }, '#passive') -> 0.2
 */
function soundMaxVolume(cfg, type = null){
    if(!cfg || cfg.volume == null) return 1;
    let v = cfg.volume;
    if(v && typeof v === 'object') v = type != null && v[type] != null ? v[type] : (v.default ?? 1);
    v = Number(v);
    return isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
}

/**
 * How loud a `volume` (0..1) sounds -> the level the browser plays it at. Ears hear loudness on a curve: an
 * <audio> element at 0.5 only sounds a little quieter than at 1. Squaring it makes `volume` mean what it says:
 * 0.5 sounds about half as loud (the element gets 0.25), 0.35 about a third (0.12).
 *   soundGain(1) -> 1    soundGain(0.5) -> 0.25    soundGain(0) -> 0
 */
const SOUND_VOLUME_CURVE = 2;
function soundGain(volume){
    return Math.pow(Math.max(0, Math.min(1, Number(volume) || 0)), SOUND_VOLUME_CURVE);
}

/**
 * The level an audio object plays at for the player, 0..1 (what the <audio> element gets): its `volume` as heard
 * (soundGain), faded by its `proxy` for the distance (cells between the source and the player).
 *   soundVolume({ volume:0.5, proxy:{ range:8 } }, 0) -> 0.25   (sounds half as loud as volume 1)
 *   soundVolume({ volume:0.5, proxy:{ range:8 } }, 4) -> 0.14
 *   soundVolume({ volume:0.5 }, 100)                  -> 0.25   (no proxy: heard everywhere)
 * `type` = the key for what makes the sound, for a volume by type (see soundMaxVolume). `shift` is added to its
 * volume first (its tag's slider in Settings > Audio: TheayaAudio.tagShift), keeping it inside 0..1:
 *   soundVolume({ volume:0.25 }, 0, null, 0.65)       -> 0.81   (volume 0.9)
 */
function soundVolume(cfg, distance, type = null, shift = 0){
    return soundGain(soundMaxVolume(cfg, type) + shift) * soundProxyVolume(cfg, distance);
}

/**
 * The versions an audio object plays in, from its `vary` / `variants` (any audio object: a file, an atlas or a
 * synth), so repeats don't sound the same: [{ pitch, rate }, ...], factors on how it's written (1 = unchanged).
 *   vary: 0.05                      -> each version up to 5% higher or lower in pitch (like a synth's vary)
 *   vary: { pitch:0.05, rate:0.1 }  -> pitch up to +-5%, speed up to +-10% (either can be left out)
 *   variants: 5                     -> how many versions (1..16; default 4 with a vary, else 1). Version 0 is the
 *                                      sound as written, the others are rolled once when the game loads; every
 *                                      play picks one at random.
 * A pitch change moves the speed with it (an <audio> element can't do one without the other: the library's
 * play({ pitch })), so a version plays at rate x pitch; `rate` on its own keeps the pitch.
 *   soundVersions({ volume:0.5 })                      -> [{ pitch:1, rate:1 }]
 *   soundVersions({ vary:{ rate:0.1 }, variants:3 })   -> [{ pitch:1, rate:1 }, { pitch:1, rate:0.93 }, { pitch:1, rate:1.06 }]
 * `random` = a function giving 0..1 (tests pass their own).
 */
function soundVersions(cfg, random = Math.random){
    const v = cfg && cfg.vary;
    const amt = x => Math.max(0, Math.min(1, Number(x) || 0));
    const pitch = typeof v === 'number' ? amt(v) : v && typeof v === 'object' ? amt(v.pitch) : 0;
    const rate = v && typeof v === 'object' ? amt(v.rate) : 0;
    const want = Number(cfg && cfg.variants);
    const n = want >= 1 ? Math.min(16, Math.round(want)) : (pitch > 0 || rate > 0 ? 4 : 1);
    const out = [{ pitch: 1, rate: 1 }];
    for(let i = 1; i < n; i++) out.push({ pitch: 1 + pitch * (random() * 2 - 1), rate: 1 + rate * (random() * 2 - 1) });
    return out;
}

/**
 * An audio object's `fade` as seconds { in, out } (0 = none). in: every play starts silent and rises to its volume over
 * that long; out: a looping sound that stops (its `end` holds, or it gives way in its exclusive group) sinks to silence
 * over that long instead of AUDIO_STOP_FADE's quick cut. Both run on the game's clock (TheayaAudio.ramp), so they wait
 * while the game is paused.
 *   soundFade({ fade:{ in:4, out:8 } }) -> { in:4, out:8 }    soundFade({ fade:3 }) -> { in:3, out:3 }    soundFade({}) -> { in:0, out:0 }
 */
function soundFade(cfg){
    const f = cfg && cfg.fade, n = x => Number(x) > 0 ? Number(x) : 0;
    if(typeof f === 'number') return { in: n(f), out: n(f) };
    if(f && typeof f === 'object') return { in: n(f.in), out: n(f.out) };
    return { in: 0, out: 0 };
}

/**
 * The loudest an audio object plays, 0..1: its `volume` (1 when it has none), or the highest value of a volume by
 * type, where a missing `default` counts as 1 (whatever it doesn't name plays at 1 then).
 *   soundTopVolume({ volume:0.35 }) -> 0.35      soundTopVolume({}) -> 1
 *   soundTopVolume({ volume:{ player:0.5, '#passive':0.35, default:0.6 } }) -> 0.6
 *   soundTopVolume({ volume:{ player:0.3 } }) -> 1
 */
function soundTopVolume(cfg){
    const v = cfg && cfg.volume;
    if(!v || typeof v !== 'object') return soundMaxVolume(cfg);
    const all = Object.keys(v).map(k => soundMaxVolume(cfg, k));
    if(v.default == null) all.push(1);
    return Math.max(...all);
}

/**
 * Every tag of the audio objects that play (have a trigger), with the volume of its loudest sound (the highest
 * soundTopVolume among them): Map tag -> 0..1, in the order THEAYA_SOUNDS first has the tags. A tag's slider in
 * Settings > Audio starts at its loudest sound (TheayaAudio.tagShift).
 *   soundTagTops().get('weather') -> 0.35   (rain_light.mp3; rain.mp3 and lightning_strike.mp3 are 0.25)
 */
function soundTagTops(tree = THEAYA_SOUNDS){
    const tops = new Map();
    eachSoundConfig(cfg => {
        if('trigger' in cfg && typeof cfg.tag === 'string' && cfg.tag) tops.set(cfg.tag, Math.max(tops.get(cfg.tag) ?? 0, soundTopVolume(cfg)));
    }, tree);
    return tops;
}

/* ======================================================================================================
 * Synthesized sounds: an audio object's `synth` is played by the graphics library, as
 * new SoundObject('synth', { synth: spec }) (libs/MAL_Graphics_Engine.js, help('synth') in the console), which
 * renders it into WAVs in memory and picks a version on every play. The fields are in wot_audio_commands.txt.
 * ====================================================================================================== */
/** Problems with a synth spec, as messages ([] = fine): the library's own check. */
const _synthProblems = spec => (typeof MALEngine !== 'undefined' && MALEngine.synth) ? MALEngine.synth.problems(spec) : [];

/** A tree as text without positions, to compare two trees. */
const _soundTreeKey = tree => JSON.stringify(tree, (k, v) => k === 'pos' ? undefined : v);

/**
 * Checks every audio object and warns in the console about problems: a trigger that can't be read (including
 * a broken `self` reference), a { start, end } trigger whose end means the same as its start once `self`
 * references are replaced (it would stop the moment it starts), and an atlas `method` that isn't 'random',
 * 'shuffle' or 'order'. Returns [{ path, error }].
 */
function checkSoundTriggers(tree = THEAYA_SOUNDS){
    const problems = [];
    const warn = (path, error) => { problems.push({ path, error }); console.warn(`THEAYA_SOUNDS ${path}: ${error.message}`); };
    eachSoundConfig((cfg, path, atlas) => {
        if(atlas && 'method' in cfg && cfg.method !== 'random' && cfg.method !== 'shuffle' && cfg.method !== 'order')
            warn(path, new Error(`atlas method '${cfg.method}' should be 'random', 'shuffle' or 'order'`));
        if('synth' in cfg) for(const m of _synthProblems(cfg.synth)) warn(path, new Error(m));
        if(atlas && !cfg.synth && !soundAtlasFiles(path, tree).length)
            warn(path, new Error(`its atlas has no files to pick from (give them a value of null or a file name)`));
        if('proxy' in cfg && cfg.proxy !== false && !(cfg.proxy && typeof cfg.proxy === 'object' && Number(cfg.proxy.range) >= 0))
            warn(path, new Error(`proxy should be false or { range: <cells> } (got ${JSON.stringify(cfg.proxy)})`));
        else if(cfg.proxy && 'curve' in cfg.proxy && typeof cfg.proxy.curve !== 'function')
            warn(path, new Error(`proxy.curve should be a function (distance, range) => volume 0..1`));
        else if(cfg.proxy && 'pan' in cfg.proxy && typeof cfg.proxy.pan !== 'boolean' && !(typeof cfg.proxy.pan === 'number' && cfg.proxy.pan >= 0 && cfg.proxy.pan <= 1))
            warn(path, new Error(`proxy.pan should be false (no direction), true, or a number from 0 to 1 (got ${JSON.stringify(cfg.proxy.pan)})`));
        const vol01 = v => typeof v === 'number' && v >= 0 && v <= 1;
        if(cfg.volume != null && !vol01(cfg.volume) && !(cfg.volume && typeof cfg.volume === 'object' && !Array.isArray(cfg.volume) && Object.values(cfg.volume).every(vol01)))
            warn(path, new Error(`volume should be a number from 0 to 1, or one per type like { player:0.3, default:0.15 } (got ${JSON.stringify(cfg.volume)})`));
        const L = cfg.loop;
        if(L && typeof L === 'object' && 'per' in L && L.per !== 'cell')
            warn(path, new Error(`loop.per should be 'cell' (got ${JSON.stringify(L.per)})`));
        else if(L && typeof L === 'object' && L.per === 'cell' && !([].concat(L.number ?? 1).every(n => Number(n) > 0)))
            warn(path, new Error(`loop.number should be how many plays per cell, above 0 (got ${JSON.stringify(L.number)})`));
        else if(L && typeof L === 'object' && L.per === 'cell' && L.delay != null
                && !(typeof L.delay === 'number' && (L.delay >= 0 || L.delay === -1)) && !(Array.isArray(L.delay) && L.delay.length === 2 && L.delay.every(n => typeof n === 'number' && n >= 0)))
            warn(path, new Error(`loop.delay should be the seconds between plays, or [min, max] (got ${JSON.stringify(L.delay)})`));
        const amt01 = x => typeof x === 'number' && x >= 0 && x <= 1;
        if(cfg.vary != null && !amt01(cfg.vary) && !(cfg.vary && typeof cfg.vary === 'object' && !Array.isArray(cfg.vary)
                && Object.keys(cfg.vary).every(k => (k === 'pitch' || k === 'rate') && amt01(cfg.vary[k]))))
            warn(path, new Error(`vary should be a number from 0 to 1 (pitch), or { pitch, rate } with numbers from 0 to 1 (got ${JSON.stringify(cfg.vary)})`));
        if(cfg.variants != null && !(typeof cfg.variants === 'number' && cfg.variants >= 1 && cfg.variants <= 16))
            warn(path, new Error(`variants should be how many versions, 1 to 16 (got ${JSON.stringify(cfg.variants)})`));
        if(cfg.priority != null && !(typeof cfg.priority === 'number' && isFinite(cfg.priority)))
            warn(path, new Error(`priority should be a number (higher plays first; got ${JSON.stringify(cfg.priority)})`));
        if(cfg.exclusive != null && typeof cfg.exclusive !== 'boolean' && !(typeof cfg.exclusive === 'string' && cfg.exclusive))
            warn(path, new Error(`exclusive should be true, false or a group name (got ${JSON.stringify(cfg.exclusive)})`));
        if(cfg.fade != null && !(typeof cfg.fade === 'number' && cfg.fade >= 0) && !(cfg.fade && typeof cfg.fade === 'object' && !Array.isArray(cfg.fade)
                && Object.keys(cfg.fade).every(k => (k === 'in' || k === 'out') && typeof cfg.fade[k] === 'number' && cfg.fade[k] >= 0)))
            warn(path, new Error(`fade should be { in, out } in seconds (either can be left out), or one number for both (got ${JSON.stringify(cfg.fade)})`));
        if(cfg.tag != null && (typeof cfg.tag !== 'string' || !cfg.tag))
            warn(path, new Error(`tag should be a name, like 'combat' (got ${JSON.stringify(cfg.tag)})`));
        else if(cfg.tag == null && 'trigger' in cfg)   // (Settings > Audio has a slider per tag: TheayaAudio.tags)
            warn(path, new Error(`it has no tag, so no slider in Settings > Audio changes how loud it is (give it one, like tag:'footsteps')`));
        if(!('trigger' in cfg)) return;
        let read;
        try { read = readSoundTrigger(cfg.trigger); }
        catch(e){ warn(path, e); return; }
        if(read && read.type === 'span' && read.start && read.end && _soundTreeKey(read.start) === _soundTreeKey(read.end))
            warn(path, new Error(`its end trigger means the same as its start ("${cfg.trigger.start}"), so it would stop as soon as it starts`));
    }, tree);
    return problems;
}

applySoundDefaults();
checkSoundTriggers();

/* ===== TheayaAudio: playing the sounds in the game (how it works: wot_audio_commands.txt) ===== */

/** Trigger verbs where one source only plays its most specific match (see TheayaAudio.rankOf / groupOf). */
const AUDIO_EXCLUSIVE = ['walk', 'break'];
/** Seconds a looping sound fades out over when its `end` trigger holds (TheayaAudio.stopLoop). */
const AUDIO_STOP_FADE = 0.12;
/** Extensions tried, in order, for a file named without one in THEAYA_SOUNDS ('#fist_1'). */
const AUDIO_GUESS_EXT = ['.mp3', '.wav', '.ogg'];
/**
 * Which way a sound with `proxy` comes from (TheayaAudio.directionOf). It's heard from the middle of the camera's
 * view (TheayaAudio.ears), facing up the screen: a source `width` cells or more to the side of it is heard from that
 * side, as far as `max` goes (0..1: the far ear still hears a little); one `width` cells or more below it (south:
 * behind) is muffled, as much as `rear` (0..1: 1 = its treble 24 dB quieter, 0 = left / right only); one above it
 * (north: in front) stays clear. In between it's both (south-west: the left ear, muffled). Nearer sources lean and
 * muffle less, and one at the middle of the view is in both ears.
 */
const AUDIO_PAN = { width: 3, max: 0.8, rear: 0.6 };
/**
 * How often a sound whose trigger only reads things that last (TheayaAudio.slowCheck: a fire's crackle, the weather,
 * the music, a creature's random call, a cooking pot) is checked: every `every` seconds instead of every tick (about
 * 10 times a second instead of 50, or 30 on a phone). Between its checks its sounds go on as they were: a loop keeps
 * playing, repeating and following its source, and a time.random timer counts the time since the last check. So it
 * starts or stops at most `every` seconds late. Moments (hits, deaths: every AUDIO_MOMENTS step and the world's),
 * walking, breaking and the player's own sounds are still checked every tick.
 */
const AUDIO_CHECK = { every: 0.1 };

const TheayaAudio = {
    root: 'Assets/world_of_theaya/audio',
    enabled: true,
    volume: 1,
    entries: null,          // the audio objects that have a trigger, read once (init)
    events: [],             // this tick's moments: { name, who, data }
    states: new Map(),      // `${entry.id}:${source.key}` -> what that sound is doing for that source
    timers: new Map(),      // time.random timers, per entry and source
    sounds: new Map(),      // file path -> MALEngine SoundObject
    synths: new Map(),      // 'synth:<entry>' -> the spec: sounds made from an audio object's `synth` (one MALEngine synth sound each)
    clock: 0,               // seconds of game ticks (stops while paused)
    tickNo: 0,
    held: false,
    _watch: null,           // the game values watched for changes (menus, clock)
    played: [],             // the admin console's sounds (playFile): each one's voice, where it comes from, its fade in (tickPlayed)
    handSounds: new Map(),  // file -> the console's own MALEngine sound of it (handSound), apart from the game's
    handPicks: new Map(),   // what the console has played -> its files, versions and picking (handPick)

    /* ---------------------------------------------------------------- setup */
    /** Reads THEAYA_SOUNDS once: every audio object with a trigger becomes an entry. */
    init(){
        if(this.entries) return;
        this.entries = [];
        if(typeof THEAYA_SOUNDS === 'undefined' || typeof MALEngine === 'undefined' || typeof eachSoundConfig !== 'function') return;
        let n = 0;
        eachSoundConfig((cfg, path, atlas) => {
            if(!('trigger' in cfg)) return;
            let span;
            try { span = soundTriggerSpan(cfg.trigger); } catch(e){ return; }   // checkSoundTriggers already warned about it
            if(!span || !span.start) return;
            const id = n++;
            const files = cfg.synth ? this.synthFiles(id, cfg.synth) : atlas ? this.atlasFiles(path) : [path];
            if(!files.length) return;
            const e = { id, path, cfg, atlas, files, span, order: 0, live: 0 };   // live: its states (sources it's doing something for)
            e.versions = soundVersions(cfg);   // its vary / variants: [{ pitch, rate }], one picked per play (start)
            e.fade = soundFade(cfg);   // its fade in / out, seconds (start, stopLoop, ramp)
            e.needs = this.momentsNeeded(span.start);   // the moments it can't start without (tick), or null
            e.subject = this.primarySubject(span.start);   // where it comes from: its trigger's first subject, never its folder
            e.gate = this.gateOf(e);   // 'break' / 'walk': only a source doing that can start it (tick), or null
            Object.assign(e, this.rankOf(span.start, e.subject));
            e.group = this.groupOf(e);
            e.turns = typeof cfg.exclusive === 'string' && !!cfg.exclusive;   // a named group takes turns: one sound at a time (myTurn)
            e.score = (Number(cfg.priority) || 0) * 1000 + e.rank;   // `priority` first, then how specific it is
            e.slow = this.slowCheck(e);   // checked every AUDIO_CHECK.every seconds, not every tick (tick)
            Object.assign(e, { checkedAt: null, nextCheck: -Infinity, checkTick: -1, prevCheck: -1, last: [] });   // (its checks: tick)
            this.checkSteps(e);
            this.checkVolume(e);
            this.entries.push(e);
            // a synth, a file named without its extension ('#fist_1') or a walking sound: make / find it now, ready by
            // its first play (a walking sound that plays in a row times its plays by how long it is)
            const walk = cfg.loop && typeof cfg.loop === 'object' && cfg.loop.per === 'cell';
            for(const f of files) if(this.synths.has(f) || !SOUND_FILE_EXT.test(f) || walk) this.sound(f);
        });
    },
    /**
     * Warns (once, at load) about a trigger whose subject is followed by a word that isn't something that
     * subject does or has: 'player.eats' would never be true, so it says so and lists the words it knows.
     * Inside a source's '@' (boar@( ... )), each part has to start with one of that source's own steps, a
     * subject of its own (player, a creature, block[...]) or a word of the world's (time, weather...). Also
     * warns about a '#name' that names nothing (#slim), and about a sound with `proxy` that comes from the
     * world as a whole (its trigger names no source, so the proxy does nothing: a creature's own sound is
     * written <creature>@(<condition>)). Returns the problems as messages.
     */
    checkSteps(e){
        const kindsOf = { player:['player'], entity:['player', 'mob'], creature:['mob'], block:['block'], location:['camp'] };
        const problems = [];
        const warn = msg => { if(!problems.includes(msg)){ problems.push(msg); console.warn(`THEAYA_SOUNDS ${e.path}: ${msg}`); } };
        const who = subj => subj.kind === 'creature' ? (subj.group ? '#' : '') + subj.type : subj.kind === 'entity' ? '#entity' : subj.kind;
        const known = kinds => [...new Set(kinds.flatMap(k => Object.keys(ACTOR_STEPS[k] || {})))].sort().join(', ');
        const knownTag = n => n === 'entity' || n === 'creature' || !!this.evolutionsOf(n) || this.tagWidth(n) > 0 || (typeof STRUCTURES !== 'undefined' && !!STRUCTURES[n]);
        const tagOk = step => {
            if(!step.tag || knownTag(step.name)) return true;
            warn(`'#${step.name}' isn't a group a trigger knows (#entity: the player and every creature; #<creature>: it and every kind it evolves into, like #slime), so that part is never true`);
            return false;
        };
        for(const tree of [e.span.start, e.span.end]){
            for(const c of this.chainsOf(tree)){
                const [w0, w1] = c.steps;   // time.phase[...] names parts of the day SOUND_PHASES has
                if(w0 && !w0.tag && w0.name === 'time' && w1 && w1.name === 'phase' && w1.filter)
                    for(const it of w1.filter.items) if(!it.expr && !Object.prototype.hasOwnProperty.call(SOUND_PHASES, String(it.value)))
                        warn(`'${it.value}' in time.phase[...] isn't a part of the day SOUND_PHASES has (${Object.keys(SOUND_PHASES).join(', ')}), so that part is never true`);
                if(!tagOk(c.steps[0])) continue;
                const subj = this.classify(c.steps[0]), verb = c.steps[1];
                if(!subj || !verb || verb.tag) continue;
                const kinds = kindsOf[subj.kind] || [];
                if(!kinds.length || kinds.some(k => ACTOR_STEPS[k] && ACTOR_STEPS[k][verb.name])) continue;
                warn(`'${verb.name}' isn't something ${who(subj)} does or has, so this trigger is never true. Known: ${known(kinds)}`);
            }
            for(const { subj, context } of this.sourceAts(tree)){
                const kinds = this.kindsOf(subj);
                for(const c of this.chainsOf(context)){
                    const w = c.steps[0];
                    if(!tagOk(w) || w.tag || kinds.some(k => ACTOR_STEPS[k] && ACTOR_STEPS[k][w.name]) || this.classify(w) || GLOBAL_STEPS[w.name]) continue;
                    warn(`'${w.name}' in ${who(subj)}@( ... ) isn't something ${who(subj)} does or has, a subject (player, a creature, block[...]) or a word of the world's (${Object.keys(GLOBAL_STEPS).join(', ')}), so that part is never true. Known: ${known(kinds)}`);
                }
            }
        }
        if(e.subject.kind === 'global' && this.rangeOf(e) != null)
            warn(`its trigger names no source, so it comes from the world as a whole and its proxy does nothing. For a creature's own sound put the creature in front: <creature>@(<condition>), like boar@(time.random[10,15])`);
        return problems;
    },
    /** The '@' nodes of a tree (outside filters) whose target is a source on its own, as { subj, context }: boar@( ... ),
     *  #slime@( ... ), player@( ... ), cooking_pot@( ... ). The context is about that source (TheayaAudio.chainValue). */
    sourceAts(tree, out = []){
        if(!tree) return out;
        switch(tree.type){
            case 'at': {
                const t = tree.target, s = t.type === 'chain' && t.steps.length === 1 && !t.steps[0].filter ? this.classify(t.steps[0]) : null;
                if(s && this.kindsOf(s)) out.push({ subj: s, context: tree.context });
                this.sourceAts(t, out); this.sourceAts(tree.context, out); break;
            }
            case 'compare': this.sourceAts(tree.left, out); break;
            case 'not': this.sourceAts(tree.expr, out); break;
            case 'and': case 'or': for(const t of tree.items) this.sourceAts(t, out); break;
        }
        return out;
    },
    /** Warns (once, at load) about a volume-by-type key that names nothing: not 'default', 'player', a creature,
     *  a block, a camp or a '#' group (see volumeKey), as a typo like 'baer' or '#pasive' would never be used.
     *  Returns the keys. */
    checkVolume(e){
        const v = e.cfg.volume;
        if(!v || typeof v !== 'object') return [];
        const behaviours = new Set(Object.values(CREATURES).map(d => d.behaviour).filter(Boolean));
        const group = g => g === 'entity' || g === 'creature' || behaviours.has(g) || !!this.evolutionsOf(g) || this.tagWidth(g) > 0;
        const known = k => k === 'default' || k === 'player' || !!CREATURES[k] || !!Blocks.get(k) || (typeof STRUCTURES !== 'undefined' && !!STRUCTURES[k])
            || (k[0] === '#' && group(k.slice(1)));
        const bad = Object.keys(v).filter(k => !known(k));
        if(bad.length) console.warn(`THEAYA_SOUNDS ${e.path}: volume ${bad.map(k => "'" + k + "'").join(', ')} isn't 'player', 'default', a creature, a block, a camp or a group (${[...behaviours].map(b => '#' + b).join(', ')}, #creature, #entity, a creature and its evolutions like #slime, a block type like #wood), so it's never used`);
        return bad;
    },
    /** A synth entry's "file": one name ('synth:3') for one MALEngine synth sound, which makes every version of the spec. */
    synthFiles(id, spec){
        const f = `synth:${id}`;
        this.synths.set(f, spec);
        return [f];
    },
    /**
     * Plays a synth now, to hear changes from the browser console without reloading: an audio object's path
     * ('entity/player/hurt.synth') or a synth spec itself. With a path, the game's own sound is made again from
     * the spec (sound.setSynth), so it uses the new version from then on. `variant` picks a version (default: random).
     *   THEAYA_SOUNDS.entity.player['hurt.synth'].synth.layers[0].freq = [500, 150];
     *   TheayaAudio.preview('entity/player/hurt.synth');
     */
    preview(what, variant = null){
        this.init();
        let spec = what, e = null;
        if(typeof what === 'string'){
            e = (this.entries || []).find(x => x.path === what && x.cfg.synth);
            if(!e){ console.warn(`TheayaAudio.preview: no synth audio object at '${what}'`); return null; }
            spec = e.cfg.synth;
        }
        const problems = _synthProblems(spec);
        if(problems.length){ console.warn('TheayaAudio.preview: ' + problems.join('; ')); return null; }
        const opts = variant != null ? { variant } : {};
        if(e){
            const f = e.files[0];
            this.synths.set(f, spec);
            const s = this.sound(f);
            if(!s) return null;
            s.setSynth(spec);
            return s.play(Object.assign(opts, { volume: soundGain(soundMaxVolume(e.cfg) + this.tagShift(e.cfg)) * this.volume }));
        }
        const snd = MALEngine.sound('synth', { synth: spec, group: 'sfx' });         // a one-off: free its WAVs once heard
        const voice = snd.play(Object.assign(opts, { volume: this.volume, onend: () => snd.dispose() }));
        if(!voice) snd.dispose();
        return voice;
    },
    /** The files an atlas picks from: see soundAtlasFiles (world_of_theaya_sounds.js). */
    atlasFiles(folder){ return soundAtlasFiles(folder); },
    /**
     * A creature and every kind it can evolve into, however many evolutions on (its spec's evolve.into, theirs, and so
     * on): what '#<creature>' names in a trigger, a filter or a volume. A Set of creature ids, or null when `name` isn't
     * a creature. Worked out once per name.
     *   evolutionsOf('slime') -> slime, acid_slime, fire_slime, frost_slime, corrosive_slime, magma_slime, glacier_slime
     *   evolutionsOf('ghost') -> ghost, wraith          evolutionsOf('bear') -> bear (it doesn't evolve)
     */
    evolutionsOf(name){
        if(!CREATURES[name]) return null;
        const known = this._evolutions || (this._evolutions = new Map());
        let kinds = known.get(name);
        if(!kinds){
            kinds = new Set([name]);
            for(const id of kinds){   // (a Set's loop also visits what's added during it: each new kind's own evolutions)
                const into = CREATURES[id].evolve && CREATURES[id].evolve.into;
                for(const to of Object.keys(into || {})) if(CREATURES[to]) kinds.add(to);
            }
            known.set(name, kinds);
        }
        return kinds;
    },
    /** Does a creature type (or any name) answer to `name`: itself, or with '#' (tag) any kind `name` evolves into
     *  (evolutionsOf: [#slime] takes an acid_slime)? */
    creatureIs(type, name, tag = false){
        if(type === name) return true;
        if(!tag || type == null) return false;
        const kinds = this.evolutionsOf(name);
        return !!kinds && kinds.has(type);
    },
    /** Is a creature of type `type` one a creature subject names: its own kind, or with '#' any kind of its group? */
    creatureFits(subj, type){ return subj.group ? subj.group.has(type) : type === subj.type; },
    /** Do two subjects (classify) name the same sources? */
    sameSubject(a, b){ return !!a && !!b && a.kind === b.kind && a.type === b.type && a.id === b.id && !a.group === !b.group; },
    /**
     * What a chain's first step names: { kind:'entity'|'player'|'creature'|'block'|'location', ... } or null.
     * '#<creature>' is that creature and every kind it evolves into: { kind:'creature', type, group: evolutionsOf(type) }.
     */
    classify(step){
        if(!step) return null;
        const n = step.name;
        if(step.tag){
            if(n === 'entity') return { kind:'entity' };
            const group = this.evolutionsOf(n);
            return group ? { kind:'creature', type: n, group } : null;
        }
        if(n === 'player') return { kind:'player' };
        if(CREATURES[n]) return { kind:'creature', type: n };
        if(n === 'block') return { kind:'block', filter: step.filter };
        if(n === 'location') return { kind:'location', filter: step.filter };
        if(Blocks.get(n)) return { kind:'block', id: n };
        return null;
    },
    /** The chains of a tree outside filters, in order (an 'at' node's target only: its context is about the same source). */
    chainsOf(tree, out = []){
        if(!tree) return out;
        switch(tree.type){
            case 'chain': out.push(tree); break;
            case 'at': this.chainsOf(tree.target, out); break;
            case 'compare': this.chainsOf(tree.left, out); break;
            case 'not': this.chainsOf(tree.expr, out); break;
            case 'and': case 'or': for(const t of tree.items) this.chainsOf(t, out); break;
        }
        return out;
    },
    /**
     * The moments (emit names) a trigger can't hold without on a tick: a list, any one of which will do, or null when it
     * can hold without any (walking, the weather, a timer, a '!' or a comparison). tick doesn't check an entry whose
     * start needs moments that didn't happen. Only what's sure is counted: a chain whose verb (the step right after its
     * source) is a moment of every kind of source it names (player.eat, #entity.damage, forge.done), or the world's
     * moments (time.hour / dawn / dusk, weather.change / lightning, ui, action, item); '&' needs what any part needs,
     * '|' what all of its parts need, '@' what its target needs.
     */
    momentsNeeded(tree, on = null){
        if(!tree) return null;
        const isMoment = (kinds, name) => kinds.every(k => ACTOR_STEPS[k] && ACTOR_STEPS[k][name] && ACTOR_STEPS[k][name].moment === name);
        switch(tree.type){
            case 'at': {   // the target, or else its context: hand[#sword]@attack is about the target's source (when that's a source, not a moment)
                const n = this.momentsNeeded(tree.target, on);
                if(n || on || tree.target.type !== 'chain') return n;
                const subj = this.classify(tree.target.steps[0]), kinds = subj && this.kindsOf(subj);
                if(!kinds) return null;
                // (a moment in the target makes the focus that moment, not the source)
                if(tree.target.steps.slice(1).some(s => kinds.some(k => ACTOR_STEPS[k] && ACTOR_STEPS[k][s.name] && ACTOR_STEPS[k][s.name].moment))) return null;
                return this.momentsNeeded(tree.context, kinds);
            }
            case 'and': for(const t of tree.items){ const n = this.momentsNeeded(t, on); if(n) return n; } return null;
            case 'or': {
                const all = new Set();
                for(const t of tree.items){ const n = this.momentsNeeded(t, on); if(!n) return null; for(const m of n) all.add(m); }
                return all.size ? [...all] : null;
            }
            case 'chain': {
                const first = tree.steps[0], next = tree.steps[1];
                if(on){   // in a source's '@' context: one of its own steps (goblin@(attack)), else read as anywhere (boar@(time.hour[6]))
                    if(first && !first.tag && on.some(k => ACTOR_STEPS[k] && ACTOR_STEPS[k][first.name])) return isMoment(on, first.name) ? [first.name] : null;
                    return this.momentsNeeded(tree);
                }
                const subj = this.classify(first);
                if(!subj){   // the world's own chains (GLOBAL_STEPS)
                    if(!first || first.tag) return null;
                    const s = next && next.name;
                    switch(first.name){
                        case 'time': return s === 'hour' ? ['hour'] : s === 'dawn' || s === 'dusk' ? [s] : null;
                        case 'weather': return s === 'change' ? ['weather'] : s === 'lightning' ? ['lightning'] : null;
                        case 'ui': return ['ui'];
                        case 'action': return ['action'];
                        case 'item': return ['itemAction'];
                    }
                    return null;
                }
                if(!next || next.tag) return null;
                const kinds = this.kindsOf(subj);
                return kinds && isMoment(kinds, next.name) ? [next.name] : null;
            }
        }
        return null;
    },
    /**
     * Is an entry checked every AUDIO_CHECK.every seconds instead of every tick? Only when nothing it reads lasts a
     * single tick and nothing about it needs the tick it happens on: not a moment's sound (e.needs, or a moment anywhere
     * in it: mentionsMoment), not walking or breaking (e.gate, and the footsteps' per:'cell' timing), not the player's
     * own. What's left are states that last: block[#campfire].placed, weather[rain], time.phase[night],
     * boar@(time.random[10,15]), cooking_pot.lit...
     */
    slowCheck(e){
        const loop = e.cfg.loop;
        if(e.needs || e.gate || e.subject.kind === 'player' || (loop && typeof loop === 'object' && loop.per === 'cell')) return false;
        return !this.mentionsMoment(e.span.start) && !this.mentionsMoment(e.span.end);
    },
    /**
     * Does a trigger tree read a moment anywhere (in a chain, a filter or after '@'): a step that's an AUDIO_MOMENTS
     * action (attack, die, open...) or the world's moments (time.hour / dawn / dusk, weather.change / lightning, ui,
     * action, item)? They're true for one tick only, so a check that skipped ticks could miss them.
     */
    mentionsMoment(tree){
        const world = (w0, w1) => {
            if(!w0 || w0.tag) return false;
            switch(w0.name){
                case 'time': return !!w1 && (w1.name === 'hour' || w1.name === 'dawn' || w1.name === 'dusk');
                case 'weather': return !!w1 && (w1.name === 'change' || w1.name === 'lightning');
                case 'ui': case 'action': case 'item': return true;
            }
            return false;
        };
        const seen = new Set();
        const walk = node => {
            if(!node || typeof node !== 'object' || seen.has(node)) return false;
            seen.add(node);
            if(Array.isArray(node)) return node.some(walk);
            if(node.type === 'chain' && Array.isArray(node.steps)){
                if(world(node.steps[0], node.steps[1])) return true;
                if(node.steps.some(s => s && !s.tag && Object.prototype.hasOwnProperty.call(AUDIO_MOMENTS, s.name))) return true;
            }
            return Object.values(node).some(walk);
        };
        return walk(tree);
    },
    /** The kinds of source a chain's subject names (ACTOR_STEPS keys), or null. */
    kindsOf(subj){ return { player:['player'], entity:['player', 'mob'], creature:['mob'], block:['block'] }[subj.kind] || null; },
    /**
     * Where an entry's sound comes from: its trigger's first subject (in A@B, A's: boar@(time.random[10,15]) comes from
     * each boar, #slime.attack from any slime), or { kind:'global' } (the world as a whole) when it names none. The
     * audio object's folder doesn't count (wot_audio_commands.txt: "Trigger words").
     */
    primarySubject(tree){
        for(const c of this.chainsOf(tree)){ const s = this.classify(c.steps[0]); if(s) return s; }
        return { kind:'global' };
    },
    /**
     * The entry's verb (the step after its subject: 'walk', 'break', 'attack'...) and how specific it is:
     * a creature / the player beats a creature's group (#slime), which beats '#entity', then a filter naming an id
     * beats one naming a type (#wood).
     */
    rankOf(tree, subject){
        const c = this.chainsOf(tree).find(c => this.sameSubject(this.classify(c.steps[0]), subject));
        const step = c && c.steps[1];
        if(!step) return { verb: null, rank: 0 };
        const f = step.filter, items = f ? f.items.filter(it => !it.expr) : [];
        let fr = !items.length ? 0 : items.some(it => !it.tag) ? 2 : 1;
        // only '#type' items: the fewer blocks the types cover, the more specific (break[#torch] beats break[#wood],
        // as a torch is also wood-tagged), still below a named block (2)
        if(fr === 1){
            const total = Object.keys(Blocks.defs).length;
            const width = items.reduce((n, it) => n + this.tagWidth(it.value), 0);
            if(total && width) fr = 1 + 0.9 * (1 - Math.min(1, width / total));
        }
        return { verb: step.name, rank: this.subjectRank(subject) * 10 + fr };
    },
    /**
     * How specific a subject is, for rankOf: '#entity' 1, the player or one creature 2. A creature's group (#slime)
     * from 1 up to 1.9, the fewer kinds it covers (#ghost: ghost, wraith beats #zombie for a wraith). Blocks: a block
     * id (cooking_pot) 3; block[...] from 2 (every block) up to 2.9 the fewer kinds of block its filter lets
     * through (block[#workbench & slot.fuel] covers every station, so a cooking_pot sound beats it).
     */
    subjectRank(subject){
        if(subject.kind === 'entity') return 1;
        if(subject.kind === 'creature' && subject.group){
            const total = Math.max(1, Object.keys(CREATURES).length);
            return 1 + 0.9 * (1 - Math.min(1, subject.group.size / total));
        }
        if(subject.kind !== 'block') return 2;
        if(subject.id) return 3;
        const total = Object.keys(Blocks.defs).length, width = this.filterWidth(subject.filter);
        return width == null || !total ? 2 : 2 + 0.9 * (1 - Math.min(1, width / total));
    },
    /** How many kinds of block a block filter names (null: it doesn't say). '#type' = tagWidth, an id = 1;
     *  inside a condition, '&' takes the narrowest part and '|' adds them up. A negated filter says nothing. */
    filterWidth(filter){
        if(!filter || filter.negate) return null;
        const total = Object.keys(Blocks.defs).length;
        const of = node => {
            switch(node.type){
                case 'chain': {
                    if(node.steps.length !== 1) return null;   // slot.fuel, lit...: narrows it, but by how much isn't known
                    const s = node.steps[0];
                    return s.tag ? this.tagWidth(s.name) : Blocks.get(s.name) ? 1 : null;
                }
                case 'and': { const ws = node.items.map(of).filter(w => w != null); return ws.length ? Math.min(...ws) : null; }
                case 'or':  { const ws = node.items.map(of); return ws.some(w => w == null) ? null : ws.reduce((a, b) => a + b, 0); }
                default: return null;
            }
        };
        let sum = 0;
        for(const it of filter.items){
            if(it.not) return null;
            const w = it.expr ? of(it.expr) : typeof it.value === 'number' ? null : it.tag ? this.tagWidth(it.value) : Blocks.get(it.value) ? 1 : null;
            if(w == null) return null;
            sum += w;
        }
        return Math.min(sum, total);
    },
    /**
     * Which group an entry competes in for each source (only the best-ranked sounds of a group play for a source:
     * see tick), or null. `exclusive` in the audio object: false = never competes, a name = that group, true =
     * the 'loop' group. Otherwise: walking / breaking compete by verb (AUDIO_EXCLUSIVE), and a looping sound from
     * a block competes with the block's other looping sounds ('loop': one burning / boiling sound per block).
     */
    groupOf(e){
        const x = e.cfg.exclusive;
        if(x === false) return null;
        if(typeof x === 'string' && x) return x;
        if(AUDIO_EXCLUSIVE.includes(e.verb)) return e.verb;
        if(x === true || (e.subject.kind === 'block' && e.cfg.loop !== false && e.cfg.loop != null)) return 'loop';
        return null;
    },
    /** How many block types a '#type' covers (#torch: the torches, #wood: every wood-tagged block). Cached. */
    tagWidth(name){
        this._tagWidth = this._tagWidth || new Map();
        if(!this._tagWidth.has(name)){
            let n = 0;
            for(const d of Object.values(Blocks.defs)) try { if(this.blockIs(d, null, name)) n++; } catch(e){}
            this._tagWidth.set(name, n);
        }
        return this._tagWidth.get(name);
    },

    /* ---------------------------------------------------------------- moments */
    /** The game reports a moment (AUDIO_MOMENTS). who = 'player', a creature (a Mobs entry), a block (its Theaya.blocks entry), or null for the world. */
    emit(name, who = null, data = {}){
        if(!this.enabled) return;
        this.events.push({ name, who: who === 'player' ? player : who, data });
    },
    eventsOf(name, who){ return this.events.filter(ev => ev.name === name && (who === undefined || ev.who === who)); },
    /** The worn armor, slot by slot (to notice it changing: equip). */
    wornArmor(){ return ARMOR_SLOTS.map(s => player.gear && player.gear[s] ? player.gear[s].getSlot(0) : null); },
    /** The weather as a filter sees it: { kind: 'rain' | 'storm' | 'hail' | 'drought' | 'clear', tags }. */
    weatherNow(){
        const type = Weather.type, W = Weather.data(type), tags = [];
        if(Weather.current && Weather.current.hail) tags.push('hail');
        if(W.precipitation && type !== 'hail' && playerAmbient() <= 0) tags.push('snow');   // (falls as snow when it's freezing)
        if(Weather.shadesSun()) tags.push('shade');
        if(W.lightning) tags.push('lightning');
        return { kind: type, tags };
    },
    /** Watches the game for changes that aren't reported with emit: menus, the clock, the sun, the weather, armor. */
    watch(){
        const w = this._watch || (this._watch = { inv: !!GameUI.inventoryOpen, station: GameUI.station, hour: Math.floor(Clock.hour),
            sun: Clock.light() > 0.5, weather: Weather.type, armor: this.wornArmor() });
        const st = GameUI.station, inv = !!GameUI.inventoryOpen;
        const key = s => s ? `${s.kind}@${s.x},${s.y}` : null;
        let chestMoved = false;
        if(key(st) !== key(w.station)){
            const tags = s => { const b = blockAt(s.x, s.y); return b && b.box ? ['chest', 'container'] : []; };
            if(w.station){ const t = tags(w.station); chestMoved = chestMoved || t.length > 0; this.emit('interaction', 'player', { kind: w.station.kind, tags: t, phase:'exit' }); }
            if(st){ const t = tags(st); chestMoved = chestMoved || t.length > 0; this.emit('interaction', 'player', { kind: st.kind, tags: t, phase:'open' }); }
            w.station = st;
        }
        if(inv !== w.inv){
            // a chest opening or closing brings the backpack with it: the chest's own sound plays instead
            if(!chestMoved) this.emit('ui', null, { what:'inventory', phase: inv ? 'open' : 'exit' });
            w.inv = inv;
        }
        const h = Math.floor(Clock.hour);
        if(h !== w.hour){ w.hour = h; this.emit('hour', null, { hour: h }); }
        const sun = Clock.light() > 0.5;   // (the same line Mobs.sunOut draws: 06:00 and sunset)
        if(sun !== w.sun){ w.sun = sun; this.emit(sun ? 'dawn' : 'dusk', null, {}); }
        if(Weather.type !== w.weather){ const from = w.weather; w.weather = Weather.type; this.emit('weather', null, Object.assign(this.weatherNow(), { from })); }
        // armor put on, whichever way (the item menu's Wear, Shift+click, dragging it onto its slot)
        const armor = this.wornArmor();
        armor.forEach((it, k) => { if(it && it !== w.armor[k]) this.emit('equip', 'player', { item: it, kind: ARMOR_SLOTS[k] }); });
        w.armor = armor;
    },

    /* ---------------------------------------------------------------- sources */
    // (the player's and the world's source objects are kept from tick to tick: tick moves them to the player's cell)
    actorOfPlayer(){ return this._player || (this._player = { type:'actor', kind:'player', key:'p', ref: player, x: this.pc.x, y: this.pc.y }); },
    actorOfWorld(){ return this._world || (this._world = { type:'actor', kind:'global', key:'g', x: this.pc.x, y: this.pc.y }); },
    actorOfMob(m){ return { type:'actor', kind:'mob', key:'m' + m.id, ref: m, mob: m.type, x: m.x, y: m.y }; },
    actorOfBlock(i){
        const b = Theaya.blocks[i], c = cellXY(i);
        return { type:'actor', kind:'block', key:'b' + i, ref: b, i, id: b.id, def: Blocks.get(b.id), x: c.x, y: c.y };
    },
    actorOfCamp(k){ const s = Theaya.structures[k]; return { type:'actor', kind:'camp', key:'s' + k, ref: s, k, camp: s.type, x: s.x, y: s.y }; },
    /**
     * Every creature this tick as a source: the living ones plus any a moment was about (one that just died), nearest
     * the player first, each with its distance in cells (dist). Made once a tick; a creature keeps its source object
     * from tick to tick (its cell, type and distance brought up to date), so the sounds playing for it follow it.
     */
    mobs(){
        if(this._mobs) return this._mobs;
        const pc = this.pc, was = this._mobActors || new Map(), now = new Map(), list = [];
        const add = m => {
            if(now.has(m)) return;
            let a = was.get(m);
            if(a){ a.mob = m.type; a.x = m.x; a.y = m.y; }   // (an evolved creature's type changes)
            else a = this.actorOfMob(m);
            a.dist = hexDist(a, pc);
            now.set(m, a); list.push(a);
        };
        for(const m of Mobs.list) add(m);
        for(const ev of this.events) if(ev.who && ev.who !== player && ev.who.def && typeof ev.who.hp === 'number') add(ev.who);   // (not a block's moment)
        list.sort((p, q) => p.dist - q.dist);
        this._mobActors = now;
        return this._mobs = list;
    },
    /**
     * Blocks within `r` cells of the player, plus every machine (forges / pots / racks burn anywhere), as sources with
     * their distance in cells (dist). Kept until the player changes cell or a block changes (Theaya.blockGen, which
     * setBlock moves on), not scanned again every tick; a block that's still there keeps its source object.
     */
    blocksNear(r){
        const pc = this.pc, gen = Theaya.blockGen || 0, memo = this._near || (this._near = new Map());
        const had = memo.get(r);
        if(had && had.x === pc.x && had.y === pc.y && had.gen === gen) return had.list;
        const cells = new Set(), at = { x: 0, y: 0 };
        for(let y = pc.y - r; y <= pc.y + r; y++) for(let x = pc.x - r; x <= pc.x + r; x++){
            if(!Theaya.zone.inBounds(x, y)) continue;
            const i = cellIndex(x, y);
            at.x = x; at.y = y;
            if(Theaya.blocks[i] && hexDist(pc, at) <= r) cells.add(i);
        }
        for(const set of Object.values(Theaya.machines || {})) for(const i of set) if(Theaya.blocks[i]) cells.add(i);
        const old = new Map();
        if(had) for(const a of had.list) old.set(a.i, a);
        const list = [];
        for(const i of cells){
            const o = old.get(i), a = o && o.ref === Theaya.blocks[i] ? o : this.actorOfBlock(i);
            a.dist = hexDist(a, pc);
            list.push(a);
        }
        memo.set(r, { x: pc.x, y: pc.y, gen, list });
        return list;
    },
    /** Does a block subject take blocks by what they are only (a block id, '#type's, ids), never by their state (lit,
     *  slot.fuel, or #crop: what's planted)? Then which blocks it takes changes only when the blocks do (sourcesFor). */
    staticBlocks(s){
        if(s.static == null) s.static = !!s.id || (!!s.filter && s.filter.items.every(it => !it.expr && typeof it.value !== 'number' && String(it.value) !== 'crop'));
        return s.static;
    },
    camps(filter){
        return (Theaya.structures || []).map((s, k) => [s, k])
            .filter(([s]) => s && Structures.alive(s) && this.matchFilter(filter, s.type))
            .map(([, k]) => this.actorOfCamp(k));
    },
    blockFits(subj, a){ return subj.id ? a.id === subj.id : this.matchFilter(subj.filter, a); },
    /** The sources an entry's sound can come from this tick (within its proxy range). Read off the lists made once a
     *  tick (mobs: nearest first) or kept while nothing changes (blocksNear), with the distances worked out there. */
    sourcesFor(e){
        const s = e.subject, range = this.rangeOf(e), far = range == null ? Infinity : range;
        switch(s.kind){
            case 'global': return [this.actorOfWorld()];
            case 'player': return [this.actorOfPlayer()];
            case 'entity': case 'creature': {
                const out = s.kind === 'entity' ? [this.actorOfPlayer()] : [];
                for(const a of this.mobs()){
                    if(a.dist > far) break;   // (the rest are further)
                    if(s.kind === 'entity' || this.creatureFits(s, a.mob)) out.push(a);
                }
                return out;
            }
            case 'block': {
                const near = this.blocksNear(range ?? 12);
                if(e.fitFrom === near) return e.fit;   // (a subject that only names kinds of block: once per list)
                const out = near.filter(a => a.dist <= far && this.blockFits(s, a));
                if(this.staticBlocks(s)){ e.fitFrom = near; e.fit = out; }
                return out;
            }
            case 'location': { const list = this.camps(s.filter); return range == null ? list : list.filter(a => this.distance(a) <= range); }
        }
        return [];
    },
    rangeOf(e){ const p = e.cfg.proxy; return p && typeof p === 'object' && Number(p.range) >= 0 ? Number(p.range) : null; },
    distance(a){ return a.kind === 'global' || a.kind === 'player' ? 0 : hexDist(a, this.pc); },

    /* ---------------------------------------------------------------- reading triggers */
    /** Checks a trigger tree for one source. */
    check(tree, ctx){
        if(!tree) return false;
        return !!evaluateSoundTrigger(tree, (node, ev, num) => {
            const was = ctx.number;
            ctx.number = !!num;   // (the left side of a comparison: a chain gives its number, time.hour the clock's hour)
            try { return this.query(node, ev, ctx); } finally { ctx.number = was; }
        });
    },
    /** The game questions evaluateSoundTrigger asks: 'chain' and 'at' nodes. */
    query(node, ev, ctx){
        if(node.type === 'at'){
            const t = node.target.type === 'chain' ? this.chainValue(node.target, ctx) : { value: ev(node.target), actor: null };
            if(!t.value) return false;
            // the context is about the moment the target found (damage@arrow), or a source it found (the camp it stands
            // in: goblin@(location[goblin_camp]@amount[goblin] > 2)), or else the target's own source (hand[bow]@attack,
            // boar@(time.random[10,15]))
            const prev = ctx.focus, v = t.value;
            ctx.focus = v && (v.type === 'event' || v.type === 'actor') ? v : (t.actor || prev);
            try { return ev(node.context); } finally { ctx.focus = prev; }
        }
        return this.chainValue(node, ctx).value;
    },
    /**
     * A chain's value for this source: { value, actor } (value is falsy when it doesn't hold). Its first word is, in turn:
     *   one of the in-focus source's own steps, after '@' on it or in a filter on it (goblin@(role[chief]),
     *     goblin@(location[goblin_camp]): where that goblin stands, not every camp; block[#workbench & slot.fuel])
     *   in a filter, one plain word is what the filter looks at, as [goblin] is (amount[goblin | orc])
     *   a subject: player, a creature, #slime, block[...]... (classify)
     *   one of the world's words, anywhere but in a filter: time, weather, ui, game, action, item (GLOBAL_STEPS), so
     *     boar@(time.random[10,15]) is every 10 to 15 s, for each boar
     *   else it's about what's in focus (#entity.damage@arrow, interaction[fill_water | milk])
     */
    chainValue(node, ctx){
        const steps = node.steps, first = steps[0], f = ctx.focus;
        const own = !first.tag && !!f && f.type === 'actor' && !!ACTOR_STEPS[f.kind] && !!ACTOR_STEPS[f.kind][first.name];
        const named = !own && !!ctx.filter && steps.length === 1 && !first.filter;
        const subj = own || named ? null : this.classify(first);
        if(!own && !named && !subj && !first.tag && GLOBAL_STEPS[first.name] && !ctx.filter) return { value: GLOBAL_STEPS[first.name].call(this, steps, ctx), actor: null };
        let cands, rest;
        if(subj){ cands = this.subjectActors(subj, ctx); rest = steps.slice(1); }
        else { cands = [f || ctx.actor]; rest = steps; }   // about what's in focus (inside a filter / after '@')
        for(const a of cands){
            const v = this.walk(a, rest, ctx);
            if(v) return { value: v, actor: a && a.type === 'actor' ? a : null };
        }
        return { value: false, actor: null };
    },
    /** The sources a subject names: this entry's own source when it is one of them, else every one (any of them will do). */
    subjectActors(subj, ctx){
        const a = ctx.actor;
        switch(subj.kind){
            case 'player': return [this.actorOfPlayer()];
            case 'entity': return a && (a.kind === 'player' || a.kind === 'mob') ? [a] : [this.actorOfPlayer(), ...this.mobs()];
            case 'creature': return a && a.kind === 'mob' && this.creatureFits(subj, a.mob) ? [a] : this.mobs().filter(m => this.creatureFits(subj, m.mob));
            case 'block': return a && a.kind === 'block' && this.blockFits(subj, a) ? [a] : this.blocksNear(12).filter(b => this.blockFits(subj, b));
            case 'location': return a && a.kind === 'camp' && this.matchFilter(subj.filter, a.camp) ? [a] : this.camps(subj.filter);
        }
        return [];
    },
    /** Follows a chain's steps from a value; each step narrows it or fails. */
    walk(v, steps, ctx){
        for(const s of steps){
            if(!v) return false;
            v = this.step(v, s, ctx);
        }
        return v;
    },
    step(v, s, ctx){
        const own = v && v.type === 'actor' ? ACTOR_STEPS[v.kind] : v && v.type ? THING_STEPS[v.type] : null;
        const fn = own && own[s.name];
        if(fn) return fn.call(this, v, s, ctx);
        // no step of that name: it names what the value is (#workbench, arrow, fill_water, chief...)
        return this.isA(v, s.name, s.tag) && this.matchFilter(s.filter, v) ? v : false;
    },
    /** The first moment of `name` this tick about this source that passes the filter (on `thing(ev)`), as a value. */
    moment(a, name, s, thing = ev => ({ type:'event', ev })){
        for(const ev of this.eventsOf(name, a.ref)) if(this.matchFilter(s.filter, thing(ev))) return { type:'event', ev };
        return false;
    },

    /* ---------------------------------------------------------------- filters */
    matchFilter(filter, thing){
        if(!filter) return true;
        const any = filter.items.some(it => this.matchItem(it, thing));
        return filter.negate ? !any : any;
    },
    matchItem(it, thing){
        if(it.expr){
            const ctx = { focus: thing, actor: null, entry: null, dt: 0, filter: true };
            return this.check(it.expr, ctx);
        }
        const r = typeof it.value === 'number' ? thing === it.value : this.isA(thing, it.value, it.tag);
        return it.not ? !r : r;
    },
    /**
     * Is this value / thing a `name`? (block ids and types, item ids and tags, surfaces, creature types, strings...)
     * With '#' (tag), a creature's name also takes every kind it evolves into: amount[#goblin] counts hobgoblins too.
     */
    isA(t, name, tag = false){
        if(t == null || t === false) return false;
        if(typeof t === 'string') return this.creatureIs(t, name, tag);
        if(typeof t !== 'object') return false;
        switch(t.type){
            case 'actor':
                if(t.kind === 'block') return t.id === name || this.blockIs(t.def, t.ref, name);
                if(t.kind === 'mob') return this.creatureIs(t.mob, name, tag) || name === 'entity' || name === 'creature';
                if(t.kind === 'player') return name === 'player' || name === 'entity';
                if(t.kind === 'camp') return t.camp === name;
                return false;
            case 'block': return t.id === name || this.blockIs(t.def, t.b, name);
            case 'item': return this.itemIs(t.item, name);
            case 'box': for(let i = 0; i < t.box.size; i++) if(this.itemIs(t.box.getSlot(i), name)) return true; return false;
            case 'surface': return t.names.has(name);
            case 'event': { const d = t.ev.data || {}; return this.creatureIs(d.kind, name, tag) || d.how === name || (d.tags || []).includes(name); }
        }
        return false;
    },
    /** Block types for '#' filters: #wood, #stone (stone, ores, stone-tagged stations), #soil, #crop, #torch, #workbench, #glass.
     *  Any other name: the block's id, type, kind or station, or one of its spec's plain tags (#campfire: the goblin and kobold fires). */
    blockIs(d, b, name){
        if(!d) return false;
        switch(name){
            case 'wood': return d.tag === 'wood';
            case 'stone': return d.kind === 'stone' || d.kind === 'ore' || d.kind === 'ore_heart' || d.tag === 'stone';
            case 'soil': return d.kind === 'soil' || d.kind === 'farmland';
            case 'crop': return !!(d.crop || (b && b.plant) || (d.kind === 'farmland' && b && b.plants && b.plants.some(Boolean)));
            case 'torch': return d.kind === 'torch';
            case 'workbench': return !!d.station;
            case 'glass': return d.kind === 'glass' || d.tag === 'glass';
            case 'chest': case 'container': return !!(b && b.box);
        }
        return d.id === name || d.tag === name || d.kind === name || d.station === name || !!(d.tags && d.tags.includes(name));
    },
    /** Item ids and tags, plus: weapon (anything you fight with), sword, bow, drink (drinks and canteens), water (holds water). */
    itemIs(item, name){
        if(!item) return false;
        if(item.id === name) return true;
        if(item.hasTag && item.hasTag(name)) return true;
        switch(name){
            case 'weapon': return !!weaponInfo(item).item;
            case 'sword': return /_sword$/.test(item.id);
            case 'drink': return isDrink(item) || item instanceof Canteen;
            case 'water': { const w = waterOf(item); return !!(w && w.value > 0); }
        }
        return false;
    },

    /* ---------------------------------------------------------------- the game's state */
    /** What a source is breaking right now (as a block value), or null. */
    breakTarget(a){
        let at = null;
        if(a.kind === 'player'){
            const j = Act.job;
            if(j && j.id) at = { x: j.x, y: j.y, id: j.id };
            else if(j && j.floor) at = { x: j.x, y: j.y, id: j.floor };   // digging a floor that counts as a block: a cave's is stone (FLOOR_DIGS breaks)
            else { const ev = this.eventsOf('break', player)[0]; if(ev) at = ev.data; }   // an instant break (a torch) or a harvest
        } else if(a.kind === 'mob' && a.ref.breaking) at = a.ref.breaking;
        if(!at) return null;
        return { type:'block', id: at.id, def: Blocks.get(at.id), b: blockAt(at.x, at.y), x: at.x, y: at.y };
    },
    /**
     * The ground under a walking source, as a surface value ({ names }), or null when it isn't walking.
     * Names: a foundation -> 'foundation', 'stone' + its type; a soil block / door -> its id, tag, 'soil';
     * water -> 'water'; bare floor in a cave -> 'stone', 'cave_floor'; in the desert -> 'sand', 'soil', 'desert_floor';
     * other bare floor -> 'grass', 'soil'.
     */
    walkSurface(a){
        if(!this.walking(a)) return null;
        const c = this.footCell(a), i = cellIndex(c.x, c.y), names = new Set();
        if(Theaya.foundations.has(i)){ names.add('foundation'); names.add('stone'); names.add(Theaya.foundations.get(i)); }
        else {
            const b = Theaya.blocks[i], d = b && Blocks.get(b.id);
            if(d && (d.kind === 'soil' || d.kind === 'door')){ names.add(d.id); names.add(d.tag); names.add(d.kind === 'door' ? d.tag : 'soil'); }
            else {
                const g = groundAt(c.x, c.y), gid = Theaya.ground[i];
                if(g && g.water) names.add('water');
                else if(Theaya.biome[i] === 'cave'){ names.add('stone'); names.add('cave_floor'); }   // cave floor is stone (as when digging it: FLOOR_DIGS.cave)
                else if(Theaya.biome[i] === 'desert'){ names.add('sand'); names.add('soil'); names.add('desert_floor'); }   // desert floor is sand (FLOOR_DIGS.desert), a soil like a sand block
                else { names.add(gid); names.add('soil'); }   // the grass floor counts as soil
            }
        }
        return { type:'surface', names };
    },
    /** Is a source walking (on its feet: in a boat the player isn't, and birds fly)? walkSurface's first question. */
    walking(a){
        if(a.kind === 'player') return areaZones.home.isMoving(player);   // (in a boat the cell is water: no footsteps)
        if(a.kind === 'mob') return !!a.ref.next && a.ref.def.mover !== 'bird';
        return false;
    },
    /** Is a source doing what an entry's start is about (e.gate: 'break' / 'walk')? tick only checks the entry for those. */
    doing(a, gate){ return gate === 'break' ? !!this.breakTarget(a) : gate === 'walk' ? this.walking(a) : true; },
    /**
     * The verb an entry can only start with its own source doing ('break' / 'walk', or null): its start (or a part of an
     * '&', or the target of an '@') is a chain about that same source, `<source>.break[...]` / `<source>.walk[...]`,
     * and those steps fail for a source that isn't breaking / walking. #entity.break[#stone] is about every creature in
     * the world; most of them aren't breaking anything.
     */
    gateOf(e){
        const s = e.subject, t = e.span.start;
        if(!t || !['player', 'entity', 'creature'].includes(s.kind)) return null;
        const chains = t.type === 'chain' ? [t] : t.type === 'and' ? t.items.filter(x => x.type === 'chain')
            : t.type === 'at' && t.target.type === 'chain' ? [t.target] : [];
        for(const c of chains){
            const subj = this.classify(c.steps[0]), verb = c.steps[1];
            if(!this.sameSubject(subj, s) || !verb || verb.tag) continue;
            if(verb.name === 'break' || verb.name === 'walk') return verb.name;
        }
        return null;
    },
    /**
     * The cell a walker's feet are on: the one under its position right now. (A creature's own cell, m.x / m.y,
     * only changes once it reaches the next cell's middle, and the player's at the end of the tick, so footsteps
     * read from those would keep the last surface's sound for up to a cell.)
     */
    footCell(a){
        const p = (a.kind === 'player' || a.kind === 'mob') && this.posOf(a);
        const c = p && Theaya.zone && typeof Theaya.zone.toCell === 'function' ? Theaya.zone.toCell(p.x, p.y) : null;
        return c && Number.isFinite(c.x) && Number.isFinite(c.y) ? c : { x: a.x, y: a.y };
    },
    handItem(a){ return a.kind === 'player' ? heldItem() : a.kind === 'mob' ? (a.ref.gear && a.ref.gear.weapon) || null : null; },
    /** The camp (structure) a source stands in, of a type the filter allows, as a source, or null. */
    campOf(a, filter){
        const list = Theaya.structures || [];
        for(let k = 0; k < list.length; k++){
            const s = list[k], def = s && STRUCTURES[s.type];
            if(!def || !Structures.alive(s) || !this.matchFilter(filter, s.type)) continue;
            if(hexDist(a, s) <= (def.radius ?? 2) + 1) return this.actorOfCamp(k);
        }
        return null;
    },
    /** time.random[a, b]: true once every a..b seconds, per sound and source (held while a delay:-1 sound still plays). */
    randomTimer(ctx, a, b){
        if(!ctx.entry) return false;
        const key = ctx.entry.id + ':' + ctx.actor.key, roll = () => a + Math.random() * Math.max(0, b - a);
        let t = this.timers.get(key);
        if(!t){ t = { left: roll(), tick: this.tickNo, fired: -1 }; this.timers.set(key, t); return false; }
        if(t.fired === this.tickNo) return true;
        if(t.tick !== this.tickNo){ t.tick = this.tickNo; t.left -= ctx.dt; }
        t.seen = this.tickNo;
        if(t.left > 0 || ctx.busy) return false;
        t.left = roll(); t.fired = this.tickNo;
        return true;
    },
    screen(){
        const el = typeof document !== 'undefined' && document.getElementById('loading');
        if(el && el.style.display !== 'none' && el.style.opacity !== '0') return 'loading';
        if(Menu.active) return 'menu';
        if(GameUI.paused) return 'paused';
        return 'game';
    },

    /* ---------------------------------------------------------------- playing */
    url(file){ return this.root + '/' + file.split('/').map(encodeURIComponent).join('/'); },   // ('#' and spaces in names)
    /**
     * The MALEngine sound for a file (made once). A file named without its extension ('attack/fist/#fist_1') is
     * looked for as .mp3, then .wav, then .ogg (AUDIO_GUESS_EXT): each one that fails to load moves on to the next.
     */
    sound(file){
        let s = this.sounds.get(file);
        if(s === undefined){
            const guesses = SOUND_FILE_EXT.test(file) || this.synths.has(file) ? [''] : AUDIO_GUESS_EXT;
            s = this.load(file, guesses, 0);
            this.sounds.set(file, s);
        }
        return s;
    },
    load(file, guesses, i){
        const synth = this.synths.get(file);
        if(synth){
            try { return MALEngine.sound('synth', { synth, group: 'sfx', pool: 6, onBusy: 'ignore' }); }
            catch(e){ console.warn(`TheayaAudio: can't make the synth ${file}:`, e); return null; }
        }
        const music = file.startsWith('music/');
        let s = null;
        const onerror = () => {
            if(i + 1 < guesses.length){ if(this.sounds.get(file) === s) this.sounds.set(file, this.load(file, guesses, i + 1)); }
            else console.warn(`TheayaAudio: can't load ${file}${guesses.length > 1 ? ' (tried ' + guesses.join(', ') + ')' : ''}`);
        };
        try { s = MALEngine.sound(this.url(file + guesses[i]), { group: music ? 'music' : 'sfx', pool: music ? 1 : 6, onBusy: 'ignore', onerror }); }
        catch(e){ s = null; }
        return s;
    },
    pick(e){
        if(e.files.length === 1) return e.files[0];
        if(e.cfg.method === 'order') return e.files[e.order++ % e.files.length];
        if(e.cfg.method === 'shuffle'){   // every file once, in a random order, then a new round: never the same one twice in a row
            if(!e.bag || !e.bag.length){
                e.bag = e.files.slice();
                for(let i = e.bag.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [e.bag[i], e.bag[j]] = [e.bag[j], e.bag[i]]; }
                const n = e.bag.length - 1;   // (picks come off the end: the new round doesn't start with the last one played)
                if(n > 0 && e.bag[n] === e.lastPick) [e.bag[0], e.bag[n]] = [e.bag[n], e.bag[0]];
            }
            return (e.lastPick = e.bag.pop());
        }
        return e.files[Math.floor(Math.random() * e.files.length)];
    },
    playing(st){ return !!(st && st.voice && st.voice.state !== 'ended'); },
    delaySeconds(d){
        if(Array.isArray(d)) return Number(d[0]) + Math.random() * Math.max(0, Number(d[1]) - Number(d[0]));
        const n = Number(d);
        return n > 0 ? n : 0;
    },
    /** May a once-per-trigger sound play again? (delay: seconds since it last started, or -1: when it's finished) */
    ready(st, cfg){
        if(cfg.delay === -1) return !this.playing(st);
        return this.clock - st.last >= this.delaySeconds(cfg.delay);
    },
    /** Plays an entry once for a source. Returns the voice, or null when there's nothing to hear (out of range,
     *  every copy busy, not loaded). */
    start(e, st, vol){
        st.last = this.clock;
        if(!(vol > 0)) return null;   // out of hearing: counts as played, nothing to hear
        const snd = this.sound(this.pick(e));
        if(!snd) return null;
        const dir = st.dir || { pan: 0, rear: 0 }, vs = e.versions, ver = vs && vs.length > 1 ? vs[Math.floor(Math.random() * vs.length)] : null;
        const rate = (Number(e.cfg.rate) > 0 ? Number(e.cfg.rate) : 1) * (ver ? ver.rate : 1);
        const fadeIn = e.fade ? e.fade.in : 0, g0 = fadeIn > 0 ? 0 : 1;   // `fade.in`: it starts silent and rises (ramp)
        const voice = snd.play({ volume: Math.min(1, vol * g0 * this.volume), rate, pitch: ver ? ver.pitch : 1, pan: dir.pan, rear: dir.rear });
        if(voice){
            // the one before may still be sounding (footsteps overlap): keep it, so pausing the game pauses it too
            if(this.playing(st)){
                // (one still fading out, fade.out: it finishes its fade on its own)
                if(st.outro){ try { st.voice.fadeTo(0, st.gainRate > 0 ? st.gain / st.gainRate : AUDIO_STOP_FADE, true); } catch(err){ st.voice.stop(); } }
                (st.older = (st.older || []).filter(v => v.state !== 'ended')).push(st.voice);
            }
            st.voice = voice; st.fading = false; st.outro = false;
            st.gain = g0; st.gainTo = 1; st.gainRate = fadeIn > 0 ? 1 / fadeIn : 0; st.rampAt = this.clock;
        }
        return voice || null;
    },
    /**
     * Moves a sound's fade (`fade`; st.gain, 0..1, a share of its volume) toward where it's heading (st.gainTo) by the
     * game time since it last moved; a fade out (st.outro) that reaches silence stops the sound. Every tick, from apply
     * (and from tick for a sound whose source is gone).
     */
    ramp(st){
        if(st.gain == null) return;
        const dt = Math.max(0, this.clock - (st.rampAt ?? this.clock));
        st.rampAt = this.clock;
        if(st.gain !== st.gainTo) st.gain = !(st.gainRate > 0) ? st.gainTo
            : st.gainTo > st.gain ? Math.min(st.gainTo, st.gain + st.gainRate * dt) : Math.max(st.gainTo, st.gain - st.gainRate * dt);
        if(st.outro && st.gain <= 0){ st.outro = false; if(this.playing(st)) st.voice.stop(); }
    },
    /**
     * A named exclusive group (exclusive:'music') takes turns: one sound at a time for a source. A looping sound of
     * one, whose start holds, waits while another sound of its group still sounds there (fading out); and when it takes
     * over from one (another of its group has played for this source before), it then waits its `delay` too: the music
     * fades out, a pause, the next. With nothing before it (the game just started) it starts at once. True: start now.
     */
    myTurn(e, st, actor){
        if(!e.turns) return true;
        const others = [];
        for(const o of this.states.values()) if(o !== st && o.e && o.e !== e && o.e.group === e.group && o.actor && o.actor.key === actor.key) others.push(o);
        if(!st.waiting){ st.waiting = true; st.handover = others.some(o => o.last > -1e9); st.nextAt = null; }
        if(others.some(o => this.playing(o))){ st.nextAt = null; return false; }
        if(st.handover){
            if(st.nextAt == null) st.nextAt = this.clock + this.delaySeconds(e.cfg.delay);
            if(this.clock < st.nextAt) return false;
        }
        st.waiting = false; st.handover = false; st.nextAt = null;
        return true;
    },
    /** Where a source is in the world, in px, as it moves (the player, a creature); null for what doesn't walk. */
    posOf(a){
        if(a.kind === 'player'){ const p = player.transform && player.transform.position; return p ? { x: p.x, y: p.y } : null; }
        if(a.kind === 'mob') return Number.isFinite(a.ref.px) ? { x: a.ref.px, y: a.ref.py } : null;
        return null;
    },
    /** Where a source is in the world, in px: where its sound comes from. null for the world as a whole. */
    whereOf(a){
        if(a.kind === 'player' || a.kind === 'mob'){ const p = this.posOf(a); if(p) return p; }
        if(a.kind === 'global' || !Number.isFinite(a.x) || !Number.isFinite(a.y) || !Theaya.zone) return null;
        return Theaya.zone.toWorld(a.x, a.y);   // a block or a camp: its cell's middle
    },
    /**
     * Where sounds are heard from, in world px: the middle of the camera's view (World.camera, which follows the
     * player), so a sound comes from where it is on the screen: left of the middle in the left ear, right of it in the
     * right ear, below it from behind (muffled), above it from in front. The player's position while there's no
     * camera. Set as MALEngine's listener every tick.
     */
    ears(){
        const cam = typeof World !== 'undefined' ? World.camera : null;
        if(cam && cam.screenWidth > 0 && cam.screenHeight > 0) return cam.toWorld(cam.screenWidth / 2, cam.screenHeight / 2);
        const me = player.transform && player.transform.position;
        return me ? { x: me.x, y: me.y } : null;
    },
    /**
     * Which way a sound comes from, seen from the camera (ears(), the listener): { pan: -1 (left) .. 1 (right),
     * rear: 0 (in front or beside) .. 1 (straight behind: muffled) }, through MALEngine.proximity and AUDIO_PAN.
     * Only for a sound with `proxy`: one without is heard the same everywhere, so it stays centred and clear, as does
     * proxy:{ pan: false }; pan:0.5 = half as strong (half as far to the side, half as muffled from behind).
     */
    directionOf(cfg, actor){
        const px = cfg.proxy;
        if(!px || typeof px !== 'object' || px.pan === false || typeof MALEngine.proximity !== 'function') return { pan: 0, rear: 0 };
        const at = this.whereOf(actor);
        if(!at) return { pan: 0, rear: 0 };
        const k = typeof px.pan === 'number' ? Math.max(0, Math.min(1, px.pan)) : 1;
        const width = AUDIO_PAN.width * (typeof HEX_W === 'number' ? HEX_W : 40);
        const h = MALEngine.proximity(at.x, at.y, { range: 0, width, maxPan: AUDIO_PAN.max, maxRear: AUDIO_PAN.rear });
        return { pan: k * h.pan, rear: k * (h.rear || 0) };
    },
    /** soundTagTops, worked out once a tick (Settings > Audio reads it every frame; a volume changed from the
     *  console counts from the next tick). */
    tops(){
        if(!this._tops || this._topsAt !== this.tickNo){ this._tops = soundTagTops(); this._topsAt = this.tickNo; }
        return this._tops;
    },
    /** Every tag the audio objects that play (have a trigger) use, in the order THEAYA_SOUNDS first has them
     *  ('ui', 'combat', 'block', 'footsteps'...): Settings > Audio has a slider for each (world_of_theaya.js). */
    tags(){ return [...this.tops().keys()]; },
    /** The volume of a tag's loudest sound, 0..1 (soundTagTops): where its Settings > Audio slider starts. */
    tagTop(tag){ return this.tops().get(tag) ?? 1; },
    /**
     * How much Settings > Audio moves a sound's volume. A tag's slider is the volume of the tag's loudest sound and
     * starts there; every sound of the tag moves by as much as the slider has moved, so each stays as far below the
     * loudest as it is in THEAYA_SOUNDS. Weather: rain_light.mp3 (0.35) is the loudest, so the slider starts at
     * 35%; at 100% the shift is +0.65, so rain_light plays at 1 and rain.mp3 (0.25) at 0.9. At 0% the tag is off.
     * 0 for a sound without a tag, or while its slider hasn't been moved (Settings.audioSaved).
     */
    tagShift(cfg){
        const tag = cfg && cfg.tag;
        if(typeof tag !== 'string' || !tag || typeof Settings === 'undefined' || typeof Settings.audioSaved !== 'function') return 0;
        const set = Settings.audioSaved(tag);
        return set == null ? 0 : set / 100 - this.tagTop(tag);
    },
    /** What a source is: 'player', a creature's type, a block's id or a camp's type; null for the world as a whole. */
    typeOf(a){ return a.kind === 'player' ? 'player' : a.kind === 'mob' ? a.mob : a.kind === 'block' ? a.id : a.kind === 'camp' ? a.camp : null; },
    /**
     * Which key of a volume by type ({ player:0.35, '#passive':0.35, default:0.45 }) a source gets: its own type
     * (typeOf) when the volume names it, else the most specific '#' group it's in, else null (it gets `default`).
     * The groups: a creature and its evolutions (#slime; the fewest kinds first, so #ghost before #zombie for a
     * wraith), then a creature's behaviour (#passive, #hostile, #neutral), then #creature (any creature), then
     * #entity (any creature, or the player); a block's types as a trigger reads them (#wood, #stone, #soil...),
     * where the one covering the fewest kinds of block wins.
     */
    volumeKey(cfg, a){
        const v = cfg.volume;
        if(!v || typeof v !== 'object') return null;
        const own = this.typeOf(a);
        if(own != null && v[own] != null) return own;
        let best = null, rank = Infinity;
        for(const k of Object.keys(v)){
            if(k[0] !== '#' || !this.inGroup(a, k.slice(1))) continue;
            const r = this.groupRank(a, k.slice(1));
            if(r < rank){ best = k; rank = r; }
        }
        return best;
    },
    /** Is a source in a volume's '#' group (see volumeKey)? */
    inGroup(a, g){
        if(a.kind === 'player') return g === 'entity';
        if(a.kind === 'mob') return g === 'entity' || g === 'creature' || (a.ref.def && a.ref.def.behaviour) === g || this.creatureIs(a.mob, g, true);
        if(a.kind === 'block') return this.blockIs(a.def, a.ref, g);
        return false;
    },
    /** How narrow a group is for a source (lowest wins): a creature's evolutions (the fewer kinds the narrower), then
     *  a behaviour, then #creature, then #entity; a block type by how many kinds of block it covers. */
    groupRank(a, g){
        if(a.kind === 'block') return this.tagWidth(g);
        if(g === 'entity') return 2;
        if(g === 'creature') return 1;
        const kinds = this.evolutionsOf(g);
        return kinds ? -1 / kinds.size : 0;
    },
    /**
     * loop: { number, per:'cell' }: while the trigger holds, the plays follow the walking, by the distance the
     * source covers (a cell = HEX_W px), starting the moment its feet enter each new cell
     * (footCell: the cell under its position, so a new surface is heard on its first cell, never the last one's):
     *   { number }         `number` plays per cell ([min, max]: a random count per cell): the first the moment the
     *                      feet enter the cell, the rest one every HEX_W / number px after it, never more than
     *                      `number` in one cell (setting off plays nothing: the walker's own cell was already
     *                      heard). A play doesn't wait for the one before to end.
     *   { number, delay }  every cell plays it `number` times in a row ([min, max]: a random count per cell), each
     *                      play `delay` seconds after the one before ended, so plays never overlap. A new cell
     *                      starts its count again (what's left of the last cell's is dropped, so plays don't pile
     *                      up); once the trigger stops no more start (the one playing finishes).
     */
    stepTick(e, st, w, actor, vol, loop){
        const inRow = loop.delay != null;
        if(inRow) this.rowOver(st);
        if(!w.start){
            // still walking, now on another surface: this one's steps stop here instead of running on into the new
            // cell over its own sound (a walker that just stops lets its last step finish). The player's steps
            // aren't cut: the last floor's step finishes as the new floor's starts
            if(st.stepping && actor.kind !== 'player' && this.walkSurface(actor)) this.stopSteps(st);
            st.stepping = false; st.left = 0; return;
        }
        const cell = typeof HEX_W === 'number' ? HEX_W : 40;
        const foot = this.footCell(actor), at = foot ? foot.x + ',' + foot.y : null;
        if(!inRow){
            const nums = [].concat(loop.number ?? 1).map(Number).filter(n => n > 0);
            const perCell = nums.length ? (Math.min(...nums) + Math.max(...nums)) / 2 : 1;
            const pos = this.posOf(actor);
            // no cell to go by: by distance alone
            if(at == null){ if(this.strode(st, pos, cell / perCell)) this.start(e, st, vol); return; }
            // this sound starts: setting off from a standstill plays nothing (the walker's own cell was already
            // heard), but walking on from another surface plays this one's step for the new cell right away
            // (grass -> stone plays stone, stone -> grass plays grass)
            const fresh = !st.stepping && this.footHeard(actor) !== at;
            if(!st.stepping){ st.stepping = true; st.stepAt = at; st.stepPos = pos; st.stepAcc = 0; st.cellLeft = 0; if(!fresh) return; }
            // the feet enter a new cell (or a new surface's first one): its first play, and how many more it gets
            // (the last surface's step, if it still plays, finishes underneath)
            if(fresh || at !== st.stepAt){
                st.stepAt = at; st.stepPos = pos; st.stepAcc = 0;
                st.cellLeft = Math.max(0, this.loopCount(loop) - 1);
                this.footHeard(actor, at);
                this.start(e, st, vol);
                return;
            }
            // the rest of this cell's plays: one every HEX_W / number px, never more than `number` in one cell
            if(!(st.cellLeft > 0) || !pos || !st.stepPos){ st.stepPos = pos; return; }
            st.stepAcc += Math.hypot(pos.x - st.stepPos.x, pos.y - st.stepPos.y);
            st.stepPos = pos;
            if(st.stepAcc >= cell / perCell){ st.stepAcc = 0; st.cellLeft--; this.start(e, st, vol); }
            return;
        }
        if(this.strode(st, this.posOf(actor), cell, at)) st.left = this.loopCount(loop);   // sets off / a new cell: its plays
        if(!(st.left > 0) || st.quietAt == null) return;   // none left for this cell, or the last one still plays
        if(st.gap == null) st.gap = this.delaySeconds(loop.delay);   // drawn once per pause ([min, max])
        if(this.clock - st.quietAt < st.gap) return;
        st.left--; st.gap = null;
        const v = this.start(e, st, vol), len = v ? v.duration / ((v.rate || 1) * (v.pitch || 1)) : NaN;
        st.rowEnd = len > 0 && isFinite(len) ? this.clock + len : null;
        st.quietAt = v ? null : this.clock;   // nothing to hear (out of range): the next still waits its delay
    },
    /**
     * The cell a walker last had a footstep heard in (any of its walking sounds), so a sound that takes over on a
     * new surface knows whether that cell's step is still to play. footHeard(a) reads it, footHeard(a, at) sets it.
     */
    footHeard(a, at){
        const ref = a.kind === 'player' ? this : a.kind === 'mob' ? a.ref : null;
        if(!ref) return null;
        const k = a.kind === 'player' ? '_playerFootHeard' : '_footHeard';
        if(arguments.length > 1) ref[k] = at;
        return ref[k] ?? null;
    },
    /**
     * In a row: notes when the last play finished (st.quietAt; null while it plays), for `delay` to count from:
     * once its length has gone by on the game clock, or when its voice is over if that's sooner (stopped) or its
     * length wasn't known yet (still loading). The browser reports the end a little after the sound stops.
     */
    rowOver(st){
        if(st.quietAt != null) return;
        if(st.rowEnd != null && this.clock >= st.rowEnd) st.quietAt = st.rowEnd;
        else if(!this.playing(st)) st.quietAt = this.clock;
    },
    /**
     * A walking source's step counter: true as it sets off and as its feet enter another cell (`at`, footCell), so
     * a cell's steps start the moment it's stepped on; between those, each time it has covered another `stride` px.
     */
    strode(st, pos, stride, at = null){
        if(!st.stepping){ st.stepping = true; st.stepPos = pos; st.stepAcc = 0; st.stepAt = at; return true; }
        if(at != null && at !== st.stepAt){ st.stepAt = at; st.stepPos = pos; st.stepAcc = 0; return true; }
        if(!pos || !st.stepPos){ st.stepPos = pos; return false; }
        st.stepAcc += Math.hypot(pos.x - st.stepPos.x, pos.y - st.stepPos.y);
        st.stepPos = pos;
        if(st.stepAcc < stride) return false;
        st.stepAcc -= stride;
        if(st.stepAcc >= stride) st.stepAcc = 0;   // a jump (respawning, getting off a boat) is one step, not a run of them
        return true;
    },
    /** Fades out every footstep a source still has sounding for this entry (the newest and the ones it overlaps). */
    stopSteps(st){
        for(const v of [st.voice, ...(st.older || [])]){
            if(!v || v.state === 'ended') continue;
            try { v.fadeTo(0, AUDIO_STOP_FADE, true); } catch(err){ v.stop(); }
        }
        st.older = [];
        if(this.playing(st)) st.fading = true;
        st.rowEnd = null; st.quietAt = this.clock;
    },
    /** How many plays a `{ number }` loop makes: number, or a random whole number in [min, max]. */
    loopCount(loop){
        const [lo, hi = lo] = [].concat(loop.number ?? 1).map(Number);
        return Math.max(0, Math.round(lo + Math.random() * Math.max(0, hi - lo)));
    },
    /** Stops a looping sound now (its `end` holds, or its source is gone), with a short fade so it doesn't click; with
     *  `fade.out`, it sinks to silence over that long instead (ramp, on the game's clock) and then stops. */
    stopLoop(st){
        st.active = false; st.nextAt = null;
        if(!this.playing(st) || st.fading) return;
        st.fading = true;
        const out = st.e && st.e.fade ? st.e.fade.out : 0;
        if(out > 0){ st.outro = true; if(st.gain == null) st.gain = 1; st.gainTo = 0; st.gainRate = 1 / out; st.rampAt = this.clock; return; }
        try { st.voice.fadeTo(0, AUDIO_STOP_FADE, true); } catch(e){ st.voice.stop(); }
    },
    /** One source's sound this tick: start / repeat / stop by its loop and delay. */
    apply(w){
        const { e, actor, key } = w, cfg = e.cfg, loop = cfg.loop;
        let st = this.states.get(key);
        if(!st){ st = { active: false, was: false, last: -1e9, voice: null, repeats: 0, nextAt: null, left: 0, quietAt: -1e9 }; this.states.set(key, st); e.live = (e.live || 0) + 1; }
        st.seen = this.tickNo; st.actor = actor; st.e = e;
        // its `volume` (for what makes it), moved by its tag's slider in Settings > Audio, faded by `proxy` with distance
        const vol = soundVolume(cfg, this.distance(actor), this.volumeKey(cfg, actor), this.tagShift(cfg));
        st.base = vol;   // (a fade out goes on with it after its source is gone: tick)
        st.dir = this.directionOf(cfg, actor);   // and heard from where it is, seen from the camera
        this.ramp(st);   // its fade in / out (`fade`)
        if(this.playing(st) && (!st.fading || st.outro)) st.voice.adjust({ volume: Math.min(1, vol * (st.gain ?? 1) * this.volume), pan: st.dir.pan, rear: st.dir.rear });
        const edge = w.start && !st.was;
        st.was = w.start;
        if(loop === false){
            if(edge && this.ready(st, cfg)) this.start(e, st, vol);
        } else if(loop && typeof loop === 'object' && loop.per === 'cell'){   // { number, (delay), per:'cell' }: the plays follow the walking
            this.stepTick(e, st, w, actor, vol, loop);
        } else if(loop && typeof loop === 'object'){   // { number:[min, max], delay }: a few plays in a row
            if(edge && this.ready(st, cfg)){
                st.repeats = Math.max(0, this.loopCount(loop) - 1);
                st.nextAt = null;
                this.start(e, st, vol);
            } else if(st.repeats > 0 && !this.playing(st)){
                if(st.nextAt == null) st.nextAt = this.clock + this.delaySeconds(loop.delay);
                if(this.clock >= st.nextAt){ st.repeats--; st.nextAt = null; this.start(e, st, vol); }
            }
        } else {   // looping: from start until end; `delay` = the pause between plays
            if(!w.start && st.waiting){ st.waiting = false; st.handover = false; st.nextAt = null; }   // (it was waiting its turn: myTurn)
            if(!st.active && w.start){ if(this.myTurn(e, st, actor)){ st.active = true; st.nextAt = null; st.since = this.tickNo; this.start(e, st, vol); } }
            else if(st.active && w.end){
                // stops right away (chopping ends: so does the sound); a start that held for only one check (an
                // instant break, like a torch, held for one tick) lets its one play finish instead of cutting it off
                if(st.since >= (e.slow ? e.prevCheck : this.tickNo - 1)) st.active = false;
                else this.stopLoop(st);
            }
            else if(st.active && !this.playing(st)){
                if(st.nextAt == null) st.nextAt = this.clock + this.delaySeconds(cfg.delay);
                if(this.clock >= st.nextAt){ st.nextAt = null; this.start(e, st, vol); }
            }
        }
    },

    /* ---------------------------------------------------------------- played by hand (the admin console) */
    /**
     * Plays an audio file of THEAYA_SOUNDS once, now, the way the game plays it: the admin console's audio command
     * (world_of_theaya_console.js). `what` is what soundAt found: a file, or an atlas entry (it picks a file by the
     * atlas's `method`, as the game does; a synth plays its synth). What isn't given comes from its audio object: its
     * volume (a volume by type: the key for what makes the sound, volumeKey), its rate, its vary (a version picked at
     * random) and its fade in; a file with no audio object plays at volume 1 and rate 1. Its tag's slider in Settings >
     * Audio and the master volume count as for the game's sounds. It plays once even when its audio object loops. opts:
     *   volume, rate   in place of its audio object's (what you'd write there: volume 0..1)
     *   pitch, pan     a pitch (1.2: 20% higher, and that much faster) or a pan (-1 left .. 1 right) of its own, in place
     *                  of its version's pitch / its direction's pan
     *   at             where it comes from: { mob } (a creature; the sound follows it) or { cell } (the player when it's
     *                  their cell, else a block there, else the cell itself). Its proxy then fades it with the distance
     *                  from the player, and it comes from where it is seen from the camera, as the game's do (one
     *                  without a proxy is heard the same everywhere). Left out: as near as can be, centred.
     *   range          a proxy range of its own, in cells
     *   onFail(file)   called when its file turns out not to load (that's only known after this returns)
     * Returns { ok:true, file, volume, key, shift, tag, rate, pitch, pan, version, of, placed, proxy, dist, near } (key: the
     * key of a volume by type it used; shift: its tag slider's; near: what the distance leaves of its volume, 0..1), or
     * { ok:false, why }: 'off' (no sound), 'empty' (an atlas with no files), 'far' (the place is past its range, with
     * dist and range: the game plays nothing then), 'load' (its file didn't load) or 'start' (it didn't start).
     * The console's sounds are its own copies of the files (handSound), kept up to date every tick (tickPlayed).
     */
    playFile(what, opts = {}){
        const pc = typeof playerCell === 'function' ? playerCell() : null;
        if(!this.enabled || typeof MALEngine === 'undefined' || !pc) return { ok: false, why: 'off' };
        this.init();
        this.pc = pc;
        const written = what.cfg || null, entry = written && (this.entries || []).find(e => e.cfg === written) || null;
        let cfg = written;
        if(opts.range != null){   // a range of its own: its proxy with that range (or a proxy, for one without)
            const px = cfg && cfg.proxy && typeof cfg.proxy === 'object' ? cfg.proxy : {};
            cfg = Object.assign({}, cfg, { proxy: Object.assign({}, px, { range: Math.max(0, Number(opts.range)) }) });
        }
        // what makes it, and from where
        const at = opts.at || null;
        let actor = this.actorOfPlayer(), placed = false;
        if(at && at.mob){ actor = this.actorOfMob(at.mob); placed = true; }
        else if(at && at.cell){
            const c = at.cell, i = cellIndex(c.x, c.y);
            if(c.x !== pc.x || c.y !== pc.y) actor = Theaya.blocks[i] ? this.actorOfBlock(i) : { type:'actor', kind:'cell', key:'c' + i, x: c.x, y: c.y };
            placed = true;
        }
        const key = cfg ? this.volumeKey(cfg, actor) : null;
        const volume = opts.volume != null ? opts.volume : cfg ? soundMaxVolume(cfg, key) : 1, shift = cfg ? this.tagShift(cfg) : 0;
        const proxy = !!(cfg && cfg.proxy && typeof cfg.proxy === 'object');
        const dist = placed ? this.distance(actor) : 0, near = placed ? soundProxyVolume(cfg, dist) : 1;
        if(!(near > 0)) return { ok: false, why: 'far', dist, range: proxy ? Number(cfg.proxy.range) : null };
        const dir = placed && cfg ? this.directionOf(cfg, actor) : { pan: 0, rear: 0 };
        // the file (an atlas picks one) and the version (its vary)
        const memo = this.handPick(what, entry);
        if(!memo.files.length) return { ok: false, why: 'empty' };
        const file = memo.files.length > 1 ? this.pick(memo) : memo.files[0];
        const vs = memo.versions, v = vs.length > 1 ? Math.floor(Math.random() * vs.length) : 0, ver = vs[v] || { pitch: 1, rate: 1 };
        const pitch = opts.pitch != null ? opts.pitch : ver.pitch;
        let rate = (opts.rate != null ? opts.rate : cfg && Number(cfg.rate) > 0 ? Number(cfg.rate) : 1) * ver.rate;
        rate = Math.max(1 / 16, Math.min(16, rate * pitch)) / pitch;   // (it plays at rate x pitch: a browser plays 1/16 to 16 times as fast)
        const pan = opts.pan != null ? opts.pan : dir.pan, fadeIn = soundFade(cfg).in, g0 = fadeIn > 0 ? 0 : 1;
        const snd = this.handSound(file, opts.onFail);
        if(!snd) return { ok: false, why: 'load', file };
        const level = soundGain(volume + shift) * near;
        let voice = null;
        try { voice = snd.play({ volume: Math.min(1, level * g0 * this.volume), rate, pitch, pan, rear: dir.rear }); } catch(e){ voice = null; }
        if(!voice) return { ok: false, why: 'start', file };
        this.played.push({ voice, cfg, actor, placed, volume, pan: opts.pan, gain: g0, gainTo: 1, gainRate: fadeIn > 0 ? 1 / fadeIn : 0, rampAt: this.clock });
        return { ok: true, file: memo.synth ? what.path : file, volume, key: opts.volume == null && cfg && cfg.volume && typeof cfg.volume === 'object' ? key ?? 'default' : null,
                 shift, tag: cfg ? cfg.tag : null, rate, pitch, pan, version: v + 1, of: vs.length, placed, proxy, dist, near };
    },
    /** What playFile needs about something it plays, made the first time and kept: the files it picks from (an atlas's;
     *  a synth's one sound), its picking (pick: method 'order' / 'shuffle' go on from one play to the next) and its
     *  versions (its entry's, the game's own, when it has a trigger). */
    handPick(what, entry){
        const cfg = what.cfg || {}, k = what.kind + ':' + what.path;
        let m = this.handPicks.get(k);
        if(!m){
            const synth = !!cfg.synth;
            const files = synth ? (entry ? entry.files.slice() : [this.handSynth(what.path, cfg.synth)]) : what.kind === 'atlas' ? what.files.slice() : [what.file];
            m = { files, synth, order: 0, versions: entry ? entry.versions : soundVersions(cfg) };
            this.handPicks.set(k, m);
        }
        m.cfg = cfg;   // (pick reads its method)
        return m;
    },
    /** A synth that isn't an entry's (it has no trigger): a "file" name for it, like synthFiles. */
    handSynth(path, spec){
        const f = 'synth:' + path;
        this.synths.set(f, spec);
        return f;
    },
    /**
     * The console's own copy of a file's sound (playFile), apart from the game's (sound): the game's plays never keep it
     * from starting (a music track has one copy), nor it the game's. A file named without its extension ('#fist_1') goes
     * by the one the game's found (sound: .mp3, then .wav, then .ogg). null when it can't load; onFail(file) is called
     * when that turns out later.
     */
    handSound(file, onFail){
        const had = this.handSounds.get(file);
        if(had && !had.failed) return had;
        const spec = this.synths.get(file), music = file.startsWith('music/');
        let s = null;
        try {
            if(spec) s = MALEngine.sound('synth', { synth: spec, group: 'sfx', pool: 4 });
            else {
                const game = SOUND_FILE_EXT.test(file) ? null : this.sound(file);
                if(game && game.failed) return null;
                s = MALEngine.sound(game ? game.sources[0] : this.url(file), { group: music ? 'music' : 'sfx', pool: 4, onerror: () => { if(onFail) onFail(file); } });
            }
        } catch(e){ s = null; }
        if(!s || s.failed) return null;
        this.handSounds.set(file, s);
        return s;
    },
    /** The console's sounds (playFile) every tick, as apply does the game's: their volume for the distance now (the
     *  player walks, a creature that makes one walks too) with the tag's slider and the master volume, their direction
     *  from the camera, and their fade in. Ended ones are let go. */
    tickPlayed(){
        if(!this.played.length) return;
        this.played = this.played.filter(p => p.voice.state !== 'ended');
        for(const p of this.played){
            const a = p.actor;
            if(a.kind === 'mob'){ a.x = a.ref.x; a.y = a.ref.y; }
            const near = p.placed ? soundProxyVolume(p.cfg, this.distance(a)) : 1;
            const vol = soundGain(p.volume + (p.cfg ? this.tagShift(p.cfg) : 0)) * near;
            const dir = p.placed && p.cfg ? this.directionOf(p.cfg, a) : { pan: 0, rear: 0 };
            this.ramp(p);
            try { p.voice.adjust({ volume: Math.min(1, vol * (p.gain ?? 1) * this.volume), pan: p.pan ?? dir.pan, rear: dir.rear }); } catch(e){}
        }
    },
    /** Stops every sound the console played (playFile), with a short fade so they don't click. Returns how many were playing. */
    stopPlayed(){
        let n = 0;
        for(const p of this.played){
            if(p.voice.state === 'ended') continue;
            n++;
            try { p.voice.fadeTo(0, AUDIO_STOP_FADE, true); } catch(e){ p.voice.stop(); }
        }
        this.played = [];
        return n;
    },

    /* ---------------------------------------------------------------- every tick */
    /** Pauses every playing sound while the game is paused (and carries on after). */
    hold(on){
        on = !!on;
        if(on === this.held) return;
        this.held = on;
        for(const st of this.states.values()) for(const v of [st.voice, ...(st.older || [])]) if(v){ if(on) v.pause(); else v.resume(); }
        for(const p of this.played){ if(on) p.voice.pause(); else p.voice.resume(); }   // (the admin console's)
        if(on) this.events.length = 0;
    },
    /**
     * A slow entry between its checks (AUDIO_CHECK): its sources go on as they were at its last check, their start as
     * it was then and nothing ending, so a loop keeps playing, repeating and following its source (apply) until the
     * next check says otherwise. Its creatures' cells are brought up to date first (mobs), for their distance.
     */
    rewant(e, wants){
        if(!e.last.length) return;
        if(e.subject.kind === 'creature' || e.subject.kind === 'entity') this.mobs();
        for(const l of e.last) wants.push({ e, actor: l.actor, key: l.key, start: l.start, end: false });
    },
    tick(dt){
        const pc = typeof playerCell === 'function' ? playerCell() : null;
        if(!this.enabled || typeof MALEngine === 'undefined' || !pc){ this.events.length = 0; return; }
        this.init();
        this.tickNo++;
        this.clock += dt;
        this.pc = pc; this._mobs = null;
        for(const a of [this._player, this._world]) if(a){ a.x = pc.x; a.y = pc.y; }
        if(this._player) this._player.ref = player;
        const ears = this.ears();
        if(ears && typeof MALEngine.setListener === 'function') MALEngine.setListener(ears.x, ears.y);   // sounds are heard from the camera
        this.watch();
        this.tickPlayed();   // the admin console's sounds (playFile)
        // 1. every entry, for every source: does it start / end now? An entry whose start needs a moment (e.needs:
        //    #entity.damage needs a 'damage') can't start on a tick without one, so it's only looked at for the sources
        //    it's already doing something for (e.live); a source with nothing going and nothing to start is left out
        //    (apply would do nothing for it). Most ticks have no moments, and a creature's damage / die sounds would
        //    otherwise be checked for every creature in the world on every tick. A slow entry (slowCheck: only states
        //    that last, like a fire burning or a creature's timer) is checked every AUDIO_CHECK.every seconds; on the
        //    ticks between, its sources go on as they were at its last check (rewant).
        const wants = [], moments = new Set();
        for(const ev of this.events) moments.add(ev.name);
        for(const e of this.entries){
            const can = !e.needs || e.needs.some(n => moments.has(n));
            if(!can && !e.live) continue;
            let edt = dt;
            if(e.slow){
                if(this.clock + 1e-6 < e.nextCheck){ this.rewant(e, wants); continue; }
                edt = e.checkedAt == null ? dt : this.clock - e.checkedAt;   // (a time.random timer counts the time since its last check)
                // the first check comes at once; after it, each slow entry is checked at its own point of the AUDIO_CHECK
                // interval, so they don't all come on the same tick
                e.nextCheck = this.clock + AUDIO_CHECK.every * (e.checkedAt == null ? Math.random() : 1);
                e.checkedAt = this.clock; e.prevCheck = e.checkTick; e.checkTick = this.tickNo;
                e.last = [];
            }
            let sources;
            try { sources = this.sourcesFor(e); } catch(err){ continue; }
            for(const actor of sources){
                if(e.gate && !e.live && !this.doing(actor, e.gate)) continue;   // (it can't start for a source that isn't breaking / walking)
                const key = e.id + ':' + actor.key, st = this.states.get(key);
                if(!can && !st) continue;
                if(e.gate && !st && !this.doing(actor, e.gate)) continue;
                const ctx = { entry: e, actor, focus: null, dt: edt, busy: e.cfg.delay === -1 && this.playing(st) };
                let start = false, end = false;
                try {
                    if(can) start = this.check(e.span.start, ctx);
                    if(st && st.active) end = this.check(e.span.end, ctx);
                } catch(err){ if(!e.warned){ e.warned = true; console.warn(`THEAYA_SOUNDS ${e.path}:`, err); } }
                if(!start && !st) continue;
                wants.push({ e, actor, key, start, end });
                if(e.slow) e.last.push({ actor, key, start });
            }
        }
        // 2. exclusive groups (walking, breaking, a block's loops, `exclusive`): one source plays only the
        //    highest `priority`, then most specific, of the group's sounds whose start holds (ties all play)
        const best = new Map();
        for(const w of wants) if(w.start && w.e.group){
            const k = w.actor.key + '|' + w.e.group;
            if(!best.has(k) || best.get(k) < w.e.score) best.set(k, w.e.score);
        }
        for(const w of wants) if(w.e.group){
            const b = best.get(w.actor.key + '|' + w.e.group);
            if(b != null && w.e.score < b){ w.start = false; w.end = true; }
        }
        // 3. play
        for(const w of wants) this.apply(w);
        // sources that are gone or out of range: their loops stop (one-shot sounds finish); forget them once quiet
        for(const [key, st] of this.states){
            if(st.seen === this.tickNo) continue;
            if(st.active) this.stopLoop(st);
            if(st.outro){   // a fade out (fade.out) goes on after its source is gone
                this.ramp(st);
                if(this.playing(st)) st.voice.adjust({ volume: Math.min(1, (st.base || 0) * (st.gain ?? 0) * this.volume) });
            }
            st.was = false; st.repeats = 0; st.stepping = false; st.left = 0;
            if(!this.playing(st) && this.tickNo - st.seen > 50){ this.states.delete(key); if(st.e) st.e.live--; }
        }
        for(const [key, t] of this.timers) if(this.tickNo - (t.seen ?? t.tick) > 500) this.timers.delete(key);
        this.events.length = 0;
    },
};

/*
 * Every action (moment) the game reports with TheayaAudio.emit(name, who, data), and who does it:
 * 'player', 'mob' (creatures), 'entity' (both) or 'block' (something that happens to a block). Each one is a
 * trigger step on its doer: player.eat, #entity.die, bear.attack, block[forge].done. `on` is what a filter on
 * it looks at:
 *   'item'   the item it was done with (player.eat[#fine_food], player.use[#drink])
 *   'block'  the block (player.place[#wood])
 *   (none)   the moment's own details: data.kind / data.how / data.tags (interaction[chest], damage@arrow,
 *            harvest[wheat], reel[caught])
 * After '@' a moment's own details can be checked too, whatever its `on`: player.craft[#tool]@workbench.
 * To add an action: emit it where it happens in world_of_theaya.js and add a line here. (Moments of the world
 * itself, with nobody doing them: the clock, the weather, lightning, are words of their own: see GLOBAL_STEPS.)
 * Things that last aren't moments: they're the steps in _entitySteps / ACTOR_STEPS (walk, break, hand, burn,
 * flee...), and they're true for as long as they last.
 */
const AUDIO_MOMENTS = {
    // ----- anyone (the player and creatures)
    attack:      { who:'entity' },                 // swings / shoots at something (data.how: 'melee' | 'arrow')
    damage:      { who:'entity' },                 // gets hurt (data.source: who / what did it, data.how)
    die:         { who:'entity' },
    // ----- the player
    use:         { who:'player', on:'item' },      // uses an item: eats, drinks, bandages
    eat:         { who:'player', on:'item' },      // eats a food (not a drink)
    place:       { who:'player', on:'block' },     // places a block
    interaction: { who:'player' },                 // opens / closes a station, fills a container, milks... (data.kind)
    levelup:     { who:'player' },
    till:        { who:'player' },                 // tills farmland
    fillWater:   { who:'player' },                 // fills water with sand
    digCrop:     { who:'player' },                 // digs up a wild crop / sapling, gathers a fern
    craft:       { who:'player', on:'item' },      // crafts something, by hand or at a station (@hand, @workbench, @kitchen...)
    equip:       { who:'player', on:'item' },      // puts on armor (any way: Wear, Shift+click, dragging it on)
    drop:        { who:'player', on:'item' },      // throws an item away (the item menu's Delete)
    pickup:      { who:'player', on:'block' },     // picks up a pickup block by hand (an egg)
    plant:       { who:'player', on:'item' },      // plants a seed (the seed), on the farmland or through its panel
    water:       { who:'player' },                 // waters farmland with a bucket ([flood]: it was full already)
    harvest:     { who:'player' },                 // harvests a crop ([wheat] the crop, [farmland] or the plant's block, [rotten])
    mined:       { who:'player', on:'block' },     // a block it was breaking breaks (the moment it's done)
    digGrass:    { who:'player' },                 // digs up bare floor ([dirt] | [sand] | [stone]: what it gave)
    cast:        { who:'player', on:'item' },      // casts the fishing line (the rod)
    bite:        { who:'player' },                 // a fish bites
    catch:       { who:'player', on:'item' },      // reels something in (the catch; @fish or @junk)
    reel:        { who:'player' },                 // the line comes back: [caught] | [junk] | [escaped] | [full] | [empty]
    boat:        { who:'player' },                 // gets into (.open, [in]) or out of (.exit, [out]) a boat
    door:        { who:'player', on:'block' },     // walks into a door
    newskill:    { who:'player' },                 // picks and confirms a skill / upgrade at a level-up: [skill] | [upgrade] | its id ([hunter])
    respawn:     { who:'player' },                 // comes back after dying ([heart]: at the heart stone, else [camp])
    afflict:     { who:'player' },                 // a creature's special gives you an affliction: [bleed] | [burn] | [chill] | [stun] | [root] | [poison] | [weaken] | [corrode]
    // ----- creatures
    spawn:       { who:'mob' },                    // a creature appears
    lay:         { who:'mob', on:'block' },        // lays a block where it stands (a chicken: [egg])
    milk:        { who:'mob' },                    // it's milked (a cow; a creature action with moment:'milk'): [bucket] | [bottle], what the milk went into
    call:        { who:'mob' },                    // a group creature calls friends into the fight (only when it brings some in)
    evolve:      { who:'mob' },                    // it evolves (A Growing Danger): [ghoul] = what it became (data.from: what it was)
    special:     { who:'mob' },                    // it uses a special attack: its name ([slam], [rend], [warcry]...), its kind ([cone], [bolt]...) or what it does to you ([stun], [bleed]...)
    // ----- blocks (block[...] / a block id as the subject)
    done:        { who:'block', on:'item' },       // a machine finishes an item (forge, cooking pot, drying rack...)
    open:        { who:'block' },                  // a door swings open (the player steps into it)
    close:       { who:'block' },                  // a door swings shut (the player steps out of it)
    grow:        { who:'block' },                // a crop on it reaches a new stage ([wheat] the crop, [growing] | [ripe] | [rotten])
};
const _momentThing = {
    item:  ev => ({ type:'item', item: ev.data.item }),
    block: ev => ({ type:'block', id: ev.data.id, def: Blocks.get(ev.data.id), b: null }),
};

/* Steps on a source ('actor'), by its kind. Each gets (value, step, ctx) and returns the narrowed value or false.
 * (The actions in AUDIO_MOMENTS are added to them below.) */
const _entitySteps = {
    break(a, s){ const t = this.breakTarget(a); return t && this.matchFilter(s.filter, t) ? t : false; },
    walk(a, s){ const t = this.walkSurface(a); return t && this.matchFilter(s.filter, t) ? t : false; },
    hand(a, s){ const it = this.handItem(a); return this.matchFilter(s.filter, { type:'item', item: it }) ? a : false; },
    location(a, s){ return this.campOf(a, s.filter) || false; },
};
const ACTOR_STEPS = {
    player: Object.assign({
        foundation(a){ const j = Act.job; return j && j.done === finishFoundation ? a : false; },
    }, _entitySteps),
    mob: Object.assign({
        role(a, s){ return this.matchFilter(s.filter, a.ref.role ?? '') ? a : false; },
        /** It sees you: the creature noticed the player this moment (its sight check, Mobs.seenAt). */
        canSee(a, s){
            const seen = Mobs.now - (a.ref.seenAt ?? -1e9) <= 0.3;
            return seen && this.matchFilter(s.filter, this.actorOfPlayer()) ? a : false;
        },
        /** While it burns in the sun (a creature of the dark out on the surface in daylight, no rain clouds). */
        burn(a){ return a.ref.burning ? a : false; },
        /** While it runs off to recover: hurt and getting away to heal (a genius's 'recover' plan, a group
         *  creature falling back behind cover, a smart one backing off before it dies). */
        flee(a){ return a.ref.retreatHeal || a.ref.lowHp ? a : false; },
    }, _entitySteps),
    block: {
        placed(a){ return a; },   // it's there
        lit(a){ return a.ref && a.ref.lit ? a : false; },
        slot(a){ return { type:'slots', b: a.ref }; },
    },
    camp: {
        amount(a, s){
            let n = 0;
            for(const m of Mobs.list) if(m.alive && m.home === a.k && this.matchFilter(s.filter, m.type)) n++;
            return n || false;
        },
    },
    global: {},
};
// every action in AUDIO_MOMENTS becomes a step on whoever does it
for(const [name, m] of Object.entries(AUDIO_MOMENTS)){
    const thing = _momentThing[m.on];
    const fn = function(a, s){ return this.moment(a, name, s, thing); };
    fn.moment = name;   // (a trigger whose verb this is needs the moment: TheayaAudio.momentsNeeded)
    for(const kind of m.who === 'entity' ? ['player', 'mob'] : [m.who]) if(!ACTOR_STEPS[kind][name]) ACTOR_STEPS[kind][name] = fn;
}
/* Steps on the other values a chain can reach. */
const THING_STEPS = {
    slots: {
        input(v, s){ return v.b && v.b.input && this.matchFilter(s.filter, { type:'box', box: v.b.input }) ? { type:'box', box: v.b.input } : false; },
        fuel(v, s){ return v.b && v.b.fuel && this.matchFilter(s.filter, { type:'box', box: v.b.fuel }) ? { type:'box', box: v.b.fuel } : false; },
        output(v, s){ return v.b && v.b.output && this.matchFilter(s.filter, { type:'box', box: v.b.output }) ? { type:'box', box: v.b.output } : false; },
    },
    event: {
        source(v, s){ return this.matchFilter(s.filter, String(v.ev.data.source ?? '')) ? v : false; },
        open(v){ return v.ev.data.phase === 'open' ? v : false; },
        exit(v){ return v.ev.data.phase === 'exit' ? v : false; },
    },
};
/*
 * Chains that start with something other than a source: the clock, the weather, the menus, the screen, the
 * player's actions.
 *   time.random[a, b]   every a..b seconds          time.hour[0]   the clock turns that hour
 *   time.wait[n]        every n seconds             time.hour >= 22, 6 <= time.hour < 22, 22 <= time.hour < 6
 *                                                   the hour now (with its minutes); a range out of order wraps
 *                                                   around midnight (22:00..06:00)
 *   time.dawn           the sun comes up            time.dusk      the sun goes down
 *   time.phase[night]   while it's that part of the day (SOUND_PHASES: dawn, day, dusk, night); time.phase[dawn, day]
 *                       = either of them, time.phase![night] = not night, plain time.phase = any part SOUND_PHASES has
 *   weather[rain]       while it rains (a state: a loop:false sound plays when it starts); [clear] = no weather,
 *                       [snow] / [hail] / [shade] also match, and [lightning] = a weather that can strike (the whole
 *                       storm, not each strike); plain `weather` = any but clear
 *   weather.change[storm]  the moment the weather turns to it (weather.change[clear] = it ends)
 *   weather.lightning   each lightning strike ([glass]: it turned sand into glass, [hit]: it struck the player)
 *   ui.inventory.open / .exit / .full / .append     game.screen[loading]     action[fail]     item[bucket].action[dump_water]
 */
const GLOBAL_STEPS = {
    time(steps, ctx){
        const s = steps[1], nums = s && s.filter ? s.filter.items.map(it => it.value).filter(v => typeof v === 'number') : [];
        if(!s) return false;
        if(s.name === 'random') return this.randomTimer(ctx, nums[0] ?? 10, nums[1] ?? nums[0] ?? 10);
        if(s.name === 'wait') return this.randomTimer(ctx, nums[0] ?? 10, nums[0] ?? 10);   // every n seconds, the same as time.random[n, n]
        if(s.name === 'hour' && ctx.number && !s.filter) return Clock.hour;   // in a comparison: the hour now, 0..24 with its minutes (21.5 = 21:30)
        if(s.name === 'hour') return this.eventsOf('hour').some(ev => !nums.length || nums.includes(ev.data.hour));
        if(s.name === 'phase'){   // a part of the day (SOUND_PHASES), a state: true for as long as the clock is in it
            const h = Clock.hour, holds = name => soundPhaseHolds(name, h);
            if(!s.filter) return Object.keys(SOUND_PHASES).some(holds);
            const any = s.filter.items.some(it => !it.expr && holds(String(it.value)) !== !!it.not);
            return s.filter.negate ? !any : any;
        }
        if(s.name === 'dawn' || s.name === 'dusk') return this.eventsOf(s.name).length > 0;
        return false;
    },
    weather(steps){
        const s = steps[0], sub = steps[1];
        const now = () => ({ type:'event', ev: { name:'weather', data: this.weatherNow() } });
        if(sub && sub.name === 'change')
            return this.eventsOf('weather').some(ev => { const t = { type:'event', ev }; return this.matchFilter(s.filter, t) && this.matchFilter(sub.filter, t); });
        if(sub && sub.name === 'lightning')   // each strike (weather[storm].lightning: only while it's a storm)
            return (!s.filter || this.matchFilter(s.filter, now())) && this.eventsOf('lightning').some(ev => this.matchFilter(sub.filter, { type:'event', ev }));
        if(sub) return false;
        if(!s.filter) return Weather.type !== 'clear';
        return this.matchFilter(s.filter, now());
    },
    ui(steps){
        const what = steps[1] && steps[1].name, phase = steps[2] && steps[2].name;
        return this.eventsOf('ui').some(ev => ev.data.what === what && (!phase || ev.data.phase === phase));
    },
    game(steps){
        const s = steps[1];
        return !!(s && s.name === 'screen' && this.matchFilter(s.filter, this.screen()));
    },
    action(steps){
        const s = steps[0];
        return this.eventsOf('action').some(ev => this.matchFilter(s.filter, ev.data.kind));
    },
    item(steps){
        const s = steps[0], act = steps[1];
        return this.eventsOf('itemAction').some(ev => this.matchFilter(s.filter, { type:'item', item: ev.data.item })
            && (!act || (act.name === 'action' && this.matchFilter(act.filter, ev.data.action))));
    },
};
