# syntax=docker/dockerfile:1
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime
# Corrige les vulnérabilités OS détectées par Trivy (nginx/libxml2/musl/zlib/busybox...).
# On met à jour tout le système puis on force la montée de version de nginx,
# car les CVE Trivy signalées sur le frontend concernent le paquet nginx.
USER root
RUN apk update \
    && apk upgrade --no-cache --available \
    && apk add --no-cache --upgrade nginx
USER 101
LABEL org.opencontainers.image.source="https://github.com/Paterson-web/TaskFlow"
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
