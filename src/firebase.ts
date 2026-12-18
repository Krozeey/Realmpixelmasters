import { initializeApp } from 'firebase/app';
import {
  Auth,
  User,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  Timestamp,
  Unsubscribe,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { canClassEquip, CLASS_LIST, CLASSES } from './game/classes';
import {
  createDefaultProfessions,
  createEmptyMaterials,
  getItem,
  HOUSING_TIERS,
  MATERIAL_IDS,
  professionXpForLevel,
} from './game/items';
import {
  AuctionDurationHours,
  AuctionListing,
  AuctionRefund,
  BlockedPlayerEntry,
  ChatChannel,
  ChatMessageEntry,
  ClassId,
  FriendEntry,
  FriendRequest,
  GroupInvite,
  GroupMember,
  GroupType,
  ItemDefinition,
  MaterialId,
  MaterialsSatchel,
  PlayerGroup,
  PlayerRole,
  ProfessionId,
  ProfessionsState,
  RoomPlayerEntry,
  SavedCharacter,
  SocialSettings,
  TradeSession,
  TradeStatus,
  WhisperEntry,
  ZoneId,
} from './game/types';

const app = initializeApp(firebaseConfig);
export const auth: Auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const firebaseProjectId = firebaseConfig.projectId;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration. Firestore client is offline.');
    }
  }
}

void testConnection();

const USERNAME_EMAIL_DOMAIN = 'users.pixelmancers.game';
const ADMIN_ACCOUNT_EMAIL = 'krozeey@users.pixelmancers.game';
const ADMIN_ACCOUNT_UID = 'BCnflqje44MjitVR5S3Yx2fUcN13';
let pendingDisplayName: string | null = null;

export function isAdminAccount(user: User | null | undefined): boolean {
  if (!user) return false;
  const email = (user.email ?? '').trim().toLowerCase();
  return email === ADMIN_ACCOUNT_EMAIL || user.uid === ADMIN_ACCOUNT_UID;
}

export function isAdminIdentity(uid: string | null | undefined, username?: string | null): boolean {
  if (uid === ADMIN_ACCOUNT_UID) return true;
  if (username && username.trim().toLowerCase() === 'krozeey' && !uid) return true;
  return false;
}

export function getUserRole(user: User | null | undefined): PlayerRole {
  return isAdminAccount(user) ? 'admin' : 'player';
}

export function getRolePriority(role: PlayerRole): number {
  if (role === 'admin') return 0;
  if (role === 'vip') return 1;
  return 2;
}

export function formatAccountLabel(user: User): string {
  if (user.email && user.email.endsWith(`@${USERNAME_EMAIL_DOMAIN}`)) {
    return user.displayName || user.email.split('@')[0] || 'Player';
  }
  return user.email || user.displayName || 'Signed-in Player';
}

function usernameToSyntheticEmail(username: string): string {
  const clean = username.trim();
  if (!/^[a-zA-Z0-9_-]{3,16}$/.test(clean)) {
    throw new Error('Username must be 3–16 characters using only letters, numbers, _ or -.');
  }
  return `${clean.toLowerCase()}@${USERNAME_EMAIL_DOMAIN}`;
}

export async function registerWithUsername(username: string, password: string): Promise<User> {
  const clean = username.trim();
  const syntheticEmail = usernameToSyntheticEmail(clean);
  pendingDisplayName = clean;
  try {
    const cred = await createUserWithEmailAndPassword(auth, syntheticEmail, password);
    await updateProfile(cred.user, { displayName: clean });
    return cred.user;
  } catch (err) {
    pendingDisplayName = null;
    throw err;
  }
}

export async function loginWithUsername(username: string, password: string): Promise<User> {
  const syntheticEmail = usernameToSyntheticEmail(username);
  const cred = await signInWithEmailAndPassword(auth, syntheticEmail, password);
  return cred.user;
}

export {
  onAuthStateChanged,
  signOut,
};
export type { User };

export interface UserAccountProfile {
  uid: string;
  email: string;
  bestFame: number;
  lastUsername: string;
  gold: number;
  vaultSlotsUnlocked: number;
  vaultItems: (string | null)[];
  housingTier: number;
  housingChest: (string | null)[];
  housingUpgradeTargetTier: number;
  housingUpgradeCompletesAtMs: number;
  materials: MaterialsSatchel;
  professions: ProfessionsState;
}

const VALID_CLASSES: ClassId[] = ['wizard', 'archer', 'knight', 'priest', 'rogue', 'necromancer'];
const VALID_ZONES: ZoneId[] = ['TUTORIAL', 'NEXUS', 'BEACH', 'LOWLANDS', 'HIGHLANDS', 'GODLANDS'];

function sanitizeUsername(raw: string | null | undefined): string {
  const clean = (raw ?? '').trim().slice(0, 16);
  return clean.length > 0 ? clean : 'PixelHero';
}

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function normalizeMaterials(raw: unknown): MaterialsSatchel {
  const out = createEmptyMaterials();
  if (raw && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    for (const id of MATERIAL_IDS) {
      if (typeof rec[id] === 'number') {
        out[id] = clampInt(rec[id] as number, 0, 1000000);
      }
    }
  }
  return out;
}

function normalizeProfessions(raw: unknown): ProfessionsState {
  const out = createDefaultProfessions();
  if (raw && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    for (const prof of ['mining', 'woodcutting', 'enchanting'] as ProfessionId[]) {
      const p = rec[prof];
      if (p && typeof p === 'object') {
        const pr = p as Record<string, unknown>;
        out[prof] = {
          level: typeof pr.level === 'number' ? clampInt(pr.level, 1, 50) : 1,
          xp: typeof pr.xp === 'number' ? clampInt(pr.xp, 0, 10000000) : 0,
        };
      }
    }
  }
  return out;
}

function applyProfessionXp(
  state: ProfessionsState,
  gains?: Partial<Record<ProfessionId, number>>
): ProfessionsState {
  const next: ProfessionsState = {
    mining: { ...state.mining },
    woodcutting: { ...state.woodcutting },
    enchanting: { ...state.enchanting },
  };
  if (!gains) return next;
  for (const prof of ['mining', 'woodcutting', 'enchanting'] as ProfessionId[]) {
    const add = Math.max(0, Math.round(gains[prof] ?? 0));
    if (add <= 0) continue;
    next[prof].xp = clampInt(next[prof].xp + add, 0, 10000000);
    while (next[prof].level < 50) {
      const req = professionXpForLevel(next[prof].level);
      if (req <= 0 || next[prof].xp < req) break;
      next[prof].xp -= req;
      next[prof].level++;
    }
  }
  return next;
}

function normalizeFixedSlots(raw: unknown, size: number, unlockedCount = size): (string | null)[] {
  const out: (string | null)[] = new Array(size).fill(null);
  if (Array.isArray(raw)) {
    for (let i = 0; i < Math.min(size, unlockedCount); i++) {
      const val = raw[i];
      out[i] = typeof val === 'string' && val.length > 0 ? val.slice(0, 48) : null;
    }
  }
  return out;
}

function normalizeCharacterPayload(uid: string, char: SavedCharacter) {
  const cls = CLASSES[char.classId] ?? CLASSES.wizard;
  const inv: (string | null)[] = new Array(8).fill(null);
  for (let i = 0; i < 8; i++) {
    const item = char.inventoryIds[i];
    inv[i] = typeof item === 'string' && item.length > 0 ? item.slice(0, 48) : null;
  }
  const safeZone: ZoneId = VALID_ZONES.includes(char.highestZone) ? char.highestZone : 'TUTORIAL';

  return {
    id: char.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64),
    ownerId: uid,
    username: sanitizeUsername(char.username),
    classId: VALID_CLASSES.includes(char.classId) ? char.classId : 'wizard',
    level: clampInt(char.level, 1, 20),
    xp: clampInt(char.xp, 0, 10000000),
    totalXp: clampInt(char.totalXp, 0, 100000000),
    fame: clampInt(char.fame, 0, 100000000),
    kills: clampInt(char.kills, 0, 10000000),
    godKills: clampInt(char.godKills, 0, 10000000),
    highestZone: safeZone,
    timeAlive: clampInt(char.timeAlive, 0, 100000000),
    tutorialCleared: Boolean(char.tutorialCleared),
    baseStats: {
      maxHp: clampInt(char.baseStats?.maxHp ?? cls.startingStats.maxHp, 0, 5000),
      maxMp: clampInt(char.baseStats?.maxMp ?? cls.startingStats.maxMp, 0, 5000),
      att: clampInt(char.baseStats?.att ?? cls.startingStats.att, 0, 500),
      def: clampInt(char.baseStats?.def ?? cls.startingStats.def, 0, 500),
      spd: clampInt(char.baseStats?.spd ?? cls.startingStats.spd, 0, 500),
      dex: clampInt(char.baseStats?.dex ?? cls.startingStats.dex, 0, 500),
      vit: clampInt(char.baseStats?.vit ?? cls.startingStats.vit, 0, 500),
      wis: clampInt(char.baseStats?.wis ?? cls.startingStats.wis, 0, 500),
    },
    equipmentIds: {
      weapon:
        typeof char.equipmentIds?.weapon === 'string' && char.equipmentIds.weapon.length > 0
          ? char.equipmentIds.weapon.slice(0, 48)
          : null,
      ability:
        typeof char.equipmentIds?.ability === 'string' && char.equipmentIds.ability.length > 0
          ? char.equipmentIds.ability.slice(0, 48)
          : null,
      armor:
        typeof char.equipmentIds?.armor === 'string' && char.equipmentIds.armor.length > 0
          ? char.equipmentIds.armor.slice(0, 48)
          : null,
      neck:
        typeof char.equipmentIds?.neck === 'string' && char.equipmentIds.neck.length > 0
          ? char.equipmentIds.neck.slice(0, 48)
          : null,
      ring:
        typeof char.equipmentIds?.ring === 'string' && char.equipmentIds.ring.length > 0
          ? char.equipmentIds.ring.slice(0, 48)
          : null,
    },
    inventoryIds: inv,
    hpPotions: clampInt(char.hpPotions, 0, 6),
    mpPotions: clampInt(char.mpPotions, 0, 6),
  };
}

export async function ensureUserProfile(user: User): Promise<UserAccountProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const vaultSlotsUnlocked =
        typeof data.vaultSlotsUnlocked === 'number' ? clampInt(data.vaultSlotsUnlocked, 6, 10) : 6;
      const housingTier = typeof data.housingTier === 'number' ? clampInt(data.housingTier, 1, 5) : 1;
      const gold = typeof data.gold === 'number' ? clampInt(data.gold, 0, 100000000) : 0;
      const vaultItems = normalizeFixedSlots(data.vaultItems, 10, vaultSlotsUnlocked);
      const housingChest = normalizeFixedSlots(data.housingChest, 16, 16);
      const housingUpgradeTargetTier =
        typeof data.housingUpgradeTargetTier === 'number'
          ? clampInt(data.housingUpgradeTargetTier, 0, 5)
          : 0;
      const housingUpgradeCompletesAtMs =
        typeof data.housingUpgradeCompletesAtMs === 'number'
          ? clampInt(data.housingUpgradeCompletesAtMs, 0, 9999999999999)
          : 0;
      const materials = normalizeMaterials(data.materials);
      const professions = normalizeProfessions(data.professions);

      const needsBackfill =
        typeof data.gold !== 'number' ||
        typeof data.vaultSlotsUnlocked !== 'number' ||
        !Array.isArray(data.vaultItems) ||
        typeof data.housingTier !== 'number' ||
        !Array.isArray(data.housingChest) ||
        data.housingChest.length !== 16 ||
        typeof data.housingUpgradeTargetTier !== 'number' ||
        typeof data.housingUpgradeCompletesAtMs !== 'number' ||
        !data.materials ||
        typeof data.materials !== 'object' ||
        !data.professions ||
        typeof data.professions !== 'object';

      if (needsBackfill) {
        await updateDoc(ref, {
          gold,
          vaultSlotsUnlocked,
          vaultItems,
          housingTier,
          housingChest,
          housingUpgradeTargetTier,
          housingUpgradeCompletesAtMs,
          materials,
          professions,
          updatedAt: serverTimestamp(),
        });
      }

      return {
        uid: user.uid,
        email: typeof data.email === 'string' ? data.email : user.email ?? '',
        bestFame: typeof data.bestFame === 'number' ? Math.max(0, Math.round(data.bestFame)) : 0,
        lastUsername: sanitizeUsername(typeof data.lastUsername === 'string' ? data.lastUsername : null),
        gold,
        vaultSlotsUnlocked,
        vaultItems,
        housingTier,
        housingChest,
        housingUpgradeTargetTier,
        housingUpgradeCompletesAtMs,
        materials,
        professions,
      };
    }

    const defaultName = sanitizeUsername(
      pendingDisplayName ?? user.displayName ?? user.email?.split('@')[0] ?? 'PixelHero'
    );
    pendingDisplayName = null;
    const email = (user.email ?? '').slice(0, 254);
    const vaultItems = new Array(10).fill(null);
    const housingChest = new Array(16).fill(null);
    const materials = createEmptyMaterials();
    const professions = createDefaultProfessions();

    await setDoc(ref, {
      uid: user.uid,
      email,
      bestFame: 0,
      lastUsername: defaultName,
      gold: 0,
      vaultSlotsUnlocked: 6,
      vaultItems,
      housingTier: 1,
      housingChest,
      housingUpgradeTargetTier: 0,
      housingUpgradeCompletesAtMs: 0,
      materials,
      professions,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      uid: user.uid,
      email,
      bestFame: 0,
      lastUsername: defaultName,
      gold: 0,
      vaultSlotsUnlocked: 6,
      vaultItems,
      housingTier: 1,
      housingChest,
      housingUpgradeTargetTier: 0,
      housingUpgradeCompletesAtMs: 0,
      materials,
      professions,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfileStats(
  uid: string,
  updates: { bestFame?: number; lastUsername?: string }
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof updates.bestFame === 'number') {
    payload.bestFame = clampInt(updates.bestFame, 0, 100000000);
  }
  if (typeof updates.lastUsername === 'string') {
    payload.lastUsername = sanitizeUsername(updates.lastUsername);
  }
  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adjustAccountGold(uid: string, delta: number): Promise<number> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Account profile not found.');
      const currentGold = clampInt(Number(snap.data().gold ?? 0), 0, 100000000);
      const nextGold = clampInt(currentGold + Math.round(delta), 0, 100000000);
      if (delta < 0 && currentGold + Math.round(delta) < 0) {
        throw new Error('Not enough Gold.');
      }
      tx.update(ref, {
        gold: nextGold,
        updatedAt: serverTimestamp(),
      });
      return nextGold;
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'Not enough Gold.') {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveAccountVault(
  uid: string,
  vaultItems: (string | null)[],
  unlockedSlots = 6
): Promise<(string | null)[]> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const normalized = normalizeFixedSlots(vaultItems, 10, unlockedSlots);
  try {
    await updateDoc(ref, {
      vaultItems: normalized,
      updatedAt: serverTimestamp(),
    });
    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveAccountHousingChest(
  uid: string,
  housingChest: (string | null)[]
): Promise<(string | null)[]> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const normalized = normalizeFixedSlots(housingChest, 16, 16);
  try {
    await updateDoc(ref, {
      housingChest: normalized,
      updatedAt: serverTimestamp(),
    });
    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adjustMaterialsAndProfessions(
  uid: string,
  deltas: Partial<Record<MaterialId, number>>,
  xpGains?: Partial<Record<ProfessionId, number>>
): Promise<{ materials: MaterialsSatchel; professions: ProfessionsState }> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Account profile not found.');
      const data = snap.data();
      const curMats = normalizeMaterials(data.materials);
      for (const id of MATERIAL_IDS) {
        const d = Math.round(deltas[id] ?? 0);
        if (d < 0 && curMats[id] + d < 0) {
          throw new Error(`Not enough ${id.replace('_', ' ')}.`);
        }
        curMats[id] = clampInt(curMats[id] + d, 0, 1000000);
      }
      const nextProfs = applyProfessionXp(normalizeProfessions(data.professions), xpGains);
      tx.update(ref, {
        materials: curMats,
        professions: nextProfs,
        updatedAt: serverTimestamp(),
      });
      return { materials: curMats, professions: nextProfs };
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Not enough')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function startHousingUpgrade(
  uid: string,
  targetTier: number
): Promise<{
  gold: number;
  materials: MaterialsSatchel;
  housingUpgradeTargetTier: number;
  housingUpgradeCompletesAtMs: number;
}> {
  const spec = HOUSING_TIERS.find((t) => t.tier === targetTier);
  if (!spec || spec.tier < 2 || spec.tier > 5) {
    throw new Error('Invalid housing upgrade tier.');
  }
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Account profile not found.');
      const data = snap.data();
      const curTier = clampInt(Number(data.housingTier ?? 1), 1, 5);
      const activeTarget = clampInt(Number(data.housingUpgradeTargetTier ?? 0), 0, 5);
      if (activeTarget >= 2) {
        throw new Error('A housing construction project is already in progress.');
      }
      if (targetTier !== curTier + 1) {
        throw new Error('Housing tiers must be upgraded in sequential order.');
      }
      const curGold = clampInt(Number(data.gold ?? 0), 0, 100000000);
      if (curGold < spec.goldCost) {
        throw new Error(`Need ${spec.goldCost.toLocaleString()} Gold to start upgrade.`);
      }
      const mats = normalizeMaterials(data.materials);
      for (const req of spec.materialsCost) {
        if (mats[req.id] < req.qty) {
          throw new Error(`Need ${req.qty}x ${req.id.replace('_', ' ')} for ${spec.name}.`);
        }
        mats[req.id] -= req.qty;
      }
      const nextGold = curGold - spec.goldCost;
      const completesAt = Date.now() + spec.durationMs;
      tx.update(ref, {
        gold: nextGold,
        materials: mats,
        housingUpgradeTargetTier: targetTier,
        housingUpgradeCompletesAtMs: completesAt,
        updatedAt: serverTimestamp(),
      });
      return {
        gold: nextGold,
        materials: mats,
        housingUpgradeTargetTier: targetTier,
        housingUpgradeCompletesAtMs: completesAt,
      };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function completeHousingUpgrade(
  uid: string
): Promise<{
  housingTier: number;
  housingUpgradeTargetTier: number;
  housingUpgradeCompletesAtMs: number;
}> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Account profile not found.');
      const data = snap.data();
      const target = clampInt(Number(data.housingUpgradeTargetTier ?? 0), 0, 5);
      const completesAt = clampInt(Number(data.housingUpgradeCompletesAtMs ?? 0), 0, 9999999999999);
      if (target < 2) {
        throw new Error('No housing upgrade is currently underway.');
      }
      if (Date.now() < completesAt) {
        throw new Error('Construction is not finished yet.');
      }
      tx.update(ref, {
        housingTier: target,
        housingUpgradeTargetTier: 0,
        housingUpgradeCompletesAtMs: 0,
        updatedAt: serverTimestamp(),
      });
      return {
        housingTier: target,
        housingUpgradeTargetTier: 0,
        housingUpgradeCompletesAtMs: 0,
      };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function craftRecipeTransaction(params: {
  uid: string;
  goldCost: number;
  ingredients: { id: MaterialId; qty: number }[];
  outputMaterial?: { id: MaterialId; qty: number };
  xpGains?: Partial<Record<ProfessionId, number>>;
  requiredProfession?: { id: ProfessionId; minLevel: number };
}): Promise<{ gold: number; materials: MaterialsSatchel; professions: ProfessionsState }> {
  const path = `users/${params.uid}`;
  const ref = doc(db, 'users', params.uid);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Account profile not found.');
      const data = snap.data();
      const curGold = clampInt(Number(data.gold ?? 0), 0, 100000000);
      if (curGold < params.goldCost) {
        throw new Error(`Not enough Gold (requires ${params.goldCost}g).`);
      }
      const curMats = normalizeMaterials(data.materials);
      const curProfs = normalizeProfessions(data.professions);
      if (params.requiredProfession) {
        const lv = curProfs[params.requiredProfession.id].level;
        if (lv < params.requiredProfession.minLevel) {
          throw new Error(
            `Requires ${params.requiredProfession.id} Lv ${params.requiredProfession.minLevel}.`
          );
        }
      }
      for (const ing of params.ingredients) {
        if (curMats[ing.id] < ing.qty) {
          throw new Error(`Not enough ${ing.id.replace('_', ' ')} (need ${ing.qty}).`);
        }
        curMats[ing.id] -= ing.qty;
      }
      if (params.outputMaterial) {
        curMats[params.outputMaterial.id] = clampInt(
          curMats[params.outputMaterial.id] + params.outputMaterial.qty,
          0,
          1000000
        );
      }
      const nextGold = curGold - params.goldCost;
      const nextProfs = applyProfessionXp(curProfs, params.xpGains);
      tx.update(ref, {
        gold: nextGold,
        materials: curMats,
        professions: nextProfs,
        updatedAt: serverTimestamp(),
      });
      return { gold: nextGold, materials: curMats, professions: nextProfs };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function mapAuctionDoc(id: string, data: Record<string, unknown>): AuctionListing {
  const createdAtMs = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
  const expiresAtMs = data.expiresAt instanceof Timestamp ? data.expiresAt.toMillis() : Date.now();
  const durRaw = Number(data.durationHours ?? 2);
  const durationHours: AuctionDurationHours = durRaw === 24 ? 24 : durRaw === 8 ? 8 : 2;
  return {
    id,
    sellerId: String(data.sellerId ?? ''),
    sellerName: String(data.sellerName ?? 'Adventurer'),
    itemId: String(data.itemId ?? ''),
    itemName: String(data.itemName ?? 'Unknown Item'),
    category: (data.category as AuctionListing['category']) ?? 'weapon',
    tier: String(data.tier ?? 'T1'),
    usableClasses: Array.isArray(data.usableClasses)
      ? (data.usableClasses as ClassId[])
      : ['wizard'],
    startingBid: clampInt(Number(data.startingBid ?? 1), 1, 100000000),
    currentBid: clampInt(Number(data.currentBid ?? 0), 0, 100000000),
    buyoutPrice:
      typeof data.buyoutPrice === 'number' ? clampInt(data.buyoutPrice, 1, 100000000) : null,
    highestBidderId: typeof data.highestBidderId === 'string' ? data.highestBidderId : null,
    highestBidderName: typeof data.highestBidderName === 'string' ? data.highestBidderName : null,
    durationHours,
    status: (data.status as AuctionListing['status']) ?? 'active',
    sellerClaimed: Boolean(data.sellerClaimed),
    bidderClaimed: Boolean(data.bidderClaimed),
    createdAtMs,
    expiresAtMs,
  };
}

export async function fetchActiveAuctions(): Promise<AuctionListing[]> {
  const path = 'auctions';
  try {
    const q = query(collection(db, 'auctions'), where('status', '==', 'active'), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapAuctionDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => a.expiresAtMs - b.expiresAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchMyAuctions(uid: string): Promise<AuctionListing[]> {
  const path = 'auctions';
  try {
    const q = query(collection(db, 'auctions'), where('sellerId', '==', uid), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapAuctionDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchMyBids(uid: string): Promise<AuctionListing[]> {
  const path = 'auctions';
  try {
    const q = query(collection(db, 'auctions'), where('highestBidderId', '==', uid), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapAuctionDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => a.expiresAtMs - b.expiresAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPendingRefunds(uid: string): Promise<AuctionRefund[]> {
  const path = 'auctionRefunds';
  try {
    const q = query(
      collection(db, 'auctionRefunds'),
      where('recipientId', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          auctionId: String(data.auctionId ?? ''),
          recipientId: String(data.recipientId ?? ''),
          amount: clampInt(Number(data.amount ?? 0), 1, 100000000),
          itemName: String(data.itemName ?? 'Auction Refund'),
          claimed: Boolean(data.claimed),
          createdAtMs: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now(),
        };
      })
      .filter((r) => !r.claimed);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function claimPendingRefunds(uid: string): Promise<{ totalGold: number; newGold: number }> {
  const refunds = await fetchPendingRefunds(uid);
  if (refunds.length === 0) {
    const userSnap = await getDoc(doc(db, 'users', uid));
    const g = userSnap.exists() ? clampInt(Number(userSnap.data().gold ?? 0), 0, 100000000) : 0;
    return { totalGold: 0, newGold: g };
  }

  let totalClaimed = 0;
  let latestGold = 0;
  for (const r of refunds) {
    const refundRef = doc(db, 'auctionRefunds', r.id);
    const userRef = doc(db, 'users', uid);
    try {
      await runTransaction(db, async (tx) => {
        const [rSnap, uSnap] = await Promise.all([tx.get(refundRef), tx.get(userRef)]);
        if (!rSnap.exists() || !uSnap.exists()) return;
        const rData = rSnap.data();
        if (rData.claimed === true || rData.recipientId !== uid) return;
        const amt = clampInt(Number(rData.amount ?? 0), 1, 100000000);
        const curGold = clampInt(Number(uSnap.data().gold ?? 0), 0, 100000000);
        const nextGold = clampInt(curGold + amt, 0, 100000000);
        tx.update(refundRef, { claimed: true, updatedAt: serverTimestamp() });
        tx.update(userRef, { gold: nextGold, updatedAt: serverTimestamp() });
        totalClaimed += amt;
        latestGold = nextGold;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `auctionRefunds/${r.id}`);
    }
  }
  return { totalGold: totalClaimed, newGold: latestGold };
}

export async function createAuctionListing(params: {
  uid: string;
  sellerName: string;
  item: ItemDefinition;
  startingBid: number;
  buyoutPrice: number | null;
  durationHours: AuctionDurationHours;
}): Promise<string> {
  const auctionId = `auc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `auctions/${auctionId}`;
  const usableClasses = CLASS_LIST.filter((c) => canClassEquip(c.id, params.item)).map((c) => c.id);
  const startingBid = clampInt(params.startingBid, 1, 100000000);
  const buyoutPrice =
    params.buyoutPrice !== null ? clampInt(params.buyoutPrice, startingBid, 100000000) : null;
  const expiresAt = Timestamp.fromMillis(Date.now() + params.durationHours * 3600 * 1000);

  try {
    await setDoc(doc(db, 'auctions', auctionId), {
      id: auctionId,
      sellerId: params.uid,
      sellerName: sanitizeUsername(params.sellerName),
      itemId: params.item.id.slice(0, 48),
      itemName: params.item.name.slice(0, 64),
      category: params.item.category,
      tier: params.item.tier,
      usableClasses: usableClasses.length > 0 ? usableClasses : ['wizard'],
      startingBid,
      currentBid: 0,
      buyoutPrice,
      highestBidderId: null,
      highestBidderName: null,
      durationHours: params.durationHours,
      status: 'active',
      sellerClaimed: false,
      bidderClaimed: false,
      createdAt: serverTimestamp(),
      expiresAt,
      updatedAt: serverTimestamp(),
    });
    return auctionId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function placeAuctionBid(params: {
  auctionId: string;
  bidderUid: string;
  bidderName: string;
  bidAmount: number;
}): Promise<{ newGold: number }> {
  const auctionRef = doc(db, 'auctions', params.auctionId);
  const bidderRef = doc(db, 'users', params.bidderUid);
  const cleanName = sanitizeUsername(params.bidderName);
  const bidAmount = clampInt(params.bidAmount, 1, 100000000);

  try {
    return await runTransaction(db, async (tx) => {
      const [aSnap, uSnap] = await Promise.all([tx.get(auctionRef), tx.get(bidderRef)]);
      if (!aSnap.exists()) throw new Error('Auction no longer exists.');
      if (!uSnap.exists()) throw new Error('Player account not found.');

      const a = aSnap.data();
      if (a.status !== 'active') throw new Error('This auction has already ended.');
      const expMs = a.expiresAt instanceof Timestamp ? a.expiresAt.toMillis() : 0;
      if (Date.now() >= expMs) throw new Error('This auction has expired.');
      if (a.sellerId === params.bidderUid) throw new Error('You cannot bid on your own auction.');
      if (a.highestBidderId === params.bidderUid) {
        throw new Error('You are already the highest bidder.');
      }

      const currentBid = Number(a.currentBid ?? 0);
      const startingBid = Number(a.startingBid ?? 1);
      const minBid = currentBid > 0 ? currentBid + 1 : startingBid;
      if (bidAmount < minBid) throw new Error(`Bid must be at least ${minBid}g.`);
      if (typeof a.buyoutPrice === 'number' && bidAmount >= a.buyoutPrice) {
        throw new Error('Use Buyout to match or exceed the buyout price.');
      }

      const curGold = clampInt(Number(uSnap.data().gold ?? 0), 0, 100000000);
      if (curGold < bidAmount) throw new Error('Not enough Gold for this bid.');

      const nextGold = curGold - bidAmount;
      tx.update(bidderRef, { gold: nextGold, updatedAt: serverTimestamp() });
      tx.update(auctionRef, {
        currentBid: bidAmount,
        highestBidderId: params.bidderUid,
        highestBidderName: cleanName,
        updatedAt: serverTimestamp(),
      });

      if (typeof a.highestBidderId === 'string' && a.highestBidderId !== params.bidderUid && currentBid > 0) {
        const refundId = `ref_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        tx.set(doc(db, 'auctionRefunds', refundId), {
          id: refundId,
          auctionId: params.auctionId,
          recipientId: a.highestBidderId,
          amount: currentBid,
          itemName: String(a.itemName ?? 'Auction Item').slice(0, 64),
          claimed: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      return { newGold: nextGold };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `auctions/${params.auctionId}`);
  }
}

export async function buyoutAuction(params: {
  auctionId: string;
  buyerUid: string;
  buyerName: string;
}): Promise<{ itemId: string; newGold: number }> {
  const auctionRef = doc(db, 'auctions', params.auctionId);
  const buyerRef = doc(db, 'users', params.buyerUid);
  const cleanName = sanitizeUsername(params.buyerName);

  try {
    return await runTransaction(db, async (tx) => {
      const [aSnap, uSnap] = await Promise.all([tx.get(auctionRef), tx.get(buyerRef)]);
      if (!aSnap.exists()) throw new Error('Auction no longer exists.');
      if (!uSnap.exists()) throw new Error('Player account not found.');

      const a = aSnap.data();
      if (a.status !== 'active') throw new Error('This auction has already ended.');
      const expMs = a.expiresAt instanceof Timestamp ? a.expiresAt.toMillis() : 0;
      if (Date.now() >= expMs) throw new Error('This auction has expired.');
      if (a.sellerId === params.buyerUid) throw new Error('You cannot buy your own auction.');
      if (typeof a.buyoutPrice !== 'number') throw new Error('This auction has no buyout price.');

      const buyoutPrice = clampInt(a.buyoutPrice, 1, 100000000);
      const currentBid = clampInt(Number(a.currentBid ?? 0), 0, 100000000);
      const alreadyHighBidder = a.highestBidderId === params.buyerUid;
      const costToPay = alreadyHighBidder ? Math.max(0, buyoutPrice - currentBid) : buyoutPrice;

      const curGold = clampInt(Number(uSnap.data().gold ?? 0), 0, 100000000);
      if (curGold < costToPay) throw new Error('Not enough Gold for instant buyout.');

      const nextGold = curGold - costToPay;
      tx.update(buyerRef, { gold: nextGold, updatedAt: serverTimestamp() });
      tx.update(auctionRef, {
        status: 'sold',
        currentBid: buyoutPrice,
        highestBidderId: params.buyerUid,
        highestBidderName: cleanName,
        bidderClaimed: true,
        updatedAt: serverTimestamp(),
      });

      if (
        typeof a.highestBidderId === 'string' &&
        a.highestBidderId !== params.buyerUid &&
        currentBid > 0
      ) {
        const refundId = `ref_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        tx.set(doc(db, 'auctionRefunds', refundId), {
          id: refundId,
          auctionId: params.auctionId,
          recipientId: a.highestBidderId,
          amount: currentBid,
          itemName: String(a.itemName ?? 'Auction Item').slice(0, 64),
          claimed: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      return { itemId: String(a.itemId), newGold: nextGold };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `auctions/${params.auctionId}`);
  }
}

export async function cancelOrReclaimAuction(
  auctionId: string,
  sellerUid: string
): Promise<{ itemId: string }> {
  const auctionRef = doc(db, 'auctions', auctionId);
  try {
    return await runTransaction(db, async (tx) => {
      const aSnap = await tx.get(auctionRef);
      if (!aSnap.exists()) throw new Error('Auction not found.');
      const a = aSnap.data();
      if (a.sellerId !== sellerUid) throw new Error('Not your auction.');
      if (a.status !== 'active') throw new Error('Auction is already closed.');
      if (a.highestBidderId !== null) throw new Error('Cannot cancel an auction that already has bids.');
      const expMs = a.expiresAt instanceof Timestamp ? a.expiresAt.toMillis() : 0;
      const nextStatus = Date.now() >= expMs ? 'expired' : 'cancelled';
      tx.update(auctionRef, {
        status: nextStatus,
        sellerClaimed: true,
        updatedAt: serverTimestamp(),
      });
      return { itemId: String(a.itemId) };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `auctions/${auctionId}`);
  }
}

export async function claimSoldAuctionGold(
  auctionId: string,
  sellerUid: string
): Promise<{ goldEarned: number; newGold: number }> {
  const auctionRef = doc(db, 'auctions', auctionId);
  const sellerRef = doc(db, 'users', sellerUid);
  try {
    return await runTransaction(db, async (tx) => {
      const [aSnap, uSnap] = await Promise.all([tx.get(auctionRef), tx.get(sellerRef)]);
      if (!aSnap.exists() || !uSnap.exists()) throw new Error('Record not found.');
      const a = aSnap.data();
      if (a.sellerId !== sellerUid || a.sellerClaimed) {
        throw new Error('Already claimed or unauthorized.');
      }
      const expMs = a.expiresAt instanceof Timestamp ? a.expiresAt.toMillis() : 0;
      const isWonExpired = a.status === 'active' && Date.now() >= expMs && a.highestBidderId !== null;
      if (a.status !== 'sold' && !isWonExpired) {
        throw new Error('Auction has not been sold yet.');
      }
      const goldEarned = clampInt(Number(a.currentBid ?? 0), 0, 100000000);
      const curGold = clampInt(Number(uSnap.data().gold ?? 0), 0, 100000000);
      const nextGold = clampInt(curGold + goldEarned, 0, 100000000);

      tx.update(auctionRef, {
        status: 'sold',
        sellerClaimed: true,
        updatedAt: serverTimestamp(),
      });
      tx.update(sellerRef, {
        gold: nextGold,
        updatedAt: serverTimestamp(),
      });
      return { goldEarned, newGold: nextGold };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `auctions/${auctionId}`);
  }
}

export async function claimWonAuctionItem(
  auctionId: string,
  winnerUid: string
): Promise<{ item: ItemDefinition }> {
  const auctionRef = doc(db, 'auctions', auctionId);
  try {
    return await runTransaction(db, async (tx) => {
      const aSnap = await tx.get(auctionRef);
      if (!aSnap.exists()) throw new Error('Auction not found.');
      const a = aSnap.data();
      if (a.highestBidderId !== winnerUid || a.bidderClaimed) {
        throw new Error('Already claimed or not the winner.');
      }
      const expMs = a.expiresAt instanceof Timestamp ? a.expiresAt.toMillis() : 0;
      if (a.status !== 'sold' && !(a.status === 'active' && Date.now() >= expMs)) {
        throw new Error('Auction has not ended yet.');
      }
      const item = getItem(String(a.itemId));
      if (!item) throw new Error('Item definition missing.');
      tx.update(auctionRef, {
        status: 'sold',
        bidderClaimed: true,
        updatedAt: serverTimestamp(),
      });
      return { item };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `auctions/${auctionId}`);
  }
}

export async function fetchUserCharacters(uid: string): Promise<SavedCharacter[]> {
  const path = `users/${uid}/characters`;
  try {
    const q = query(collection(db, 'users', uid, 'characters'), where('ownerId', '==', uid), limit(6));
    const snap = await getDocs(q);
    const list: SavedCharacter[] = [];
    for (const d of snap.docs) {
      const data = d.data();
      if (!VALID_CLASSES.includes(data.classId as ClassId)) continue;
      const createdTs = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
      const inv: (string | null)[] = new Array(8).fill(null);
      if (Array.isArray(data.inventoryIds)) {
        for (let i = 0; i < 8; i++) {
          inv[i] = typeof data.inventoryIds[i] === 'string' ? data.inventoryIds[i] : null;
        }
      }
      list.push({
        id: d.id,
        username: sanitizeUsername(typeof data.username === 'string' ? data.username : 'PixelHero'),
        classId: data.classId as ClassId,
        level: clampInt(Number(data.level ?? 1), 1, 20),
        xp: clampInt(Number(data.xp ?? 0), 0, 10000000),
        totalXp: clampInt(Number(data.totalXp ?? 0), 0, 100000000),
        fame: clampInt(Number(data.fame ?? 0), 0, 100000000),
        kills: clampInt(Number(data.kills ?? 0), 0, 10000000),
        godKills: clampInt(Number(data.godKills ?? 0), 0, 10000000),
        highestZone: VALID_ZONES.includes(data.highestZone as ZoneId)
          ? (data.highestZone as ZoneId)
          : 'TUTORIAL',
        timeAlive: clampInt(Number(data.timeAlive ?? 0), 0, 100000000),
        tutorialCleared: Boolean(data.tutorialCleared),
        baseStats: data.baseStats ?? { ...CLASSES[data.classId as ClassId].startingStats },
        equipmentIds: {
          weapon: typeof data.equipmentIds?.weapon === 'string' ? data.equipmentIds.weapon : null,
          ability: typeof data.equipmentIds?.ability === 'string' ? data.equipmentIds.ability : null,
          armor: typeof data.equipmentIds?.armor === 'string' ? data.equipmentIds.armor : null,
          neck: typeof data.equipmentIds?.neck === 'string' ? data.equipmentIds.neck : null,
          ring: typeof data.equipmentIds?.ring === 'string' ? data.equipmentIds.ring : null,
        },
        inventoryIds: inv,
        hpPotions: clampInt(Number(data.hpPotions ?? 3), 0, 6),
        mpPotions: clampInt(Number(data.mpPotions ?? 2), 0, 6),
        createdAt: createdTs,
      });
    }
    list.sort((a, b) => a.createdAt - b.createdAt);
    return list.slice(0, 6);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCloudCharacter(uid: string, char: SavedCharacter): Promise<void> {
  const payload = normalizeCharacterPayload(uid, char);
  const path = `users/${uid}/characters/${payload.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'characters', payload.id), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudCharacter(uid: string, char: SavedCharacter): Promise<void> {
  const payload = normalizeCharacterPayload(uid, char);
  const path = `users/${uid}/characters/${payload.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'characters', payload.id), {
      username: payload.username,
      level: payload.level,
      xp: payload.xp,
      totalXp: payload.totalXp,
      fame: payload.fame,
      kills: payload.kills,
      godKills: payload.godKills,
      highestZone: payload.highestZone,
      timeAlive: payload.timeAlive,
      tutorialCleared: payload.tutorialCleared,
      baseStats: payload.baseStats,
      equipmentIds: payload.equipmentIds,
      inventoryIds: payload.inventoryIds,
      hpPotions: payload.hpPotions,
      mpPotions: payload.mpPotions,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudCharacter(uid: string, characterId: string): Promise<void> {
  const cleanId = characterId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const path = `users/${uid}/characters/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'characters', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const VALID_ROOM_ZONES = new Set([
  'TUTORIAL',
  'NEXUS',
  'REALM',
  'VAULT',
  'AUCTION',
  'HOUSING',
  'BEACH',
  'LOWLANDS',
  'HIGHLANDS',
  'GODLANDS',
  'DUNGEON_COVE',
  'DUNGEON_CRYPT',
  'DUNGEON_LAIR',
  'DUNGEON_FORGE',
  'DUNGEON_SANCTUM',
]);
const ROOM_ENTRY_TTL_MS = 30000;

function normalizePlayerRole(raw: unknown, uid?: string): PlayerRole {
  if (uid === ADMIN_ACCOUNT_UID) return 'admin';
  if (raw === 'admin' || raw === 'vip' || raw === 'player') return raw;
  return 'player';
}

export function defaultRegionForZone(zone: string): string {
  switch (zone) {
    case 'TUTORIAL':
      return 'Tutorial';
    case 'NEXUS':
      return 'Nexus';
    case 'VAULT':
      return 'Vault';
    case 'AUCTION':
      return 'Auction House';
    case 'HOUSING':
      return 'Housing';
    case 'BEACH':
      return 'Beach';
    case 'LOWLANDS':
      return 'Lowlands';
    case 'HIGHLANDS':
      return 'Highlands';
    case 'GODLANDS':
      return 'Godrealm';
    case 'DUNGEON_COVE':
      return 'Pirate Cove';
    case 'DUNGEON_CRYPT':
      return 'Undead Crypt';
    case 'DUNGEON_LAIR':
      return 'Venom Lair';
    case 'DUNGEON_FORGE':
      return 'Obsidian Forge';
    case 'DUNGEON_SANCTUM':
      return 'Celestial Sanctum';
    case 'REALM':
      return 'Realm';
    default:
      return zone || 'Nexus';
  }
}

function sanitizeRoomPlayer(raw: unknown, fallbackNow: number): RoomPlayerEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const peerId = typeof r.peerId === 'string' ? r.peerId.trim().slice(0, 96) : '';
  const uid = typeof r.uid === 'string' ? r.uid.trim().slice(0, 64) : '';
  const zone = typeof r.zone === 'string' && VALID_ROOM_ZONES.has(r.zone) ? r.zone : '';
  const updatedAt = typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? Math.round(r.updatedAt) : 0;
  if (!peerId || !uid || !zone || updatedAt <= 0) return null;
  if (fallbackNow - updatedAt > ROOM_ENTRY_TTL_MS) return null;
  const rawRegion = typeof r.region === 'string' ? r.region.trim().slice(0, 48) : '';
  const tx = typeof r.tx === 'number' && Number.isFinite(r.tx) ? Math.max(0, Math.min(2000, Math.floor(r.tx))) : 0;
  const ty = typeof r.ty === 'number' && Number.isFinite(r.ty) ? Math.max(0, Math.min(2000, Math.floor(r.ty))) : 0;
  return {
    peerId,
    uid,
    username: sanitizeUsername(typeof r.username === 'string' ? r.username : 'PixelHero'),
    zone,
    region: rawRegion || defaultRegionForZone(zone),
    tx,
    ty,
    role: normalizePlayerRole(r.role, uid),
    updatedAt,
  };
}

export function sortWorldPlayers(players: RoomPlayerEntry[]): RoomPlayerEntry[] {
  const byUid = new Map<string, RoomPlayerEntry>();
  for (const p of players) {
    const existing = byUid.get(p.uid);
    if (!existing || p.updatedAt > existing.updatedAt) {
      byUid.set(p.uid, {
        ...p,
        region: p.region || defaultRegionForZone(p.zone),
        role: normalizePlayerRole(p.role, p.uid),
      });
    }
  }
  return Array.from(byUid.values()).sort((a, b) => {
    const pa = getRolePriority(a.role);
    const pb = getRolePriority(b.role);
    if (pa !== pb) return pa - pb;
    return a.username.localeCompare(b.username, undefined, { sensitivity: 'base' });
  });
}

export async function syncNexusRoomPresence(entry: RoomPlayerEntry): Promise<RoomPlayerEntry[]> {
  const ref = doc(db, 'rooms', 'nexus');
  const now = Date.now();
  const safeZone = VALID_ROOM_ZONES.has(entry.zone) ? entry.zone : 'NEXUS';
  const cleanEntry: RoomPlayerEntry = {
    peerId: entry.peerId.trim().slice(0, 96),
    uid: entry.uid.trim().slice(0, 64),
    username: sanitizeUsername(entry.username),
    zone: safeZone,
    region: (entry.region || defaultRegionForZone(safeZone)).trim().slice(0, 48) || 'Nexus',
    tx: Math.max(0, Math.min(2000, Math.floor(entry.tx || 0))),
    ty: Math.max(0, Math.min(2000, Math.floor(entry.ty || 0))),
    role: normalizePlayerRole(entry.role, entry.uid),
    updatedAt: now,
  };

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const rawPlayers = snap.exists() && Array.isArray(snap.data().players) ? snap.data().players : [];
      const activeOthers: RoomPlayerEntry[] = [];
      for (const raw of rawPlayers) {
        const parsed = sanitizeRoomPlayer(raw, now);
        if (!parsed) continue;
        if (parsed.peerId === cleanEntry.peerId) continue;
        activeOthers.push(parsed);
      }

      // Keep newest 59 peers plus current player to respect max list cap of 60
      activeOthers.sort((a, b) => b.updatedAt - a.updatedAt);
      const trimmedOthers = activeOthers.slice(0, 59);
      const nextPlayers: RoomPlayerEntry[] = [cleanEntry, ...trimmedOthers];

      if (!snap.exists()) {
        tx.set(ref, {
          players: nextPlayers,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(ref, {
          players: nextPlayers,
          updatedAt: serverTimestamp(),
        });
      }

      return trimmedOthers;
    });
  } catch (error) {
    console.warn('Nexus room sync skipped:', error);
    return [];
  }
}

export async function fetchWorldOnlinePlayers(): Promise<RoomPlayerEntry[]> {
  const ref = doc(db, 'rooms', 'nexus');
  const now = Date.now();
  try {
    const snap = await getDoc(ref);
    if (!snap.exists() || !Array.isArray(snap.data().players)) return [];
    const parsed: RoomPlayerEntry[] = [];
    for (const raw of snap.data().players) {
      const p = sanitizeRoomPlayer(raw, now);
      if (p) parsed.push(p);
    }
    return sortWorldPlayers(parsed);
  } catch {
    return [];
  }
}

export function subscribeWorldOnlinePlayers(
  onUpdate: (players: RoomPlayerEntry[]) => void
): Unsubscribe {
  const ref = doc(db, 'rooms', 'nexus');
  return onSnapshot(
    ref,
    (snap) => {
      const now = Date.now();
      if (!snap.exists() || !Array.isArray(snap.data().players)) {
        onUpdate([]);
        return;
      }
      const parsed: RoomPlayerEntry[] = [];
      for (const raw of snap.data().players) {
        const p = sanitizeRoomPlayer(raw, now);
        if (p) parsed.push(p);
      }
      onUpdate(sortWorldPlayers(parsed));
    },
    (err) => {
      console.warn('World online roster listener error:', err);
    }
  );
}

export async function removeNexusRoomPresence(uid: string, peerId: string | null): Promise<void> {
  if (!uid) return;
  const ref = doc(db, 'rooms', 'nexus');
  const now = Date.now();
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const rawPlayers = Array.isArray(snap.data().players) ? snap.data().players : [];
      const nextPlayers: RoomPlayerEntry[] = [];
      for (const raw of rawPlayers) {
        const parsed = sanitizeRoomPlayer(raw, now);
        if (!parsed) continue;
        if (peerId ? parsed.peerId === peerId : parsed.uid === uid) continue;
        nextPlayers.push(parsed);
      }
      tx.update(ref, {
        players: nextPlayers.slice(0, 60),
        updatedAt: serverTimestamp(),
      });
    });
  } catch {
    // Best-effort cleanup on leave/signout
  }
}

function makeRevTimeId(prefix: string): string {
  const rev = String(Math.max(0, 9999999999999 - Date.now())).padStart(13, '0');
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${rev}_${rand}`;
}

function makeFriendPairId(uidA: string, uidB: string): string {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

export async function registerPlayerDirectory(user: User, displayUsername?: string): Promise<void> {
  const rawName = (displayUsername || formatAccountLabel(user)).trim();
  const cleanName = sanitizeUsername(rawName);
  const key = cleanName.toLowerCase();
  if (!/^[a-z0-9_-]{3,16}$/.test(key)) return;
  const role: PlayerRole = getUserRole(user);
  const ref = doc(db, 'playerDirectory', key);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        username: cleanName,
        usernameLower: key,
        role,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.data().uid === user.uid) {
      await updateDoc(ref, {
        username: cleanName,
        role,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Directory registration skipped:', err);
  }
}

export async function lookupPlayerByName(
  rawName: string,
  onlinePlayersFallback: RoomPlayerEntry[] = []
): Promise<{ uid: string; username: string; role: PlayerRole } | null> {
  const clean = rawName.trim();
  if (!clean) return null;
  const key = clean.toLowerCase();

  // Check active online world list first for instant hit & live name
  const onlineMatch = onlinePlayersFallback.find((p) => p.username.toLowerCase() === key);
  if (onlineMatch) {
    return {
      uid: onlineMatch.uid,
      username: onlineMatch.username,
      role: normalizePlayerRole(onlineMatch.role, onlineMatch.uid),
    };
  }

  if (!/^[a-z0-9_-]{3,16}$/.test(key)) return null;
  try {
    const snap = await getDoc(doc(db, 'playerDirectory', key));
    if (!snap.exists()) return null;
    const d = snap.data();
    const uid = typeof d.uid === 'string' ? d.uid : '';
    if (!uid) return null;
    return {
      uid,
      username: sanitizeUsername(typeof d.username === 'string' ? d.username : clean),
      role: normalizePlayerRole(d.role, uid),
    };
  } catch {
    return null;
  }
}

export function subscribeFriends(
  uid: string,
  onUpdate: (friends: FriendEntry[]) => void
): Unsubscribe {
  const q = query(collection(db, 'users', uid, 'friends'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list: FriendEntry[] = snap.docs.map((d) => {
        const data = d.data();
        const targetUid = String(data.uid ?? d.id);
        return {
          uid: targetUid,
          username: sanitizeUsername(typeof data.username === 'string' ? data.username : 'Player'),
          role: normalizePlayerRole(data.role, targetUid),
          addedAtMs: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now(),
        };
      });
      list.sort((a, b) => a.username.localeCompare(b.username, undefined, { sensitivity: 'base' }));
      onUpdate(list);
    },
    (err) => {
      console.warn('Friends listener error:', err);
    }
  );
}

export function subscribeBlocked(
  uid: string,
  onUpdate: (blocked: BlockedPlayerEntry[]) => void
): Unsubscribe {
  const q = query(collection(db, 'users', uid, 'blocked'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list: BlockedPlayerEntry[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid ?? d.id),
          username: sanitizeUsername(typeof data.username === 'string' ? data.username : 'Player'),
          blockedAtMs: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now(),
        };
      });
      list.sort((a, b) => b.blockedAtMs - a.blockedAtMs);
      onUpdate(list);
    },
    (err) => {
      console.warn('Blocked listener error:', err);
    }
  );
}

export async function getSocialSettings(uid: string): Promise<SocialSettings> {
  try {
    const snap = await getDoc(doc(db, 'socialSettings', uid));
    if (!snap.exists()) {
      return { uid, allowTrades: true, allowWhispers: true };
    }
    const d = snap.data();
    return {
      uid,
      allowTrades: d.allowTrades !== false,
      allowWhispers: d.allowWhispers !== false,
    };
  } catch {
    return { uid, allowTrades: true, allowWhispers: true };
  }
}

export async function saveSocialSettings(
  uid: string,
  settings: { allowTrades: boolean; allowWhispers: boolean }
): Promise<void> {
  const ref = doc(db, 'socialSettings', uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        allowTrades: settings.allowTrades,
        allowWhispers: settings.allowWhispers,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        allowTrades: settings.allowTrades,
        allowWhispers: settings.allowWhispers,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `socialSettings/${uid}`);
  }
}

export function subscribeMySocialSettings(
  uid: string,
  onUpdate: (settings: SocialSettings) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'socialSettings', uid),
    (snap) => {
      if (!snap.exists()) {
        onUpdate({ uid, allowTrades: true, allowWhispers: true });
        return;
      }
      const d = snap.data();
      onUpdate({
        uid,
        allowTrades: d.allowTrades !== false,
        allowWhispers: d.allowWhispers !== false,
      });
    },
    (err) => {
      console.warn('Social settings listener error:', err);
    }
  );
}

export function subscribeIncomingFriendRequests(
  uid: string,
  onUpdate: (requests: FriendRequest[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'friendRequests'),
    where('participants', 'array-contains', uid),
    limit(30)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: FriendRequest[] = snap.docs
        .map((d) => {
          const data = d.data();
          const fromUid = String(data.fromUid ?? '');
          const toUid = String(data.toUid ?? '');
          const status =
            data.status === 'accepted' || data.status === 'declined' ? data.status : 'pending';
          return {
            id: d.id,
            participants: Array.isArray(data.participants)
              ? data.participants.filter((u): u is string => typeof u === 'string')
              : [fromUid, toUid],
            fromUid,
            fromUsername: sanitizeUsername(
              typeof data.fromUsername === 'string' ? data.fromUsername : 'Player'
            ),
            fromRole: normalizePlayerRole(data.fromRole, fromUid),
            toUid,
            toUsername: sanitizeUsername(
              typeof data.toUsername === 'string' ? data.toUsername : 'Player'
            ),
            toRole: normalizePlayerRole(data.toRole, toUid),
            status,
            createdAtMs:
              data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now(),
          } satisfies FriendRequest;
        })
        .filter((r) => r.toUid === uid && r.status === 'pending');
      list.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(list);
    },
    (err) => {
      console.warn('Friend request listener error:', err);
    }
  );
}

export async function sendFriendRequest(params: {
  fromUid: string;
  fromUsername: string;
  fromRole: PlayerRole;
  targetName: string;
  myFriends?: FriendEntry[];
  onlinePlayersFallback?: RoomPlayerEntry[];
}): Promise<{ outcome: 'sent' | 'accepted'; username: string }> {
  const resolved = await lookupPlayerByName(params.targetName, params.onlinePlayersFallback ?? []);
  if (!resolved) {
    throw new Error(
      `Player "${params.targetName.trim()}" was not found. Make sure they have signed in at least once.`
    );
  }
  if (resolved.uid === params.fromUid) {
    throw new Error('You cannot add yourself as a friend.');
  }
  if (params.myFriends?.some((f) => f.uid === resolved.uid)) {
    throw new Error(`${resolved.username} is already your friend.`);
  }

  const blockedRef = doc(db, 'users', params.fromUid, 'blocked', resolved.uid);
  await deleteDoc(blockedRef).catch(() => {});

  const reqId = makeFriendPairId(params.fromUid, resolved.uid);
  const reqRef = doc(db, 'friendRequests', reqId);
  const myFriendRef = doc(db, 'users', params.fromUid, 'friends', resolved.uid);
  const theirFriendRef = doc(db, 'users', resolved.uid, 'friends', params.fromUid);

  const outcome = await runTransaction(db, async (tx) => {
    const reqSnap = await tx.get(reqRef);

    const existing = reqSnap.exists() ? (reqSnap.data() as Record<string, unknown>) : null;
    if (existing && existing.status === 'pending') {
      if (existing.fromUid === params.fromUid) {
        throw new Error(`Friend request already sent to ${resolved.username}.`);
      }
      // They already sent us a pending friend request — auto-accept mutually
      const myFriendSnap = await tx.get(myFriendRef);
      const theirFriendSnap = await tx.get(theirFriendRef);
      tx.update(reqRef, {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
      if (myFriendSnap.exists()) {
        tx.update(myFriendRef, {
          username: resolved.username,
          role: resolved.role,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(myFriendRef, {
          uid: resolved.uid,
          username: resolved.username,
          role: resolved.role,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (theirFriendSnap.exists()) {
        tx.update(theirFriendRef, {
          username: sanitizeUsername(params.fromUsername),
          role: normalizePlayerRole(params.fromRole, params.fromUid),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(theirFriendRef, {
          uid: params.fromUid,
          username: sanitizeUsername(params.fromUsername),
          role: normalizePlayerRole(params.fromRole, params.fromUid),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return 'accepted' as const;
    }

    const payload = {
      id: reqId,
      participants:
        params.fromUid < resolved.uid
          ? [params.fromUid, resolved.uid]
          : [resolved.uid, params.fromUid],
      fromUid: params.fromUid,
      fromUsername: sanitizeUsername(params.fromUsername),
      fromRole: normalizePlayerRole(params.fromRole, params.fromUid),
      toUid: resolved.uid,
      toUsername: resolved.username,
      toRole: resolved.role,
      status: 'pending',
      updatedAt: serverTimestamp(),
    };

    if (reqSnap.exists()) {
      tx.update(reqRef, {
        fromUid: payload.fromUid,
        fromUsername: payload.fromUsername,
        fromRole: payload.fromRole,
        toUid: payload.toUid,
        toUsername: payload.toUsername,
        toRole: payload.toRole,
        status: payload.status,
        updatedAt: payload.updatedAt,
      });
    } else {
      tx.set(reqRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return 'sent' as const;
  });

  return { outcome, username: resolved.username };
}

export async function respondToFriendRequest(params: {
  request: FriendRequest;
  myUid: string;
  myUsername: string;
  myRole: PlayerRole;
  accept: boolean;
}): Promise<void> {
  const reqRef = doc(db, 'friendRequests', params.request.id);
  if (!params.accept) {
    await updateDoc(reqRef, {
      status: 'declined',
      updatedAt: serverTimestamp(),
    });
    return;
  }

  const myFriendRef = doc(db, 'users', params.myUid, 'friends', params.request.fromUid);
  const theirFriendRef = doc(db, 'users', params.request.fromUid, 'friends', params.myUid);

  await runTransaction(db, async (tx) => {
    const reqSnap = await tx.get(reqRef);
    if (!reqSnap.exists()) throw new Error('Friend request no longer exists.');
    const myFriendSnap = await tx.get(myFriendRef);
    const theirFriendSnap = await tx.get(theirFriendRef);

    tx.update(reqRef, {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });

    if (myFriendSnap.exists()) {
      tx.update(myFriendRef, {
        username: params.request.fromUsername,
        role: params.request.fromRole,
        updatedAt: serverTimestamp(),
      });
    } else {
      tx.set(myFriendRef, {
        uid: params.request.fromUid,
        username: params.request.fromUsername,
        role: params.request.fromRole,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const cleanMe = sanitizeUsername(params.myUsername);
    const cleanMyRole = normalizePlayerRole(params.myRole, params.myUid);
    if (theirFriendSnap.exists()) {
      tx.update(theirFriendRef, {
        username: cleanMe,
        role: cleanMyRole,
        updatedAt: serverTimestamp(),
      });
    } else {
      tx.set(theirFriendRef, {
        uid: params.myUid,
        username: cleanMe,
        role: cleanMyRole,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  });
}

export async function removeFriend(myUid: string, targetUid: string): Promise<void> {
  const path = `users/${myUid}/friends/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'users', myUid, 'friends', targetUid));
    await deleteDoc(doc(db, 'users', targetUid, 'friends', myUid)).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function blockPlayer(
  myUid: string,
  target: string | { uid: string; username: string; role?: PlayerRole },
  onlinePlayersFallback: RoomPlayerEntry[] = []
): Promise<BlockedPlayerEntry> {
  const resolved =
    typeof target === 'string'
      ? await lookupPlayerByName(target, onlinePlayersFallback)
      : {
          uid: target.uid,
          username: sanitizeUsername(target.username),
          role: normalizePlayerRole(target.role, target.uid),
        };

  if (!resolved) {
    throw new Error(`Player "${typeof target === 'string' ? target.trim() : ''}" was not found.`);
  }
  if (resolved.uid === myUid) {
    throw new Error('You cannot block yourself.');
  }

  const blockedRef = doc(db, 'users', myUid, 'blocked', resolved.uid);
  const friendRef = doc(db, 'users', myUid, 'friends', resolved.uid);
  const theirFriendRef = doc(db, 'users', resolved.uid, 'friends', myUid);
  try {
    await deleteDoc(friendRef).catch(() => {});
    await deleteDoc(theirFriendRef).catch(() => {});
    const existing = await getDoc(blockedRef);
    if (existing.exists()) {
      await updateDoc(blockedRef, {
        username: resolved.username,
        role: resolved.role,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(blockedRef, {
        uid: resolved.uid,
        username: resolved.username,
        role: resolved.role,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      uid: resolved.uid,
      username: resolved.username,
      blockedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${myUid}/blocked/${resolved.uid}`);
  }
}

export async function unblockPlayer(myUid: string, targetUid: string): Promise<void> {
  const path = `users/${myUid}/blocked/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'users', myUid, 'blocked', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function mapGroupDoc(id: string, data: Record<string, unknown>): PlayerGroup {
  const type: GroupType = data.type === 'raid' ? 'raid' : 'party';
  const rawMembers = Array.isArray(data.members) ? data.members : [];
  const members: GroupMember[] = rawMembers
    .map((m) => {
      if (!m || typeof m !== 'object') return null;
      const rec = m as Record<string, unknown>;
      const uid = typeof rec.uid === 'string' ? rec.uid : '';
      if (!uid) return null;
      const clsRaw = typeof rec.classId === 'string' ? rec.classId : 'wizard';
      const classId: ClassId = VALID_CLASSES.includes(clsRaw as ClassId) ? (clsRaw as ClassId) : 'wizard';
      return {
        uid,
        username: sanitizeUsername(typeof rec.username === 'string' ? rec.username : 'Player'),
        role: normalizePlayerRole(rec.role, uid),
        classId,
      };
    })
    .filter((m): m is GroupMember => m !== null);

  const memberUids = Array.isArray(data.memberUids)
    ? data.memberUids.filter((u): u is string => typeof u === 'string')
    : members.map((m) => m.uid);

  return {
    id,
    type,
    leaderUid: String(data.leaderUid ?? ''),
    leaderName: sanitizeUsername(typeof data.leaderName === 'string' ? data.leaderName : 'Leader'),
    memberUids,
    members,
    createdAtMs: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now(),
  };
}

export function subscribeMyGroups(
  uid: string,
  onUpdate: (groups: PlayerGroup[]) => void
): Unsubscribe {
  const q = query(collection(db, 'groups'), where('memberUids', 'array-contains', uid), limit(4));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapGroupDoc(d.id, d.data() as Record<string, unknown>));
      list.sort((a, b) => a.createdAtMs - b.createdAtMs);
      onUpdate(list);
    },
    (err) => {
      console.warn('Groups listener error:', err);
    }
  );
}

export function subscribeMyInvites(
  uid: string,
  onUpdate: (invites: GroupInvite[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'groupInvites'),
    where('toUid', '==', uid),
    where('status', '==', 'pending'),
    limit(10)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: GroupInvite[] = snap.docs.map((d) => {
        const data = d.data();
        const fromUid = String(data.fromUid ?? '');
        return {
          id: d.id,
          groupId: String(data.groupId ?? ''),
          groupType: data.groupType === 'raid' ? 'raid' : 'party',
          fromUid,
          fromUsername: sanitizeUsername(typeof data.fromUsername === 'string' ? data.fromUsername : 'Player'),
          fromRole: normalizePlayerRole(data.fromRole, fromUid),
          toUid: String(data.toUid ?? ''),
          toUsername: sanitizeUsername(typeof data.toUsername === 'string' ? data.toUsername : 'Player'),
          status:
            data.status === 'accepted' || data.status === 'declined' ? data.status : 'pending',
          createdAtMs: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now(),
        };
      });
      list.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(list);
    },
    (err) => {
      console.warn('Invites listener error:', err);
    }
  );
}

export async function createOrGetGroupForInvite(params: {
  leaderUid: string;
  leaderUsername: string;
  leaderRole: PlayerRole;
  leaderClassId: ClassId;
  groupType: GroupType;
  existingGroup: PlayerGroup | null;
}): Promise<PlayerGroup> {
  if (params.existingGroup) {
    return params.existingGroup;
  }
  const groupId = `grp_${params.groupType}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const leaderMember: GroupMember = {
    uid: params.leaderUid,
    username: sanitizeUsername(params.leaderUsername),
    role: normalizePlayerRole(params.leaderRole, params.leaderUid),
    classId: VALID_CLASSES.includes(params.leaderClassId) ? params.leaderClassId : 'wizard',
  };
  await setDoc(doc(db, 'groups', groupId), {
    id: groupId,
    type: params.groupType,
    leaderUid: params.leaderUid,
    leaderName: leaderMember.username,
    memberUids: [params.leaderUid],
    members: [leaderMember],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return {
    id: groupId,
    type: params.groupType,
    leaderUid: params.leaderUid,
    leaderName: leaderMember.username,
    memberUids: [params.leaderUid],
    members: [leaderMember],
    createdAtMs: Date.now(),
  };
}

export async function sendGroupInvite(params: {
  fromUid: string;
  fromUsername: string;
  fromRole: PlayerRole;
  fromClassId: ClassId;
  target: string | { uid: string; username: string };
  groupType: GroupType;
  existingGroup: PlayerGroup | null;
  currentGroups?: PlayerGroup[];
  onlinePlayersFallback?: RoomPlayerEntry[];
}): Promise<void> {
  const oppositeGroup = (params.currentGroups ?? []).find((g) => g.type !== params.groupType);
  if (oppositeGroup) {
    throw new Error(
      `Leave your current ${oppositeGroup.type === 'raid' ? 'Raid' : 'Party'} before creating a ${
        params.groupType === 'raid' ? 'Raid' : 'Party'
      }.`
    );
  }

  const resolved =
    typeof params.target === 'string'
      ? await lookupPlayerByName(params.target, params.onlinePlayersFallback ?? [])
      : { uid: params.target.uid, username: sanitizeUsername(params.target.username) };

  if (!resolved) {
    throw new Error(`Player "${typeof params.target === 'string' ? params.target.trim() : ''}" not found.`);
  }
  if (resolved.uid === params.fromUid) {
    throw new Error('You cannot invite yourself.');
  }
  if (params.existingGroup?.memberUids.includes(resolved.uid)) {
    throw new Error(`${resolved.username} is already in your ${params.groupType}.`);
  }

  const maxSize = params.groupType === 'party' ? 6 : 25;
  if (params.existingGroup && params.existingGroup.memberUids.length >= maxSize) {
    throw new Error(`Your ${params.groupType} is full (${maxSize} max).`);
  }

  const group = await createOrGetGroupForInvite({
    leaderUid: params.fromUid,
    leaderUsername: params.fromUsername,
    leaderRole: params.fromRole,
    leaderClassId: params.fromClassId,
    groupType: params.groupType,
    existingGroup: params.existingGroup,
  });

  const inviteId = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await setDoc(doc(db, 'groupInvites', inviteId), {
    id: inviteId,
    groupId: group.id,
    groupType: params.groupType,
    fromUid: params.fromUid,
    fromUsername: sanitizeUsername(params.fromUsername),
    fromRole: normalizePlayerRole(params.fromRole, params.fromUid),
    toUid: resolved.uid,
    toUsername: sanitizeUsername(resolved.username),
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function respondToGroupInvite(params: {
  invite: GroupInvite;
  myUid: string;
  myUsername: string;
  myRole: PlayerRole;
  myClassId: ClassId;
  accept: boolean;
  currentSameTypeGroup?: PlayerGroup | null;
  currentGroups?: PlayerGroup[];
}): Promise<void> {
  const inviteRef = doc(db, 'groupInvites', params.invite.id);
  if (!params.accept) {
    await updateDoc(inviteRef, {
      status: 'declined',
      updatedAt: serverTimestamp(),
    });
    return;
  }

  // Enforce single group membership: leave any existing Party or Raid before joining the new one
  const toLeave = params.currentGroups?.length
    ? params.currentGroups
    : params.currentSameTypeGroup
    ? [params.currentSameTypeGroup]
    : [];
  for (const grp of toLeave) {
    if (grp.id !== params.invite.groupId) {
      await leaveOrDisbandGroup(grp, params.myUid).catch(() => {});
    }
  }

  const groupRef = doc(db, 'groups', params.invite.groupId);
  await runTransaction(db, async (tx) => {
    const gSnap = await tx.get(groupRef);
    if (!gSnap.exists()) {
      throw new Error('That group no longer exists.');
    }
    const g = mapGroupDoc(gSnap.id, gSnap.data() as Record<string, unknown>);
    const maxSize = g.type === 'party' ? 6 : 25;
    if (g.memberUids.length >= maxSize && !g.memberUids.includes(params.myUid)) {
      throw new Error(`That ${g.type} is already full.`);
    }
    if (!g.memberUids.includes(params.myUid)) {
      const nextMember: GroupMember = {
        uid: params.myUid,
        username: sanitizeUsername(params.myUsername),
        role: normalizePlayerRole(params.myRole, params.myUid),
        classId: VALID_CLASSES.includes(params.myClassId) ? params.myClassId : 'wizard',
      };
      tx.update(groupRef, {
        memberUids: [...g.memberUids, params.myUid],
        members: [...g.members, nextMember],
        updatedAt: serverTimestamp(),
      });
    }
    tx.update(inviteRef, {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
  });
}

export async function leaveOrDisbandGroup(group: PlayerGroup, myUid: string): Promise<void> {
  const ref = doc(db, 'groups', group.id);
  if (group.leaderUid === myUid) {
    if (group.members.length <= 1) {
      await deleteDoc(ref);
      return;
    }
    const nextMembers = group.members.filter((m) => m.uid !== myUid);
    const nextLeader = nextMembers[0];
    await updateDoc(ref, {
      leaderUid: nextLeader.uid,
      leaderName: nextLeader.username,
      memberUids: nextMembers.map((m) => m.uid),
      members: nextMembers,
      updatedAt: serverTimestamp(),
    });
    return;
  }

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const g = mapGroupDoc(snap.id, snap.data() as Record<string, unknown>);
    const nextMembers = g.members.filter((m) => m.uid !== myUid);
    if (nextMembers.length === 0) {
      tx.delete(ref);
    } else {
      tx.update(ref, {
        memberUids: nextMembers.map((m) => m.uid),
        members: nextMembers,
        updatedAt: serverTimestamp(),
      });
    }
  });
}

export async function kickGroupMember(
  groupId: string,
  leaderUid: string,
  targetUid: string
): Promise<void> {
  if (leaderUid === targetUid) return;
  const ref = doc(db, 'groups', groupId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const g = mapGroupDoc(snap.id, snap.data() as Record<string, unknown>);
    if (g.leaderUid !== leaderUid) throw new Error('Only the leader can kick members.');
    const nextMembers = g.members.filter((m) => m.uid !== targetUid);
    tx.update(ref, {
      memberUids: nextMembers.map((m) => m.uid),
      members: nextMembers,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function syncMemberClassInGroup(
  group: PlayerGroup,
  uid: string,
  username: string,
  role: PlayerRole,
  classId: ClassId
): Promise<void> {
  const cleanName = sanitizeUsername(username);
  const current = group.members.find((m) => m.uid === uid);
  if (!current) return;
  if (current.classId === classId && current.username === cleanName && current.role === role) return;
  if (group.leaderUid !== uid) return;

  const nextMembers = group.members.map((m) =>
    m.uid === uid ? { ...m, username: cleanName, role, classId } : m
  );
  try {
    await updateDoc(doc(db, 'groups', group.id), {
      leaderName: cleanName,
      members: nextMembers,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-critical cosmetic sync
  }
}

export function subscribeGlobalChat(
  onUpdate: (messages: ChatMessageEntry[]) => void,
  minCreatedAtMs = 0
): Unsubscribe {
  const q = query(collection(db, 'chatMessages'), where('roomKey', '==', 'global'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const list: ChatMessageEntry[] = [];
      for (const d of snap.docs) {
        const data = d.data();
        const tsMs = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : null;
        if (tsMs !== null && tsMs < minCreatedAtMs) continue;
        const senderUid = String(data.senderUid ?? '');
        const ch: ChatChannel =
          data.channel === 'trade'
            ? 'trade'
            : data.channel === 'announcement'
            ? 'announcement'
            : 'world';
        list.push({
          id: d.id,
          channel: ch,
          senderUid,
          senderName: sanitizeUsername(typeof data.senderName === 'string' ? data.senderName : 'Player'),
          senderRole: normalizePlayerRole(data.senderRole, senderUid),
          text: String(data.text ?? '').slice(0, 240),
          createdAtMs: tsMs ?? Date.now(),
        });
      }
      list.reverse(); // reverse descending-ID query back to chronological ascending order
      onUpdate(list);
    },
    (err) => {
      console.warn('Global chat listener error:', err);
    }
  );
}

export function subscribeGroupChat(
  groupId: string,
  channel: 'party' | 'raid',
  onUpdate: (messages: ChatMessageEntry[]) => void,
  minCreatedAtMs = 0
): Unsubscribe {
  const q = query(collection(db, 'groups', groupId, 'messages'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const list: ChatMessageEntry[] = [];
      for (const d of snap.docs) {
        const data = d.data();
        const tsMs = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : null;
        if (tsMs !== null && tsMs < minCreatedAtMs) continue;
        const senderUid = String(data.senderUid ?? '');
        list.push({
          id: d.id,
          channel,
          senderUid,
          senderName: sanitizeUsername(typeof data.senderName === 'string' ? data.senderName : 'Player'),
          senderRole: normalizePlayerRole(data.senderRole, senderUid),
          text: String(data.text ?? '').slice(0, 240),
          createdAtMs: tsMs ?? Date.now(),
        });
      }
      list.reverse();
      onUpdate(list);
    },
    (err) => {
      console.warn('Group chat listener error:', err);
    }
  );
}

export async function sendChatMessage(params: {
  channel: 'world' | 'trade' | 'party' | 'raid' | 'announcement';
  groupId?: string | null;
  senderUid: string;
  senderName: string;
  senderRole: PlayerRole;
  text: string;
}): Promise<void> {
  const cleanText = params.text.trim().slice(0, 240);
  if (!cleanText) return;
  const msgId = makeRevTimeId('m');
  const senderName = sanitizeUsername(params.senderName);
  const senderRole = normalizePlayerRole(params.senderRole, params.senderUid);

  if (params.channel === 'party' || params.channel === 'raid') {
    if (!params.groupId) throw new Error(`Join a ${params.channel} first.`);
    await setDoc(doc(db, 'groups', params.groupId, 'messages', msgId), {
      id: msgId,
      channel: params.channel,
      roomKey: params.groupId,
      senderUid: params.senderUid,
      senderName,
      senderRole,
      text: cleanText,
      createdAt: serverTimestamp(),
    });
    return;
  }

  await setDoc(doc(db, 'chatMessages', msgId), {
    id: msgId,
    channel: params.channel,
    roomKey: 'global',
    senderUid: params.senderUid,
    senderName,
    senderRole,
    text: cleanText,
    createdAt: serverTimestamp(),
  });
}

export function subscribeWhispers(
  myUid: string,
  onUpdate: (whispers: WhisperEntry[]) => void,
  minCreatedAtMs = 0
): Unsubscribe {
  const q = query(
    collection(db, 'whispers'),
    where('participants', 'array-contains', myUid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: WhisperEntry[] = [];
      for (const d of snap.docs) {
        const data = d.data();
        const tsMs = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : null;
        if (tsMs !== null && tsMs < minCreatedAtMs) continue;
        const fromUid = String(data.fromUid ?? '');
        list.push({
          id: d.id,
          participants: Array.isArray(data.participants)
            ? data.participants.filter((u): u is string => typeof u === 'string')
            : [],
          fromUid,
          fromUsername: sanitizeUsername(typeof data.fromUsername === 'string' ? data.fromUsername : 'Player'),
          fromRole: normalizePlayerRole(data.fromRole, fromUid),
          toUid: String(data.toUid ?? ''),
          toUsername: sanitizeUsername(typeof data.toUsername === 'string' ? data.toUsername : 'Player'),
          text: String(data.text ?? '').slice(0, 240),
          createdAtMs: tsMs ?? Date.now(),
        });
      }
      list.reverse();
      onUpdate(list);
    },
    (err) => {
      console.warn('Whisper listener error:', err);
    }
  );
}

export async function sendWhisperMessage(params: {
  fromUid: string;
  fromUsername: string;
  fromRole: PlayerRole;
  toUid: string;
  toUsername: string;
  text: string;
}): Promise<void> {
  const cleanText = params.text.trim().slice(0, 240);
  if (!cleanText) return;
  if (params.fromUid === params.toUid) {
    throw new Error('You cannot whisper yourself.');
  }
  const targetSettings = await getSocialSettings(params.toUid);
  if (!targetSettings.allowWhispers) {
    throw new Error(`${sanitizeUsername(params.toUsername)} has whispers turned off.`);
  }
  const whisperId = makeRevTimeId('w');
  await setDoc(doc(db, 'whispers', whisperId), {
    id: whisperId,
    participants: [params.fromUid, params.toUid],
    fromUid: params.fromUid,
    fromUsername: sanitizeUsername(params.fromUsername),
    fromRole: normalizePlayerRole(params.fromRole, params.fromUid),
    toUid: params.toUid,
    toUsername: sanitizeUsername(params.toUsername),
    text: cleanText,
    createdAt: serverTimestamp(),
  });
}

function mapTradeDoc(id: string, data: Record<string, unknown>): TradeSession {
  const fromUid = String(data.fromUid ?? '');
  const toUid = String(data.toUid ?? '');
  const rawStatus = String(data.status ?? 'pending');
  const status: TradeStatus =
    rawStatus === 'active' ||
    rawStatus === 'completed' ||
    rawStatus === 'cancelled' ||
    rawStatus === 'declined'
      ? rawStatus
      : 'pending';

  const cleanSlots = (raw: unknown): number[] =>
    Array.isArray(raw)
      ? raw
          .filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 7)
          .slice(0, 8)
      : [];

  const cleanIds = (raw: unknown): string[] =>
    Array.isArray(raw)
      ? raw.filter((s): s is string => typeof s === 'string' && s.length > 0 && s.length <= 48).slice(0, 8)
      : [];

  return {
    id,
    participantUids: Array.isArray(data.participantUids)
      ? data.participantUids.filter((u): u is string => typeof u === 'string')
      : [fromUid, toUid],
    fromUid,
    fromUsername: sanitizeUsername(typeof data.fromUsername === 'string' ? data.fromUsername : 'Player'),
    fromRole: normalizePlayerRole(data.fromRole, fromUid),
    toUid,
    toUsername: sanitizeUsername(typeof data.toUsername === 'string' ? data.toUsername : 'Player'),
    toRole: normalizePlayerRole(data.toRole, toUid),
    status,
    fromOfferSlots: cleanSlots(data.fromOfferSlots),
    fromOfferItemIds: cleanIds(data.fromOfferItemIds),
    fromOfferGold: clampInt(Number(data.fromOfferGold ?? 0), 0, 100000000),
    toOfferSlots: cleanSlots(data.toOfferSlots),
    toOfferItemIds: cleanIds(data.toOfferItemIds),
    toOfferGold: clampInt(Number(data.toOfferGold ?? 0), 0, 100000000),
    fromAccepted: data.fromAccepted === true,
    toAccepted: data.toAccepted === true,
    fromApplied: data.fromApplied === true,
    toApplied: data.toApplied === true,
    createdAtMs: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now(),
    updatedAtMs: data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : Date.now(),
  };
}

export function subscribeMyTrades(
  myUid: string,
  onUpdate: (trades: TradeSession[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'trades'),
    where('participantUids', 'array-contains', myUid),
    limit(15)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapTradeDoc(d.id, d.data() as Record<string, unknown>));
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onUpdate(list);
    },
    (err) => {
      console.warn('Trade listener error:', err);
    }
  );
}

export async function createTradeRequest(params: {
  fromUid: string;
  fromUsername: string;
  fromRole: PlayerRole;
  toUid: string;
  toUsername: string;
  toRole: PlayerRole;
}): Promise<TradeSession> {
  if (params.fromUid === params.toUid) {
    throw new Error('You cannot trade with yourself.');
  }
  const targetSettings = await getSocialSettings(params.toUid);
  if (!targetSettings.allowTrades) {
    throw new Error(`${sanitizeUsername(params.toUsername)} has trades turned off.`);
  }
  const tradeId = `tr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const payload = {
    id: tradeId,
    participantUids: [params.fromUid, params.toUid],
    fromUid: params.fromUid,
    fromUsername: sanitizeUsername(params.fromUsername),
    fromRole: normalizePlayerRole(params.fromRole, params.fromUid),
    toUid: params.toUid,
    toUsername: sanitizeUsername(params.toUsername),
    toRole: normalizePlayerRole(params.toRole, params.toUid),
    status: 'pending' as TradeStatus,
    fromOfferSlots: [] as number[],
    fromOfferItemIds: [] as string[],
    fromOfferGold: 0,
    toOfferSlots: [] as number[],
    toOfferItemIds: [] as string[],
    toOfferGold: 0,
    fromAccepted: false,
    toAccepted: false,
    fromApplied: false,
    toApplied: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'trades', tradeId), payload);
  return {
    ...payload,
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
  };
}

export async function respondToTradeRequest(tradeId: string, accept: boolean): Promise<void> {
  await updateDoc(doc(db, 'trades', tradeId), {
    status: accept ? 'active' : 'declined',
    updatedAt: serverTimestamp(),
  });
}

export async function cancelTradeSession(tradeId: string): Promise<void> {
  await updateDoc(doc(db, 'trades', tradeId), {
    status: 'cancelled',
    updatedAt: serverTimestamp(),
  });
}

export async function updateTradeOffer(params: {
  tradeId: string;
  side: 'from' | 'to';
  offerSlots: number[];
  offerItemIds: string[];
  offerGold?: number;
}): Promise<void> {
  const ref = doc(db, 'trades', params.tradeId);
  const safeGold = clampInt(Number(params.offerGold ?? 0), 0, 100000000);
  if (params.side === 'from') {
    await updateDoc(ref, {
      fromOfferSlots: params.offerSlots.slice(0, 8),
      fromOfferItemIds: params.offerItemIds.slice(0, 8),
      fromOfferGold: safeGold,
      fromAccepted: false,
      toAccepted: false,
      updatedAt: serverTimestamp(),
    });
  } else {
    await updateDoc(ref, {
      toOfferSlots: params.offerSlots.slice(0, 8),
      toOfferItemIds: params.offerItemIds.slice(0, 8),
      toOfferGold: safeGold,
      fromAccepted: false,
      toAccepted: false,
      updatedAt: serverTimestamp(),
    });
  }
}

export async function setTradeAccepted(params: {
  tradeId: string;
  side: 'from' | 'to';
  accept: boolean;
}): Promise<TradeStatus> {
  const ref = doc(db, 'trades', params.tradeId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Trade session no longer exists.');
    const cur = mapTradeDoc(snap.id, snap.data() as Record<string, unknown>);
    if (cur.status !== 'active') {
      return cur.status;
    }
    const nextFromAccepted = params.side === 'from' ? params.accept : cur.fromAccepted;
    const nextToAccepted = params.side === 'to' ? params.accept : cur.toAccepted;
    const nextStatus: TradeStatus = nextFromAccepted && nextToAccepted ? 'completed' : 'active';

    if (params.side === 'from') {
      tx.update(ref, {
        fromAccepted: nextFromAccepted,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } else {
      tx.update(ref, {
        toAccepted: nextToAccepted,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    }
    return nextStatus;
  });
}

export async function markTradeApplied(tradeId: string, side: 'from' | 'to'): Promise<void> {
  const ref = doc(db, 'trades', tradeId);
  if (side === 'from') {
    await updateDoc(ref, { fromApplied: true, updatedAt: serverTimestamp() });
  } else {
    await updateDoc(ref, { toApplied: true, updatedAt: serverTimestamp() });
  }
}
