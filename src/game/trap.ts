export const TRAP_TRIGGER_RADIUS = 8

interface Position { x: number; z: number }

export function trapTriggered(
  trap: Position & { ownerClear: boolean },
  santa: Position,
  grinch: Position,
  elves: Position[],
): boolean {
  const inside = (actor: Position) => Math.hypot(actor.x - trap.x, actor.z - trap.z) <= TRAP_TRIGGER_RADIUS
  return inside(santa) || (trap.ownerClear && inside(grinch)) || elves.some(inside)
}
