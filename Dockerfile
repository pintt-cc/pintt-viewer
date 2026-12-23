# syntax=docker/dockerfile:1
# pintt-viewer：建置成靜態檔，由 Caddy 提供。/api 由前面的反向代理轉給 PinTT（見 README）。

# 1. Rust → WebAssembly（離線搜尋）
FROM rust:1.100.1-bookworm AS wasm
RUN rustup target add wasm32-unknown-unknown
# 版本要和 core/Cargo.toml 的 wasm-bindgen 完全相同
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    cargo install wasm-bindgen-cli --version 0.2.130 --locked
WORKDIR /src
COPY core ./
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/src/target,sharing=locked \
    cargo test --locked \
 && cargo build --release --locked --target wasm32-unknown-unknown \
 && wasm-bindgen --target web --out-dir /out target/wasm32-unknown-unknown/release/pintt_viewer_core.wasm

# 2. 網頁
FROM node:26.14.0-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
# 不執行套件的安裝腳本（供應鏈防護）
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
COPY --from=wasm /out ./src/wasm
ARG VITE_SITE=https://pintt.cc
ENV VITE_SITE=$VITE_SITE
RUN npm run typecheck && npm run build

FROM caddy:2.11.8-alpine
COPY --from=build /app/dist /srv/viewer
COPY Caddyfile /etc/caddy/Caddyfile
# Caddy 以非 root 執行；設定與資料目錄放 tmpfs
USER 65532:65532
ENV XDG_CONFIG_HOME=/tmp/config XDG_DATA_HOME=/tmp/data
EXPOSE 8080
