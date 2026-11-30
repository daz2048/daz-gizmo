FROM node:26-bookworm-slim

WORKDIR /repo

COPY package.json package-lock.json .nvmrc bootstrap ./
COPY apps/web/package.json apps/web/package.json
COPY packages/core/package.json packages/core/package.json
COPY tools/gizmo-export/package.json tools/gizmo-export/package.json
COPY scripts/lib/setup.sh scripts/lib/setup.sh
COPY scripts/bootstrap/verify-browsers.mjs scripts/bootstrap/verify-browsers.mjs

RUN ./bootstrap --with-deps
RUN ./bootstrap --check
