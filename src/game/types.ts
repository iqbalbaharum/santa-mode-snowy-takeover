export type TierId = 'suburbs' | 'downtown' | 'blizzard'

export type ScreenId = 'title' | 'play' | 'victory' | 'fail'

export type FailReason = 'battery' | 'time'

export interface TierConfig {
  id: TierId
  label: string
  grid: number
  time: number
  chargers: number
  cars: number
  pedestrians: number
  snow: number
  fog: number
  towers: boolean
}

export interface HudSnapshot {
  festive: number
  battery: number
  timeLeft: number
  charging: boolean
  streak: number
  seed: number
  paused: boolean
  menuOpen: boolean
  soundOn: boolean
  musicOn: boolean
  sfxOn: boolean
  boost: boolean
  lowBattery: boolean
  alert: string | null
  chargerHint: { x: number; y: number } | null
  reindeerConverted: number
  elvesConverted: number
  festiveBlocks: number
  coverage: number
  tierLabel: string
  grid: number
}

export interface RunStats {
  festive: number
  battery: number
  timeLeft: number
  reindeerConverted: number
  elvesConverted: number
  festiveBlocks: number
  coverage: number
  seed: number
  tierLabel: string
  grid: number
  reason?: FailReason
}

export interface MapBlock {
  x: number
  z: number
  converted: number
  park: boolean
}

export interface MapSnapshot {
  extent: number
  blocks: MapBlock[]
  chargers: { x: number; z: number }[]
  playerX: number
  playerZ: number
  heading: number
}

export const TIERS: Record<TierId, TierConfig> = {
  suburbs: {
    id: 'suburbs',
    label: 'Suburbs 6×6',
    grid: 6,
    time: 88,
    chargers: 3,
    cars: 24,
    pedestrians: 26,
    snow: 900,
    fog: 0.011,
    towers: false,
  },
  downtown: {
    id: 'downtown',
    label: 'Downtown 8×8',
    grid: 8,
    time: 105,
    chargers: 4,
    cars: 34,
    pedestrians: 36,
    snow: 1100,
    fog: 0.01,
    towers: true,
  },
  blizzard: {
    id: 'blizzard',
    label: 'Blizzard 9×9',
    grid: 9,
    time: 115,
    chargers: 4,
    cars: 40,
    pedestrians: 42,
    snow: 1600,
    fog: 0.016,
    towers: true,
  },
}

export const FESTIVE_GOAL = 80
