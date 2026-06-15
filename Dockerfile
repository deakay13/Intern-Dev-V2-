FROM node:22-slim

WORKDIR /app

RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY src ./src
COPY test ./test
COPY README.md ./

ENV NODE_ENV=production

CMD ["npm", "run", "microservices:topology"]
