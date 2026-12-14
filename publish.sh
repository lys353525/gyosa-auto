#!/usr/bin/env bash
# 교사 자동화 연구소 — 발행 스크립트
#   ./publish.sh            : 빌드 → main 커밋·푸시 → gh-pages 배포
#   ./publish.sh --clean    : dist/ 를 지우고 새로 빌드
set -euo pipefail
cd "$(dirname "$0")"

python3 build.py "$@"

git add -A
if git diff --cached --quiet; then
  echo "변경된 소스가 없습니다. 배포만 진행합니다."
else
  git commit -m "발행: $(date '+%Y-%m-%d %H:%M')"
fi
# 앞선 실행에서 푸시만 실패했을 수 있으므로, 변경이 없어도 main은 맞춰 둡니다.
git push origin main

REMOTE="$(git remote get-url origin)"
GIT_NAME="$(git config user.name || echo '교사 자동화 연구소')"
GIT_EMAIL="$(git config user.email || echo 'noreply@localhost')"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cp -R dist/. "$TMP"/
(
  cd "$TMP"
  git init -q -b gh-pages
  git config user.name "$GIT_NAME"
  git config user.email "$GIT_EMAIL"
  git add -A
  git commit -q -m "build: $(date '+%Y-%m-%d %H:%M')"
  git remote add origin "$REMOTE"
  git push -q -f origin gh-pages
)
echo "gh-pages 배포 완료"
