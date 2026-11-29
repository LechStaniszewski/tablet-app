FROM node:22-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY index.html vite.config.ts tsconfig.json tsconfig.app.json tailwind.config.js postcss.config.js ./
COPY src ./src
COPY public ./public
COPY layout.json ./layout.json
RUN npm run build

FROM node:22-alpine
WORKDIR /app
RUN mkdir -p /app/node_modules/ws
COPY --from=build /app/node_modules/ws/ ./node_modules/ws/
COPY server.mjs ./server.mjs
COPY --from=build /app/dist/ ./dist/
EXPOSE 8080
CMD ["node", "server.mjs"]
