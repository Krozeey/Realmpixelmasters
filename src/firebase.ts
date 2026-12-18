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
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { CLASSES } from './game/classes';
import { ClassId, SavedCharacter, ZoneId } from './game/types';

const app = initializeApp(firebaseConfig);
export const auth: Auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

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
let pendingDisplayName: string | null = null;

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
      return {
        uid: user.uid,
        email: typeof data.email === 'string' ? data.email : user.email ?? '',
        bestFame: typeof data.bestFame === 'number' ? Math.max(0, Math.round(data.bestFame)) : 0,
        lastUsername: sanitizeUsername(typeof data.lastUsername === 'string' ? data.lastUsername : null),
      };
    }

    const defaultName = sanitizeUsername(
      pendingDisplayName ?? user.displayName ?? user.email?.split('@')[0] ?? 'PixelHero'
    );
    pendingDisplayName = null;
    const email = (user.email ?? '').slice(0, 254);
    await setDoc(ref, {
      uid: user.uid,
      email,
      bestFame: 0,
      lastUsername: defaultName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      uid: user.uid,
      email,
      bestFame: 0,
      lastUsername: defaultName,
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
