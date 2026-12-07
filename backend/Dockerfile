# syntax=docker/dockerfile:1
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:24-alpine AS runtime
LABEL org.opencontainers.image.source="https://github.com/Paterson-web/TaskFlow"
ENV NODE_ENV=production
WORKDIR /app
# Met à jour npm embarqué (corrige les vulnérabilités tar détectées par Trivy)
RUN npm install -g npm@12.2.3 && npm cache clean --force
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node migrations ./migrations
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
