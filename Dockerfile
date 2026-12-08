FROM oven/bun:1.3 AS builder

RUN apt-get update && apt-get install -y --no-install-recommends git python3 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY . .
RUN bun ci --ignore-scripts

# SwapSha: one page config (src/configs/swapsha.ts). The provider API URL and
# network come from VITE_SWAPSHA_API_URL and VITE_SWAPSHA_NETWORK at build
# time; with no API URL the page talks to the origin that serves it.
ARG NETWORK=mainnet
ENV VITE_SWAPSHA_NETWORK=$NETWORK

RUN bun run swapsha
RUN bun run build:regular

FROM nginx:alpine AS final

COPY nginx.conf /etc/nginx/conf.d/default.conf

COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80
