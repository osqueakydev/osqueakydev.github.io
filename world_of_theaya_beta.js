const zones = {
    globe:{
        cols:30,
        rows:30,
        width:50,
        height:60,
    },
    home:'self',
    guroolvo:{
        //readable language text name
        name:'Everfrost',
        //font of the id ("guroolvo")
        font:'zeawend',
    },
    oiroolvo:{
        //readable language text name
        name:'Ashen Wastes',
        //font of the id ("oiroolvo")
        font:'zeawend',
    },
    
}
/*
    new biome name ideas 
    
    🌿 Swamp / Marsh Biomes
    The Mirelandsイ
    Murkwoodイ
    Bogreach
    The Drowned Wilds
    Mirefallイ
    The Sinking Marsh
    Rotfen
    The Bleak Bog
    Mossveil
    The Sunken Expanse

    🌊 Water / Flooded Biomes
    Drowned Basin
    The Floodlands
    Tidebreak
    Deepwater Reach
    The Sunken Frontierイ
    Mistwater
    The Siltlands
    Driftmarsh
    The Drowned Reach
    Stillwater Hollowイ

    🐊 Dangerous / Hostile Biomes
    The Rotting Wildsイ
    Blackwater Mire
    Venomfen
    The Blighted Marsh
    Deathwater
    The Sinking Depths
    The Mire of Decay
    Bog of the Damned
    The Withering Wetlands
    The Drowned Grave

    
*/

const globeBehavior = {
    zones:[
        'home',
        'guroolvo', //
        'oiroolvo',
    ],
    
};

/* 

========================================
       SURVIVAL GAME BIOME NAME IDEAS
========================================


[1. FOREST / WOODLAND BIOMES]

Thornwood
Elderwood
Mossveil
Whispering Woods
Shadowgrove
Greenhollow
Briarwood
Fernfall
Wildroot
Duskgrove
The Verdant Reach
Hollowgrove


[2. SNOW / ARCTIC BIOMES]

Frostfall
Icebreak
Winter's End
The Frozen Wastes
Snowveil
Frostgrave
Whitefang Tundra
Glacial Reach
The Pale Expanse
Shiverpeak
Coldhaven
Everfrost


[3. DESERT / HOT BIOMES]

Scorchlands
Cinderreach
Sunscar
The Glasslands
Emberfall
Ashen Wastes
Redstone Expanse
The Burning Frontier
Solara
Dustveil
The Searing Sands
Pyre Valley


[4. SWAMP / WETLAND BIOMES]

Gloomfen
Blackwater Mire
Rotfen
The Drowned Wilds
Mirefall
Venomfen
Hollowmere
The Sinking Marsh
Murkwood
Mistwater
The Green Abyss
Dreadmarsh


[5. MOUNTAIN / HIGHLAND BIOMES]

Stonecrest
Ironpeak
Thunder Ridge
Skyreach
Cragmoor
Highrock
Stormspire
The Broken Highlands
Grimstone Range
Cloudrest
Titan's Reach
Shatterpeak


[6. TROPICAL / JUNGLE BIOMES]

Verdant Wilds
Emerald Reach
Thornveil
Wildhaven
Sunroot Jungle
Vineshade
Overgrowth
The Lost Canopy
Serpent's Hollow
Bloomfall
Greenmaw
The Untamed


[7. VOLCANIC / LAVA BIOMES]

Ashfall
Magmareach
The Cinderlands
Hellforge
Embercrag
Pyrestone
The Molten Depths
Blackspire
Infernal Basin
Charred Expanse
The Burning Hollow
Volkrath


[8. PLAINS / GRASSLAND BIOMES]

Goldenreach
Windfall Plains
Sunmeadow
The Openlands
Longgrass
Wildflower Fields
Brightmoor
The Endless Prairie
Meadowrun
Goldhollow
Windscar
Farreach


[9. ROCKY / BADLANDS BIOMES]

Shatterlands
Redscar
Brokenrock
Dustgrave
The Worn Expanse
Craglands
Stonewaste
Bleakreach
Rustmoor
The Barren Frontier
Deadstone
Riftlands


[10. FUNGAL / MUSHROOM BIOMES]

Sporewood
Mycelia
The Blooming Rot
Fungalmire
Glowgrove
Sporefall
The Mycelium Wilds
Rotbloom
The Fungal Depths
Moldhollow
Shroomveil
The Pale Garden


[11. OCEAN / COASTAL BIOMES]

Tidebreak
Saltreach
Deepwater
Stormtide Coast
Coralhaven
The Drowned Coast
Seabreak
Bluehaven
The Shattered Shore
Driftwater
Abyssal Reach
Saltwind


[12. UNDERGROUND / CAVE BIOMES]

Deepstone
The Hollow Below
Blackvein
Crystalreach
Underfall
Gloomdepths
The Sunless Caverns
Darkhollow
Stoneveil
The Forgotten Depths
Shardstone
Abyssfall


[13. RADIOACTIVE / TOXIC BIOMES]

The Blightlands
Radfall
Deadzone
Toxmoor
The Contaminated Reach
Wastelight
Poisonveil
Greenfall
The Corrupted Wilds
Ashrot
Plaguefields
The Exclusion Zone


[14. ALIEN / OTHERWORLDLY BIOMES]

Voidreach
Astral Wilds
The Shattered Realm
Starfall
Nethergrove
Eclipsia
Veylora
The Outerlands
Voidbloom
Riftvale
The Lost Dimension
Celestfall


[15. FLOWER / SPRING BIOMES]

Blossomvale
Petalreach
Bloomhaven
Rosethorn
Springveil
Everbloom
The Floral Wilds
Pollenfields
Petalwood
Sunblossom
The Blooming Reach
Flowerfall


[16. MISTY / HAUNTED BIOMES]

Dreadwood
Wraithmoor
The Forgotten Lands
Grimveil
Shadowfen
Hollowreach
The Silent Wilds
Ghostwood
Duskmoor
The Lost Expanse
Mourningvale
Nightfall


========================================
       BONUS: RARE / SPECIAL BIOMES
========================================

The Shattered Crown
Eternal Night
The Sunken Kingdom
World's End
The Crimson Deep
The Hollow Earth
Starless Expanse
The Pale Frontier
The Living Rot
The Forgotten Garden
The Blackened Reach
The Fractured Lands


========================================
       SUGGESTED MAIN WORLD ROSTER
========================================

Thornwood       - Starting Forest
Goldenreach     - Plains
Gloomfen        - Swamp
Verdant Wilds   - Jungle
Sunscar         - Desert
Frostgrave      - Snow
Cinderreach     - Volcanic
Voidreach       - Endgame / Alien

*/