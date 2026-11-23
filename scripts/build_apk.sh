#!/usr/bin/env bash
set -euo pipefail
# 所有 Android 构建入口统一使用平台变量加载器。
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"
exec node scripts/build_apk.cjs "$@"
