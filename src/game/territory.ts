import type { Character, Owner } from './types'

export function resolveOwner(current: Owner, santaDistanceSquared: number, grinchDistanceSquared: number, radiusSquared: number): Owner {
  const santaInRange = santaDistanceSquared <= radiusSquared
  const grinchInRange = grinchDistanceSquared <= radiusSquared
  if (santaInRange && grinchInRange) {
    if (santaDistanceSquared === grinchDistanceSquared) return current
    return santaDistanceSquared < grinchDistanceSquared ? 1 : 2
  }
  if (santaInRange) return 1
  if (grinchInRange) return 2
  return current
}

export function matchWinner(santaCells: number, grinchCells: number): Character | 'draw' {
  if (santaCells === grinchCells) return 'draw'
  return santaCells > grinchCells ? 'santa' : 'grinch'
}

export function nextTerritoryLeader(previous: Character, santaScore: number, grinchScore: number): Character {
  if (santaScore === grinchScore) return previous
  return santaScore > grinchScore ? 'santa' : 'grinch'
}
