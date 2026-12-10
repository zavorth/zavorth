# syntax=docker/dockerfile:1
#
# Zavorth — born-in-Docker (P8/S6). ONE canonical production image recipe.
#
# Shape (gated by ops/production/ProductionHardeningValidator):
#   - hardened build: exactly what `npm run build` needs, nothing else
#   - runtime: production artifacts + the declarative config the fail-closed
#     boot reads from disk (config/ — the channel catalog aborts the boot
#     when absent)
#   - non-root DEDICATED user (zavorth, uid 10001, no shell)
#   - dumb-init PID 1 + the production host supervisor (src/host.ts: worker
#     heartbeat, crash-repair with backups) as the container command
#   - healthcheck against the REAL route the runtime serves: /healthz
#     (zavorth-control legacy route service), never a route that belongs
#     to the separate Next.js ai-gateway surface
#
# Sibling sandbox boxes ("caixinhas irmãs") mount the host Docker socket
# through the OPT-IN override deploy/docker-compose.sandbox.yml — never by
# default: the socket is root-equivalent on the host.

FROM node:22-bookworm-slim AS build

WORKDIR /usr/src/app

# Reproducible dependency install (the lockfile is REQUIRED and therefore
# NOT excluded by .dockerignore).
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

# Exactly the build surface `npm run build` consumes:
# runtime:build (tsc over src + devtools) + surfaces:check (reads
# src surfaces through node_modules/typescript) + product:launchers:build
# (tsconfig.ops.json over the ops scripts).
COPY tsconfig.json tsconfig.base.json tsconfig.core.json tsconfig.ops.json ./
COPY src ./src
COPY devtools ./devtools
COPY scripts/check-surface-syntax.mjs scripts/setup-v3.ts scripts/ops-go.ts scripts/ops-doctor.ts ./scripts/

RUN npm run build && npm prune --omit=dev

# ── Runtime ──────────────────────────────────────────────────────────────────
FROM node:22-bookworm-slim AS runtime

# dumb-init for proper PID 1 signal handling (SIGTERM, SIGINT) + the
# dedicated non-root runtime user (no shell, no home writes outside /data).
RUN apt-get update \
  && apt-get install -y --no-install-recommends dumb-init \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd -g 10001 zavorth \
  && useradd -u 10001 -g zavorth -d /usr/src/app -s /usr/sbin/nologin zavorth

WORKDIR /usr/src/app

ENV NODE_ENV=production \
    ZAVORTH_PROFILE=ops \
    ZAVORTH_CAPABILITY_POLICY=ask-on-demand \
    ZAVORTH_ALLOW_STARTUP_INSTALL=false

# Production artifacts only (owned by the runtime user — no root-owned files
# inside the writable surface).
COPY --from=build --chown=zavorth:zavorth /usr/src/app/package.json /usr/src/app/package-lock.json ./
COPY --from=build --chown=zavorth:zavorth /usr/src/app/node_modules ./node_modules
COPY --from=build --chown=zavorth:zavorth /usr/src/app/dist ./dist

# Declarative runtime assets: the boot reads config/ cwd-relative and is
# fail-closed without the channel plugin catalog.
COPY --from=build --chown=zavorth:zavorth /usr/src/app/config ./config

# Persistent host-supervisor state (self-heal backups manifest etc.).
VOLUME ["/usr/src/app/data", "/usr/src/app/tmp", "/usr/src/app/memory"]

EXPOSE 33333

# The runtime serves /healthz on the web console port (the real route —
# verified in ZavorthControlLegacyRouteService).
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:33333/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Non-root, least privilege.
USER zavorth

ENTRYPOINT ["dumb-init", "--"]
# The production host supervisor (dist/src/host.js): forks the runtime worker
# (dist/src/index.js), keeps the heartbeat, repairs crashes with backups.
CMD ["node", "dist/src/host.js"]
