# syntax=docker/dockerfile:1

# CropVeda AI runs as one container: the Node/Express API + built React SPA in
# front of the local Python ML sidecar (spawned by server/src/index.js).

# ---- 1. Build the React/Vite SPA -------------------------------------------
FROM node:22-bookworm-slim AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY web ./web
RUN npm run build

# ---- 2. Production Node dependencies ---------------------------------------
FROM node:22-bookworm-slim AS node-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# ---- 3. Runtime: Node server + Python ML sidecar ---------------------------
FROM python:3.13-slim-bookworm AS runtime

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=80 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    MPLCONFIGDIR=/tmp/matplotlib \
    PATH="/opt/venv/bin:$PATH"

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates libgomp1 libstdc++6 \
    && rm -rf /var/lib/apt/lists/*

RUN python3 -m venv /opt/venv
COPY ml_service/requirements.txt /tmp/requirements.txt
RUN pip install --upgrade pip \
    && pip install -r /tmp/requirements.txt \
    && rm /tmp/requirements.txt

# Only the Node binary is needed at runtime (no npm).
COPY --from=node:22-bookworm-slim /usr/local/bin/node /usr/local/bin/node

WORKDIR /app
COPY package.json package-lock.json ./
COPY --from=node-deps /app/node_modules ./node_modules
COPY --from=web /app/web/dist ./web/dist
COPY server ./server
COPY backend ./backend
COPY ml_service ./ml_service
COPY models ./models
COPY plant-disease/class_labels.json plant-disease/best_indian_crop_disease_effnetb2.pth ./plant-disease/
COPY schema.sql ./.env.example ./

RUN useradd --system --uid 10001 --create-home --home-dir /home/cropveda cropveda \
    && mkdir -p /app/runtime /tmp/cropveda-cache /tmp/matplotlib \
    && chown -R cropveda:cropveda /app/runtime /tmp/cropveda-cache /tmp/matplotlib

USER cropveda
EXPOSE 80
CMD ["node", "server/src/index.js"]
