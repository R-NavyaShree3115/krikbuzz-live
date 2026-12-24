# ---- build the React client
FROM node:22-alpine AS client
WORKDIR /client
ARG VITE_VIDEO_STREAM_URL
ENV VITE_VIDEO_STREAM_URL=$VITE_VIDEO_STREAM_URL
ARG VITE_YOUTUBE_VIDEO_ID
ENV VITE_YOUTUBE_VIDEO_ID=$VITE_YOUTUBE_VIDEO_ID
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# ---- production image: API + WebSocket hub + static client in one process
FROM node:22-alpine
ENV NODE_ENV=production CLIENT_DIR=/app/public
WORKDIR /app
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY server/src ./src
COPY --from=client /client/dist ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO- http://localhost:3000/api/health || exit 1
CMD ["node", "src/index.js"]
