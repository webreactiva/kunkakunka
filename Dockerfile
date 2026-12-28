FROM node:24-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
ARG SOURCE_COMMIT=""
ARG SOURCE_URL=""
RUN SOURCE_COMMIT=$SOURCE_COMMIT SOURCE_URL=$SOURCE_URL pnpm build && pnpm prune --prod --ignore-scripts

FROM node:24-slim
WORKDIR /app
# HOST: inside a container, who can reach it is decided by the published port
ENV NODE_ENV=production HOST=0.0.0.0 DATABASE_URL=file:/data/kunkakunka.db
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/migrations ./migrations
COPY --from=build /app/package.json /app/serve.mjs /app/serve.config.mjs /app/LICENSE ./
# The link: with DATABASE_URL empty, or as it is outside Docker, the data goes to the volume too
RUN mkdir /data && chown node /data && ln -s /data /app/data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK CMD node -e "fetch('http://localhost:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "serve.mjs"]
