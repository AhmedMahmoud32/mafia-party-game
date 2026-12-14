# Mafia Party Game

Egyptian Arabic multiplayer Mafia party game built with Express and Socket.IO.

## Run locally
1. Install Node.js 18 or newer.
2. Extract this project.
3. In the project folder run:
   ```bash
   npm install
   npm start
   ```
4. Open http://localhost:3000

## Deploy
Deploy the repository as a Node.js web service on Railway or Render. Set the start command to `npm start`. The app listens on `process.env.PORT` and binds to `0.0.0.0`.

## Important prototype notes
- Rooms are stored in server memory and are lost when the server restarts.
- For production, add persistent room/session storage, reconnection support, rate limiting, stronger validation, and a full gameplay audit.
- This is a playable multiplayer room/lobby prototype; expand the voting/game phases before treating it as a finished commercial game.
