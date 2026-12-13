FROM oven/bun:1.4.2-alpine AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM oven/bun:1.4.2-alpine
ARG REVISION=development
LABEL org.opencontainers.image.source="https://github.com/rmstdope/kohaat" \
      org.opencontainers.image.revision="${REVISION}"
ENV NODE_ENV=production \
    REVISION=${REVISION} \
    PORT=8080 \
    DATA_DIR=/data \
    STATIC_DIR=/app/dist/client
WORKDIR /app
COPY --from=build /app/dist ./dist
# A new named volume inherits this directory's ownership on first mount.
RUN mkdir /data && chown 10001:10001 /data
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=5s --timeout=3s --retries=12 --start-period=5s \
  CMD ["bun", "/app/dist/server/healthcheck.js"]
CMD ["bun", "/app/dist/server/main.js"]
