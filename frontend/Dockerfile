# ---- Stage 1: Dependencies ----
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install

# ---- Stage 2: Build ----
FROM node:20-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Build args for env vars needed at build time
ARG NEXT_PUBLIC_PALOMA_OS_URL=""
ENV NEXT_PUBLIC_PALOMA_OS_URL=$NEXT_PUBLIC_PALOMA_OS_URL

# PALOMA_OS_URL is needed at build time for next.config.ts rewrites
ARG PALOMA_OS_URL="http://paloma-os:8000"
ENV PALOMA_OS_URL=$PALOMA_OS_URL

# Heap cap 1024: con 2048 el build llevó el host (3.8GB) a swap-thrash y el
# OOM-killer mató mongodb. next build de esta app usa <800MB de heap (SWC hace
# el trabajo pesado en Rust), así que 1024 sobra y deja margen para que mongodb/
# paloma-os no se vean afectados. Si algún día el build pide más, sube a 1280.
ENV NODE_OPTIONS="--max-old-space-size=1024"
RUN npm run build

# ---- Stage 3: Runner ----
FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

# Copy standalone build output
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

CMD ["node", "server.js"]
