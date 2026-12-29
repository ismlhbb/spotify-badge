# Spotify now playing badge

Cloudflare Pages Worker that renders the currently playing Spotify track as an SVG badge.

```html
<img src="https://spotify-badge.ismlhbb.xyz/api/now-playing.svg" width="540" height="52" alt="now playing">
```

## Endpoints

- `/api/now-playing.svg` — SVG badge (cover embedded as base64)
- `/api/now-playing` — JSON track payload
- `/api/auth` — Spotify OAuth helper to obtain a refresh token

## Environment

Set these as Cloudflare Pages secrets/variables for the `spotify-badge` project:

- `SPOTIFY_CLIENT_ID`
- `SPOTIFY_CLIENT_SECRET`
- `SPOTIFY_REFRESH_TOKEN`
- `API_CORS_HOST` (optional, for JSON endpoint)
- `SPOTIFY_REDIRECT_URI` (optional, defaults to `https://<host>/api/auth`)

If the Spotify variables are missing, `/api/now-playing.svg` renders the idle “Not playing / Spotify” badge.

## Development

```bash
npm install
npm run build
npx wrangler pages dev dist
```

## Deploy

Cloudflare Pages Git integration builds with `npm run build` and publishes `./dist`.
