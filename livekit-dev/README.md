# PulseChat — LiveKit local development

This folder starts a **self-hosted LiveKit server on your own computer** for development and testing. It does not require LiveKit Cloud or a paid VPS.

## Requirements

- Docker Desktop with Docker Compose enabled (Windows/macOS), or Docker Engine + Compose plugin (Linux).
- A computer with virtualization enabled and enough free memory.
- Ports 7880/TCP, 7881/TCP and 7882/UDP available locally.

## Start

From this folder, run:

```bash
docker compose up -d
docker compose logs -f livekit
```

The local server listens at:

- WebSocket/API: `ws://localhost:7880`
- WebRTC fallback: TCP `7881`
- WebRTC media: UDP `7882`

Development credentials (local only):

- API key: `devkey`
- API secret: `secret`

These credentials are intentionally simple for local development only. Never use them on a public server, in production, or in browser code.

## Stop

```bash
docker compose down
```

## Important limitations

- This server is reachable only from the computer running Docker by default.
- To test from a phone on the same Wi-Fi, the server must be bound/reachable through the computer's LAN address, the firewall must allow the ports, and the web app must be served in a browser secure context. Do not expose this development server directly to the public Internet.
- Supabase still needs a trusted backend function to create short-lived LiveKit access tokens. The API secret must remain in Supabase secrets and must never be sent to the browser.
- This local setup is a development milestone, not a production deployment. Public use requires a domain, HTTPS/WSS, firewall configuration, TURN planning and a properly secured host.
- The LiveKit image uses the upstream `latest` tag for convenient local experimentation. Pin a tested release before production deployment.

Official references:
- https://docs.livekit.io/transport/self-hosting/deployment/
- https://docs.livekit.io/transport/self-hosting/ports-firewall/
