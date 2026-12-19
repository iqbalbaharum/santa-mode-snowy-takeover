import { Rng } from './rng'
import type { TierConfig } from './types'

export const ROAD = 12
export const BLOCK = 28
export const STRIDE = ROAD + BLOCK

export type BuildingKind = 'house' | 'shop' | 'tower' | 'hq'

export interface BuildingSpec {
  x: number
  z: number
  w: number
  d: number
  h: number
  rot: number
  kind: BuildingKind
}

export interface TreeSpec {
  x: number
  z: number
  scale: number
}

export interface BlockSpec {
  ix: number
  iz: number
  x: number
  z: number
  park: boolean
  buildings: BuildingSpec[]
  trees: TreeSpec[]
}

export interface ChargerSpec {
  x: number
  z: number
  yaw: number
}

export interface DashSpec {
  x: number
  z: number
  alongX: boolean
}

export interface CityData {
  seed: number
  grid: number
  extent: number
  origin: number
  blocks: BlockSpec[]
  chargers: ChargerSpec[]
  dashes: DashSpec[]
  startX: number
  startZ: number
  startHeading: number
}

export function cityExtent(grid: number): number {
  return grid * STRIDE + ROAD
}

export function blockCenter(origin: number, index: number): number {
  return origin + index * STRIDE + ROAD + BLOCK * 0.5
}

export function roadCenter(origin: number, index: number): number {
  return origin + index * STRIDE + ROAD * 0.5
}

export function isRoadCoord(origin: number, grid: number, x: number, z: number): boolean {
  const lx = x - origin
  const lz = z - origin
  const extent = cityExtent(grid)
  if (lx < 0 || lz < 0 || lx > extent || lz > extent) return false
  const inRoadX = lx % STRIDE <= ROAD || lx >= grid * STRIDE
  const inRoadZ = lz % STRIDE <= ROAD || lz >= grid * STRIDE
  return inRoadX || inRoadZ
}

function overlaps(
  a: { x: number; z: number; w: number; d: number },
  b: { x: number; z: number; w: number; d: number },
  pad: number,
): boolean {
  return Math.abs(a.x - b.x) < (a.w + b.w) * 0.5 + pad && Math.abs(a.z - b.z) < (a.d + b.d) * 0.5 + pad
}

function placeBuildings(
  rng: Rng,
  cx: number,
  cz: number,
  tier: TierConfig,
  hq: boolean,
): BuildingSpec[] {
  const buildings: BuildingSpec[] = []
  const count = hq ? 1 : rng.int(2, tier.towers ? 4 : 3)
  const margin = 3.2

  if (hq) {
    buildings.push({
      x: cx,
      z: cz,
      w: 12,
      d: 10,
      h: 7.2,
      rot: 0,
      kind: 'hq',
    })
    return buildings
  }

  for (let i = 0; i < 18 && buildings.length < count; i += 1) {
    const tower = tier.towers && rng.chance(0.38)
    const w = tower ? rng.range(7.5, 10.5) : rng.range(6.2, 8.6)
    const d = tower ? rng.range(7.5, 10.5) : rng.range(6.2, 8.4)
    const x = cx + rng.range(-BLOCK * 0.5 + margin + w * 0.5, BLOCK * 0.5 - margin - w * 0.5)
    const z = cz + rng.range(-BLOCK * 0.5 + margin + d * 0.5, BLOCK * 0.5 - margin - d * 0.5)
    const spec: BuildingSpec = {
      x,
      z,
      w,
      d,
      h: tower ? rng.range(12, 22) : rng.range(4.6, 7.2),
      rot: rng.pick([0, Math.PI * 0.5]),
      kind: tower ? 'tower' : rng.chance(0.28) ? 'shop' : 'house',
    }
    if (buildings.some((other) => overlaps(spec, other, 1.4))) continue
    buildings.push(spec)
  }

  if (buildings.length === 0) {
    buildings.push({
      x: cx,
      z: cz,
      w: 8,
      d: 7,
      h: 5.4,
      rot: 0,
      kind: 'house',
    })
  }

  return buildings
}

function placeParkTrees(rng: Rng, cx: number, cz: number): TreeSpec[] {
  const trees: TreeSpec[] = []
  const rings = [5.2, 9.2]
  for (const radius of rings) {
    const count = radius < 7 ? 8 : 12
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + rng.range(-0.08, 0.08)
      trees.push({
        x: cx + Math.cos(angle) * radius,
        z: cz + Math.sin(angle) * radius,
        scale: rng.range(0.9, 1.2),
      })
    }
  }
  return trees
}

function placeYardTrees(rng: Rng, cx: number, cz: number, buildings: BuildingSpec[]): TreeSpec[] {
  const trees: TreeSpec[] = []
  const corners = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const
  for (const [sx, sz] of corners) {
    if (!rng.chance(0.72)) continue
    const x = cx + sx * (BLOCK * 0.5 - 2.4)
    const z = cz + sz * (BLOCK * 0.5 - 2.4)
    if (buildings.some((b) => Math.abs(b.x - x) < b.w * 0.55 && Math.abs(b.z - z) < b.d * 0.55)) continue
    trees.push({ x, z, scale: rng.range(0.75, 1.05) })
  }
  return trees
}

function farthestChargers(rng: Rng, origin: number, grid: number, count: number): ChargerSpec[] {
  const candidates: ChargerSpec[] = []
  for (let ix = 0; ix <= grid; ix += 1) {
    for (let iz = 0; iz <= grid; iz += 1) {
      const x = roadCenter(origin, ix)
      const z = roadCenter(origin, iz)
      const corner = (ix === 0 || ix === grid) && (iz === 0 || iz === grid)
      const ox = ix === 0 ? 3.4 : ix === grid ? -3.4 : rng.chance(0.5) ? 3.6 : -3.6
      const oz = iz === 0 ? 3.4 : iz === grid ? -3.4 : 0
      candidates.push({
        x: x + (corner ? ox * 0.15 : ox),
        z: z + oz,
        yaw: ox >= 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
      })
    }
  }

  const chosen: ChargerSpec[] = []
  const first = candidates[rng.int(0, candidates.length - 1)] as ChargerSpec
  chosen.push(first)

  while (chosen.length < count) {
    let best = candidates[0] as ChargerSpec
    let bestScore = -1
    for (const candidate of candidates) {
      if (chosen.some((c) => c.x === candidate.x && c.z === candidate.z)) continue
      let nearest = Infinity
      for (const picked of chosen) {
        const dx = candidate.x - picked.x
        const dz = candidate.z - picked.z
        nearest = Math.min(nearest, dx * dx + dz * dz)
      }
      if (nearest > bestScore) {
        bestScore = nearest
        best = candidate
      }
    }
    chosen.push(best)
  }

  return chosen
}

function buildDashes(origin: number, grid: number): DashSpec[] {
  const dashes: DashSpec[] = []
  const extent = cityExtent(grid)
  for (let i = 0; i <= grid; i += 1) {
    const road = roadCenter(origin, i)
    for (let t = origin + 3; t < origin + extent - 3; t += 4.2) {
      const local = t - origin
      const nearCross = Math.abs((local % STRIDE) - ROAD * 0.5) < 5 || local % STRIDE < 2 || local % STRIDE > STRIDE - 2
      if (nearCross && local > ROAD && local < grid * STRIDE) continue
      dashes.push({ x: road, z: t, alongX: false })
      dashes.push({ x: t, z: road, alongX: true })
    }
  }
  return dashes
}

export function generateCity(seed: number, tier: TierConfig): CityData {
  const rng = new Rng(seed)
  const grid = tier.grid
  const extent = cityExtent(grid)
  const origin = -extent * 0.5
  const blocks: BlockSpec[] = []

  const parkKeys = new Set<string>()
  const mid = Math.floor((grid - 1) * 0.5)
  if (grid % 2 === 0) {
    parkKeys.add(`${mid},${mid}`)
    parkKeys.add(`${mid + 1},${mid}`)
    parkKeys.add(`${mid},${mid + 1}`)
    parkKeys.add(`${mid + 1},${mid + 1}`)
  } else {
    parkKeys.add(`${mid},${mid}`)
    if (grid >= 9) parkKeys.add(`${mid + 2},${mid - 2}`)
  }

  const hqIx = rng.int(0, grid - 1)
  const hqIz = 0

  for (let iz = 0; iz < grid; iz += 1) {
    for (let ix = 0; ix < grid; ix += 1) {
      const x = blockCenter(origin, ix)
      const z = blockCenter(origin, iz)
      const park = parkKeys.has(`${ix},${iz}`)
      const hq = !park && ix === hqIx && iz === hqIz
      const buildings = park ? [] : placeBuildings(rng, x, z, tier, hq)
      const trees = park ? placeParkTrees(rng, x, z) : placeYardTrees(rng, x, z, buildings)
      blocks.push({ ix, iz, x, z, park, buildings, trees })
    }
  }

  const startZ = roadCenter(origin, 0)
  const startX = roadCenter(origin, Math.floor(grid * 0.5))

  return {
    seed,
    grid,
    extent,
    origin,
    blocks,
    chargers: farthestChargers(rng, origin, grid, tier.chargers),
    dashes: buildDashes(origin, grid),
    startX,
    startZ,
    startHeading: 0,
  }
}
