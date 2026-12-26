# Bisibility worker

This image contains the Bisibility Temporal worker only. It contains no Temporal
server and never falls back to a local server when the configured endpoint fails.

The worker runs scheduled rank checks, alert delivery, and maintenance jobs for
`corgicorner/bisibility`. It does not work on its own.

- Web image: https://hub.docker.com/r/corgicorner/bisibility
- Website: https://bisibility.com
- Self-hosting docs: https://bisibility.com/docs/self-hosting
- Source: https://github.com/CorgiCorner/bisibility

## Quick start

Set up the web image first. Download `compose.yaml`, `compose.worker.yaml`, and
`compose.temporal.yaml` from the {{RELEASE_TAG}} release into the same directory,
then start everything with the bundled Temporal server:

    docker compose --env-file .env \
      -f compose.yaml -f compose.worker.yaml -f compose.temporal.yaml up -d

## How it works

The Temporal server keeps the list of jobs; this worker runs them. If the worker
cannot reach a Temporal server, no scheduled job runs.

## Required environment

The bundled setup fills in the Temporal values.

- `DATABASE_URL` - the same PostgreSQL instance as the web service
- `BISIBILITY_SECRETS_KEY` - must be identical to the web service; it decrypts
  stored provider credentials
- `SCHEDULER_DRIVER=temporal`
- `TEMPORAL_ADDRESS`, `TEMPORAL_NAMESPACE`, `TEMPORAL_TASK_QUEUE`, and
  `TEMPORAL_ALERT_DELIVERY_TASK_QUEUE` - the same values as on the web service

`TEMPORAL_ADDRESS` can point at Temporal Cloud or your own Temporal server. First
create the namespace there and add four search attributes of type Keyword:
`keywordId`, `projectId`, `provider`, and `runId`. Without them, the worker does
not start. See https://bisibility.com/docs/self-hosting/temporal

For Temporal Cloud, set `TEMPORAL_API_KEY`; `TEMPORAL_TLS=auto` then enables TLS.
A custom `TEMPORAL_ADDRESS` alone does not enable TLS. For a TLS-enabled
self-hosted endpoint without an API key, set `TEMPORAL_TLS=true`.
