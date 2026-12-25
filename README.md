# Monsoon City

An original open-world multiplayer game that runs in the browser, on phones and computers.

Monsoon City is a made-up island city on a rainy coast. Ride bicycles, scooters, auto rickshaws, cars and boats, catch the loop-line train, take deliveries and fares, race through the streets, and climb across old-town rooftops. Storms roll in on a shared clock and flood the low streets. Everyone online shares one world, with live rounds every few minutes.

## What there is to do

- **Get around:** bicycle, scooter, auto rickshaw, hatchback, motorbike, hill jeep, sports car and boat, plus the loop-line local train and city buses. Upgrade the engine, tyres and turbo of the ones you own.
- **Work:** deliveries, auto and taxi fares (passengers ride along and tip for a smooth drive), street races and rooftop runs.
- **Live rounds** for everyone online every few minutes: Chor Police, Parcel Grab, Splash Race, Treasure Drop, Mango Rush and Flood Rush.
- **City life:** six neighbours with story errands, gully cricket you can bat at, football on Lal Maidan, fishing, kite fights from the rooftops, street food at every eatery, shrines with bells, pigeons that scatter round the market banyans, hawkers, traffic police, level crossings, stray dogs and cows.
- **Owning things:** rent a room, buy businesses that earn while you're away (your chai tapri appears in the street), hats and shirts other players can see.
- **Trouble:** near-miss bonuses in traffic, and police chases if a constable sees you knock someone down.
- **Weather on a shared clock:** drizzle, monsoon storms that flood the low streets, puddles, rainbows, morning mist, fireworks on dry evenings.
- **Progress:** XP and levels, daily challenges, 26 badges, a visit streak, a 'Things to try' list, a weekly leaderboard, and save codes to move progress between devices.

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
