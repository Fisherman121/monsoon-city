# Monsoon City

An original open-world multiplayer game that runs in the browser, on phones and computers.

Monsoon City is a made-up island city on a rainy coast. Ride bicycles, scooters, auto rickshaws, cars and boats, catch the loop-line train, take deliveries and fares, race through the streets, and climb across old-town rooftops. Storms roll in on a shared clock and flood the low streets. Everyone online shares one world, with live rounds every few minutes.

## Play

Open the game link, type a name and press Play. No install or account.

**Computer:** WASD to move or drive, mouse to look, Shift to sprint or turbo, Space to jump or handbrake, E to get in and out or use things, M map, P phone, T chat.

**Phone:** left thumbstick to move, swipe on the right to look, buttons for jump, get in and sprint.

## How it works

- `shared/` builds the whole city from one seed (roads, buildings, trains, weather), so clients and server agree without sending map data.
- `client/` is the Three.js game, bundled with Vite. Everything (textures, signs, sound) is generated at runtime, so the download stays small.
- `server/` is a Node WebSocket server: public worlds of up to 40 players, chat, passenger seats, live rounds and a weekly leaderboard. Set `DATABASE_URL` (Postgres) to keep the leaderboard across restarts.

## Develop

```
npm install
npm run build && npm start   # game and server on http://localhost:8080
npm run dev                  # client with hot reload on :5173 (start the server too)
npm test
```
