# The build is the same for every processor, so it runs on the machine's own.
FROM --platform=$BUILDPLATFORM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
# Cache the full install (dev + prod) for the build stage.
RUN npm ci

FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# Production dependencies only: half the node_modules, copied without devDependencies.
FROM --platform=$BUILDPLATFORM node:24-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DATABASE_PATH=/data/sentes.db BODY_SIZE_LIMIT=8M TZ=Europe/Paris
RUN mkdir /data && chown node:node /data && chmod 700 /data
COPY --from=build --chown=node:node /app/build ./build
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./
# Reverse proxies reuse idle connections for up to 90 s. Node closes them after 5 s by default,
# and a request sent at that moment comes back as a 502.
ENV KEEP_ALIVE_TIMEOUT=95 HEADERS_TIMEOUT=100
# Shown in the settings. Only published versions are built with CHANNEL=stable.
ARG CHANNEL=experimental SOURCE_COMMIT=
ENV CHANNEL=$CHANNEL SOURCE_COMMIT=$SOURCE_COMMIT
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s CMD wget -qO- http://127.0.0.1:3000/sante || exit 1
# Small young generation: a quarter less memory at rest, for the same speed.
# Capped old generation: five years of outings peaked at 575 MB uncapped, 287 MB with this
# cap, and 128 MB crashed on the habits map. A FIT import unzips up to 64 MB on top.
CMD ["node", "--max-old-space-size=256", "--max-semi-space-size=2", "--disable-warning=ExperimentalWarning", "build"]
