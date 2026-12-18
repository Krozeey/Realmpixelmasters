import { FortressInfo, ZoneId } from './types';

export const TILE_SIZE = 32;
export const NEXUS_SIZE = 40;
export const REALM_SIZE = 640;

export const enum TileKind {
  VOID = 0,
  WATER = 1,
  SAND = 2,
  LOWLAND_GRASS = 3,
  LOWLAND_PATH = 4,
  HIGHLAND_GRASS = 5,
  HIGHLAND_STONE = 6,
  GODLAND_ASH = 7,
  GODLAND_LAVA = 8,
  NEXUS_STONE = 9,
  NEXUS_CARPET = 10,
  NEXUS_BORDER = 11,
  TUTORIAL_FLOOR = 12,
  TUTORIAL_WALL = 13,
  NEXUS_DAIS = 14,
  FORTRESS_FLOOR = 15,
  FORTRESS_WALL = 16,
  FORTRESS_ALTAR = 17,
}

export interface WorldProp {
  x: number; // tile x
  y: number; // tile y
  spriteId: string;
  solid: boolean;
  radius: number;
}

export interface GameMap {
  id: 'TUTORIAL' | 'NEXUS' | 'REALM';
  size: number;
  tiles: Uint8Array;
  biomes: Uint8Array; // 0=NEXUS, 1=BEACH, 2=LOWLANDS, 3=HIGHLANDS, 4=GODLANDS, 5=TUTORIAL
  solid: Uint8Array;
  explored: Uint8Array;
  props: WorldProp[];
  propIndex: Int32Array;
  portalX: number; // world px
  portalY: number; // world px
  spawnX: number; // world px
  spawnY: number; // world px
  fountains: { x: number; y: number }[];
  fortresses: FortressInfo[];
}

function buildPropIndex(size: number, props: WorldProp[]): Int32Array {
  const index = new Int32Array(size * size);
  index.fill(-1);
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    if (p.x >= 0 && p.y >= 0 && p.x < size && p.y < size) {
      index[p.y * size + p.x] = i;
    }
  }
  return index;
}

function hash2D(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number): number {
  return (
    0.55 * smoothNoise(x, y, seed) +
    0.30 * smoothNoise(x * 2.1, y * 2.1, seed + 17) +
    0.15 * smoothNoise(x * 4.3, y * 4.3, seed + 53)
  );
}

export function biomeCodeToZone(code: number): ZoneId {
  switch (code) {
    case 0:
      return 'NEXUS';
    case 1:
      return 'BEACH';
    case 2:
      return 'LOWLANDS';
    case 3:
      return 'HIGHLANDS';
    case 4:
      return 'GODLANDS';
    case 5:
      return 'TUTORIAL';
    default:
      return 'GODLANDS';
  }
}

export function createTutorialMap(): GameMap {
  const size = 48;
  const tiles = new Uint8Array(size * size);
  const biomes = new Uint8Array(size * size);
  const solid = new Uint8Array(size * size);
  const explored = new Uint8Array(size * size);
  const props: WorldProp[] = [];

  tiles.fill(TileKind.VOID);
  biomes.fill(5);
  solid.fill(1);

  const carveRect = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const idx = y * size + x;
        tiles[idx] = TileKind.TUTORIAL_FLOOR;
        solid[idx] = 0;
      }
    }
  };

  // Room 1: Starting small chamber (west)
  carveRect(6, 19, 12, 27);
  // Corridor 1 -> 2
  carveRect(13, 22, 14, 24);
  // Room 2: Easy mobs skirmish room (center)
  carveRect(15, 17, 25, 29);
  // Corridor 2 -> 3
  carveRect(26, 22, 28, 24);
  // Room 3: Miniboss sanctum (east)
  carveRect(29, 16, 41, 30);

  // Carpet runner guiding player east through the rooms
  for (let x = 8; x <= 39; x++) {
    const idx = 23 * size + x;
    if (solid[idx] === 0) {
      tiles[idx] = TileKind.NEXUS_CARPET;
    }
  }

  // Border walls around carved floor tiles
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const idx = y * size + x;
      if (tiles[idx] !== TileKind.VOID) continue;
      let touchesFloor = false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nIdx = (y + dy) * size + (x + dx);
          const nt = tiles[nIdx];
          if (nt === TileKind.TUTORIAL_FLOOR || nt === TileKind.NEXUS_CARPET) {
            touchesFloor = true;
          }
        }
      }
      if (touchesFloor) {
        tiles[idx] = TileKind.TUTORIAL_WALL;
        solid[idx] = 1;
      }
    }
  }

  // Decorative cover pillars in Room 2 and Room 3
  const pillars = [
    [18, 20],
    [18, 26],
    [22, 20],
    [22, 26],
    [32, 19],
    [32, 27],
  ];
  for (const [px, py] of pillars) {
    props.push({ x: px, y: py, spriteId: 'prop_rock', solid: true, radius: 12 });
    solid[py * size + px] = 1;
  }

  return {
    id: 'TUTORIAL',
    size,
    tiles,
    biomes,
    solid,
    explored,
    props,
    propIndex: buildPropIndex(size, props),
    portalX: 39.5 * TILE_SIZE,
    portalY: 23.5 * TILE_SIZE,
    spawnX: 9.0 * TILE_SIZE,
    spawnY: 23.5 * TILE_SIZE,
    fountains: [],
    fortresses: [],
  };
}

export function createNexusMap(): GameMap {
  const size = NEXUS_SIZE;
  const tiles = new Uint8Array(size * size);
  const biomes = new Uint8Array(size * size);
  const solid = new Uint8Array(size * size);
  const explored = new Uint8Array(size * size);
  explored.fill(1);
  const props: WorldProp[] = [];
  const fountains: { x: number; y: number }[] = [];

  const cx = Math.floor(size / 2);
  const cy = Math.floor(size / 2);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      biomes[idx] = 0;

      const dx = Math.abs(x - cx);
      const dy = Math.abs(y - cy);
      const octDist = dx + dy;

      // Octagonal citadel outer silhouette
      if (dx >= 15 || dy >= 15 || octDist >= 25) {
        tiles[idx] = TileKind.VOID;
        solid[idx] = 1;
      } else if (dx === 14 || dy === 14 || octDist === 24) {
        tiles[idx] = TileKind.NEXUS_BORDER;
        solid[idx] = 1;
      } else if (
        // Northern Realm Portal Plaza Dais
        (dx <= 3 && y >= cy - 10 && y <= cy - 6) ||
        // Central Spawn Sanctuary Medallion
        (dx <= 2 && Math.abs(y - (cy + 3)) <= 2 && dx + Math.abs(y - (cy + 3)) <= 3) ||
        // Carpet trim border
        (dx === 2 && y >= cy - 6 && y <= cy + 6)
      ) {
        tiles[idx] = TileKind.NEXUS_DAIS;
      } else if (
        // Main Royal Carpet Avenue & East-West Hall
        (dx <= 1 && y >= cy - 8 && y <= cy + 8) ||
        (dy <= 1 && x >= cx - 8 && x <= cx + 6)
      ) {
        tiles[idx] = TileKind.NEXUS_CARPET;
      } else if (x >= cx + 5 && x <= cx + 11 && dy <= 3) {
        // East Combat Training Yard stone dais border
        tiles[idx] =
          x === cx + 5 || x === cx + 11 || dy === 3 ? TileKind.NEXUS_DAIS : TileKind.NEXUS_STONE;
      } else {
        tiles[idx] = TileKind.NEXUS_STONE;
      }
    }
  }

  // Ornamental healing fountains
  const fountainPositions = [
    { x: cx - 5, y: cy - 3 },
    { x: cx + 5, y: cy - 5 },
  ];
  for (const fp of fountainPositions) {
    props.push({ x: fp.x, y: fp.y, spriteId: 'prop_fountain', solid: true, radius: 13 });
    solid[fp.y * size + fp.x] = 1;
    fountains.push({ x: (fp.x + 0.5) * TILE_SIZE, y: (fp.y + 0.5) * TILE_SIZE });
  }

  // Grand Marble Pillars flanking avenues and alcoves
  const pillars = [
    [cx - 3, cy - 6],
    [cx + 3, cy - 6],
    [cx - 3, cy - 10],
    [cx + 3, cy - 10],
    [cx - 4, cy + 4],
    [cx + 4, cy + 4],
    [cx - 8, cy + 6],
    [cx + 8, cy + 6],
    [cx - 8, cy - 6],
    [cx + 8, cy - 6],
    [cx + 5, cy - 3],
    [cx + 5, cy + 3],
  ];
  for (const [px, py] of pillars) {
    props.push({ x: px, y: py, spriteId: 'prop_pillar', solid: true, radius: 12 });
    solid[py * size + px] = 1;
  }

  // Warm Sanctuary Braziers lighting up the spawn, portal plaza, and training yard
  const braziers = [
    [cx - 2, cy - 8],
    [cx + 2, cy - 8],
    [cx - 2, cy + 2],
    [cx + 2, cy + 2],
    [cx - 2, cy + 6],
    [cx + 2, cy + 6],
    [cx + 10, cy - 2],
    [cx + 10, cy + 2],
  ];
  for (const [bx, by] of braziers) {
    props.push({ x: bx, y: by, spriteId: 'prop_brazier', solid: true, radius: 11 });
    solid[by * size + bx] = 1;
  }

  // Royal Banners & Courtyard Flora
  const banners = [
    [cx - 1, cy - 11],
    [cx + 1, cy - 11],
    [cx - 10, cy - 2],
    [cx - 10, cy + 2],
  ];
  for (const [bx, by] of banners) {
    props.push({ x: bx, y: by, spriteId: 'prop_banner', solid: true, radius: 10 });
    solid[by * size + bx] = 1;
  }

  const gardenProps: [number, number, string, boolean][] = [
    [cx - 11, cy - 7, 'prop_pine', true],
    [cx - 11, cy + 7, 'prop_pine', true],
    [cx - 9, cy + 9, 'prop_bush', false],
    [cx - 9, cy - 9, 'prop_bush', false],
    [cx + 9, cy - 9, 'prop_bush', false],
    [cx + 9, cy + 9, 'prop_bush', false],
  ];
  for (const [gx, gy, spriteId, isSolid] of gardenProps) {
    props.push({ x: gx, y: gy, spriteId, solid: isSolid, radius: 10 });
    if (isSolid) solid[gy * size + gx] = 1;
  }

  const portalTileX = cx;
  const portalTileY = cy - 8;

  return {
    id: 'NEXUS',
    size,
    tiles,
    biomes,
    solid,
    explored,
    props,
    propIndex: buildPropIndex(size, props),
    portalX: (portalTileX + 0.5) * TILE_SIZE,
    portalY: (portalTileY + 0.5) * TILE_SIZE,
    spawnX: (cx + 0.5) * TILE_SIZE,
    spawnY: (cy + 3.5) * TILE_SIZE,
    fountains,
    fortresses: [],
  };
}

export function createRealmMap(seed = Math.floor(Math.random() * 100000)): GameMap {
  const size = REALM_SIZE;
  const tiles = new Uint8Array(size * size);
  const biomes = new Uint8Array(size * size);
  const solid = new Uint8Array(size * size);
  const explored = new Uint8Array(size * size);
  const props: WorldProp[] = [];

  const cx = size / 2;
  const cy = size / 2;
  const maxRadius = size * 0.46;

  // Pick a safe Beach spawn point on the southern coast
  let spawnTileX = Math.floor(cx);
  let spawnTileY = Math.floor(cy + maxRadius * 0.84);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      const n = fbm(x * 0.018, y * 0.018, seed);
      const detail = fbm(x * 0.065, y * 0.065, seed + 301);

      const warpedDist = dist / maxRadius + (n - 0.5) * 0.22;

      if (warpedDist >= 0.96 || x <= 3 || y <= 3 || x >= size - 4 || y >= size - 4) {
        tiles[idx] = TileKind.WATER;
        biomes[idx] = 1;
        solid[idx] = 1;
      } else if (warpedDist >= 0.77) {
        tiles[idx] = TileKind.SAND;
        biomes[idx] = 1; // Beach
        if (detail > 0.75 && hash2D(x, y, seed + 9) > 0.84) {
          props.push({ x, y, spriteId: 'prop_palm', solid: true, radius: 11 });
          solid[idx] = 1;
        } else if (detail < 0.24 && hash2D(x, y, seed + 13) > 0.90) {
          props.push({ x, y, spriteId: 'prop_rock', solid: true, radius: 11 });
          solid[idx] = 1;
        }
      } else if (warpedDist >= 0.53) {
        biomes[idx] = 2; // Lowlands
        tiles[idx] = detail > 0.66 ? TileKind.LOWLAND_PATH : TileKind.LOWLAND_GRASS;
        if (detail > 0.76 && hash2D(x, y, seed + 21) > 0.86) {
          props.push({ x, y, spriteId: 'prop_pine', solid: true, radius: 11 });
          solid[idx] = 1;
        } else if (detail < 0.22 && hash2D(x, y, seed + 29) > 0.91) {
          props.push({ x, y, spriteId: 'prop_rock', solid: true, radius: 11 });
          solid[idx] = 1;
        }
      } else if (warpedDist >= 0.29) {
        biomes[idx] = 3; // Highlands
        tiles[idx] = detail > 0.64 ? TileKind.HIGHLAND_STONE : TileKind.HIGHLAND_GRASS;
        if (detail > 0.74 && hash2D(x, y, seed + 37) > 0.82) {
          props.push({ x, y, spriteId: 'prop_pine', solid: true, radius: 12 });
          solid[idx] = 1;
        } else if (detail < 0.25 && hash2D(x, y, seed + 43) > 0.87) {
          props.push({ x, y, spriteId: 'prop_rock', solid: true, radius: 12 });
          solid[idx] = 1;
        }
      } else {
        biomes[idx] = 4; // Godlands
        tiles[idx] = detail > 0.78 ? TileKind.GODLAND_LAVA : TileKind.GODLAND_ASH;
        if (detail < 0.22 && hash2D(x, y, seed + 59) > 0.85) {
          props.push({ x, y, spriteId: 'prop_obsidian', solid: true, radius: 12 });
          solid[idx] = 1;
        }
      }
    }
  }

  // Build 6 Godlands Fortresses (1 grand central citadel + 5 outer ring strongholds)
  const fortresses: FortressInfo[] = [];
  const fortressNames = [
    'Crimson Sanctum',
    'Obsidian Citadel',
    'Medusa Keep',
    'Beholder Bastion',
    'Ashen Fortress',
    'Dread Stronghold',
  ];
  const candidateCoords: { fx: number; fy: number; halfSize: number; name: string }[] = [
    {
      fx: Math.floor(cx + (hash2D(1, 2, seed + 700) - 0.5) * 14),
      fy: Math.floor(cy + (hash2D(3, 4, seed + 700) - 0.5) * 14),
      halfSize: 10,
      name: fortressNames[0],
    },
  ];
  for (let i = 0; i < 5; i++) {
    const ang = (i * Math.PI * 2) / 5 + hash2D(i, 9, seed + 711) * 0.55;
    const rad = maxRadius * (0.14 + hash2D(i, 12, seed + 719) * 0.06);
    candidateCoords.push({
      fx: Math.floor(cx + Math.cos(ang) * rad),
      fy: Math.floor(cy + Math.sin(ang) * rad),
      halfSize: 8,
      name: fortressNames[i + 1],
    });
  }

  for (const cand of candidateCoords) {
    if (
      cand.fx - cand.halfSize < 12 ||
      cand.fy - cand.halfSize < 12 ||
      cand.fx + cand.halfSize >= size - 12 ||
      cand.fy + cand.halfSize >= size - 12
    ) {
      continue;
    }
    const tooClose = fortresses.some(
      (f) => Math.hypot(f.cx - cand.fx, f.cy - cand.fy) < f.halfSize + cand.halfSize + 18
    );
    if (tooClose) continue;

    fortresses.push({
      name: cand.name,
      cx: cand.fx,
      cy: cand.fy,
      halfSize: cand.halfSize,
    });
  }

  // Filter out random obstacles inside fortress footprints and around spawn
  const filteredProps = props.filter((p) => {
    if (Math.abs(p.x - spawnTileX) <= 2 && Math.abs(p.y - spawnTileY) <= 2) return false;
    for (const f of fortresses) {
      if (Math.abs(p.x - f.cx) <= f.halfSize + 2 && Math.abs(p.y - f.cy) <= f.halfSize + 2) {
        return false;
      }
    }
    return true;
  });

  // Carve fortress walls, gates, courtyards, central altars, and braziers
  for (const f of fortresses) {
    const hs = f.halfSize;
    for (let oy = -hs - 1; oy <= hs + 1; oy++) {
      for (let ox = -hs - 1; ox <= hs + 1; ox++) {
        const tx = f.cx + ox;
        const ty = f.cy + oy;
        const idx = ty * size + tx;
        const adx = Math.abs(ox);
        const ady = Math.abs(oy);

        // Approach ring right outside walls: flatten lava into walkable ash
        if (adx === hs + 1 || ady === hs + 1) {
          if (tiles[idx] === TileKind.GODLAND_LAVA) tiles[idx] = TileKind.GODLAND_ASH;
          solid[idx] = 0;
          continue;
        }

        const isWall = adx === hs || ady === hs;
        const isGate = (adx === hs && ady <= 1) || (ady === hs && adx <= 1);
        biomes[idx] = 4;

        if (isWall && !isGate) {
          tiles[idx] = TileKind.FORTRESS_WALL;
          solid[idx] = 1;
        } else if (adx <= 2 && ady <= 2) {
          tiles[idx] = TileKind.FORTRESS_ALTAR;
          solid[idx] = 0;
        } else {
          tiles[idx] = TileKind.FORTRESS_FLOOR;
          solid[idx] = 0;
        }
      }
    }

    // Corner Hellfire Braziers & Inner Altar Pillars
    const braziers: [number, number][] = [
      [f.cx - hs + 2, f.cy - hs + 2],
      [f.cx + hs - 2, f.cy - hs + 2],
      [f.cx - hs + 2, f.cy + hs - 2],
      [f.cx + hs - 2, f.cy + hs - 2],
    ];
    for (const [bx, by] of braziers) {
      filteredProps.push({ x: bx, y: by, spriteId: 'prop_hell_brazier', solid: true, radius: 11 });
      solid[by * size + bx] = 1;
    }

    const altarPillars: [number, number][] = [
      [f.cx - 3, f.cy - 3],
      [f.cx + 3, f.cy - 3],
      [f.cx - 3, f.cy + 3],
      [f.cx + 3, f.cy + 3],
    ];
    for (const [px, py] of altarPillars) {
      filteredProps.push({ x: px, y: py, spriteId: 'prop_obsidian', solid: true, radius: 12 });
      solid[py * size + px] = 1;
    }
  }

  // Ensure guaranteed clear Beach spawn point on southern shore
  for (let sy = Math.floor(cy + maxRadius * 0.93); sy > Math.floor(cy + maxRadius * 0.70); sy--) {
    const idx = sy * size + spawnTileX;
    if (tiles[idx] === TileKind.SAND && solid[idx] === 0) {
      spawnTileY = sy;
      break;
    }
  }
  // Clear a 5x5 patch around spawn so player never spawns inside a palm tree
  for (let oy = -2; oy <= 2; oy++) {
    for (let ox = -2; ox <= 2; ox++) {
      const tx = spawnTileX + ox;
      const ty = spawnTileY + oy;
      if (tx > 3 && ty > 3 && tx < size - 4 && ty < size - 4) {
        const idx = ty * size + tx;
        if (tiles[idx] === TileKind.WATER) {
          tiles[idx] = TileKind.SAND;
        }
        solid[idx] = 0;
      }
    }
  }

  return {
    id: 'REALM',
    size,
    tiles,
    biomes,
    solid,
    explored,
    props: filteredProps,
    propIndex: buildPropIndex(size, filteredProps),
    portalX: (spawnTileX + 0.5) * TILE_SIZE,
    portalY: (spawnTileY - 2.0) * TILE_SIZE, // Return-to-Nexus portal near beach spawn too!
    spawnX: (spawnTileX + 0.5) * TILE_SIZE,
    spawnY: (spawnTileY + 0.5) * TILE_SIZE,
    fountains: [],
    fortresses,
  };
}

// Fast deterministic tile colors for crisp simple tiles
export function getTileColor(kind: TileKind, tx: number, ty: number): string {
  const v = ((tx * 73856093) ^ (ty * 19349663)) & 3;
  switch (kind) {
    case TileKind.VOID:
      return '#0b0d14';
    case TileKind.WATER:
      return v === 0 ? '#1d4ed8' : '#1e40af';
    case TileKind.SAND:
      return v === 0 ? '#e6cd8a' : v === 1 ? '#edd79b' : '#dfc37b';
    case TileKind.LOWLAND_GRASS:
      return v === 0 ? '#2f9648' : v === 1 ? '#29853f' : '#35a350';
    case TileKind.LOWLAND_PATH:
      return v === 0 ? '#9c7146' : '#8d643d';
    case TileKind.HIGHLAND_GRASS:
      return v === 0 ? '#1f613f' : '#195234';
    case TileKind.HIGHLAND_STONE:
      return v === 0 ? '#556173' : '#4a5566';
    case TileKind.GODLAND_ASH:
      return v === 0 ? '#252035' : '#2d2740';
    case TileKind.GODLAND_LAVA:
      return v === 0 ? '#dc2626' : '#b91c1c';
    case TileKind.NEXUS_STONE:
      return (tx + ty) % 2 === 0 ? '#cdd6e2' : '#c3cddb';
    case TileKind.NEXUS_CARPET:
      return v === 0 ? '#7e22ce' : '#6b21a8';
    case TileKind.NEXUS_DAIS:
      return '#dfd0a5';
    case TileKind.NEXUS_BORDER:
      return '#334155';
    case TileKind.TUTORIAL_FLOOR:
      return (tx + ty) % 2 === 0 ? '#475569' : '#3e4c63';
    case TileKind.TUTORIAL_WALL:
      return '#1e293b';
    case TileKind.FORTRESS_FLOOR:
      return (tx + ty) % 2 === 0 ? '#2c233b' : '#251d33';
    case TileKind.FORTRESS_WALL:
      return '#451223';
    case TileKind.FORTRESS_ALTAR:
      return '#7f1d1d';
    default:
      return '#111827';
  }
}

export function getMinimapBiomeColor(kind: TileKind, biome: number): string {
  if (kind === TileKind.WATER) return '#1b4ca8';
  if (kind === TileKind.VOID) return '#090b10';
  if (kind === TileKind.GODLAND_LAVA) return '#ea580c';
  if (kind === TileKind.TUTORIAL_WALL) return '#1e293b';
  if (kind === TileKind.FORTRESS_WALL) return '#991b1b';
  if (kind === TileKind.FORTRESS_ALTAR) return '#facc15';
  if (kind === TileKind.FORTRESS_FLOOR) return '#4c1d95';
  if (kind === TileKind.NEXUS_DAIS) return '#eab308';
  switch (biome) {
    case 0:
      return kind === TileKind.NEXUS_CARPET ? '#9333ea' : '#cbd5e1';
    case 1:
      return '#e4c77b';
    case 2:
      return '#2c8a43';
    case 3:
      return '#1d593a';
    case 5:
      return kind === TileKind.NEXUS_CARPET ? '#9333ea' : '#64748b';
    case 4:
    default:
      return '#2e2740';
  }
}
