export type TierId = 'suburbs' | 'downtown' | 'blizzard'
export type Character = 'santa' | 'grinch'
export type Owner = 0 | 1 | 2
export type ScreenId = 'title' | 'select' | 'settings' | 'play' | 'result'

export interface TierConfig {
  id: TierId
  label: string
  grid: number
  time: number
  cars: number
  pedestrians: number
  snow: number
  fog: number
  towers: boolean
}

export interface HudSnapshot {
  santa: number
  grinch: number
  timeLeft: number
  playerCharacter: Character
  seed: number
  paused: boolean
  menuOpen: boolean
  musicOn: boolean
  sfxOn: boolean
  alert: string | null
  tierLabel: string
  grid: number
  santaPowers: { elves: number; jingle: number; express: number; turf: boolean; stunned: number; flying: boolean; elvesActive: boolean; jingleActive: boolean }
  grinchPowers: { sled: number; trap: number; steal: number; riding: boolean; haste: number; traps: number; santaSlowed: number; stealCharging: boolean }
}

export interface RunStats {
  santa: number
  grinch: number
  winner: Character | 'draw'
  playerCharacter: Character
  seed: number
  tierLabel: string
  grid: number
}

export interface MapBlock {
  x: number
  z: number
  santa: number
  grinch: number
  park: boolean
}

export interface MapSnapshot {
  extent: number
  blocks: MapBlock[]
  playerX: number
  playerZ: number
  playerHeading: number
  computerX: number
  computerZ: number
  computerHeading: number
  playerCharacter: Character
}

export const TIERS: Record<TierId, TierConfig> = {
  suburbs: { id: 'suburbs', label: 'Suburbs 6×6', grid: 6, time: 88, cars: 24, pedestrians: 26, snow: 900, fog: 0.011, towers: false },
  downtown: { id: 'downtown', label: 'Downtown 8×8', grid: 8, time: 105, cars: 34, pedestrians: 36, snow: 1100, fog: 0.01, towers: true },
  blizzard: { id: 'blizzard', label: 'Blizzard 9×9', grid: 9, time: 115, cars: 40, pedestrians: 42, snow: 1600, fog: 0.016, towers: true },
}

export const ownerFor = (character: Character): Owner => character === 'santa' ? 1 : 2
export const otherCharacter = (character: Character): Character => character === 'santa' ? 'grinch' : 'santa'
