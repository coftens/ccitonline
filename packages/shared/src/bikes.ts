export const BIKE_RULES = {
  collisionChance: .8,
  collisionRadius: 1,
  boardRadius: 2.5,
  idleMs: 10 * 60_000,
  passengerOffset: 1,
} as const;

/** Rear seat position in metres, using the packed direction order down/left/right/up. */
export function bikePassengerAt(x: number, y: number, direction: number) {
  const [dx, dy] = [[0, 1], [-1, 0], [1, 0], [0, -1]][direction & 3];
  return { x: x - dx * BIKE_RULES.passengerOffset, y: y - dy * BIKE_RULES.passengerOffset };
}
