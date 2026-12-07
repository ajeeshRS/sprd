# The keeper as a long-running worker (Railway). Built from the repo root, so the shared
# deployments/devnet.json (program id, mint, Pyth feed ids) comes along.
# Secrets come from the host's environment, never the image: KEYPAIR_JSON, RPC_URL, PYTH_API_KEY.
FROM node:24-slim
WORKDIR /app
COPY deployments ./deployments
COPY keeper/package.json keeper/package-lock.json ./keeper/
RUN cd keeper && npm ci --no-audit --no-fund
COPY keeper ./keeper
WORKDIR /app/keeper
CMD ["npm", "run", "rounds"]
