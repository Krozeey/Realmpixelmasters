export type GamePhase = 'TITLE' | 'PLAYING' | 'DEAD';

export type ZoneId = 'TUTORIAL' | 'NEXUS' | 'BEACH' | 'LOWLANDS' | 'HIGHLANDS' | 'GODLANDS';

export type ClassId = 'wizard' | 'archer' | 'knight' | 'priest' | 'rogue' | 'necromancer';

export type ItemCategory = 'weapon' | 'ability' | 'armor' | 'ring' | 'consumable';

export type WeaponKind = 'staff' | 'bow' | 'sword' | 'wand' | 'dagger';
export type ArmorKind = 'robe' | 'leather' | 'heavy';
export type AbilityKind = 'spell' | 'quiver' | 'shield' | 'tome' | 'cloak' | 'skull';

export type BagTier = 'brown' | 'purple' | 'blue' | 'white';

export interface CharacterStats {
  maxHp: number;
  maxMp: number;
  att: number;
  def: number;
  spd: number;
  dex: number;
  vit: number;
  wis: number;
}

export interface ClassDefinition {
  id: ClassId;
  name: string;
  role: string;
  weaponKind: WeaponKind;
  armorKind: ArmorKind;
  abilityKind: AbilityKind;
  abilityName: string;
  abilityDesc: string;
  weaponDesc: string;
  spritePrefix: string;
  accentColor: string;
  startingStats: CharacterStats;
  starterWeaponId: string;
  starterAbilityId: string;
  starterArmorId: string;
}

export interface ItemStatBonuses {
  maxHp?: number;
  maxMp?: number;
  att?: number;
  def?: number;
  spd?: number;
  dex?: number;
  vit?: number;
  wis?: number;
}

export interface ItemDefinition {
  id: string;
  name: string;
  category: ItemCategory;
  tier: string; // 'T0', 'T1', 'T2', 'T3', 'T4', 'UT', or 'POT'
  spriteId: string;
  description: string;
  weaponKind?: WeaponKind;
  armorKind?: ArmorKind;
  abilityKind?: AbilityKind;
  // Weapon stats
  minDmg?: number;
  maxDmg?: number;
  range?: number; // in tiles
  projectileSpeed?: number; // tiles/sec
  rateOfFire?: number; // multiplier (1.0 = normal)
  projectileColor?: string;
  // Ability stats
  mpCost?: number;
  spellMinDmg?: number;
  spellMaxDmg?: number;
  spellProjectiles?: number;
  spellColor?: string;
  healAmount?: number;
  cloakDuration?: number;
  // Equipment bonuses
  bonuses?: ItemStatBonuses;
  // Consumable effects
  healHp?: number;
  healMp?: number;
  permanentStat?: keyof CharacterStats;
  permanentAmount?: number;
  fameBonus?: number;
}

export interface EquipmentLoadout {
  weapon: ItemDefinition | null;
  ability: ItemDefinition | null;
  armor: ItemDefinition | null;
  ring: ItemDefinition | null;
}

export type EnemyKind =
  | 'slime'
  | 'tutorial_boss'
  | 'pirate'
  | 'crab'
  | 'goblin'
  | 'mage'
  | 'ent'
  | 'minotaur'
  | 'medusa'
  | 'beholder'
  | 'ghost_god'
  | 'dummy';

export interface EnemyEntity {
  id: number;
  kind: EnemyKind;
  name: string;
  zone: ZoneId;
  x: number; // world pixels
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  def: number;
  xp: number;
  speed: number;
  aggroRange: number;
  spriteId: string;
  facing: number; // -1 left, 1 right
  aiTimer: number;
  fireTimer: number;
  patternStep: number;
  hitFlashTimer: number;
  homeX: number;
  homeY: number;
  isGod: boolean;
  isElder?: boolean;
  isFortressGuard?: boolean;
  fortressName?: string;
  dmgScale?: number;
  isDummy?: boolean;
}

export interface FortressInfo {
  name: string;
  cx: number; // tile x
  cy: number; // tile y
  halfSize: number; // half width in tiles
}

export interface ProjectileEntity {
  id: number;
  fromPlayer: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseAngle: number;
  speed: number;
  age: number;
  maxAge: number;
  damage: number;
  radius: number;
  color: string;
  spriteId: string;
  waveAmp?: number;
  waveFreq?: number;
  wavePhase?: number;
  piercing?: boolean;
  hitIds?: Set<number>;
  isBomb?: boolean;
  bombTargetX?: number;
  bombTargetY?: number;
  bombFuse?: number;
  bombSubDmg?: number;
}

export interface LootBagEntity {
  id: number;
  tier: BagTier;
  x: number;
  y: number;
  items: (ItemDefinition | null)[];
  ttl: number; // seconds remaining (starts at 30)
  maxTtl: number;
}

export interface FloatingText {
  id: number;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  age: number;
  maxAge: number;
  scale?: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  age: number;
  maxAge: number;
}

export interface GraveMarker {
  x: number;
  y: number;
  level: number;
  name: string;
}

export interface SavedCharacter {
  id: string;
  username: string;
  classId: ClassId;
  level: number;
  xp: number;
  totalXp: number;
  fame: number;
  kills: number;
  godKills: number;
  highestZone: ZoneId;
  timeAlive: number;
  tutorialCleared: boolean;
  baseStats: CharacterStats;
  equipmentIds: {
    weapon: string | null;
    ability: string | null;
    armor: string | null;
    ring: string | null;
  };
  inventoryIds: (string | null)[];
  hpPotions: number;
  mpPotions: number;
  createdAt: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  zone: ZoneId;
  activeCharacterId: string | null;
  username: string;
  classId: ClassId;
  className: string;
  level: number;
  xp: number;
  xpToNext: number;
  fame: number;
  bestFame: number;
  hp: number;
  mp: number;
  baseStats: CharacterStats;
  totalStats: CharacterStats;
  equipment: EquipmentLoadout;
  inventory: (ItemDefinition | null)[];
  hpPotions: number;
  mpPotions: number;
  maxPotions: number;
  nearbyBag: LootBagEntity | null;
  nearPortal: boolean;
  kills: number;
  godKills: number;
  cameraAngleDeg: number;
  offCenterCamera: boolean;
  autoFire: boolean;
  muted: boolean;
  highestZone: ZoneId;
  tutorialCleared: boolean;
  tutorialHint: string;
  cloaked: boolean;
}

export interface DeathSummary {
  username: string;
  className: string;
  classId: ClassId;
  level: number;
  fame: number;
  bestFame: number;
  isNewRecord: boolean;
  kills: number;
  godKills: number;
  killedBy: string;
  zone: ZoneId;
  highestZone: ZoneId;
  timeAliveSec: number;
}
