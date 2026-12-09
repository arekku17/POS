# Posnic POS - imagen de servidor para Fly.io (base de datos en MongoDB Atlas)

# ---------- 1) Build del frontend (gulp) ----------
FROM node:22-bookworm-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
# gulp incluye archivos de fuera de frontend/ (../api/src, ../src, ../scripts/lib,
# ../languages) y se salta en silencio los que no encuentra: copiamos el repo entero.
COPY . /app/
RUN npx gulp build && test -f public/login.html

# ---------- 2) Dependencias de la API ----------
FROM node:22-bookworm-slim AS api-deps
WORKDIR /app/api
# whatsapp-web.js trae puppeteer; no descargamos Chromium (imagen mucho más ligera)
ENV PUPPETEER_SKIP_DOWNLOAD=true
# El postinstall (parche de whatsapp-web.js) usa archivos de scripts/ y src/
COPY api/ ./
RUN npm ci --omit=dev --no-audit --no-fund

# ---------- 3) Imagen final ----------
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    POSNIC_UPLOADS_DIR=/data/uploads
WORKDIR /app

# Código del repositorio (lo pesado y lo innecesario se excluye en .dockerignore)
COPY . .
COPY --from=api-deps /app/api/node_modules ./api/node_modules
COPY --from=frontend /app/frontend/public ./frontend/public

RUN mkdir -p /data/uploads /app/logs /app/api/logs \
 && chown -R node:node /app /data

USER node
WORKDIR /app/api
EXPOSE 8080
CMD ["node", "server.js"]
