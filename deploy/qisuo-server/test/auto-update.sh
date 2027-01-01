#!/usr/bin/env bash
# 用临时目录模拟 Docker，不接触本机容器。
set -euo pipefail
setup=$(realpath "$(dirname "$0")/../setup.sh")
export HOME=$(mktemp -d)
trap 'rm -rf "$HOME"' EXIT
export PATH="$HOME:$PATH"
mkdir "$HOME/qisuo-server"
cd "$HOME/qisuo-server"
echo 'PORT=18200 DOMAIN=example.org TOKEN=test CLAUDE=y CHROME=n' > settings.env
services=(qisuo-server qisuo-codex-worker qisuo-codex-preview qisuo-dsh)
touch "${services[@]}"
cat > "$HOME/docker" <<'MOCK'
#!/usr/bin/env bash
set -eu
echo "$*" >> calls
case $1 in
  inspect) echo true ;;
  container) test -f "$3" ;;
  build) [[ $FAIL != build ]] ;;
  rename) mv "$2" "$3" ;;
  rm) rm -f "${!#}" ;;
  run)
    if [[ $2 == -d ]]; then
      echo new > "$4"
      case $4 in
        qisuo-codex-worker) sock=codex-worker-ipc/codex.sock ;;
        qisuo-codex-preview) sock=codex-previews/preview.sock ;;
        *) exit 0 ;;
      esac
      python3 -c 'import socket,sys; socket.socket(socket.AF_UNIX).bind(sys.argv[1])' "$sock"
    fi ;;
esac
MOCK
printf '#!/bin/bash\necho %040d\n' 1 > "$HOME/git"
printf '#!/bin/bash\n[[ $FAIL != health ]]\n' > "$HOME/curl"
printf '#!/bin/bash\nexit 0\n' > "$HOME/sleep"
chmod +x "$HOME"/{docker,git,curl,sleep}
for failure in build health; do
  if FAIL=$failure bash "$setup" --auto; then exit 1; fi
  [[ ! -e .deployed ]]
  for name in "${services[@]}"; do [[ -f $name && ! -s $name && ! -e $name.previous ]]; done
  if [[ $failure == build ]]; then ! grep -q '^stop ' calls || exit 1; fi
done
grep -q '^start qisuo-server$' calls
FAIL=none bash "$setup" --auto
[[ $(<.deployed) == $(git) ]]
for name in "${services[@]}"; do [[ -s $name && ! -e $name.previous ]]; done
: > calls
FAIL=build bash "$setup" --auto
if grep -q '^build ' calls; then exit 1; fi
echo PASS
