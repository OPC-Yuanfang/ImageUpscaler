#!/usr/bin/env bash
# shipany-vinext 一键新建出海项目
#
# 用法:  ./new-project.sh [项目目录] [项目名]
# 两个必填项：参数传入或交互输入，顺序为先项目目录、后项目名，均无默认值。
# 项目目录是完整路径——项目直接创建在该路径下，不会再拼一层子目录；
# 项目名仅作标识（显示名/Worker 名），不参与路径。
# 显示名/数据库/管理员为可选项，交互输入、回车取默认。
# 纯文件复制：不带模板的 .git，不 git init，不提交，不碰任何远端；
# 安装依赖时 HUSKY=0 跳过 husky 钩子安装（无仓库时它本会跳过，
# 位于既有仓库子目录内时则可避免改写父仓库的 hooksPath）。
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET_ROOT="${1:-}"
NAME="${2:-}"

GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; NC='\033[0m'
info() { printf "${GREEN}✔${NC} %s\n" "$*"; }
warn() { printf "${YELLOW}!${NC} %s\n" "$*"; }
die()  { printf "${RED}✘ %s${NC}\n" "$*" >&2; exit 1; }

# sed 替换串转义（分隔符为 |）
esc() { printf '%s' "$1" | sed -e 's/[&|\\]/\\&/g'; }

# ---------- 1. 项目目录（必填，完整路径，无默认值） ----------
while :; do
  [ -n "$TARGET_ROOT" ] || read -r -p "项目目录（必填，项目直接创建于此，如 /Users/lishengjie/Develop/OPC/Shipsolo/my-app）: " TARGET_ROOT || die "输入已结束"
  TARGET_ROOT="${TARGET_ROOT/#\~/$HOME}"
  [ -n "$TARGET_ROOT" ] && break
  warn "项目目录不能为空"
done

# ---------- 2. 项目名（必填） ----------
while :; do
  [ -n "$NAME" ] || read -r -p "项目名（必填，如 my-app）: " NAME || die "输入已结束"
  [ -n "$NAME" ] && break
  warn "项目名不能为空"
done
NAME="$(printf '%s' "$NAME" | tr '[:upper:]' '[:lower:]' | tr ' ' '-' | tr -cd 'a-z0-9-')"
[ -n "$NAME" ] || die "项目名规范化后为空（只允许字母数字和连字符）"

TARGET="$TARGET_ROOT"
case "$TARGET" in
  "$SCRIPT_DIR"|"$SCRIPT_DIR"/*) die "目标目录不能在模板内部: $TARGET" ;;
esac
if [ -e "$TARGET" ] && [ ! -d "$TARGET" ]; then die "路径已存在且不是目录: $TARGET"; fi
# 非空检查忽略 .DS_Store 等 Finder 元数据（目录在 Finder 里点开过就会生成）
if [ -d "$TARGET" ] && find "$TARGET" -mindepth 1 -maxdepth 1 ! -name '.DS_Store' ! -name '._*' | grep -q .; then
  die "目录已存在且非空: $TARGET"
fi
mkdir -p "$TARGET"
info "项目将创建于: $TARGET"

# 默认显示名：my-app → My App
DEFAULT_DISPLAY="$(printf '%s' "$NAME" | sed -e 's/-/ /g' | awk '{for(i=1;i<=NF;i++)$i=toupper(substr($i,1,1)) substr($i,2)}1')"

# ---------- 3. 可选项（交互输入，回车取默认） ----------
read -r -p "显示名 NEXT_PUBLIC_APP_NAME [${DEFAULT_DISPLAY}]: " DISPLAY
DISPLAY="${DISPLAY:-$DEFAULT_DISPLAY}"

read -r -p "数据库 sqlite|postgres|mysql|turso [sqlite]: " DB
DB="$(printf '%s' "${DB:-sqlite}" | tr -d '[:space:]' | tr '[:upper:]' '[:lower:]')"
DB_URL=""
case "$DB" in
  sqlite) ;;
  postgres|mysql|turso)
    read -r -p "DATABASE_URL（${DB} 连接串，必填）: " DB_URL
    [ -n "$DB_URL" ] || die "非 sqlite 数据库必须提供 DATABASE_URL" ;;
  *) die "不支持的数据库: $DB（可选 sqlite|postgres|mysql|turso）" ;;
esac

read -r -p "管理员邮箱（回车跳过，之后可随时 pnpm rbac:init）: " ADMIN_EMAIL
ADMIN_PASSWORD=""
if [ -n "$ADMIN_EMAIL" ]; then
  read -r -s -p "管理员密码（回车随机生成）: " ADMIN_PASSWORD; echo
  [ -n "$ADMIN_PASSWORD" ] || ADMIN_PASSWORD="$(openssl rand -base64 24 | tr -d '/+=' | cut -c1-16)"
fi

# ---------- 4. 前置校验 ----------
command -v pnpm  >/dev/null 2>&1 || die "未安装 pnpm"
command -v rsync >/dev/null 2>&1 || die "未安装 rsync"
PNPM_VER="$(pnpm --version)"
[[ "$PNPM_VER" == 10.* ]] || die "pnpm 需要 10.x（当前 ${PNPM_VER}），模板钉在 pnpm 10"

# ---------- 5. 复制模板（纯文件复制） ----------
info "复制模板 → $TARGET"
rsync -a \
  --exclude '.git' --exclude 'node_modules' --exclude 'data' \
  --exclude '.next' --exclude '.DS_Store' \
  --exclude '.env.development*' --exclude '.env.local*' \
  --exclude '.env.production*' --exclude '/.env' \
  --exclude 'wrangler.jsonc' \
  "$SCRIPT_DIR/" "$TARGET/"
cd "$TARGET"

# ---------- 6. 个性化文件（先于 install：postinstall 的 db-setup 会读 .env） ----------
AUTH_SECRET="$(openssl rand -base64 32)"
cp .env.example .env.development
sed -i '' \
  -e "s|^NEXT_PUBLIC_APP_NAME=.*|NEXT_PUBLIC_APP_NAME=$(esc "$DISPLAY")|" \
  -e "s|^DATABASE_PROVIDER=.*|DATABASE_PROVIDER=$(esc "$DB")|" \
  -e "s|^AUTH_SECRET=.*|AUTH_SECRET=$(esc "$AUTH_SECRET")|" \
  .env.development
[ -n "$DB_URL" ] && sed -i '' -e "s|^DATABASE_URL=.*|DATABASE_URL=$(esc "$DB_URL")|" .env.development
info ".env.development 已生成（provider=${DB}，AUTH_SECRET 已随机）"

# wrangler.jsonc 按命名约定从 example 派生（example 原样保留）；database_id 留待部署时填
sed -e "s|\"name\": \"shipany-vinext\"|\"name\": \"$(esc "$NAME")\"|" \
    -e "s|\"database_name\": \"shipany-vinext\"|\"database_name\": \"$(esc "$NAME")\"|" \
    wrangler.example.jsonc > wrangler.jsonc
info "wrangler.jsonc 已派生（Worker/D1 名=${NAME}）"

# ---------- 7. 安装 + 建库 ----------
info "pnpm install（项目级华为源，HUSKY=0 跳过 git 钩子安装）"
HUSKY=0 pnpm install
info "pnpm db:push"
pnpm db:push

if [ -n "$ADMIN_EMAIL" ]; then
  info "创建管理员 ${ADMIN_EMAIL}"
  pnpm rbac:init "--admin-email=${ADMIN_EMAIL}" "--admin-password=${ADMIN_PASSWORD}"
fi

# ---------- 8. 汇总 ----------
printf "\n${GREEN}════════════════════════════════════════${NC}\n"
printf "${GREEN} 项目创建完成${NC}\n"
printf "  目录:   %s\n" "$TARGET"
printf "  数据库: %s\n" "$DB"
if [ -n "$ADMIN_EMAIL" ]; then
  printf "  管理员: %s / %s\n" "$ADMIN_EMAIL" "$ADMIN_PASSWORD"
else
  printf "  管理员: 未创建（需要时: pnpm rbac:init --admin-email=... --admin-password=...）\n"
fi
printf "\n  启动开发:\n"
printf "    cd %s && pnpm dev   → http://localhost:3000\n" "$TARGET"
printf "  部署: 会话里执行 /deploy-cloudflare（会补 wrangler.jsonc 的 database_id）\n"
printf "${GREEN}════════════════════════════════════════${NC}\n"
