# syntax=docker/dockerfile:1
# =====================================================================================================
# ExoBook frontend (React + Vite) image. Explained line by line in ExoBook/DOCKER_GUIDE.md,
# section "Frontend Dockerfile".
#
# Stages:
#   deps   - installs the npm packages exactly as package-lock.json lists them
#   dev    - Vite dev server with hot module replacement (docker-compose.dev.yml mounts the source)
#   build  - builds the production bundle (dist/)
#   prod   - Nginx serving dist/ and forwarding /api to the backend (default: the last stage)
# =====================================================================================================

ARG NODE_VERSION=24

# -----------------------------------------------------------------------------------------------------
# Stage 1: deps
# -----------------------------------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS deps
WORKDIR /app
# Only the package files first: `npm ci` (the slow step) is reused from cache until they change.
COPY package.json package-lock.json ./
RUN npm ci

# -----------------------------------------------------------------------------------------------------
# Stage 2: dev (docker-compose.dev.yml)
# -----------------------------------------------------------------------------------------------------
FROM deps AS dev
COPY . .
EXPOSE 3000
# --host 0.0.0.0: listen on every network interface of the container, not only its own localhost,
# so the port Docker publishes reaches Vite.
CMD ["npx", "vite", "--host", "0.0.0.0", "--port", "3000"]

# -----------------------------------------------------------------------------------------------------
# Stage 3: build
# -----------------------------------------------------------------------------------------------------
FROM deps AS build
COPY . .
# Vite writes VITE_* variables INTO the JavaScript at build time; changing them later needs a rebuild.
# "/api" = same server as the page: Nginx forwards it to the backend (see nginx.conf).
ARG VITE_API_BASE_URL=/api
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN npm run build

# -----------------------------------------------------------------------------------------------------
# Stage 4: prod (default)
# -----------------------------------------------------------------------------------------------------
# nginx-unprivileged: the Nginx team's image that runs as a normal user (not root) and listens on 8080.
FROM nginxinc/nginx-unprivileged:1.29-alpine AS prod
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
