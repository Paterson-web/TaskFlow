# syntax=docker/dockerfile:1
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:24-alpine AS runtime
LABEL org.opencontainers.image.source="https://github.com/Paterson-web/TaskFlow"
ENV NODE_ENV=production
WORKDIR /app
# Corrige les vulnérabilités OS (Alpine). Le CLI npm embarqué (et son tar vulnérable)
# n'est pas nécessaire au runtime ; node-pg-migrate est invoqué directement via node.
# APK_REFRESH change chaque semaine en CI pour ne pas réutiliser une couche périmée.
ARG APK_REFRESH=local
RUN echo "apk refresh: ${APK_REFRESH}" \
    && apk upgrade --no-cache \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node migrations ./migrations
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
