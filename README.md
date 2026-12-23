# Santa vs Grinch: Territory Match

A timed single-player territory game built with Three.js, React, and TypeScript. Choose Santa or Grinch, then compete against the computer to claim the larger share of a winter town. Either side can take territory back; the closer character owns a cell when both are in range. Equal territory at time up is a draw.

## Play

```bash
npm install
npm run dev
```

Choose a character and one of three towns. Their matches last 88, 105, or 115 seconds.

## Controls

- Desktop: `WASD` or arrow keys to drive, `Esc` for the pause menu, `R` to replay the same town
- Mobile: drag the on-screen joystick

Battery, chargers, and unlimited boost have been removed. Collectible power ups are reserved for a later update.

## Checks

```bash
npm test
npm run lint
npm run build
```
