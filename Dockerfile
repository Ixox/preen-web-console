# Stage 1: build the static Vite bundle
FROM node:22-alpine AS builder

WORKDIR /app

# Install dependencies first so the layer is cached while only sources change
COPY package.json package-lock.json ./
RUN npm ci

# Sources (see .dockerignore for what stays out)
COPY . .

# Jenkins build number, shown in the page footer (empty for local builds).
ARG BUILD_NUMBER=""
ENV BUILD_NUMBER=${BUILD_NUMBER}

RUN npm run build

# ---------------------------------------------------
# Stage 2: serve the bundle
FROM nginx:1.27-alpine

COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

# Firmware images are mounted from the host at deploy time (see
# docker-compose.yaml); the empty folder keeps nginx quiet without the mount.
RUN mkdir -p /usr/share/nginx/html/bin /usr/share/nginx/html/news /usr/share/nginx/html/banks \
    /usr/share/nginx/html/firmware /usr/share/nginx/html/dx7 /usr/share/nginx/html/scala

EXPOSE 80