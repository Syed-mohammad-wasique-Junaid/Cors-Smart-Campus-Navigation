# Campus Wayfinder

Indoor and outdoor navigation for college campuses, built for the CORS Hackathon 2026 (Smart Campus Navigation). RNSIT, Bengaluru is the first campus, and other colleges can be imported from OpenStreetMap.

## Features

**Finding your way**
- Full-screen voice assistant that asks where you want to go, with typing as a fallback
- One-tap destinations and shortest-path routes drawn on the map
- Step-by-step voice guidance that advances at each checkpoint
- QR "You are here" posters that set the start point

**Campus management**
- College picker with separate search and routes for each campus
- Admin screen to close and reopen paths; closed paths show in red
- RNSIT routes stay inside an estimated campus boundary

**Reliability and validation**
- Offline support for the app, campus data and previously planned routes
- Accuracy test screen with CSV export
- Survey of India CORS connection with a status check

**Also included:** indoor floor demo, text campus assistant and canteen occupancy dashboard.

## Tech

Node.js and Express backend; plain HTML, CSS and JavaScript frontend; Leaflet with OpenStreetMap; A* and Dijkstra routing; deployed on Render.

## Run it

Needs Node.js.

```powershell
cd backend
npm install
npm start
```

Open http://localhost:3000. Run tests with `npm test` from `backend`.

## Deploy (Render web service)

- Root directory: leave empty
- Build command: `npm ci --prefix backend`
- Start command: `node backend/server.js`
- Environment variable: `ADMIN_API_TOKEN`

Free services sleep when idle, so open the link a few minutes before a demo.

## Settings

Copy `.env.example` to `backend/.env`. Never commit real values.

| Setting | Use |
|---|---|
| `ADMIN_API_TOKEN` | Required to close paths |
| `SOI_CORS_ENABLED` | `true` to connect to CORS |
| `SOI_CORS_HOST`, `SOI_CORS_PORT`, `SOI_CORS_MOUNTPOINT` | CORS server and data stream |
| `SOI_CORS_USER`, `SOI_CORS_PASSWORD` | CORS login |

Check the connection at `/api/cors/status`.

## Pages

| Page | Purpose |
|---|---|
| `/` | Map, directions and assistant |
| `/accuracy.html` | Record GPS error at known points |
| `/posters.html` | Printable QR posters |
| `/admin.html` | Close a path |

## Add a college

From the project folder, then restart the server:

```powershell
node scripts/import_campus.js --name "IIT Tirupati" --radius 800
```

Imported campuses are outdoor only. Map data © OpenStreetMap contributors (ODbL).

## Known limits

- Map data is not surveyed, and the RNSIT boundary is an estimate.
- Indoor rooms and floor plans are sample data.
- Imported colleges other than RNSIT may include roads outside campus.
- Location and offline use need HTTPS.
- Browsers may block the greeting sound until a tap. Voice input does not work in Brave.
- The assistant follows fixed rules; it is not an AI model.
- Closures reset when the server restarts.
- The CORS connection is untested against the live service, and accuracy with CORS is not validated.
- Receiving corrections does not improve phone GPS by itself; a compatible receiver must apply them.

## More

- [Progress log](PROGRESS.md)
- [Technical documentation](documentation/) (parts may be older than this README)
