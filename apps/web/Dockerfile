FROM node:24.18.0-alpine AS builder

WORKDIR /app

ARG VITE_PUBLIC_API_URL
ARG VITE_NEWRELIC_BROWSER_ACCOUNT_ID
ARG VITE_NEWRELIC_BROWSER_APP_ID
ARG VITE_NEWRELIC_BROWSER_KEY
ARG VITE_GOOGLE_MAPS_API_KEY

ENV TURBO_TELEMETRY_DISABLED=1 \
    VITE_PUBLIC_API_URL=${VITE_PUBLIC_API_URL} \
    VITE_NEWRELIC_BROWSER_ACCOUNT_ID=${VITE_NEWRELIC_BROWSER_ACCOUNT_ID} \
    VITE_NEWRELIC_BROWSER_APP_ID=${VITE_NEWRELIC_BROWSER_APP_ID} \
    VITE_NEWRELIC_BROWSER_KEY=${VITE_NEWRELIC_BROWSER_KEY} \
    VITE_GOOGLE_MAPS_API_KEY=${VITE_GOOGLE_MAPS_API_KEY}

RUN test -n "$VITE_PUBLIC_API_URL"

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY patches ./patches
COPY scripts ./scripts
COPY packages ./packages
COPY services/proactivity ./services/proactivity
COPY services/api ./services/api
COPY apps/web ./apps/web
COPY tsconfig.base.json ./
COPY tsconfig.profiles ./tsconfig.profiles
COPY tsconfig.json ./

# Org packages (@ponti-studios/*) resolve from GitHub Packages, which needs a
# token for metadata fetches too (pnpm's trust policy reads packuments for the
# whole lockfile, even entries outside the filtered graph). CI and Fly pass it
# as a build secret; without it, only npmjs packages resolve.
RUN --mount=type=secret,id=gh_packages_token \
    npm install -g pnpm@11.23.0 && \
    if [ -f /run/secrets/gh_packages_token ]; then \
      echo "//npm.pkg.github.com/:_authToken=$(cat /run/secrets/gh_packages_token)" >> ~/.npmrc; \
    fi && \
    pnpm install --frozen-lockfile --filter @hominem/web...

# react-router build bundles all @hominem/* packages into build/server and build/client
RUN pnpm --filter @ponti-studios/auth build
RUN pnpm --filter @hominem/web run build
RUN pnpm --filter @hominem/web --prod deploy /app/deploy

FROM node:24.18.0-alpine AS server

WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000

RUN apk add --no-cache ca-certificates curl && \
    addgroup -g 1001 webuser && \
    adduser -D -u 1001 -G webuser -s /sbin/nologin -h /app webuser

COPY --from=builder --chown=webuser:webuser /app/deploy ./
COPY --from=builder --chown=webuser:webuser /app/apps/web/build ./build

USER webuser

EXPOSE 3000

# Fly sets PORT (often 8080), which react-router-serve reads from the
# environment.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD curl -f -s -m 2 http://localhost:${PORT:-3000}/ || exit 1

CMD ["node_modules/.bin/react-router-serve", "./build/server/index.js"]
