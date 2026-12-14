#!/usr/bin/env bash
# 사용법: bash scripts/check-config-sync.sh [--link]
set -eu

CONFIG="${CONFIG_DIR:-$HOME/config}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if [ ! -f "$CONFIG/setup.sh" ] || [ ! -f "$CONFIG/bin/config-map.sh" ]; then
  echo "프로젝트별 매핑을 지원하는 config 저장소가 필요합니다: $CONFIG" >&2
  exit 1
fi

case "${1:-check}" in
  check|--check) exec bash "$CONFIG/setup.sh" "$ROOT" --check ;;
  --link) exec bash "$CONFIG/setup.sh" "$ROOT" --link ;;
  --copy)
    echo "기존 복사 명령을 링크 설치 명령으로 전환합니다."
    exec bash "$CONFIG/setup.sh" "$ROOT" --link
    ;;
  *) echo "사용법: bash scripts/check-config-sync.sh [--check|--link]" >&2; exit 2 ;;
esac
