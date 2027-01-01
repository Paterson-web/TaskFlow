# syntax=docker/dockerfile:1
FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine-slim AS runtime
# Variante slim : sans les modules dynamiques, inutilisés par nginx.conf.
# L'image de base fige nginx à une version exacte dans /etc/apk/world :
# sans retirer cet épinglage, « apk upgrade » ne corrige jamais les CVE de nginx.
# APK_REFRESH change chaque semaine en CI pour ne pas réutiliser une couche périmée.
ARG APK_REFRESH=local
USER root
RUN echo "apk refresh: ${APK_REFRESH}" \
    && sed -i -E 's/^nginx=.*/nginx/' /etc/apk/world \
    && apk upgrade --no-cache --available \
    && rm -f /etc/nginx/nginx.conf.apk-new \
    && mkdir -p /var/lib/nginx/logs \
    && chown -R 101:101 /var/log/nginx /var/lib/nginx
USER 101
LABEL org.opencontainers.image.source="https://github.com/Paterson-web/TaskFlow"
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
