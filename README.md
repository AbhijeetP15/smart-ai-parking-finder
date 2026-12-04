# Smart Parking Finder

Find parking near you on a live map. Each lot shows how many spots are free, how full it's likely to be in 30 minutes, and how far away it is, with one tap to get directions.

| | |
|---|---|
| **Live app** | https://smart-ai-parking-finder.vercel.app |
| **API** | https://smart-parking-backend-q2dz.onrender.com ([health](https://smart-parking-backend-q2dz.onrender.com/health)) |

The backend runs on Render's free plan and sleeps when idle, so the first search after a quiet spell can take up to a minute while it wakes. The app tells you when that's happening.

## Features

- **Map-first UI.** Every nearby lot is a pin coloured by availability (green, amber, red) with its free-spot count on it.
- **Search anywhere.** Look up an address or place, use your current location, or pan the map and hit *Search this area*.
- **Filters.** Availability, free-to-park only, name search, radius (0.5–5 mi), sort by distance or free spots.
- **30-minute forecast.** Each lot shows whether spots are opening up or filling, with a confidence score.
- **Lot details.** Cost, access restrictions, operator and opening hours from OpenStreetMap, plus Google Maps directions.
- **Works on phones.** Map and list views with a bottom sheet for the selected lot. Supports dark mode.

## How the data works

Lot locations, names, capacity and details come from **OpenStreetMap** via the Overpass API. OpenStreetMap doesn't publish live occupancy, so availability for those lots is **estimated**. The estimate is a deterministic model of typical demand: busier late mornings and early afternoons, quieter at night and on weekends. Each lot gets its own bias, and the numbers stay stable for 15 minutes at a time. The UI labels these numbers as estimates. Confidence is lower when OpenStreetMap doesn't list a lot's capacity.

The backend also keeps a few **demo lots in MongoDB** with simulated sensor updates over Socket.io. Those lots get predictions from their recorded history: the same weekday and hour, blended with the current count and the recent trend.

## Architecture

```mermaid
flowchart LR
  U[Browser<br/>Angular + Leaflet] -->|search a place| N[Nominatim]
  U -->|tiles| T[OpenStreetMap tiles]
  U -->|REST /api| B[Express API<br/>Render]
  U <-->|Socket.io updates| B
  B -->|parking query, cached| O[Overpass API<br/>mirrors with fallback]
  B <--> M[(MongoDB Atlas<br/>demo lots + history)]
  S[Simulator] -->|sensor updates| M
```

1. The frontend geocodes a search with Nominatim, then asks the API for lots around that point.
2. The API queries Overpass for `amenity=parking` within the radius. It tries each mirror in turn, caches area results for 10 minutes, and adds an availability estimate and a 30-minute forecast to every lot.
3. Demo lots live in MongoDB. The simulator updates them every 30 seconds and pushes changes to open browsers over Socket.io.

## Tech stack

| Part      | Stack |
|-----------|-------|
| Frontend  | Angular 22 (standalone components, signals, zoneless), Leaflet, Vitest |
| Backend   | Node 22 (20+ supported), Express, helmet, express-rate-limit, Mongoose, Socket.io, Jest + Supertest |
| Data      | OpenStreetMap Overpass API, Nominatim geocoding, MongoDB |
| Hosting   | Vercel (frontend), Render (backend), MongoDB Atlas |

```
backend/
  server.js              entry point: wires Mongo, Socket.io, simulator
  src/app.js             Express app (no listen, so it's testable)
  src/routes/            REST routes
  src/services/          overpass client, availability estimator, predictor
  src/middleware/        API key guard, input validation
  test/                  Jest + Supertest
frontend/
  src/app/finder/        map + list page, signal store, Leaflet map component
  src/app/lot-detail/    lot detail page
  src/app/core/          API client, geocoding, geo + availability helpers
```

## Running locally

You need Node 22+ and MongoDB (local, Docker, or a free Atlas cluster).

```bash
# MongoDB, if you don't have one running
docker run -d -p 27017:27017 --name parking-mongo mongo:7

# Backend (http://localhost:3000)
cd backend
cp .env.example .env
npm install
npm start

# Frontend (http://localhost:4200), in a second terminal
cd frontend
npm install
npm start
```

The backend seeds the demo lots and a week of history on first start.

### Tests

```bash
cd backend && npm test     # Jest + Supertest
cd frontend && npm test    # Vitest
```

CI runs both test suites and the production build on every pull request.

## API

| Method | Path | Description |
|--------|------|-------------|
| GET | `/` | Service name, status and endpoint list |
| GET | `/health` | Health check (used by Render) |
| GET | `/api/parking-lots/real?lat=&lng=&radius=` | OpenStreetMap lots around a point (radius in metres, 100–20000) |
| GET | `/api/parking-lots/real/:id` | One OpenStreetMap lot (`osm-<id>`) |
| GET | `/api/parking-lots` | Demo lots with predictions |
| GET | `/api/parking-lots/:id` | One demo lot |
| GET | `/api/parking-lots/:id/predict?minutes=` | Prediction for a demo lot |
| GET | `/api/parking-lots/:id/history?limit=` | Recorded history for a demo lot |
| GET | `/api/stats` | Totals across demo lots |
| POST | `/api/parking-lots` | Create a demo lot. Needs an API key |
| PUT | `/api/parking-lots/:id` | Update a demo lot and broadcast it over Socket.io. Needs an API key |

Write routes need `x-api-key: <API_KEY>` or `Authorization: Bearer <API_KEY>`. If `API_KEY` isn't set, the API is read-only.

### Backend environment

| Variable | Default | Purpose |
|----------|---------|---------|
| `PORT` | `3000` | HTTP port |
| `MONGODB_URI` | `mongodb://localhost:27017/smart_parking` | MongoDB connection |
| `CORS_ORIGIN` | `*` | Allowed origins, comma-separated. `*` wildcards are allowed, e.g. `https://app-*-team.vercel.app` |
| `API_KEY` | unset | Turns on write routes |
| `SIMULATE` | `true` | Run the demo-lot simulator |
| `OVERPASS_URL` | built-in mirror list | Overpass endpoint(s) to use instead, comma-separated, tried in order |
| `APP_URL` | the Vercel URL | Sent in the Overpass User-Agent and Referer. Overpass rejects requests without them |

The frontend has no environment variables. The API URL is set in `frontend/src/environments/environment.ts` (local) and `environment.prod.ts` (production).

## Deploying

The live app uses three free services. Pushing to `main` redeploys both the frontend and the backend.

### MongoDB Atlas

1. Create a free cluster and a database user. Use a password with only letters and numbers, so it doesn't need URL-encoding in the connection string.
2. Under **Network Access**, allow `0.0.0.0/0`. Render's free plan has no fixed outbound IP.
3. Copy the connection string and add the database name before the `?`:
   `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/smart_parking?retryWrites=true&w=majority`

### Backend on Render

The service is defined in [`render.yaml`](render.yaml) as `smart-parking-backend` (Node 22, root `backend`, health check `/health`, auto-deploy on).

1. In Render, choose **New → Blueprint** and pick this repo. Render creates the service from `render.yaml`.
2. In the service's **Environment** tab, set `MONGODB_URI` to the Atlas string. Set `API_KEY` too if you want the write routes.
3. If your frontend lives on a different domain, update `CORS_ORIGIN` in `render.yaml`. It already allows the production site and Vercel preview URLs.

If the service shows as suspended or a deploy fails with `bad auth`, check the Atlas user's password and the `MONGODB_URI` value first.

### Frontend on Vercel

1. Import the repo and set the **Root Directory** to `frontend`. [`frontend/vercel.json`](frontend/vercel.json) sets the build output and SPA rewrites.
2. Point `apiUrl` in `frontend/src/environments/environment.prod.ts` at your Render URL.

Vercel builds a preview for every pull request.

## License

Apache 2.0. See [LICENSE](LICENSE).
