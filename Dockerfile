# Stage 1: Build Next.js standalone frontend
FROM node:22-alpine AS frontend-builder
WORKDIR /app/frontend

COPY frontend/package.json frontend/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

COPY frontend/ ./
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# Stage 1b: Debian glibc-compatible Node 22 binary for Python slim runtime
FROM node:22-slim AS node-runtime

# Stage 2: Unified Cloud Run container (nginx + FastAPI + Next.js standalone)
FROM python:3.12-slim AS runner
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    nginx \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && rm -f /etc/nginx/sites-enabled/default

COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node

# Install backend Python dependencies
COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --no-cache-dir -r /app/backend/requirements.txt

# Copy backend source
COPY backend/ /app/backend/

# Copy Next.js standalone build output
COPY --from=frontend-builder /app/frontend/.next/standalone /app/frontend/
COPY --from=frontend-builder /app/frontend/.next/static /app/frontend/.next/static
COPY --from=frontend-builder /app/frontend/public /app/frontend/public

# Copy nginx template and entrypoint script
COPY nginx.conf /etc/nginx/conf.d/default.conf.template
COPY start.sh /app/start.sh
RUN sed -i 's/\r$//' /app/start.sh && chmod +x /app/start.sh

ENV PORT=8080
ENV NODE_ENV=production
ENV HOSTNAME=127.0.0.1
ENV PYTHONUNBUFFERED=1

EXPOSE 8080

CMD ["/app/start.sh"]
