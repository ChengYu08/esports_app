#!/usr/bin/env bash
# 语聊大厅批量灌人脚本（仅测试环境）
# 用法：./pour-room.sh [房间号] [密码] [--loop] [--keepalive]
#   房间号缺省时交互输入；密码房会提示输入密码（也可直接作为第二个参数传入）。
#   --loop       灌入后循环续灌（融云约 30~40 秒自动移出离线成员，循环保持成员列表可见）
#   --keepalive  尝试把账号加入融云保活名单（需融云控制台先开通「聊天室保活成员」服务）
#   把 克劳德大小姐-6 ~ 克劳德大小姐-15（19000000006 ~ 19000000015）批量灌入指定频道房间。
# 依赖：node（>=18，自带 fetch）、~/Documents/dev/dj-ai-env/skills/db-query（只读查房间信息，缺失时降级为手动确认）
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DB_QUERY_DIR="$HOME/Documents/dev/dj-ai-env/skills/db-query"

# ─── 参数解析：非 -- 开头的第一个参数是房间号，第二个是密码，flag 原样透传 ───
ROOM_ID=""
PASSWORD=""
EXTRA_ARGS=()
for arg in "$@"; do
  case "$arg" in
    --*)
      EXTRA_ARGS+=("$arg")
      ;;
    *)
      if [ -z "$ROOM_ID" ]; then
        ROOM_ID="$arg"
      elif [ -z "$PASSWORD" ]; then
        PASSWORD="$arg"
      else
        EXTRA_ARGS+=("$arg")
      fi
      ;;
  esac
done

# ─── 房间号：参数优先，缺省交互输入 ───
if [ -z "$ROOM_ID" ]; then
  read -r -p "请输入语聊大厅房间号: " ROOM_ID || true
fi
if [ -z "$ROOM_ID" ]; then
  echo "❌ 未输入房间号" >&2
  exit 1
fi
if ! [[ "$ROOM_ID" =~ ^[0-9]+$ ]]; then
  echo "❌ 房间号必须是数字，收到: ${ROOM_ID}" >&2
  exit 1
fi

# ─── 只读查询房间信息（房间名/开放状态/是否密码房） ───
ROOM_NAME=""
ROOM_STATUS=""
ACCESS_TYPE=""
if [ -d "$DB_QUERY_DIR" ]; then
  ROW=$(cd "$DB_QUERY_DIR" && node query.js \
    "SELECT room_name, room_status, access_type FROM dj_chat_room WHERE id = $ROOM_ID" \
    -d pzds_dj --env test 2>/dev/null \
    | awk -F'|' '/^-+/{getline; gsub(/^[[:space:]]+|[[:space:]]+$/,"",$0); print; exit}')
  if [ -n "$ROW" ]; then
    ROOM_NAME=$(echo "$ROW" | awk -F'|' '{gsub(/^[[:space:]]+|[[:space:]]+$/,"",$1); print $1}')
    ROOM_STATUS=$(echo "$ROW" | awk -F'|' '{gsub(/^[[:space:]]+|[[:space:]]+$/,"",$2); print $2}')
    ACCESS_TYPE=$(echo "$ROW" | awk -F'|' '{gsub(/^[[:space:]]+|[[:space:]]+$/,"",$3); print $3}')
  fi
fi

if [ -n "$ROOM_NAME" ]; then
  echo "房间 ${ROOM_ID}「${ROOM_NAME}」开放状态: ${ROOM_STATUS}，准入类型: ${ACCESS_TYPE}"
  if [ "$ROOM_STATUS" != "1" ]; then
    echo "❌ 该房间未开放（room_status=${ROOM_STATUS}），无法灌入" >&2
    exit 1
  fi
else
  echo "⚠️  未能查询房间信息（db-query 工具不可用或房间不存在），按手动确认继续"
fi

# ─── 密码房输入密码 ───
if [ -z "$PASSWORD" ]; then
  if [ "$ACCESS_TYPE" = "PASSWORD" ]; then
    read -r -p "该房间是密码房，请输入密码: " PASSWORD || true
    if [ -z "$PASSWORD" ]; then
      echo "❌ 密码房必须输入密码" >&2
      exit 1
    fi
  elif [ -z "$ACCESS_TYPE" ]; then
    read -r -p "若是密码房请输入密码，公开房直接回车: " PASSWORD || true
  fi
fi

# ─── 循环续灌询问（命令行已带 --loop 时跳过） ───
HAS_LOOP=0
for arg in "${EXTRA_ARGS[@]+${EXTRA_ARGS[@]}}"; do
  if [ "$arg" = "--loop" ]; then
    HAS_LOOP=1
  fi
done
if [ "$HAS_LOOP" = "0" ]; then
  ANSWER=""
  read -r -p "灌入后循环续灌保持在线（融云约 30~40 秒自动移出离线成员）？[y/N] " ANSWER || ANSWER=""
  case "$ANSWER" in
    y | Y)
      EXTRA_ARGS+=("--loop")
      ;;
  esac
fi

# ─── 执行灌入 ───
exec node "$DIR/pour-room.js" "$ROOM_ID" ${PASSWORD:+"$PASSWORD"} ${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}
