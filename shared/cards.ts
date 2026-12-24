import type { CardDef } from './types';

/**
 * All cards use Level 11 tournament values so every match is fair.
 * Stats are data-driven; the engine reads every field from this table.
 */
export const CARDS: CardDef[] = [
  // ───────────── Troops ─────────────
  {
    id: 'knight', name: 'Knight', cost: 3, type: 'troop', rarity: 'common', emoji: '🛡️', color: '#7c8fb5', accent: '#d7e3ff',
    tagline: 'Tough melee defender', description: 'A sturdy, cheap melee fighter. Great for stopping ground pushes.',
    hp: 1760, damage: 202, hitSpeed: 1.2, speed: 1.0, range: 1.2, sight: 5.5, target: 'ground', count: 1, radius: 0.45, mass: 1.2,
  },
  {
    id: 'archers', name: 'Archers', cost: 3, type: 'troop', rarity: 'common', emoji: '🏹', color: '#d98b4b', accent: '#ffe2bb',
    tagline: 'Ranged pair · hits air', description: 'Two accurate ranged attackers. Cheap support against air and ground.',
    hp: 304, damage: 107, hitSpeed: 1.2, speed: 1.0, range: 5.0, sight: 5.5, target: 'both', count: 2, radius: 0.28, projectileSpeed: 10,
  },
  {
    id: 'goblins', name: 'Goblins', cost: 2, type: 'troop', rarity: 'common', emoji: '👺', color: '#3fbd55', accent: '#c7ffb0',
    tagline: 'Fast melee trio', description: 'Three fast, fragile goblins. Strong on offense, weak against splash.',
    hp: 202, damage: 120, hitSpeed: 1.1, speed: 1.55, range: 1.0, sight: 5.5, target: 'ground', count: 3, radius: 0.3,
  },
  {
    id: 'spear_goblins', name: 'Spear Goblins', cost: 2, type: 'troop', rarity: 'common', emoji: '🔱', color: '#52a83a', accent: '#e2ffb5',
    tagline: 'Cheap ranged trio', description: 'Three spear throwers that hit air and ground from a safe distance.',
    hp: 133, damage: 81, hitSpeed: 1.7, speed: 1.5, range: 5.0, sight: 5.5, target: 'both', count: 3, radius: 0.28, projectileSpeed: 9,
  },
  {
    id: 'skeletons', name: 'Skeletons', cost: 1, type: 'troop', rarity: 'common', emoji: '💀', color: '#8e9aaf', accent: '#f0f4ff',
    tagline: 'One-elixir distraction', description: 'Three fragile skeletons. Cycle cheaply or distract heavy hitters.',
    hp: 81, damage: 81, hitSpeed: 1.0, speed: 1.6, range: 0.8, sight: 5.5, target: 'ground', count: 3, radius: 0.22,
  },
  {
    id: 'minions', name: 'Minions', cost: 3, type: 'troop', rarity: 'common', emoji: '🦇', color: '#6785e8', accent: '#d9e3ff',
    tagline: 'Flying trio', description: 'Three flying attackers that shred ground troops and buildings.',
    hp: 230, damage: 108, hitSpeed: 1.0, speed: 1.6, range: 1.6, sight: 5.5, target: 'both', count: 3, radius: 0.32, flying: true, mass: 0.6,
  },
  {
    id: 'minion_horde', name: 'Minion Horde', cost: 5, type: 'troop', rarity: 'common', emoji: '🦅', color: '#5765d8', accent: '#cfd7ff',
    tagline: 'Six flying attackers', description: 'A huge swarm of Minions. Massive damage if left unanswered.',
    hp: 230, damage: 108, hitSpeed: 1.0, speed: 1.6, range: 1.6, sight: 5.5, target: 'both', count: 6, radius: 0.32, flying: true, mass: 0.6,
  },
  {
    id: 'musketeer', name: 'Musketeer', cost: 4, type: 'troop', rarity: 'rare', emoji: '🔫', color: '#9b6ad1', accent: '#f0d9ff',
    tagline: 'Long-range sharpshooter', description: 'Reliable single-target ranged damage against ground and air.',
    hp: 720, damage: 218, hitSpeed: 1.1, speed: 1.0, range: 6.0, sight: 6.0, target: 'both', count: 1, radius: 0.35, projectileSpeed: 14,
  },
  {
    id: 'mini_pekka', name: 'Mini P.E.K.K.A', cost: 4, type: 'troop', rarity: 'rare', emoji: '🤖', color: '#4d7fb8', accent: '#c8f1ff',
    tagline: 'Heavy single-target hitter', description: 'Slow but devastating. Melts tanks and towers in a few swings.',
    hp: 1361, damage: 678, hitSpeed: 1.7, speed: 1.1, range: 1.2, sight: 5.0, target: 'ground', count: 1, radius: 0.45, mass: 1.6,
  },
  {
    id: 'valkyrie', name: 'Valkyrie', cost: 4, type: 'troop', rarity: 'rare', emoji: '🪓', color: '#c26a3d', accent: '#ffe0b8',
    tagline: 'Melee splash tank', description: 'Spins her axe to hit every ground troop around her. Excellent vs swarms.',
    hp: 1908, damage: 243, hitSpeed: 1.5, speed: 1.0, range: 1.2, sight: 5.5, target: 'ground', count: 1, radius: 0.5, splash: 1.9, mass: 1.5,
  },
  {
    id: 'giant', name: 'Giant', cost: 5, type: 'troop', rarity: 'rare', emoji: '🗿', color: '#b47a3f', accent: '#ffe1a8',
    tagline: 'Tank · targets buildings', description: 'A huge pool of health that walks straight past troops to hit buildings.',
    hp: 3600, damage: 254, hitSpeed: 1.5, speed: 0.7, range: 1.3, sight: 7, target: 'buildings', count: 1, radius: 0.75, mass: 3,
  },
  {
    id: 'hog_rider', name: 'Hog Rider', cost: 4, type: 'troop', rarity: 'rare', emoji: '🐗', color: '#8e5638', accent: '#ffd3a1',
    tagline: 'Fast building hunter', description: 'Leaps the river and races straight to the nearest building. A classic win condition.',
    hp: 1808, damage: 318, hitSpeed: 1.6, speed: 1.6, range: 1.0, sight: 7, target: 'buildings', count: 1, radius: 0.5, jumpRiver: true, mass: 1.8,
  },
  {
    id: 'balloon', name: 'Balloon', cost: 5, type: 'troop', rarity: 'epic', emoji: '🎈', color: '#d14659', accent: '#ffd0d6',
    tagline: 'Flying building killer', description: 'Flies over the river and bombs buildings. Drops a bomb when destroyed.',
    hp: 2056, damage: 798, hitSpeed: 2.5, speed: 1.0, range: 1.4, sight: 7, target: 'buildings', count: 1, radius: 0.55, flying: true, mass: 1.5,
    deathDamage: { damage: 274, radius: 1.6, towerFactor: 0.35 },
  },
  {
    id: 'baby_dragon', name: 'Baby Dragon', cost: 4, type: 'troop', rarity: 'epic', emoji: '🐲', color: '#4bb57a', accent: '#d5ffd9',
    tagline: 'Flying splash attacker', description: 'A flying ranged troop that splashes fire onto groups of enemies.',
    hp: 1232, damage: 133, hitSpeed: 1.5, speed: 1.0, range: 3.5, sight: 5.5, target: 'both', count: 1, radius: 0.5, flying: true, splash: 1.5, projectileSpeed: 9, mass: 1.2,
  },
  {
    id: 'wizard', name: 'Wizard', cost: 5, type: 'troop', rarity: 'rare', emoji: '🧙', color: '#e06a2f', accent: '#ffe3a3',
    tagline: 'Ranged area damage', description: 'Hurls fireballs that damage whole groups of ground and air troops.',
    hp: 720, damage: 281, hitSpeed: 1.4, speed: 1.0, range: 5.5, sight: 5.5, target: 'both', count: 1, radius: 0.38, splash: 1.5, projectileSpeed: 11,
  },
  {
    id: 'witch', name: 'Witch', cost: 5, type: 'troop', rarity: 'epic', emoji: '🧟‍♀️', color: '#7f4fc4', accent: '#ead5ff',
    tagline: 'Skeleton summoner', description: 'Splashes damage and keeps summoning skeletons to overwhelm the arena.',
    hp: 840, damage: 133, hitSpeed: 1.1, speed: 1.0, range: 5.0, sight: 5.5, target: 'both', count: 1, radius: 0.38, splash: 1.0, projectileSpeed: 9,
    spawn: { card: 'skeleton', count: 3, interval: 7, firstDelay: 0.7, maxAlive: 8 },
  },
  {
    id: 'bomber', name: 'Bomber', cost: 2, type: 'troop', rarity: 'common', emoji: '💣', color: '#5d6577', accent: '#ffd15c',
    tagline: 'Cheap ground splash', description: 'Lobs bombs at ground troops. Fragile, but excellent value against swarms.',
    hp: 304, damage: 219, hitSpeed: 1.9, speed: 1.0, range: 4.5, sight: 5.5, target: 'ground', count: 1, radius: 0.3, splash: 1.5, projectileSpeed: 8,
  },
  {
    id: 'prince', name: 'Prince', cost: 5, type: 'troop', rarity: 'epic', emoji: '🤴', color: '#5b69c9', accent: '#ffe187',
    tagline: 'Charging lancer', description: 'Builds up speed and deals double damage with his first charge hit.',
    hp: 1908, damage: 446, hitSpeed: 1.4, speed: 1.0, range: 1.4, sight: 5.5, target: 'ground', count: 1, radius: 0.5, mass: 1.8,
    charge: { time: 1.0, multiplier: 2, speedMultiplier: 1.35 },
  },
  {
    id: 'dark_prince', name: 'Dark Prince', cost: 4, type: 'troop', rarity: 'epic', emoji: '🖤', color: '#3c3f61', accent: '#d5b1ff',
    tagline: 'Charging splash', description: 'Splashes on melee hits and charges for a stronger area strike.',
    hp: 1760, damage: 266, hitSpeed: 1.3, speed: 1.0, range: 1.3, sight: 5.5, target: 'ground', count: 1, radius: 0.5, splash: 1.7, mass: 1.6,
    charge: { time: 1.0, multiplier: 2, speedMultiplier: 1.3 },
  },
  {
    id: 'pekka', name: 'P.E.K.K.A', cost: 7, type: 'troop', rarity: 'epic', emoji: '⚔️', color: '#35446f', accent: '#b9ecff',
    tagline: 'Armored destroyer', description: 'Enormous health and damage. Slow, but almost nothing survives her blade.',
    hp: 3900, damage: 816, hitSpeed: 1.8, speed: 0.75, range: 1.4, sight: 5.0, target: 'ground', count: 1, radius: 0.65, mass: 2.8,
  },
  {
    id: 'skeleton_army', name: 'Skeleton Army', cost: 3, type: 'troop', rarity: 'epic', emoji: '☠️', color: '#6c758a', accent: '#ffffff',
    tagline: 'Fifteen skeletons', description: 'A massive swarm that surrounds tanks and shreds them. Vulnerable to splash.',
    hp: 81, damage: 81, hitSpeed: 1.0, speed: 1.6, range: 0.8, sight: 5.5, target: 'ground', count: 15, radius: 0.2, formation: 'ring',
  },
  {
    id: 'guards', name: 'Guards', cost: 3, type: 'troop', rarity: 'epic', emoji: '🛡️', color: '#5f6b7f', accent: '#ffd66b',
    tagline: 'Tough skeleton trio', description: 'Three sturdier skeletons with shields. They survive small spells and hit hard.',
    hp: 393, damage: 133, hitSpeed: 1.2, speed: 1.0, range: 1.1, sight: 5.5, target: 'ground', count: 3, radius: 0.32,
  },
  {
    id: 'royal_giant', name: 'Royal Giant', cost: 6, type: 'troop', rarity: 'common', emoji: '🏰', color: '#d77a3b', accent: '#ffe2b0',
    tagline: 'Ranged building tank', description: 'A tanky giant who fires cannonballs at buildings from a distance.',
    hp: 3384, damage: 254, hitSpeed: 1.7, speed: 0.75, range: 5.0, sight: 7, target: 'buildings', count: 1, radius: 0.75, projectileSpeed: 8, mass: 3,
  },
  {
    id: 'lava_hound', name: 'Lava Hound', cost: 7, type: 'troop', rarity: 'legendary', emoji: '🌋', color: '#d94b2e', accent: '#ffe08a',
    tagline: 'Flying tank · bursts into pups', description: 'A huge flying tank that only targets buildings. Splits into six Lava Pups when destroyed.',
    hp: 3700, damage: 55, hitSpeed: 1.5, speed: 0.65, range: 1.5, sight: 7, target: 'buildings', count: 1, radius: 0.8, flying: true, mass: 3,
    deathSpawn: { card: 'lava_pup', count: 6 },
  },
  {
    id: 'miner', name: 'Miner', cost: 3, type: 'troop', rarity: 'legendary', emoji: '⛏️', color: '#a56f3f', accent: '#ffe6b0',
    tagline: 'Tunnels anywhere', description: 'Can be deployed anywhere in the arena. A quick, versatile tower chip threat.',
    hp: 1361, damage: 218, hitSpeed: 1.3, speed: 1.3, range: 1.0, sight: 5.5, target: 'ground', count: 1, radius: 0.45, deployAnywhere: true, deployTime: 0.8,
  },
  {
    id: 'princess', name: 'Princess', cost: 3, type: 'troop', rarity: 'legendary', emoji: '👸', color: '#c04a8b', accent: '#ffe0f2',
    tagline: 'Long-range splash', description: 'Fires flaming arrows from very long range, splashing ground and air troops.',
    hp: 280, damage: 169, hitSpeed: 0.9, speed: 1.0, range: 7.0, sight: 7.2, target: 'both', count: 1, radius: 0.3, splash: 1.0, projectileSpeed: 11,
  },
  {
    id: 'ice_wizard', name: 'Ice Wizard', cost: 3, type: 'troop', rarity: 'legendary', emoji: '❄️', color: '#4b91c9', accent: '#d6f5ff',
    tagline: 'Splash and slow', description: 'Low damage, but his icy splash slows every enemy it hits.',
    hp: 840, damage: 93, hitSpeed: 1.5, speed: 1.0, range: 5.0, sight: 5.5, target: 'both', count: 1, radius: 0.38, splash: 1.2, projectileSpeed: 8,
    slow: { factor: 0.65, time: 2.0 },
  },
  {
    id: 'electro_wizard', name: 'Electro Wizard', cost: 4, type: 'troop', rarity: 'legendary', emoji: '⚡', color: '#3f77d6', accent: '#fff38a',
    tagline: 'Stuns on spawn and hit', description: 'Zaps nearby enemies when deployed and stuns his target with every attack.',
    hp: 840, damage: 169, hitSpeed: 1.7, speed: 1.0, range: 5.0, sight: 5.5, target: 'both', count: 1, radius: 0.4, projectileSpeed: 15,
    stun: 0.5, deployDamage: { damage: 132, radius: 2.0, towerFactor: 0.35 },
  },
  {
    id: 'executioner', name: 'Executioner', cost: 5, type: 'troop', rarity: 'epic', emoji: '🪃', color: '#8f4d2f', accent: '#ffd7ad',
    tagline: 'Heavy ranged splash', description: 'Throws a huge axe that damages everything along its path.',
    hp: 1361, damage: 281, hitSpeed: 1.9, speed: 0.9, range: 4.5, sight: 5.5, target: 'both', count: 1, radius: 0.45, splash: 2.0, projectileSpeed: 9,
  },
  {
    id: 'bowler', name: 'Bowler', cost: 5, type: 'troop', rarity: 'epic', emoji: '🎳', color: '#5c6f9b', accent: '#d7e6ff',
    tagline: 'Boulder with knockback', description: 'Rolls a heavy boulder that damages and pushes back ground enemies.',
    hp: 1908, damage: 266, hitSpeed: 2.3, speed: 0.8, range: 5.0, sight: 5.5, target: 'ground', count: 1, radius: 0.55, splash: 1.8, projectileSpeed: 8, push: 1.1, mass: 2,
  },
  {
    id: 'battle_ram', name: 'Battle Ram', cost: 4, type: 'troop', rarity: 'rare', emoji: '🐏', color: '#9a5a36', accent: '#ffe0b5',
    tagline: 'Charging building hitter', description: 'Charges at buildings for double damage on the first hit.',
    hp: 1500, damage: 252, hitSpeed: 1.6, speed: 1.4, range: 1.0, sight: 7, target: 'buildings', count: 1, radius: 0.55, mass: 1.8, jumpRiver: true,
    charge: { time: 1.2, multiplier: 2, speedMultiplier: 1.35 },
  },
  {
    id: 'ram_rider', name: 'Ram Rider', cost: 5, type: 'troop', rarity: 'legendary', emoji: '🐎', color: '#a04b7c', accent: '#ffd9ec',
    tagline: 'Charging building hunter', description: 'Her ram charges buildings for heavy damage. Fast, relentless pressure.',
    hp: 2056, damage: 299, hitSpeed: 1.6, speed: 1.35, range: 1.2, sight: 7, target: 'buildings', count: 1, radius: 0.55, mass: 2, jumpRiver: true,
    charge: { time: 1.2, multiplier: 2, speedMultiplier: 1.4 },
  },
  {
    id: 'three_musketeers', name: 'Three Musketeers', cost: 9, type: 'troop', rarity: 'rare', emoji: '🎯', color: '#8f55c7', accent: '#f5d9ff',
    tagline: 'Three long-range shooters', description: 'Triple the firepower of a Musketeer. Expensive, but deadly if protected.',
    hp: 720, damage: 218, hitSpeed: 1.1, speed: 1.0, range: 6.0, sight: 6.0, target: 'both', count: 3, radius: 0.35, projectileSpeed: 14,
  },
  {
    id: 'flying_machine', name: 'Flying Machine', cost: 4, type: 'troop', rarity: 'rare', emoji: '🛸', color: '#4f8ab5', accent: '#d5f4ff',
    tagline: 'Flying ranged support', description: 'A flying gunner with solid range and steady damage against air and ground.',
    hp: 900, damage: 169, hitSpeed: 1.1, speed: 1.0, range: 5.5, sight: 5.5, target: 'both', count: 1, radius: 0.45, flying: true, projectileSpeed: 13, mass: 1.2,
  },
  {
    id: 'mega_knight', name: 'Mega Knight', cost: 7, type: 'troop', rarity: 'legendary', emoji: '🦸', color: '#3e4c86', accent: '#ffe763',
    tagline: 'Armored splash bruiser', description: 'Leaps in with an area slam, then splashes every troop around him.',
    hp: 3700, damage: 305, hitSpeed: 1.7, speed: 0.9, range: 1.3, sight: 5.5, target: 'ground', count: 1, radius: 0.7, splash: 2.2, mass: 2.8,
    deployDamage: { damage: 500, radius: 2.5, towerFactor: 0.4 },
  },
  {
    id: 'inferno_dragon', name: 'Inferno Dragon', cost: 4, type: 'troop', rarity: 'legendary', emoji: '🔥', color: '#d9482b', accent: '#ffe48f',
    tagline: 'Flying tank melter', description: 'Its beam ramps up damage the longer it stays on one target. Perfect for tanks.',
    hp: 1323, damage: 36, hitSpeed: 0.4, speed: 1.0, range: 3.5, sight: 5.0, target: 'both', count: 1, radius: 0.45, flying: true,
    inferno: { rampTime: 2.0, maxMultiplier: 6 },
  },
  {
    id: 'dart_goblin', name: 'Dart Goblin', cost: 3, type: 'troop', rarity: 'rare', emoji: '🎯', color: '#3fa053', accent: '#e0ffc1',
    tagline: 'Fast long-range shooter', description: 'Very fast attacks and long range, but fragile if reached.',
    hp: 280, damage: 107, hitSpeed: 0.7, speed: 1.2, range: 6.5, sight: 6.5, target: 'both', count: 1, radius: 0.28, projectileSpeed: 15,
  },
  {
    id: 'bats', name: 'Bats', cost: 2, type: 'troop', rarity: 'common', emoji: '🦇', color: '#524f8a', accent: '#e3d5ff',
    tagline: 'Fast flying swarm', description: 'Five vicious bats. Great for distracting tanks and shredding air slowly.',
    hp: 81, damage: 81, hitSpeed: 0.9, speed: 1.9, range: 1.2, sight: 5.5, target: 'both', count: 5, radius: 0.22, flying: true, mass: 0.4,
  },
  {
    id: 'goblin_gang', name: 'Goblin Gang', cost: 3, type: 'troop', rarity: 'common', emoji: '👹', color: '#3b9e46', accent: '#d6ffb5',
    tagline: 'Mixed goblin swarm', description: 'Three Goblins and three Spear Goblins. Flexible defense and split-lane pressure.',
    hp: 202, damage: 120, hitSpeed: 1.1, speed: 1.5, range: 1.0, sight: 5.5, target: 'both', count: 6, radius: 0.28, projectileSpeed: 9,
    composition: [
      { card: 'goblin', count: 3 },
      { card: 'spear_goblin', count: 3 },
    ],
  },
  {
    id: 'wall_breakers', name: 'Wall Breakers', cost: 2, type: 'troop', rarity: 'epic', emoji: '🧨', color: '#c26a2c', accent: '#ffe171',
    tagline: 'Skeleton bombers', description: 'Two sprinting skeletons that explode on buildings for huge damage.',
    hp: 250, damage: 678, hitSpeed: 1.0, speed: 1.7, range: 0.9, sight: 7, target: 'buildings', count: 2, radius: 0.3, mass: 0.8, jumpRiver: true, explodeOnAttack: true,
    deathDamage: { damage: 320, radius: 1.7, towerFactor: 0.4 },
  },
  {
    id: 'firecracker', name: 'Firecracker', cost: 3, type: 'troop', rarity: 'common', emoji: '🎆', color: '#db5b3d', accent: '#ffe8ad',
    tagline: 'Recoil ranged splash', description: 'Fires sparks that splash air and ground troops from long range.',
    hp: 304, damage: 169, hitSpeed: 1.1, speed: 1.0, range: 6.0, sight: 6.0, target: 'both', count: 1, radius: 0.3, splash: 1.4, projectileSpeed: 12,
  },
  {
    id: 'giant_skeleton', name: 'Giant Skeleton', cost: 6, type: 'troop', rarity: 'epic', emoji: '💀', color: '#4c566b', accent: '#ffe489',
    tagline: 'Walking bomb', description: 'A heavy tank whose bomb explodes after death, damaging everything nearby.',
    hp: 3600, damage: 266, hitSpeed: 1.5, speed: 0.75, range: 1.3, sight: 5.0, target: 'ground', count: 1, radius: 0.7, mass: 2.6,
    deathDamage: { damage: 888, radius: 3.0, towerFactor: 0.35 },
  },
  {
    id: 'skeleton_dragons', name: 'Skeleton Dragons', cost: 4, type: 'troop', rarity: 'common', emoji: '🐉', color: '#6e7c96', accent: '#ffe7bd',
    tagline: 'Flying splash pair', description: 'Two flying dragons that breathe splash damage onto ground and air troops.',
    hp: 720, damage: 169, hitSpeed: 1.6, speed: 1.2, range: 3.5, sight: 5.5, target: 'both', count: 2, radius: 0.4, flying: true, splash: 1.3, projectileSpeed: 9, mass: 1.0,
  },

  // ───────────── Buildings ─────────────
  {
    id: 'cannon', name: 'Cannon', cost: 3, type: 'building', rarity: 'common', emoji: '💥', color: '#68717e', accent: '#ffd46a',
    tagline: 'Ground defense building', description: 'A cheap, sturdy building that shoots ground troops. Pulls building-targeting enemies.',
    hp: 824, damage: 202, hitSpeed: 1.0, speed: 0, range: 5.5, sight: 5.5, target: 'ground', count: 1, radius: 0.55, projectileSpeed: 10, lifetime: 30, deployTime: 0.6,
  },
  {
    id: 'tesla', name: 'Tesla', cost: 4, type: 'building', rarity: 'common', emoji: '🗼', color: '#4b8fb5', accent: '#d6f8ff',
    tagline: 'Air and ground defense', description: 'Zaps both ground and air troops with fast electric bolts.',
    hp: 1050, damage: 169, hitSpeed: 1.0, speed: 0, range: 5.0, sight: 5.0, target: 'both', count: 1, radius: 0.5, projectileSpeed: 14, lifetime: 35, deployTime: 0.6,
  },
  {
    id: 'inferno_tower', name: 'Inferno Tower', cost: 5, type: 'building', rarity: 'rare', emoji: '🔥', color: '#c1482f', accent: '#ffe17e',
    tagline: 'Melts tanks and air', description: 'A defense building whose beam ramps up to massive damage against a single target.',
    hp: 1750, damage: 36, hitSpeed: 0.4, speed: 0, range: 5.5, sight: 5.5, target: 'both', count: 1, radius: 0.55, lifetime: 40, deployTime: 0.7,
    inferno: { rampTime: 2.0, maxMultiplier: 6 },
  },
  {
    id: 'bomb_tower', name: 'Bomb Tower', cost: 5, type: 'building', rarity: 'rare', emoji: '🧨', color: '#7a6045', accent: '#ffd16d',
    tagline: 'Splash defense building', description: 'Lobs bombs that splash ground troops. A wall against swarms.',
    hp: 1750, damage: 266, hitSpeed: 1.8, speed: 0, range: 5.0, sight: 5.0, target: 'ground', count: 1, radius: 0.6, splash: 1.8, projectileSpeed: 7, lifetime: 35, deployTime: 0.7,
  },
  {
    id: 'goblin_cage', name: 'Goblin Cage', cost: 4, type: 'building', rarity: 'rare', emoji: '⛓️', color: '#71825a', accent: '#e2ffb6',
    tagline: 'Trap that releases a brawler', description: 'A sturdy cage that pulls building-targeting troops. Breaks open into a tough Goblin Brawler.',
    hp: 900, damage: 0, hitSpeed: 1, speed: 0, range: 0, sight: 0, target: 'none', count: 1, radius: 0.6, lifetime: 25, deployTime: 0.6,
    deathSpawn: { card: 'brawler', count: 1 },
  },
  {
    id: 'goblin_hut', name: 'Goblin Hut', cost: 5, type: 'building', rarity: 'rare', emoji: '🏚️', color: '#5f8d47', accent: '#ddffb3',
    tagline: 'Spear Goblin spawner', description: 'Regularly spawns Spear Goblins, creating steady lane pressure.',
    hp: 1340, damage: 0, hitSpeed: 1, speed: 0, range: 0, sight: 0, target: 'none', count: 1, radius: 0.65, lifetime: 30, deployTime: 0.7,
    spawn: { card: 'spear_goblin', count: 1, interval: 5, firstDelay: 1.0, maxAlive: 4 },
  },
  {
    id: 'barbarian_hut', name: 'Barbarian Hut', cost: 7, type: 'building', rarity: 'rare', emoji: '🛖', color: '#a26a3e', accent: '#ffe1a8',
    tagline: 'Barbarian spawner', description: 'A durable hut that sends out pairs of Barbarians every few seconds.',
    hp: 1750, damage: 0, hitSpeed: 1, speed: 0, range: 0, sight: 0, target: 'none', count: 1, radius: 0.7, lifetime: 35, deployTime: 0.8,
    spawn: { card: 'barbarian', count: 2, interval: 10, firstDelay: 1.0, maxAlive: 6 },
  },
  {
    id: 'tombstone', name: 'Tombstone', cost: 3, type: 'building', rarity: 'rare', emoji: '🪦', color: '#70758a', accent: '#ece6ff',
    tagline: 'Skeleton spawner', description: 'Spawns a stream of Skeletons and bursts into four more when destroyed.',
    hp: 600, damage: 0, hitSpeed: 1, speed: 0, range: 0, sight: 0, target: 'none', count: 1, radius: 0.55, lifetime: 25, deployTime: 0.6,
    spawn: { card: 'skeleton', count: 1, interval: 4, firstDelay: 1.0, maxAlive: 4 },
    deathSpawn: { card: 'skeleton', count: 4, spread: 0.9 },
  },

  // ───────────── Spells ─────────────
  {
    id: 'fireball', name: 'Fireball', cost: 4, type: 'spell', rarity: 'rare', emoji: '☄️', color: '#e65b2f', accent: '#ffe282',
    tagline: 'Mid-size area spell', description: 'A large fiery blast. Great for finishing troops and chipping towers.',
    hp: 0, damage: 689, hitSpeed: 1, speed: 0, range: 0, sight: 0, target: 'none', count: 1, radius: 0.5,
    spell: { radius: 2.5, towerFactor: 0.4, delay: 0.85 },
  },
  {
    id: 'arrows', name: 'Arrows', cost: 3, type: 'spell', rarity: 'common', emoji: '🏹', color: '#dba23c', accent: '#fff0b5',
    tagline: 'Wide swarm clear', description: 'A volley of arrows that hits ground and air troops over a huge area.',
    hp: 0, damage: 296, hitSpeed: 1, speed: 0, range: 0, sight: 0, target: 'none', count: 1, radius: 0.5,
    spell: { radius: 4.0, towerFactor: 0.35, delay: 0.75 },
  },
  {
    id: 'zap', name: 'Zap', cost: 2, type: 'spell', rarity: 'common', emoji: '⚡', color: '#4b8be8', accent: '#fff58a',
    tagline: 'Instant stun', description: 'Strikes instantly, damaging and briefly stunning ground and air troops.',
    hp: 0, damage: 192, hitSpeed: 1, speed: 0, range: 0, sight: 0, target: 'none', count: 1, radius: 0.5,
    spell: { radius: 2.5, towerFactor: 0.35, delay: 0.15, stun: 0.5 },
  },
  {
    id: 'the_log', name: 'The Log', cost: 2, type: 'spell', rarity: 'legendary', emoji: '🪵', color: '#9a6435', accent: '#ffe1aa',
    tagline: 'Rolling ground sweeper', description: 'Rolls forward, crushing and pushing back every ground troop in its lane.',
    hp: 0, damage: 288, hitSpeed: 1, speed: 0, range: 0, sight: 0, target: 'none', count: 1, radius: 0.7,
    spell: { radius: 1.2, towerFactor: 0.35, delay: 0.1, noImpactDamage: true, roll: { distance: 7.5, speed: 8.0, width: 1.25, push: 1.2 } },
  },
  {
    id: 'lightning', name: 'Lightning', cost: 6, type: 'spell', rarity: 'epic', emoji: '🌩️', color: '#5973d6', accent: '#fff59a',
    tagline: 'Big area strike with stun', description: 'A huge lightning blast that damages and stuns everything in a large radius.',
    hp: 0, damage: 1056, hitSpeed: 1, speed: 0, range: 0, sight: 0, target: 'none', count: 1, radius: 0.5,
    spell: { radius: 3.5, towerFactor: 0.35, delay: 1.0, stun: 0.5 },
  },
  {
    id: 'rocket', name: 'Rocket', cost: 6, type: 'spell', rarity: 'rare', emoji: '🚀', color: '#d64747', accent: '#ffd8ae',
    tagline: 'Massive focused blast', description: 'Slow to land, but deals enormous area damage to troops and buildings.',
    hp: 0, damage: 1484, hitSpeed: 1, speed: 0, range: 0, sight: 0, target: 'none', count: 1, radius: 0.5,
    spell: { radius: 2.5, towerFactor: 0.3, delay: 1.25 },
  },
  {
    id: 'poison', name: 'Poison', cost: 4, type: 'spell', rarity: 'epic', emoji: '🧪', color: '#8d4bbd', accent: '#e9c7ff',
    tagline: 'Lingering damage zone', description: 'Covers an area in toxic fumes that damage ground and air troops over time.',
    hp: 0, damage: 0, hitSpeed: 1, speed: 0, range: 0, sight: 0, target: 'none', count: 1, radius: 0.5,
    spell: { radius: 3.5, towerFactor: 0.35, delay: 0.55, noImpactDamage: true, zone: { duration: 8, dps: 104 } },
  },
  {
    id: 'graveyard', name: 'Graveyard', cost: 5, type: 'spell', rarity: 'epic', emoji: '⚰️', color: '#5a587c', accent: '#d8d4ff',
    tagline: 'Skeleton spawning grounds', description: 'Spawns a steady stream of Skeletons inside the target area for several seconds.',
    hp: 0, damage: 0, hitSpeed: 1, speed: 0, range: 0, sight: 0, target: 'none', count: 1, radius: 0.5,
    spell: { radius: 4.5, towerFactor: 0, delay: 0.5, noImpactDamage: true, graveyard: { card: 'skeleton', interval: 0.55, duration: 9.5, radius: 3.6 } },
  },
  {
    id: 'earthquake', name: 'Earthquake', cost: 3, type: 'spell', rarity: 'rare', emoji: '🌍', color: '#96623c', accent: '#ffd899',
    tagline: 'Building breaker', description: 'Shakes the ground, damaging and slowing ground troops and buildings over time.',
    hp: 0, damage: 0, hitSpeed: 1, speed: 0, range: 0, sight: 0, target: 'none', count: 1, radius: 0.5,
    spell: { radius: 3.5, towerFactor: 0.4, delay: 0.5, noImpactDamage: true, zone: { duration: 3, dps: 94, slowFactor: 0.65, groundOnly: true } },
  },

  // ───────────── Spawned tokens (not in the library) ─────────────
  {
    id: 'skeleton', name: 'Skeleton', cost: 0, type: 'troop', rarity: 'common', emoji: '💀', color: '#8e9aaf', accent: '#f0f4ff', hidden: true,
    tagline: 'Spawned token', description: 'A single spawned Skeleton.', hp: 81, damage: 81, hitSpeed: 1.0, speed: 1.6, range: 0.8, sight: 5.5, target: 'ground', count: 1, radius: 0.22,
  },
  {
    id: 'goblin', name: 'Goblin', cost: 0, type: 'troop', rarity: 'common', emoji: '👺', color: '#3b9e46', accent: '#d6ffb5', hidden: true,
    tagline: 'Spawned token', description: 'A fast melee Goblin released from a Goblin Gang.', hp: 202, damage: 120, hitSpeed: 1.1, speed: 1.5, range: 1.0, sight: 5.5, target: 'ground', count: 1, radius: 0.28,
  },
  {
    id: 'spear_goblin', name: 'Spear Goblin', cost: 0, type: 'troop', rarity: 'common', emoji: '🗡️', color: '#4c9b4d', accent: '#d9ffc0', hidden: true,
    tagline: 'Spawned token', description: 'A ranged Goblin thrown out by the Goblin Hut and Goblin Gang.', hp: 133, damage: 68, hitSpeed: 1.7, speed: 1.2, range: 5.0, sight: 5.5, target: 'both', count: 1, radius: 0.27, projectileSpeed: 9,
  },
  {
    id: 'barbarian', name: 'Barbarian', cost: 0, type: 'troop', rarity: 'common', emoji: '🪓', color: '#c9823a', accent: '#ffe0a6', hidden: true,
    tagline: 'Spawned token', description: 'A hut-spawned Barbarian.', hp: 670, damage: 159, hitSpeed: 1.4, speed: 1.0, range: 1.2, sight: 5.5, target: 'ground', count: 1, radius: 0.38,
  },
  {
    id: 'brawler', name: 'Goblin Brawler', cost: 0, type: 'troop', rarity: 'rare', emoji: '👊', color: '#679443', accent: '#e4ffbb', hidden: true,
    tagline: 'Cage Brawler', description: 'A tough Goblin Brawler released from a broken cage.', hp: 1100, damage: 220, hitSpeed: 1.5, speed: 1.1, range: 1.2, sight: 5.5, target: 'ground', count: 1, radius: 0.48,
  },
  {
    id: 'lava_pup', name: 'Lava Pup', cost: 0, type: 'troop', rarity: 'legendary', emoji: '🔥', color: '#e2692f', accent: '#ffe58c', hidden: true,
    tagline: 'Lava Hound pup', description: 'A small flying pup that targets buildings.', hp: 300, damage: 70, hitSpeed: 1.0, speed: 1.5, range: 1.2, sight: 7, target: 'buildings', count: 1, radius: 0.28, flying: true, mass: 0.5,
  },
];

export const CARD_MAP: Record<string, CardDef> = Object.fromEntries(CARDS.map((c) => [c.id, c]));

/** Cards that can be drafted or selected by players. */
export const LIBRARY: CardDef[] = CARDS.filter((c) => !c.hidden);

export const MEGA_POOL_SIZE = 36;

/** Fixed snake order for Mega Draft: A, BB, AA, BB, AA, BB, A, B. */
export const MEGA_SEQUENCE: Array<0 | 1> = [0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 0, 1];

export function getCard(id: string): CardDef {
  const card = CARD_MAP[id];
  if (!card) throw new Error(`Unknown card: ${id}`);
  return card;
}

export function averageElixir(deck: string[]): number {
  if (!deck.length) return 0;
  return deck.reduce((sum, id) => sum + (CARD_MAP[id]?.cost ?? 0), 0) / deck.length;
}
