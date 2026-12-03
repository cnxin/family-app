#!/bin/sh
# Linux / 群晖 NAS 生产环境 deploy/secrets/ 权限修复脚本：
# Linux 下 Docker Compose secrets 直接保留宿主机文件 UID/GID 绑定挂载：
# - deploy/secrets/ 目录：${OPS_UID}:1000 + 750（宿主机运维账号可读写，API 容器 node 组 GID 1000 可进入 /run/integration-secrets）
# - jwt / bootstrap / integration / agent_data_key 及可选连接器令牌：${OPS_UID}:1000 + 640（宿主机 upgrade-prod.sh 可校验 agent_data_key.txt，容器 node 可读）
# - db_password.txt：1000:70 + 640（API 容器 UID 1000 属主可读，PostgreSQL 容器 postgres GID 70 属组可读）
#
# 用法（在 Linux / 群晖宿主机上以日常运维账号调用 sudo）：
#   sudo sh scripts/fix-linux-secret-perms.sh
#   OPS_UID=1026 sudo sh scripts/fix-linux-secret-perms.sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
REPO_ROOT=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
SECRETS_DIR=${1:-"$REPO_ROOT/deploy/secrets"}

if [ "$(uname -s)" = "Darwin" ]; then
  printf '当前系统为 macOS（Docker Desktop 会自动映射挂载权限），无需改写 Linux 容器 UID/GID；保持 chmod 600 deploy/secrets/*.txt 即可。\n'
  exit 0
fi

if [ ! -d "$SECRETS_DIR" ]; then
  printf '密钥目录不存在：%s\n' "$SECRETS_DIR" >&2
  exit 2
fi

if [ "$(id -u)" -ne 0 ]; then
  printf '修改跨用户属主需要 root 权限，请使用：sudo sh %s\n' "$0" >&2
  exit 2
fi

OPS_UID=${OPS_UID:-${SUDO_UID:-0}}
case "$OPS_UID" in
  ''|*[!0-9]*)
    printf 'OPS_UID 必须是非负整数，当前值：%s\n' "$OPS_UID" >&2
    exit 2
    ;;
esac

chown "$OPS_UID:1000" "$SECRETS_DIR"
chmod 750 "$SECRETS_DIR"

for file in "$SECRETS_DIR"/*.txt; do
  [ -f "$file" ] || continue
  base=$(basename -- "$file")
  if [ "$base" = "db_password.txt" ]; then
    chown 1000:70 "$file"
    chmod 640 "$file"
  else
    chown "$OPS_UID:1000" "$file"
    chmod 640 "$file"
  fi
done

printf '已完成 Linux / NAS 密钥权限设置（宿主机运维 UID=%s）：\n' "$OPS_UID"
ls -ln "$SECRETS_DIR"
