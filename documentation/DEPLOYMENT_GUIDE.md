# Deployment Guide

## 1. Local Development Deployment
1. Configure environment variables:
   - Copy `.env.example` to `.env`.
   - Keep `SOI_CORS_ENABLED=false` unless you have approved Survey of India CORS credentials.
   - Set `ADMIN_API_TOKEN` if exposing `/api/closures` publicly.
2. Install backend dependencies:
   ```powershell
   cd backend
   npm install
   ```
3. Start server:
   ```powershell
   npm start
   ```
   Server binds to `process.env.PORT || 3000` and serves both `/` (Navigation SPA) and `/canteen.html` (Smart Canteen Dashboard) alongside `/api/*` and WebSockets.

## 2. Production Hosting (Render / Railway / VPS / Docker)
- **Root / Build directory:** `backend`
- **Start command:** `npm start` (`node server.js`)
- **Health check path:** `/health`
- **Required HTTPS:** Browser Geolocation (`navigator.geolocation`) and Camera QR (`navigator.mediaDevices.getUserMedia`) require **HTTPS** in production (or `localhost` during local testing).
- **CSP Headers:** `backend/server.js` configures Helmet CSP for `'self'`, MapLibre CDN (`unpkg.com`), OSM tiles, Google Fonts, and `ws:`/`wss:` WebSockets. Update `connectSrc`/`imgSrc` if you switch to a custom tile provider.

## 3. PostgreSQL + PostGIS Provisioning (Optional Upgrade)
1. Provision a PostgreSQL instance with `postgis` enabled.
2. Apply [`database/schema.sql`](../database/schema.sql):
   ```bash
   psql "$DATABASE_URL" -f database/schema.sql
   ```
3. Configure `DATABASE_URL` in `.env` and swap/extend `CampusRepository` with a `pg` pool adapter once verified campus survey data is ready for persistence.

