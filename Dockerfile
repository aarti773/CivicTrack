FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV MONGOMS_DISABLE_POSTINSTALL=true
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY server server
COPY shared shared
RUN npx tsc -p server && npm prune --omit=dev
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package*.json ./
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/server/dist server/dist
USER node
CMD ["node","server/dist/server/index.js"]
