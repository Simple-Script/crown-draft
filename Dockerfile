# Crown Draft full stack image: authoritative Socket.IO server + built React client.
# One container, one public URL. Also works on Google Cloud Run (see README).

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts index.html ./
COPY public ./public
COPY shared ./shared
COPY server ./server
COPY src ./src
RUN npm run build

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
ENV GAME_SERVER_PORT=8080
EXPOSE 8080
USER node
CMD ["node", "dist-server/index.js"]
