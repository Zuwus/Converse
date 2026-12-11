FROM node:22-trixie-slim AS build

WORKDIR /workspace

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/media-core/package.json packages/media-core/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/storage/package.json packages/storage/package.json
COPY workers/media-worker/package.json workers/media-worker/package.json

RUN npm ci

COPY packages/media-core packages/media-core
COPY packages/shared packages/shared
COPY packages/storage packages/storage
COPY workers/media-worker workers/media-worker

RUN npm run build --workspace=@converse/shared \
  && npm run build --workspace=@converse/media-core \
  && npm run build --workspace=@converse/storage \
  && npm run build --workspace=@converse/media-worker \
  && npm prune --omit=dev

FROM node:22-trixie-slim AS runtime

RUN apt-get update \
  && apt-get install --yes --no-install-recommends ffmpeg libraw-bin \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /workspace

ENV NODE_ENV=production
ENV STORAGE_PROVIDER=supabase

COPY --from=build /workspace/package.json ./package.json
COPY --from=build /workspace/node_modules ./node_modules
COPY --from=build /workspace/packages/media-core/package.json ./packages/media-core/package.json
COPY --from=build /workspace/packages/media-core/dist ./packages/media-core/dist
COPY --from=build /workspace/packages/shared/package.json ./packages/shared/package.json
COPY --from=build /workspace/packages/shared/dist ./packages/shared/dist
COPY --from=build /workspace/packages/storage/package.json ./packages/storage/package.json
COPY --from=build /workspace/packages/storage/dist ./packages/storage/dist
COPY --from=build /workspace/workers/media-worker/package.json ./workers/media-worker/package.json
COPY --from=build /workspace/workers/media-worker/dist ./workers/media-worker/dist

CMD ["node", "workers/media-worker/dist/bootstrap.js"]
