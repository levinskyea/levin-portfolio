# syntax=docker/dockerfile:1

# Production image for the portfolio (Next.js standalone output).
#   Build:  docker build -t levin-portfolio .
#   Run:    docker run --rm -p 3000:3000 levin-portfolio
#   Tests:  docker build --target test .   (lint + unit + HTTP route checks on Linux)

ARG NODE_VERSION=24.22.0

FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

# ---- Install dependencies from the lockfile ----
FROM base AS deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

# ---- Build ----
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ---- Optional verification stage (not part of the default image) ----
FROM builder AS test
# git is needed by the temp-repo tests in tests/unit/git.
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*
RUN npm run lint && npm test && npm run test:routes

# ---- Runtime: only the traced server, static assets, and public files ----
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0

COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static

# Run as the unprivileged user that ships with the official Node image.
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/robots.txt').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "server.js"]
