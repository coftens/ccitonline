#!/usr/bin/env sh
# 拍摄服：独立数据库与上传目录，只监听本机 8830（Vite :5230 代理到这里）。在仓库根目录运行。
F="$(pwd)/output/promo-video/film"
mkdir -p "$F/logs" "$F/photos" "$F/music"
PORT=8830 BIND_HOST=127.0.0.1 DB_FILE="$F/film.db" LOG_DIR="$F/logs" PHOTO_DIR="$F/photos" BAND_MUSIC_DIR="$F/music" ADMIN_TOKEN=promo-film-local \
  exec node --import tsx apps/server/src/main.ts
