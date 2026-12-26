FROM node:22.23.4-alpine AS deps
# Keep the project root distinct from the app/ route directory. A /app root
# makes production module identities collide for app/layout.tsx and app/app/layout.tsx.
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY scripts/deploy ./scripts/deploy
COPY scripts/generate/generate-client-if-schema.mjs ./scripts/generate/generate-client-if-schema.mjs
COPY scripts/generate/root-postinstall.mjs ./scripts/generate/root-postinstall.mjs
# Pin npm to the version that generated package-lock.json so `npm ci` resolves the
# identical dependency tree (the base image's bundled npm can differ and reject the lockfile).
RUN --mount=type=cache,target=/root/.npm npm install -g npm@10.9.3 && npm ci

FROM deps AS cli-bundles
# Self-contained prisma CLI tree for the runner image: platform deploy hooks (Railway
# preDeployCommand, Fly release_command) execute in the final image, where copying only
# node_modules/prisma and node_modules/@prisma is not enough - the CLI's transitive
# dependencies (effect, c12, ...) live at the node_modules root. Versions mirror the
# lockfile-resolved ones so the bundle cannot drift from the app.
RUN --mount=type=cache,target=/root/.npm npm install --prefix /migrate-cli --no-save --no-audit --no-fund \
  prisma@"$(node -p "require('./node_modules/prisma/package.json').version")" \
  @prisma/config@"$(node -p "require('./node_modules/@prisma/config/package.json').version")"
# Postgres driver closure for the seed scripts (prisma/seed.ts, scripts/admin/
# seed-instance-admin.ts): the Next standalone trace does not surface pg's transitive
# dependencies (postgres-array, ...) at the node_modules root, so the seeds cannot resolve
# them in the runner image. Same lockfile-pinned-prefix pattern as migrate-cli above; the
# closure is merged into the runner's node_modules, where ESM resolution from
# /workspace/prisma/seed.ts finds it.
RUN --mount=type=cache,target=/root/.npm npm install --prefix /seed-cli --no-save --no-audit --no-fund \
  pg@"$(node -p "require('./node_modules/pg/package.json').version")" \
  @prisma/adapter-pg@"$(node -p "require('./node_modules/@prisma/adapter-pg/package.json').version")" \
  @paralleldrive/cuid2@"$(node -p "require('./node_modules/@paralleldrive/cuid2/package.json').version")"

# Operator commands execute the lib/ source graph, outside Next's bundled routes.
# Retain the complete production dependency closure from the same frozen install;
# copying individual bundled-away packages misses their later runtime imports.
FROM deps AS operator-runtime
RUN npm prune --omit=dev --no-audit --no-fund

# Starts from the installed dependencies: copying node_modules between stages takes a minute or more.
FROM deps AS builder
ARG APP_REVISION
ARG APP_VERSION
ARG SENTRY_RELEASE
ARG NEXT_PUBLIC_DOCS_URL=https://bisibility.com/docs
# Published images leave this empty, so their build checks types itself.
ARG CI_TYPES_CHECKED_SEPARATELY
# Published images leave this empty, so one worker renders the static pages.
ARG NEXT_BUILD_CPUS
ENV APP_REVISION=$APP_REVISION \
  APP_VERSION=$APP_VERSION \
  SENTRY_RELEASE=$SENTRY_RELEASE \
  NEXT_PUBLIC_DOCS_URL=$NEXT_PUBLIC_DOCS_URL \
  NEXT_BUILD_MEMORY_CAPPED=1 \
  NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN npm run db:download-rds-ca \
  && npx prisma generate \
  && npm run ci:build

FROM builder AS migrate
ARG CORGICORNER_EPHEMERAL=0
LABEL corgicorner.ephemeral="${CORGICORNER_EPHEMERAL}"
ENV NODE_ENV=production

USER node

CMD ["npm", "run", "db:migrate"]

FROM node:22.23.4-alpine AS runner-base
ARG APP_REVISION
ARG APP_VERSION
ARG SENTRY_RELEASE
ARG CORGICORNER_EPHEMERAL=0

LABEL org.opencontainers.image.title="bisibility" \
  org.opencontainers.image.description="Open-source search visibility platform" \
  org.opencontainers.image.source="https://github.com/CorgiCorner/bisibility" \
  org.opencontainers.image.licenses="AGPL-3.0-only" \
  org.opencontainers.image.version="${APP_VERSION}" \
  org.opencontainers.image.revision="${APP_REVISION}" \
  corgicorner.ephemeral="${CORGICORNER_EPHEMERAL}"

WORKDIR /workspace
ENV APP_VERSION=${APP_VERSION} \
  APP_REVISION=${APP_REVISION} \
  SENTRY_RELEASE=${SENTRY_RELEASE} \
  NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

# The largest layer. It does not depend on the app build, so it can be copied and exported while that runs.
COPY --from=operator-runtime --chown=nextjs:nodejs /workspace/node_modules ./node_modules

FROM runner-base AS runner
COPY --from=builder --chown=nextjs:nodejs /workspace/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /workspace/.next/static ./.next/static
# Next standalone does not carry public/, so static assets served by the app itself
# (the flag sprite, setup media, brand files) have to be copied in explicitly.
COPY --from=builder --chown=nextjs:nodejs /workspace/public ./public
# Next standalone's package manifest does not retain operator scripts. Railway
# and Fly invoke npm run db:migrate in this image, so keep the repository
# manifest that defines the frozen entrypoint.
COPY --from=builder --chown=nextjs:nodejs /workspace/package.json ./package.json
COPY --from=builder --chown=nextjs:nodejs /workspace/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder --chown=nextjs:nodejs /workspace/node_modules/prisma ./node_modules/prisma
COPY --from=cli-bundles --chown=nextjs:nodejs /migrate-cli/node_modules ./migrate-cli/node_modules
# The Prisma 7 CLI loads prisma.config.ts, whose imports (prisma/config -> effect,
# dotenv/config) resolve relative to the CONFIG FILE location. Keeping a copy of the
# config and schema inside migrate-cli/ makes them resolve from the bundle's own
# node_modules; the deploy hooks pass --config migrate-cli/prisma.config.ts.
COPY --from=builder --chown=nextjs:nodejs /workspace/prisma.config.ts ./migrate-cli/prisma.config.ts
COPY --from=builder --chown=nextjs:nodejs /workspace/prisma ./migrate-cli/prisma
COPY --from=builder --chown=nextjs:nodejs /workspace/prisma ./prisma
# Make the seed scripts runnable in THIS image: prisma/seed.ts imports the lib/ tree and
# the @prisma/adapter-pg driver stack, and the scripts/admin utilities import pg.
# The standalone trace ships neither the lib/ sources nor pg's transitive dependencies at
# the node_modules root, so both are added explicitly: the /seed-cli closure (lockfile-
# pinned in the cli-bundles stage) merges into node_modules, lib/ and the admin script come from
# the builder. Verified: without the closure the demo seed fails on
# "Cannot find package 'postgres-array'".
COPY --from=cli-bundles --chown=nextjs:nodejs /seed-cli/node_modules ./node_modules
COPY --from=builder --chown=nextjs:nodejs /workspace/lib ./lib
# Railway and Fly execute db:migrate in this final image. The wrapper selects
# the packaged Prisma CLI/config above, applies schema changes, runs data
# migrations, then applies the guarded schema contracts.
COPY --from=builder --chown=nextjs:nodejs /workspace/scripts/deploy/migrate.ts ./scripts/deploy/migrate.ts
COPY --from=builder --chown=nextjs:nodejs /workspace/scripts/deploy/postgres-version.ts ./scripts/deploy/postgres-version.ts
COPY --from=builder --chown=nextjs:nodejs /workspace/scripts/deploy/staged-data-migrations.ts ./scripts/deploy/staged-data-migrations.ts
COPY --from=builder --chown=nextjs:nodejs /workspace/scripts/deploy/pre-data-migrations.ts ./scripts/deploy/pre-data-migrations.ts
COPY --from=builder --chown=nextjs:nodejs /workspace/scripts/deploy/completed-data-migrations.ts ./scripts/deploy/completed-data-migrations.ts
COPY --from=builder --chown=nextjs:nodejs /workspace/scripts/deploy/accounting-cutover-preflight.ts ./scripts/deploy/accounting-cutover-preflight.ts
COPY --from=builder --chown=nextjs:nodejs /workspace/scripts/data-migrations ./scripts/data-migrations
COPY --from=builder --chown=nextjs:nodejs /workspace/scripts/ops/closeout-historical-finances.ts ./scripts/ops/closeout-historical-finances.ts
COPY --from=builder --chown=nextjs:nodejs /workspace/scripts/ops/closeout-unknown-cost.ts ./scripts/ops/closeout-unknown-cost.ts
COPY --from=builder --chown=nextjs:nodejs /workspace/scripts/ops/locked-verification.ts ./scripts/ops/locked-verification.ts
COPY --from=builder --chown=nextjs:nodejs /workspace/scripts/ops/provider-secret-rotation.ts ./scripts/ops/provider-secret-rotation.ts
COPY --from=builder --chown=nextjs:nodejs /workspace/scripts/ops/rotate-provider-secrets.ts ./scripts/ops/rotate-provider-secrets.ts
COPY --from=builder --chown=nextjs:nodejs /workspace/scripts/admin/seed-instance-admin.ts ./scripts/admin/seed-instance-admin.ts
COPY --from=builder --chown=nextjs:nodejs /workspace/scripts/admin/reset-two-factor.ts ./scripts/admin/reset-two-factor.ts

USER nextjs
EXPOSE 3000
ENV PORT=3000

CMD ["node", "server.js"]
