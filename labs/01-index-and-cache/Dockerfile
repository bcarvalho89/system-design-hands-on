FROM node:26-alpine
WORKDIR /app
# Dependencies first, so editing src/ doesn't reinstall them on every build.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
CMD ["node", "src/server.ts"]
