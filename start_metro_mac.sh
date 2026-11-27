#!/usr/bin/env bash
# 测试环境 Metro server 启动与守护脚本（macOS）
#
# 用法：
#   ./start_metro_mac.sh                                   # 前台运行，Ctrl+C 退出（启动时可选是否回显 Metro 日志）
#   bash start_metro_mac.sh                                # 同上，显式用 bash（推荐）
#   sh start_metro_mac.sh                                  # 也支持，脚本会自动切换到 bash
#   nohup ./start_metro_mac.sh >/dev/null 2>&1 &          # 后台常驻（stdin 不可读时走默认值：test 环境、ios 平台、不清缓存、不回显日志）
#   tail -f .expo/start_metro_mac.log                     # 另开窗口看实时日志
#
# 启动前交互选择（回车即默认）：
#   1. 环境：test（默认）/ prod，对应 config/env/development.common.env / config/env/production.common.env
#   2. 平台：ios（默认）/ android，输入 i 或 a 选择，Metro 按平台隔离，一个实例只服务一个平台
#   3. 是否清理 Metro 缓存启动：默认不清理；只有首次启动应用该选择，保活/定时重启不清理
#   4. 是否打开 Metro 日志：默认不打开，即不在终端回显 Metro 输出（日志文件始终写入）
#   也可用环境变量跳过交互：METRO_ENV=test|prod、METRO_PLATFORM=android|ios、METRO_CLEAR_CACHE=1|0、METRO_ECHO_LOG=1|0
#
# 行为：
#   1. 单实例锁，避免多个守护进程互相抢占 8081；
#   2. 启动前检查 8081 端口，被占用则先终止占用进程；
#   3. 按所选环境/平台（默认 test + ios，config/env/development.*.env）启动 Metro 到 8081（--host lan，真机可连）；
#   4. 每 10 秒检查服务可用性，端口/接口失联立即拉起（带重启退避）；
#   5. 每 30 分钟体检一次：内存占用超上限则自动重启；
#   6. 每 2 小时无条件启动一次 Metro，不依赖服务状态和内存占用；
#   7. Metro 的 stdout/stderr 始终写入日志文件；守护脚本的状态日志始终显示在终端，
#      Metro 输出是否同时回显到终端由第 3 项启动选择决定（默认不回显，避免真机日志刷屏）。
#
# 可覆盖的环境变量：
#   METRO_ENV=test|prod                 跳过环境交互选择（缺省走交互，回车= test）
#   METRO_PLATFORM=ios|android          跳过平台交互选择（缺省走交互，回车= ios）
#   METRO_CLEAR_CACHE=1|0               跳过缓存交互选择（缺省走交互，回车= 不清理）
#   METRO_ECHO_LOG=1|0                  跳过日志交互选择（缺省走交互，回车= 不打开）
#   METRO_PORT=8081                     监听端口
#   METRO_HOST=lan                     dev server host 类型（lan / localhost / tunnel）
#   METRO_CHECK_INTERVAL=1800          体检间隔（秒，默认 30 分钟）
#   METRO_MEM_LIMIT_MB=100             内存上限（MB，超过即重启）
#   METRO_FORCE_RESTART_INTERVAL=7200  定时无条件启动间隔（秒，默认 2 小时）
#   METRO_CI=1                         设为 1 使用 CI 模式（关闭文件监听/热更新）
#   METRO_LOG_FILE=/path/log           日志路径
#   METRO_LOCK_FILE=/path/pid          单实例锁文件路径

# 兼容 `sh start_metro_mac.sh`：脚本用到数组、进程替换 >(tee)、BASH_SOURCE 等 bash 特性。
# 注意：macOS 的 /bin/sh 本身就是 bash 3.2 的 POSIX 模式，BASH_VERSION 依然有值，
# 所以「BASH_VERSION 为空」这个判断永远不成立，必须检测 posix 选项才有效，
# 否则会带着 POSIX 模式继续解析，在 >( 处报 syntax error。
# METRO_BASH_REEXEC 作为一次性标记、并清掉 POSIXLY_CORRECT，防止新 bash 又进 POSIX 模式
# 导致反复 exec；exec 不改变 PID，不影响单实例锁。
if [ -z "${METRO_BASH_REEXEC:-}" ] && { [ -z "${BASH_VERSION:-}" ] || shopt -qo posix 2>/dev/null; }; then
  METRO_BASH_REEXEC=1
  export METRO_BASH_REEXEC
  unset POSIXLY_CORRECT
  exec /bin/bash "$0" "$@"
fi

set -u
set -o pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR" || exit 1

PORT="${METRO_PORT:-8081}"
HOST="${METRO_HOST:-lan}"
CHECK_INTERVAL="${METRO_CHECK_INTERVAL:-1800}"
MEM_LIMIT_MB="${METRO_MEM_LIMIT_MB:-100}"
FORCE_RESTART_INTERVAL="${METRO_FORCE_RESTART_INTERVAL:-7200}"
# 是否把 Metro 输出回显到终端：默认不回显（真机调试时 console 日志量很大）。
# 显式设置 METRO_ECHO_LOG 可跳过交互；未设置时由下面的第 3 步启动选择决定。
ECHO_LOG="${METRO_ECHO_LOG:-0}"
KEEPALIVE_INTERVAL=10
LOG_FILE="${METRO_LOG_FILE:-$SCRIPT_DIR/.expo/start_metro_mac.log}"
LOCK_FILE="${METRO_LOCK_FILE:-$SCRIPT_DIR/.expo/start_metro_mac.pid}"
CLI="$SCRIPT_DIR/node_modules/expo/bin/cli"
ENV_RUNNER="$SCRIPT_DIR/scripts/with-env.cjs"

mkdir -p "$(dirname "$LOG_FILE")" "$(dirname "$LOCK_FILE")"

log() {
  printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" | tee -a "$LOG_FILE"
}

# 部分 IDE 会注入 NODE_OPTIONS 预加载脚本，它会让 Expo CLI / npm 在解析模块时
# 挂起，长跑后还会因 broker.sock 断开直接崩溃，这里必须清掉。
unset NODE_OPTIONS
export EXPO_NO_TELEMETRY=1
if [ "${METRO_CI:-0}" = "1" ]; then
  export CI=1
else
  # 保留文件监听（热更新）；stdin 已指向 /dev/null，不会出现交互阻塞
  unset CI
fi

# 前置检查放在任何 trap / 锁之前，避免检查失败时留下脏状态
if [ ! -f "$CLI" ]; then
  echo "缺少 ${CLI}，请先在项目根目录执行 npm install" >&2
  exit 1
fi
if [ ! -f "$ENV_RUNNER" ]; then
  echo "缺少 scripts/with-env.cjs" >&2
  exit 1
fi

# 启动前交互选择：环境（默认 test）、是否清理 Metro 缓存（默认否）、
# 是否打开 Metro 日志（默认否，即不回显到终端，但仍写入日志文件）
# stdin 不可读（nohup/后台）时直接走默认值；显式设置环境变量可跳过对应选择
ENVIRONMENT="${METRO_ENV:-}"
PLATFORM="${METRO_PLATFORM:-}"
CLEAR_CACHE="${METRO_CLEAR_CACHE:-}"
if [ -z "$ENVIRONMENT" ] || [ -z "$PLATFORM" ] || [ -z "$CLEAR_CACHE" ] || [ -z "${METRO_ECHO_LOG:-}" ]; then
  if [ -r /dev/stdin ]; then
    if [ -z "$ENVIRONMENT" ]; then
      printf '选择环境 [test/prod]，回车默认 test: '
      read -r input_env || input_env="test"
      case "${input_env:-test}" in
        prod|PROD|p) ENVIRONMENT="prod" ;;
        *) ENVIRONMENT="test" ;;
      esac
    fi
    if [ -z "$PLATFORM" ]; then
      printf '选择平台 [i=ios/a=android]，回车默认 ios: '
      read -r input_platform || input_platform="ios"
      case "${input_platform:-ios}" in
        a|A|android|ANDROID) PLATFORM="android" ;;
        *) PLATFORM="ios" ;;
      esac
    fi
    if [ -z "$CLEAR_CACHE" ]; then
      printf '是否清理 Metro 缓存启动 [y/N]，回车默认不清理: '
      read -r input_clear || input_clear="n"
      case "${input_clear:-n}" in
        y|Y|yes|YES) CLEAR_CACHE="1" ;;
        *) CLEAR_CACHE="0" ;;
      esac
    fi
    if [ -z "${METRO_ECHO_LOG:-}" ]; then
      printf '是否打开 Metro 日志（终端实时显示）[y/N]，回车默认不打开: '
      read -r input_log || input_log="n"
      case "${input_log:-n}" in
        y|Y|yes|YES) ECHO_LOG="1" ;;
        *) ECHO_LOG="0" ;;
      esac
    fi
  else
    ENVIRONMENT="${ENVIRONMENT:-test}"
    PLATFORM="${PLATFORM:-ios}"
    CLEAR_CACHE="${CLEAR_CACHE:-0}"
    ECHO_LOG="${METRO_ECHO_LOG:-0}"
  fi
fi
# 环境配置已迁移到 config/env/（由 scripts/platform-env.cjs 加载，EXPO_NO_DOTENV=1），
# 旧方案根目录的 .env.development / .env.production 已废弃，这里检查实际生效的公共配置
if [ "$ENVIRONMENT" = "prod" ]; then
  ENV_FILE="config/env/production.common.env"
else
  ENVIRONMENT="test"
  ENV_FILE="config/env/development.common.env"
fi
if [ ! -f "$SCRIPT_DIR/$ENV_FILE" ]; then
  echo "缺少 $ENV_FILE" >&2
  exit 1
fi

# 单实例锁：两个守护实例会互相 kill 对方的 8081 进程，必须挡住
acquire_lock() {
  local old
  if [ -f "$LOCK_FILE" ]; then
    old="$(cat "$LOCK_FILE" 2>/dev/null)"
    case "$old" in
      ''|*[!0-9]*) ;;
      *)
        if kill -0 "$old" 2>/dev/null; then
          echo "已有守护实例在运行（PID ${old}）。请先停掉它：kill ${old}（或在它的终端按 Ctrl+C）。" >&2
          echo "若确认该进程已不存在（仅 PID 被复用），再删除 ${LOCK_FILE} 后重试。" >&2
          exit 1
        fi
        ;;
    esac
  fi
  printf '%s\n' "$$" > "$LOCK_FILE"
}
acquire_lock

# 本机 http_proxy 会拦截 127.0.0.1，自检必须绕过代理，否则拿到的是代理错误页
status_ok() {
  curl --noproxy '*' -fsS --max-time 5 "http://127.0.0.1:${PORT}/status" 2>/dev/null | grep -q 'running'
}

# 取端口上真正监听的进程（Metro 本体，而不是 with-env 包装进程）
port_pids() {
  lsof -nP -tiTCP:"${PORT}" -sTCP:LISTEN 2>/dev/null | sort -u
}

kill_port() {
  local pids pid
  pids="$(port_pids)"
  [ -z "$pids" ] && return 0
  log "端口 ${PORT} 被占用（PID: $(echo "$pids" | tr '\n' ' ')），准备终止"
  for pid in $pids; do
    kill -TERM "$pid" 2>/dev/null || true
  done
  for _ in 1 2 3 4 5; do
    pids="$(port_pids)"
    [ -z "$pids" ] && return 0
    sleep 1
  done
  for pid in $pids; do
    log "进程 ${pid} 未退出，强制终止"
    kill -KILL "$pid" 2>/dev/null || true
  done
}

METRO_PID=""

stop_metro() {
  if [ -n "$METRO_PID" ] && kill -0 "$METRO_PID" 2>/dev/null; then
    kill -TERM "$METRO_PID" 2>/dev/null || true
  fi
  kill_port
  METRO_PID=""
}

start_metro() {
  # 仅显式传入 clear 时清理缓存（保活/定时/体检的重启一律不清理，避免反复全量重编译）
  local do_clear="${1:-}"
  stop_metro
  log "启动 Metro：端口 ${PORT}，host=${HOST}，平台 ${PLATFORM}，环境 ${ENV_FILE}（${ENVIRONMENT}），清理缓存=$([ "$do_clear" = "clear" ] && echo 是 || echo 否)"
  # Metro 输出始终写入日志文件；ECHO_LOG=1 时额外回显到终端。
  # 回显必须用进程替换 >(tee) 而不是管道 | tee：管道会让 $! 变成 tee 的 PID，
  # 导致下面「进程提前退出」的判断失效。
  local -a metro_cmd
  metro_cmd=(node "$ENV_RUNNER" "$ENVIRONMENT" "$PLATFORM" node "$CLI" start --port "$PORT" --host "$HOST")
  if [ "$do_clear" = "clear" ]; then
    metro_cmd+=(--clear)
  fi
  if [ "$ECHO_LOG" = "1" ]; then
    "${metro_cmd[@]}" < /dev/null > >(tee -a "$LOG_FILE") 2>&1 &
  else
    "${metro_cmd[@]}" < /dev/null >> "$LOG_FILE" 2>&1 &
  fi
  METRO_PID=$!
  local i
  for i in $(seq 1 60); do
    if ! kill -0 "$METRO_PID" 2>/dev/null; then
      log "Metro 启动失败：进程提前退出，详见 ${LOG_FILE}"
      return 1
    fi
    if status_ok; then
      local ip
      ip="$(ipconfig getifaddr en0 2>/dev/null)"
      [ -z "$ip" ] && ip="$(ipconfig getifaddr en1 2>/dev/null)"
      log "Metro 已就绪（包装进程 PID ${METRO_PID}）"
      if [ -n "$ip" ]; then
        log "真机连接地址：http://${ip}:${PORT} （手机需与本机同一局域网）"
      fi
      return 0
    fi
    sleep 2
  done
  log "Metro 启动超时（120 秒未就绪）"
  return 1
}

# 服务可用性以「端口有监听 + /status 正常」为准，而不是包装进程 PID。
# with-env 包装进程退出后 CLI 子进程可能仍存活，只盯 PID 会误判并反复重启。
metro_alive() {
  local pid
  pid="$(port_pids | head -1)"
  [ -n "$pid" ] && status_ok
}

RAPID_RESTARTS=0
LAST_RESTART=0

restart_metro() {
  local now
  now="$(date +%s)"
  if [ $((now - LAST_RESTART)) -lt 120 ]; then
    RAPID_RESTARTS=$((RAPID_RESTARTS + 1))
  else
    RAPID_RESTARTS=1
  fi
  LAST_RESTART="$now"
  if [ "$RAPID_RESTARTS" -ge 5 ]; then
    log "2 分钟内已连续重启 ${RAPID_RESTARTS} 次，冷却 60 秒（避免重启风暴）"
    sleep 60
    RAPID_RESTARTS=0
  fi
  log "正在重启 Metro ..."
  if start_metro; then
    log "重启完成"
  else
    log "重启失败，${KEEPALIVE_INTERVAL} 秒后由保活逻辑重试"
    stop_metro
  fi
}

# 读取 Metro 进程内存占用（MB）
# 优先使用 ps 的 RSS；部分 IDE 内置终端禁止执行 ps/top，改用 macOS 自带 footprint
read_rss_mb() {
  local pid="$1" rss_kb mb
  rss_kb="$(ps -o rss= -p "$pid" 2>/dev/null | tr -d ' ')"
  case "$rss_kb" in
    ''|*[!0-9]*) ;;
    *) echo $((rss_kb / 1024)); return 0 ;;
  esac
  if [ -x /usr/bin/footprint ]; then
    mb="$(/usr/bin/footprint "$pid" 2>/dev/null | awk '/Footprint:/ {
      for (i = 1; i < NF; i++) {
        if ($i == "Footprint:") {
          v = $(i + 1) + 0; u = $(i + 2);
          if (u == "GB") v *= 1024;
          else if (u == "KB") v /= 1024;
          printf "%d", v;
          exit
        }
      }
    }')"
    case "$mb" in
      ''|*[!0-9]*) ;;
      *) echo "$mb"; return 0 ;;
    esac
  fi
  return 1
}

# 每 30 分钟一次的资源/健康体检
health_check() {
  local pid rss_mb
  pid="$(port_pids | head -1)"
  if [ -z "$pid" ]; then
    log "体检：端口 ${PORT} 无监听，判定 Metro 失联"
    restart_metro
    return
  fi
  if ! status_ok; then
    log "体检：Metro 接口无响应"
    restart_metro
    return
  fi
  if ! rss_mb="$(read_rss_mb "$pid")"; then
    log "体检：进程 ${pid} 内存读取失败（ps/footprint 均不可用），仅做存活检查"
    return
  fi
  if [ "$rss_mb" -gt "$MEM_LIMIT_MB" ]; then
    log "体检：内存占用 ${rss_mb}MB 超过上限 ${MEM_LIMIT_MB}MB，自动重启"
    restart_metro
  else
    log "体检：正常（Metro PID ${pid}，内存 ${rss_mb}MB / 上限 ${MEM_LIMIT_MB}MB，${CHECK_INTERVAL}s 后复检）"
  fi
}

cleanup() {
  trap - INT TERM
  log "收到退出信号，停止 Metro"
  stop_metro
  # 清空锁文件内容即可，不用 rm（部分受限终端禁止执行 rm）
  : > "$LOCK_FILE"
  exit 0
}

# 注意：绝不能 trap EXIT。命令替换 / 管道会创建子 shell，子 shell 正常退出时
# 会继承并触发 EXIT trap，导致 cleanup 在子 shell 里杀掉刚启动的 Metro，
# 主循环随后又拉起，形成「自己不断重启自己」（v1 的 bug）。
trap cleanup INT TERM

log "==== 守护启动（端口 ${PORT}，host=${HOST}，平台 ${PLATFORM}，环境 ${ENVIRONMENT}，清理缓存=$([ "$CLEAR_CACHE" = "1" ] && echo 是 || echo 否)，终端日志=$([ "$ECHO_LOG" = "1" ] && echo 开 || echo 关)，体检间隔 ${CHECK_INTERVAL}s，内存上限 ${MEM_LIMIT_MB}MB，定时启动间隔 ${FORCE_RESTART_INTERVAL}s）===="
if [ "$ECHO_LOG" != "1" ]; then
  log "Metro 日志未回显到终端，仍写入 ${LOG_FILE}，可用 tail -f 查看"
fi
if [ "$CLEAR_CACHE" = "1" ]; then
  if ! start_metro clear; then
    log "首次启动未成功，进入保活重试循环"
  fi
else
  if ! start_metro; then
    log "首次启动未成功，进入保活重试循环"
  fi
fi

last_check="$(date +%s)"
last_force_restart="$last_check"
while true; do
  sleep "$KEEPALIVE_INTERVAL"
  now="$(date +%s)"

  # 定时无条件启动：到点就重新拉起，不看服务状态、不看内存占用，
  # 也不走 restart_metro 的重启退避/冷却逻辑，保证「无条件」真正生效
  if [ $((now - last_force_restart)) -ge "$FORCE_RESTART_INTERVAL" ]; then
    last_force_restart="$now"
    last_check="$now"
    log "已运行 ${FORCE_RESTART_INTERVAL}s，定时无条件启动 Metro"
    if start_metro; then
      log "定时启动完成"
    else
      log "定时启动失败，${KEEPALIVE_INTERVAL} 秒后由保活逻辑重试"
      stop_metro
    fi
    continue
  fi

  # 保活：以服务可用性为准，失联立刻拉起，不等 30 分钟
  if ! metro_alive; then
    log "检测到 Metro 服务不可用，立即拉起"
    restart_metro
    last_check="$now"
    continue
  fi

  if [ $((now - last_check)) -ge "$CHECK_INTERVAL" ]; then
    last_check="$now"
    health_check
  fi
done
