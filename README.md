# Campus Wayfinder

Indoor and outdoor campus navigation for colleges, built for the CORS Hackathon 2026 (Smart Campus Navigation). RNSIT, Bengaluru is the first campus.

## Features

- Shortest-path routing with closed paths avoided
- College picker, with import of new campuses from OpenStreetMap
- One-tap destinations and a route drawn on the map
- Step-by-step voice guidance
- QR "You are here" posters that set the start point
- Admin screen to close and reopen paths
- Offline support for the app, campus data and previously planned routes
- Accuracy test screen with CSV export
- Indoor floor demo, campus assistant and canteen occupancy dashboard

## Run it

Needs Node.js.

```powershell
cd backend
npm install
npm start
```

Open http://localhost:3000. Run tests with `npm test` from `backend`.

## Settings

Copy `.env.example` to `backend/.env`. Never commit real values.

- `ADMIN_API_TOKEN`: required to close paths
- `SOI_CORS_*`: Survey of India CORS connection; check `/api/cors/status`

## Add a college

From the project folder, then restart the server:

```powershell
node scripts/import_campus.js --name "IIT Tirupati" --radius 800
```

Map data © OpenStreetMap contributors (ODbL).

## Known limits

- Map data is not surveyed, and the RNSIT boundary is an estimate.
- Indoor rooms and floor plans are sample data.
- Phones need HTTPS for location, voice checkpoints and offline use.
- Closures reset when the server restarts.
- Receiving CORS corrections does not by itself improve phone GPS; a compatible receiver must apply them.
- Accuracy with CORS has not been validated.

## More

- [Progress log](PROGRESS.md)
- [Technical documentation](documentation/)
