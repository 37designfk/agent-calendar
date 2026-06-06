FROM node:22-alpine

WORKDIR /app

# 依存関係インストール
COPY package.json ./
RUN npm install --legacy-peer-deps

# ソースコピー
COPY . .

# フロントエンドビルド
RUN npm run build

# データディレクトリ
RUN mkdir -p /data

EXPOSE 4000 4001

# 起動スクリプト
CMD ["sh", "-c", "node src/server/index.js & node dist/server/entry.mjs"]
