# Multi-stage Dockerfile for MoodBite Cloud Run Deployment
FROM node:22-alpine AS builder

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm ci

# Copy full source tree
COPY . .

# Build application (generates .output/server and .output/public)
RUN npm run build

# Stage 2: Production runner (self-contained Nitro bundle + Node built-ins only)
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080
ENV HOST=0.0.0.0

# Copy compiled artifacts and serve entrypoint
COPY --chown=node:node --from=builder /app/.output ./.output
COPY --chown=node:node --from=builder /app/scripts/serve.mjs ./scripts/serve.mjs

USER node

EXPOSE 8080

CMD ["node", "scripts/serve.mjs"]
