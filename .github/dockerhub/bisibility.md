# Bisibility

Open-source, self-hosted rank tracker. Track Google keyword positions for your
sites, with a REST API and a built-in MCP server for AI agents.

- Website: https://bisibility.com
- Self-hosting docs: https://bisibility.com/docs/self-hosting
- Source: https://github.com/CorgiCorner/bisibility
- Worker image: https://hub.docker.com/r/corgicorner/bisibility-worker

## Quick start

You need Docker Compose, Node.js, and an HTTPS reverse proxy.

    VERSION={{RELEASE_TAG}}
    BASE_URL="https://github.com/CorgiCorner/bisibility/releases/download/${VERSION}"
    curl -fLO "${BASE_URL}/compose.yaml"
    curl -fLO "${BASE_URL}/bisibility.env.example"
    curl -fLO "${BASE_URL}/generate-self-host-env.mjs"
    node generate-self-host-env.mjs --site-url https://rank.example.com
    docker compose --env-file .env -f compose.yaml up -d

Replace `https://rank.example.com` with your public address. The app listens on
`127.0.0.1:3000` for your proxy. Back up the generated `.env` file.

Sign-in codes go out by email. Set up an email provider in `.env`, then run the
last command again. Without one, only the first code appears in the server log.

To check rankings, connect DataForSEO or SerpApi in **Providers**. Scheduled checks
also need the worker image:
https://hub.docker.com/r/corgicorner/bisibility-worker

## MCP

The MCP server is built into this image:

    POST https://<host>/api/mcp
    Authorization: Bearer <your API key>

Discovery documents are served at `/.well-known/mcp.json`.

## Required environment

The quick start fills these in:

- `SITE_URL`, `BETTER_AUTH_URL` - your public address
- `DATABASE_URL`, `DIRECT_URL`, `POSTGRES_PASSWORD`
- `BETTER_AUTH_SECRET`, `BISIBILITY_SECRETS_KEY`

Full reference: https://bisibility.com/docs/self-hosting/configuration
