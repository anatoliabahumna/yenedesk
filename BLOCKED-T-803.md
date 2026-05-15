# T-803 — Root-context workspace Dockerfiles

Goal: `docker build -f Dockerfile.backend .` and `docker build -f Dockerfile.frontend .` from repo root both succeed and produce working images.

What was tried:
- Rewrote `Dockerfile.backend` to install workspace dependencies from the root lockfile and run `node backend/server.js`.
- Rewrote `Dockerfile.frontend` to install workspace dependencies from the root lockfile, build `@yenedesk/frontend`, and copy `frontend/dist` into nginx.
- No task commit was created because verification could not run.

Diff attempted:

```diff
diff --git a/Dockerfile.backend b/Dockerfile.backend
index a4dea1c..5f3f860 100644
--- a/Dockerfile.backend
+++ b/Dockerfile.backend
@@ -1,13 +1,22 @@
-FROM node:22-alpine
+FROM node:22-alpine AS deps
 
 WORKDIR /app
-COPY backend/package*.json ./
-RUN npm ci --omit=dev
+COPY package*.json ./
+COPY backend/package.json ./backend/package.json
+COPY frontend/package.json ./frontend/package.json
+COPY ops-dashboard/package.json ./ops-dashboard/package.json
+RUN npm ci --omit=dev --workspace @yenedesk/backend
 
-COPY backend ./
+FROM node:22-alpine AS runtime
+
+WORKDIR /app
+COPY --from=deps /app/node_modules ./node_modules
+COPY --from=deps /app/backend/node_modules ./backend/node_modules
+COPY backend ./backend
 
 ENV NODE_ENV=production
 ENV PORT=3010
 EXPOSE 3010
 
-CMD ["npm", "run", "start"]
+USER node
+CMD ["node", "backend/server.js"]
diff --git a/Dockerfile.frontend b/Dockerfile.frontend
index 23d71ea..de80373 100644
--- a/Dockerfile.frontend
+++ b/Dockerfile.frontend
@@ -1,13 +1,16 @@
 FROM node:22-alpine AS build
 
 WORKDIR /app
-COPY frontend/package*.json ./
+COPY package*.json ./
+COPY backend/package.json ./backend/package.json
+COPY frontend/package.json ./frontend/package.json
+COPY ops-dashboard/package.json ./ops-dashboard/package.json
 RUN npm ci
 
-COPY frontend ./
-RUN npm run build
+COPY frontend ./frontend
+RUN npm -w @yenedesk/frontend run build
 
 FROM nginx:1.27-alpine
-COPY --from=build /app/dist /usr/share/nginx/html
+COPY --from=build /app/frontend/dist /usr/share/nginx/html
 COPY deploy/docker/frontend-nginx.conf /etc/nginx/conf.d/default.conf
 EXPOSE 80
```

Exact error output:

```text
zsh:1: command not found: docker
```

Question: Can T-803 be run in a Docker-capable environment so the required image build and `/api/health` curl verification can be completed?
