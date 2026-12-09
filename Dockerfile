FROM node:26-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN npm install --global pnpm@11.22.0
WORKDIR /app

FROM base AS dependencies
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY frontend/package.json frontend/package.json
COPY backend/package.json backend/package.json
COPY backend/database/package.json backend/database/package.json
COPY backend/domain/package.json backend/domain/package.json
COPY frontend/i18n/package.json frontend/i18n/package.json
COPY backend/services/package.json backend/services/package.json
COPY frontend/ui/package.json frontend/ui/package.json
RUN pnpm install --frozen-lockfile

FROM dependencies AS development
COPY --chown=node:node . .
RUN pnpm db:generate
USER node
CMD ["pnpm", "--filter", "@qllh/web", "dev"]

FROM dependencies AS build
COPY . .
RUN pnpm build

FROM build AS tools
USER node
CMD ["pnpm", "db:migrate"]

FROM node:26-bookworm-slim AS web
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build --chown=node:node /app/frontend/.next/standalone ./
COPY --from=build --chown=node:node /app/frontend/.next/static ./frontend/.next/static
COPY --from=build --chown=node:node /app/frontend/public ./frontend/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s CMD node -e "fetch('http://localhost:3000/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "frontend/server.js"]

FROM build AS worker
ENV NODE_ENV=production
USER node
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=5s CMD node -e "fetch('http://localhost:3001').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["pnpm", "--filter", "@qllh/backend", "start"]
