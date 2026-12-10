FROM node:22-bookworm

# API + a self-contained PostgreSQL instance for the first container release.
# Debian's PostgreSQL works with the cube/earthdistance/pgcrypto extensions.
RUN apt-get update \
    && apt-get install -y --no-install-recommends postgresql postgresql-contrib \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install workspace dependencies before copying the full source tree.
COPY package.json package-lock.json ./
COPY packages/domain/package.json packages/domain/package.json
COPY services/api/package.json services/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci

COPY . .
RUN npm run build -w @nego/domain && npm run build -w @nego/api
RUN npm prune --omit=dev
RUN chmod +x infrastructure/docker/start-api.sh

ENV NODE_ENV=production \
    DATABASE_URL=postgresql://nego:nego@127.0.0.1:5432/nego \
    OTP_DEV_MODE=true

EXPOSE 3000
CMD ["bash", "infrastructure/docker/start-api.sh"]
