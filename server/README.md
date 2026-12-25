# Dayfly server

Serves the built app and the Swarm (hangout) API. Node 22 built-ins plus `selfsigned`.

    npm run build && npm start

| Variable | Default | |
|---|---|---|
| `PORT`, `HTTPS_PORT` | 4830, 4831 | Phones need HTTPS, because browsers only allow the camera there |
| `DATA_DIR` | `server/data` | Database, media and certificate (contains a private key, never commit it) |
| `DEMO` | local network only | `1` allows demo friends for everyone, `0` for nobody. `NODE_ENV=production` also turns them off |

## Endpoints
All need `Authorization: Bearer <token>` except health and identity. Errors are `{ "error": { "code", "message" } }`, codes from `NetErrorCode`.

| Method and path under `/api` | |
|---|---|
| `GET /health` | `{ ok, demo, lanUrls }`. `lanUrls` is filled only for local requests; use it for invite links |
| `POST /identity` `{ name }` | New device, or a rename when a valid token is sent |
| `POST /swarms` `{ title }` | Create |
| `GET /swarms/:code` | Current state, members only |
| `POST /swarms/:code/join`, `/leave`, `/end` | End is for the host. If the host leaves, the next member hosts |
| `PUT /swarms/:code/clips/:clientClipId?takenAt&durationMs&width&height` | Raw video body. Safe to repeat |
| `GET /swarms/:code/clips/:id/media` | Range requests supported |
| `DELETE /swarms/:code/clips/:id` | Own clips, after the end |
| `GET /swarms/:code/events` | SSE format, read with `fetch`. `swarm` = full state, `gone` = stop listening |
| `POST /swarms/:code/demo` | **Simulated** friends, using the stock samples |

Limits: 8 members, 15 s each, clips 1 to 5 s, MP4 or WebM, 30 MB per clip, 10 wrong codes a minute per device (40 per address).

## Storage and privacy
- SQLite holds names, swarms and clip details. Videos are plain, unencrypted files in `DATA_DIR/media/<code>/`.
- No accounts, email or location. Tokens are stored only as SHA-256 hashes and never appear in URLs.
- Only current members can see a swarm or its clips. Others get "not found".
- Everything in a swarm is deleted 48 hours after it was created, or as soon as the last real person leaves. Unused devices go after 30 days.
- Clips of someone who left stay in the film, with their name. They can remove them only while still a member, after the end.
- Personal days are never sent here. Only clips recorded in a swarm are.

## Before a real launch
- Real accounts and device recovery. Today, clearing browser data loses the identity.
- A public domain with a real certificate, and rate limits that understand the proxy in front.
- Object storage with signed URLs, encryption at rest, and a shared database and event bus. This is one process.
- Measure clip length on the server. It currently trusts the declared duration, within the size cap.
- Moderation, reporting, blocking, removing a member, age and privacy terms.
- Push notifications, for when a swarm ends or its film is ready.
