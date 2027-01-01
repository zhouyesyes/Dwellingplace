#!/usr/bin/env bash
# 在你自己的服务器上放一份栖所：网页从这里打开，API 也从这里转发（国内不开梯子也能用 OpenRouter）。
#
# 用法（在服务器的终端里粘贴这一行）：
#   bash <(curl -fsSL https://raw.githubusercontent.com/zhouyesyes/Dwellingplace/main/deploy/qisuo-server/setup.sh)
#
# 以后栖所更新了，再运行同一行就会更新（口令、端口不变）。
set -euo pipefail

REPO="https://github.com/zhouyesyes/Dwellingplace.git"
DIR="$HOME/qisuo-server"

say() { printf '\n\033[1;36m%s\033[0m\n' "$*"; }
ask() { # ask 变量名 "问题" "默认值"
  local __v __d="${3:-}"
  if [ -n "$__d" ]; then read -r -p "$2 [$__d]: " __v </dev/tty; else read -r -p "$2: " __v </dev/tty; fi
  printf -v "$1" '%s' "${__v:-$__d}"
}
need() { command -v "$1" >/dev/null 2>&1 || { echo "缺少 $1，请先安装"; exit 1; }; }
if [[ ${1:-} == --install-trigger ]]; then
[[ $EUID == 0 ]]
umask 077
user=qisuo-trigger
home=/var/lib/qisuo-trigger
command -v visudo >/dev/null
if getent passwd "$user" >/dev/null; then
    [[ $(getent passwd "$user" | cut -d: -f6) == "$home" && -f "$home/.qisuo" ]] || exit 1
else
    useradd --system --user-group --home-dir "$home" --no-create-home --shell /bin/sh "$user"
    install -d -m 755 "$home"
    touch "$home/.qisuo"
fi
install -d -m 755 "$home/.ssh"
install -d -m 700 /var/lib/qisuo-actions
key=/var/lib/qisuo-actions/id_ed25519
if [[ ! -e "$key" ]]; then
    ssh-keygen -q -t ed25519 -N '' -C Qisuo-trigger -f "$key"
fi
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
cat > "$tmp" <<'RUN'
#!/bin/bash
set -eu
/usr/bin/systemctl start qisuo-update.service
# 只有新通道已成功触发服务才停用旧入口，再检查一次并发到达的提交。
changed=0
for unit in qisuo-update.timer qisuo-update.path; do
  if /usr/bin/systemctl is-enabled --quiet "$unit" 2>/dev/null || /usr/bin/systemctl is-active --quiet "$unit"; then
    changed=1
    /usr/bin/systemctl disable --now "$unit"
  fi
done
if (( changed )); then /usr/bin/systemctl start qisuo-update.service; fi
RUN
install -m 755 "$tmp" /usr/local/sbin/qisuo-trigger
echo 'qisuo-trigger ALL=(root) NOPASSWD: /usr/local/sbin/qisuo-trigger' > "$tmp"
visudo -cf "$tmp"
install -m 440 "$tmp" /etc/sudoers.d/qisuo-trigger
printf 'restrict,command="/usr/bin/sudo -n /usr/local/sbin/qisuo-trigger" %s\n' "$(ssh-keygen -y -f "$key")" > "$tmp"
install -m 644 "$tmp" "$home/.ssh/authorized_keys"

repo=zhouyesyes/Dwellingplace
hostkey=/etc/ssh/ssh_host_ed25519_key.pub
test -s "$hostkey"
github=(gh)
if [[ -n ${SUDO_USER:-} && $SUDO_USER != root ]]; then github=(sudo -H -u "$SUDO_USER" gh); fi
if "${github[@]}" auth status --hostname github.com >/dev/null 2>&1; then
ask host "栖所服务器公网 IPv4"
ask port "SSH 公网端口" 22
[[ $host =~ ^[0-9.]+$ && $port =~ ^[0-9]+$ ]] || exit 1
  "${github[@]}" secret set QISUO_HOST -R "$repo" -b "$host"
  "${github[@]}" secret set QISUO_HOST_KEY -R "$repo" < "$hostkey"
  "${github[@]}" variable set QISUO_PORT -R "$repo" -b "$port"
  "${github[@]}" secret set QISUO_TRIGGER_KEY -R "$repo" < "$key"
  "${github[@]}" workflow run qisuo.yml -R "$repo" --ref main
  echo "已请求首次部署，请检查 GitHub Actions"
else
  echo "请按 docs/server-auto-update.md 配置 GitHub Actions，私钥请勿发到聊天中"
fi
exit
fi
need docker; need curl; need openssl
SUDO=""; docker ps >/dev/null 2>&1 || SUDO="sudo"

# 构建镜像：不刷屏。进度用 plain（每步只打新的一行，不原地刷新），完整输出存进日志，屏幕上只留每一步的标题；失败时把日志末尾原样打出来
build_quiet() { # build_quiet 说明 docker-build 的参数…
  local what="$1" log rc; shift
  log=$(mktemp)
  set +e
  BUILDKIT_PROGRESS=plain $SUDO docker build --progress=plain "$@" >"$log" 2>&1
  rc=$?
  set -e
  if [ "$rc" -eq 0 ]; then
    grep -E '^#[0-9]+ \[' "$log" | sed -E 's/^#[0-9]+ //' | awk '!seen[$0]++' | cut -c1-90 | sed 's/^/  /' || true
    echo "  $what 构建成功 ✓"
    rm -f "$log"
  else
    say "$what 构建失败，下面是最后的报错（完整日志在 $log）："
    tail -n 60 "$log"
    if (( AUTO )); then rm -f "$log"; fi
    exit 1
  fi
}

SCRIPT=$(realpath "${BASH_SOURCE[0]}" 2>/dev/null || true)
mkdir -p "$DIR/data"; chmod 700 "$DIR/data"; cd "$DIR"
AUTO=0
if [[ ${1:-} == --enable-auto || ${1:-} == --enable-actions ]]; then
  need systemctl; need flock; need git
  [[ -f settings.env && -n ${BASH_SOURCE[0]} ]] || { echo "请先用原安装账号完成安装"; exit 1; }
  admin=()
  if (( EUID != 0 )); then
    admin=(sudo)
    [[ -z $SUDO ]] || { echo "当前账号没有直接运行 Docker 的权限，无法后台更新"; exit 1; }
  fi
  [[ -f $SCRIPT ]] || { echo "请先下载脚本再执行"; exit 1; }
  exec 8>.update.lock
  flock -n 8 || { echo "有更新正在进行，请稍后重试"; exit 1; }
  if [[ $1 == --enable-auto ]]; then
    mkdir -p update-events
    chmod 700 update-events
    if [[ ! -s update-secret ]]; then
      (umask 077; openssl rand -hex 32 > update-secret)
    fi
    if [[ -f /etc/systemd/system/qisuo-update.timer ]]; then
      "${admin[@]}" systemctl disable --now qisuo-update.timer
    fi
  fi
  install -m 700 "$SCRIPT" update.sh.new
  bash -n update.sh.new
  mv update.sh.new update.sh
  "${admin[@]}" tee /etc/systemd/system/qisuo-update.service >/dev/null <<UNIT
[Unit]
Description=Update Qisuo from main
After=docker.service network-online.target
[Service]
Type=oneshot
User=$(id -un)
Environment="HOME=$HOME"
ExecStartPre=/bin/rm -f "$DIR/update-events/pending"
ExecStart=/bin/bash "$DIR/update.sh" --auto
TimeoutStartSec=45min
UMask=0077
UNIT
  if [[ $1 == --enable-actions ]]; then
    "${admin[@]}" systemctl daemon-reload
    exec 8>&-
    "${admin[@]}" bash "$SCRIPT" --install-trigger
    exit
  fi
  "${admin[@]}" tee /etc/systemd/system/qisuo-update.path >/dev/null <<UNIT
[Unit]
Description=Watch for verified Qisuo push events
[Path]
PathExists=$DIR/update-events/pending
Unit=qisuo-update.service
[Install]
WantedBy=multi-user.target
UNIT
  "${admin[@]}" systemctl daemon-reload
  rm -f .deployed
  exec 8>&-
  "${admin[@]}" systemctl enable --now qisuo-update.path
  "${admin[@]}" systemctl start qisuo-update.service
  . ./settings.env
  [[ $(curl -sS -m 5 -X POST -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/github/update") == 401 ]] || {
    echo "Webhook 入口未就绪，请检查服务日志"; exit 1;
  }
  echo "请在 GitHub 仓库 Settings → Webhooks 配置推送通知"
  echo "Payload URL: https://$DOMAIN/api/github/update"
  echo "Content type: application/json，选择 Just the push event"
  echo "Secret 请在服务器执行 cat ~/qisuo-server/update-secret 查看，勿发给他人"
  exit
fi
if command -v flock >/dev/null; then
  exec 9>.update.lock
  flock -n 9 || { echo "已有更新在运行"; exit 1; }
fi
if [[ ${1:-} == --auto ]]; then
  AUTO=1
  [[ -s settings.env ]] || exit 1
  need flock
  REV=$(GIT_TERMINAL_PROMPT=0 git ls-remote --exit-code "$REPO" refs/heads/main | cut -f1)
  [[ $REV =~ ^[0-9a-f]{40}$ ]] || exit 1
  [[ $(docker inspect -f '{{.State.Running}}' qisuo-server) == true ]] || exit 1
  if [[ -f .deployed && $(<.deployed) == "$REV" ]]; then exit 0; fi
  say "更新到 $REV"
else
  rm -f .deployed
fi
if [ -f settings.env ]; then
  # shellcheck disable=SC1091
  . ./settings.env
  say "更新栖所服务器（口令、端口、网址不变）"
else
  say "在这台服务器上放一份栖所"
  ask PORT "1. 端口（不和别的冲突就行）" "18200"
  ask DOMAIN "2. 栖所的网址（比如 app.example.com，不要写 https://）" ""
  DOMAIN=${DOMAIN#https://}; DOMAIN=${DOMAIN#http://}; DOMAIN=${DOMAIN%%/*}
  [ -n "$DOMAIN" ] || { echo "网址不能为空"; exit 1; }
  TOKEN=$(openssl rand -hex 16)
  printf 'PORT=%s\nDOMAIN=%s\nTOKEN=%s\n' "$PORT" "$DOMAIN" "$TOKEN" > settings.env
  chmod 600 settings.env
fi

if (( AUTO )); then
  : "${CHROME:?}" "${CLAUDE:?}"
else
# 他的浏览器：第一次问一下装不装（以后不再问；想改就编辑 settings.env 里的 CHROME=y / n）
if [ -z "${CHROME:-}" ]; then
  ask CHROME "要给他装一个浏览器吗？能打开网页、看网页里的图（大约多占 500MB 内存）y / n" "y"
  case "$CHROME" in [Yy]*) CHROME=y ;; *) CHROME=n ;; esac
  echo "CHROME=$CHROME" >> settings.env
fi
# 小螃蟹（cc，Claude Code）：第一次问一下接不接（以后不再问；想改就编辑 settings.env 里的 CLAUDE=y / n）
if [ -z "${CLAUDE:-}" ]; then
  ask CLAUDE "要让小螃蟹（Claude Code，用你的 Claude 订阅）住进栖所吗？y / n" "y"
  case "$CLAUDE" in [Yy]*) CLAUDE=y ;; *) CLAUDE=n ;; esac
  echo "CLAUDE=$CLAUDE" >> settings.env
fi
# 工作间已经拆掉了：settings.env 里以前记的工作间设置也清掉
sed -i -E '/^(CODEX|CODEX_KEY|CODEX_GITHUB|GATE_ALLOW)=/d' settings.env
fi
BRIDGE_REF="8db89c1a3c516a8ae7ddeb7adb070c98caafe3f2" # chrome-mcp-bridge 2.4.1
$SUDO docker network create qisuo-net >/dev/null 2>&1 || true

cat > Dockerfile <<'DOCKER'
# 两个镜像共用同一份源码，依赖仅在清单变化时重装。
FROM node:24.22.3-bookworm-slim AS source
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
ARG REPO
ARG CACHEBUST
ARG REF
WORKDIR /src
RUN echo "$CACHEBUST" && git init && git fetch --depth 1 "$REPO" "$REF" && git checkout FETCH_HEAD

FROM node:24.22.3-bookworm-slim AS deps
WORKDIR /deps
COPY --from=source /src/package.json /src/package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM source AS build
COPY --from=deps /deps/node_modules /src/node_modules
RUN npm run build

# DSH 单独运行，容器只挂聊天通信的 Unix socket 目录。
FROM node:24.22.3-bookworm-slim AS dsh
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git && rm -rf /var/lib/apt/lists/*
RUN npm install -g @deepseek-ai/dsh@0.2.2-rc.5 --no-audit --no-fund && npm cache clean --force
COPY --from=build /src/deploy/qisuo-server/dsh-worker.mjs /app/dsh-worker.mjs
ENV DSH_SOCKET=/dsh-ipc/dsh.sock
CMD ["node", "/app/dsh-worker.mjs"]

# 第三段：真正运行的镜像。只装运行要用的（git、小螃蟹），最后才放会变的网页和程序文件
FROM node:24.22.3-bookworm-slim
WORKDIR /app
# 小螃蟹：Claude Code（登录用的 token 不在镜像里，启动时从 claude.env 给）；git 给小螃蟹拉对话本用
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates curl bubblewrap chromium fonts-noto-cjk && rm -rf /var/lib/apt/lists/*
# CLAUDE_WEEK 每周变一次：每周顺带更新一次小螃蟹，其余时候直接用缓存
ARG CLAUDE_WEEK=0
RUN echo "第 $CLAUDE_WEEK 周" && npm install -g @anthropic-ai/claude-code --no-audit --no-fund && npm cache clean --force && rm -rf /root/.npm
# 小章鱼派活：Codex 命令行（用 ChatGPT 订阅登录，凭据目录 /codex-home 挂的是服务器上的持久目录）。同样每周顺带更新一次
RUN echo "第 $CLAUDE_WEEK 周 codex" && npm install -g @openai/codex --no-audit --no-fund && npm cache clean --force && rm -rf /root/.npm
ENV PORT=8080 DIST=/app/dist DATA_DIR=/app/data DISABLE_AUTOUPDATER=1 CODEX_HOME=/codex-home
CMD ["node", "/app/server.mjs"]
COPY --from=build /src/deploy/qisuo-server/package*.json /app/
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && rm -rf /root/.npm
COPY --from=build /src/deploy/qisuo-server/*.mjs /app/
RUN chmod +x /app/qisuo-git.mjs && mkdir -p /app/codex-bin && ln -s /app/qisuo-git.mjs /app/codex-bin/git
COPY --from=build /src/dist /app/dist
DOCKER

BUILD_REV=${REV:-refs/heads/main}
CACHE_KEY=$BUILD_REV
if (( ! AUTO )); then
  # 手动安装不依赖宿主机的 git
  CACHE_KEY=$(date +%s)
fi
say "下载最新的栖所并构建…"
build_quiet "栖所" --build-arg REPO="$REPO" --build-arg REF="$BUILD_REV" --build-arg CACHEBUST="$CACHE_KEY" --build-arg CLAUDE_WEEK="$(date +%G%V)" -t qisuo-server .
build_quiet "DSH" --target dsh --build-arg REPO="$REPO" --build-arg REF="$BUILD_REV" --build-arg CACHEBUST="$CACHE_KEY" -t qisuo-dsh .
$SUDO docker run --rm --network none qisuo-dsh dsh --profile acp --help >/dev/null

CHROME_ENV=""
if [ "$CHROME" = "y" ]; then
  if (( ! AUTO )); then
  say "装他的浏览器（第一次要几分钟）…"
  mkdir -p chrome "$DIR/chrome-profile"
  RAW="https://raw.githubusercontent.com/zhouyesyes/Dwellingplace/main/deploy/qisuo-server/chrome"
  curl -fsSL "$RAW/Dockerfile" -o chrome/Dockerfile && curl -fsSL "$RAW/start.sh" -o chrome/start.sh && curl -fsSL "$RAW/remote.py" -o chrome/remote.py
  build_quiet "他的浏览器" --build-arg BRIDGE_REF="$BRIDGE_REF" -t qisuo-chrome chrome
  $SUDO docker rm -f qisuo-chrome >/dev/null 2>&1 || true
  # 不开任何端口：只有栖所服务器在内部网络里能连到它
  $SUDO docker run -d --name qisuo-chrome --restart unless-stopped --network qisuo-net \
    --memory 1500m --shm-size 512m -v "$DIR/chrome-profile:/profile" qisuo-chrome >/dev/null
  fi
  CHROME_ENV="-e CHROME_URL=http://qisuo-chrome:9224 -e CHROME_CTL_URL=http://qisuo-chrome:9225 -e CHROME_PROFILE=/chrome-profile -v $DIR/chrome-profile:/chrome-profile"
else
  (( AUTO )) || $SUDO docker rm -f qisuo-chrome >/dev/null 2>&1 || true
fi

if (( AUTO )); then
  CLAUDE_ENV=""
  if [[ $CLAUDE == y && -s claude.env ]]; then
    for f in claude.env memory.env routine.env; do
      if [[ -s $f ]]; then CLAUDE_ENV+=" --env-file $DIR/$f"; fi
    done
  fi
  CODEX_ENV=""
  if [[ -s codex.env ]]; then CODEX_ENV="--env-file $DIR/codex.env"; fi
else
# 工作间已经拆掉了：以前装过的话，把它的容器、镜像、内部网络一起拿掉（文件夹留着，删不删你定，见 docs/worklog.md）
$SUDO docker rm -f qisuo-codex qisuo-codex-gate >/dev/null 2>&1 || true
$SUDO docker rmi qisuo-codex qisuo-codex-gate >/dev/null 2>&1 || true

# 小螃蟹登录：只在服务器终端里做一次。token 存在 claude.env（只有你能读），不经过浏览器、不用发给任何人
CLAUDE_ENV=""
if [ "$CLAUDE" = "y" ]; then
  # 已经登录过：先试一句，不通就问要不要重新登录
  if [ -s claude.env ]; then
    if CLAUDE_TRY=$($SUDO docker run --rm --env-file claude.env -w /tmp qisuo-server claude -p "只回复 ok" --tools "" --model haiku 2>&1); then
      echo "  小螃蟹登录还好着 ✓"
    else
      echo "  小螃蟹的登录不通：$(printf '%s' "$CLAUDE_TRY" | tail -n 1 | cut -c1-200)"
      ask RELOGIN "重新给小螃蟹登录？(y/n)" "y"
      [ "$RELOGIN" = "y" ] && rm -f claude.env
    fi
  fi
  if [ ! -s claude.env ]; then
    say "给小螃蟹登录 Claude（用你的订阅，只要一次）"
    echo "  一步一步来："
    echo "    1) 下面会显示一个链接：在手机上打开它；"
    echo "    2) 登录你的 Claude 账号，点「同意 / Authorize」；"
    echo "    3) 页面上会给一串码：复制它，回到这里粘贴、回车；"
    echo "    4) 然后会打出一长串以 sk-ant-oat 开头的 token（长期有效，不用天天重登）：整串复制，下一步粘进去。"
    echo "    （这串 token 只存在这台服务器的 claude.env 里，不会进仓库，也不要发给任何人。）"
    $SUDO docker run --rm -it qisuo-server claude setup-token </dev/tty || true
    read -r -s -p "把上面那串 sk-ant-oat… 的 token 粘贴在这里，回车（不会显示出来；不想现在弄就直接回车）: " CLAUDE_TOKEN </dev/tty; echo
    # 终端里一长串可能被折成几行：没粘完就接着读，空格换行都去掉
    while [ -n "$CLAUDE_TOKEN" ] && [ "${#CLAUDE_TOKEN}" -lt 100 ]; do
      read -r -s -p "  好像只粘到一半（${#CLAUDE_TOKEN} 个字）：把剩下的也粘过来回车；已经完整了就直接回车: " MORE </dev/tty; echo
      [ -z "$MORE" ] && break
      CLAUDE_TOKEN="$CLAUDE_TOKEN$MORE"
    done
    CLAUDE_TOKEN=$(printf '%s' "$CLAUDE_TOKEN" | tr -d '[:space:]')
    if [ -n "$CLAUDE_TOKEN" ]; then
      ( umask 077; printf 'CLAUDE_CODE_OAUTH_TOKEN=%s\n' "$CLAUDE_TOKEN" > claude.env )
      if CLAUDE_TRY=$($SUDO docker run --rm --env-file claude.env -w /tmp qisuo-server claude -p "只回复 ok" --tools "" --model haiku 2>&1); then
        echo "  记好了，试了一句也通了 ✓"
      else
        echo "  记下了，但试了一句没通：$(printf '%s' "$CLAUDE_TRY" | tail -n 1 | cut -c1-200)"
        echo "  多半是 token 没粘完整。再运行一次安装那一行，选重新登录就好。"
      fi
    else
      echo "  先跳过了：以后想登录，再运行一次安装那一行。"
    fi
  fi
  [ -s claude.env ] && CLAUDE_ENV="--env-file $DIR/claude.env"

  # 小螃蟹的对话本：私人仓库 qisuo-memory 的钥匙（GitHub 上生成的、只能碰这个仓库的那把）。只在这里粘一次，存在 memory.env（只有你能读）
  if [ -n "$CLAUDE_ENV" ] && [ ! -s memory.env ]; then
    say "小螃蟹的对话本（私人仓库 qisuo-memory）"
    echo "  在 GitHub 生成一把只能碰 qisuo-memory、Contents 读写的钥匙（github_pat_ 开头），粘在这里。"
    read -r -s -p "  粘贴钥匙后回车（不会显示；不想现在弄就直接回车）: " MEM_TOKEN </dev/tty; echo
    MEM_TOKEN=$(printf '%s' "$MEM_TOKEN" | tr -d '[:space:]')
    if [ -n "$MEM_TOKEN" ]; then
      ask MEM_REPO "  仓库（你的用户名/仓库名）" "zhouyesyes/qisuo-memory"
      if curl -fsS -o /dev/null -H "Authorization: Bearer $MEM_TOKEN" "https://api.github.com/repos/$MEM_REPO/contents/"; then
        ( umask 077; printf 'CRAB_MEMORY_TOKEN=%s\nCRAB_MEMORY_REPO=%s\n' "$MEM_TOKEN" "$MEM_REPO" > memory.env )
        echo "  记好了，试了一下也能打开这个仓库 ✓"
      else
        echo "  这把钥匙打不开 $MEM_REPO：看看是不是没勾这个仓库、或者 Contents 没给读写。没记下，下次运行再粘。"
      fi
    else
      echo "  先跳过了：以后想接，再运行一次安装那一行。"
    fi
  fi
  [ -n "$CLAUDE_ENV" ] && [ -s memory.env ] && CLAUDE_ENV="$CLAUDE_ENV --env-file $DIR/memory.env"

  # 派活去云端：Claude Code 例行任务的「API 触发」地址和钥匙（在 claude.ai/code/routines 里生成的）。存在 routine.env（只有你能读）
  if [ "$CLAUDE" = "y" ] && [ -n "$CLAUDE_ENV" ] && [ ! -s routine.env ]; then
    say "小螃蟹派活去云端（Claude Code 例行任务的 API 触发）"
    echo "  在例行任务的 API 触发里，复制那个地址（https://api.anthropic.com/v1/claude_code/routines/…/fire）粘在这里。"
    read -r -p "  地址（不想现在弄就直接回车）: " R_URL </dev/tty
    R_URL=$(printf '%s' "$R_URL" | tr -d '[:space:]')
    case "$R_URL" in
      "") echo "  先跳过了：以后想接，再运行一次安装那一行。" ;;
      https://*) ;;
      *) R_URL="https://api.anthropic.com/v1/claude_code/routines/$R_URL/fire" ;; # 只粘了 id 也行
    esac
    if [ -n "$R_URL" ]; then
      read -r -s -p "  再粘生成的钥匙（不会显示）: " R_TOKEN </dev/tty; echo
      R_TOKEN=$(printf '%s' "$R_TOKEN" | tr -d '[:space:]')
      if [ -n "$R_TOKEN" ]; then
        ( umask 077; printf 'CRAB_ROUTINE_URL=%s\nCRAB_ROUTINE_TOKEN=%s\n' "$R_URL" "$R_TOKEN" > routine.env )
        echo "  记好了 ✓（不在这里试派一次，免得白开一个云端窗口；在栖所里让小螃蟹派第一件活就知道通没通）"
      else
        echo "  没粘钥匙，先跳过了。"
      fi
    fi
  fi
  [ -n "$CLAUDE_ENV" ] && [ -s routine.env ] && CLAUDE_ENV="$CLAUDE_ENV --env-file $DIR/routine.env"
fi

# 小章鱼派活去 Codex：登录凭据放在服务器上的 codex-home（重建容器也不丢）；开分支、开 PR 要一把只能碰栖所仓库的 GitHub 钥匙，存在 codex.env（只有你能读）
mkdir -p "$DIR/codex-home"; chmod 700 "$DIR/codex-home"
CODEX_ENV=""
if [ -s codex.env ]; then
  say "小章鱼派活（Codex）的 GitHub 钥匙：已经有一把了"
  echo "  想让派活能改栖所以外的仓库，就在 GitHub 把这把钥匙的仓库范围加上它们（或者新生成一把，Contents 和 Pull requests 读写），新的粘在这里；不换就直接回车。"
else
  say "小章鱼派活（Codex）的 GitHub 钥匙"
  echo "  在 GitHub 生成一把钥匙（Fine-grained，Contents 和 Pull requests 都给读写），至少要能碰 Dwellingplace（栖所仓库）；想让派活也能改别的仓库就一起勾上，别勾 qisuo-memory。github_pat_ 开头，粘在这里。"
fi
if true; then
  read -r -s -p "  粘贴钥匙后回车（不会显示；不想现在弄就直接回车）: " GH_TOKEN_IN </dev/tty; echo
  GH_TOKEN_IN=$(printf '%s' "$GH_TOKEN_IN" | tr -d '[:space:]')
  if [ -n "$GH_TOKEN_IN" ]; then
    if curl -fsS -o /dev/null -H "Authorization: Bearer $GH_TOKEN_IN" "https://api.github.com/repos/zhouyesyes/Dwellingplace"; then
      ( umask 077; printf 'CODEX_GITHUB_TOKEN=%s\n' "$GH_TOKEN_IN" > codex.env )
      echo "  记好了，试了一下也能打开栖所仓库 ✓"
    else
      echo "  这把钥匙打不开栖所仓库：看看是不是没勾这个仓库。没记下，下次运行再粘。"
    fi
  else
    echo "  先跳过了：以后想接，再运行一次安装那一行。"
  fi
fi
[ -s codex.env ] && CODEX_ENV="--env-file $DIR/codex.env"
# 登录小脚本：在服务器终端跑一行，屏幕上打出链接和验证码（设备验证码方式，要先在 ChatGPT 网页「设置 → 安全」里打开）
cat > codex-login.sh <<CODEX_LOGIN
#!/usr/bin/env bash
S=""; docker ps >/dev/null 2>&1 || S="sudo"
mkdir -p "$DIR/codex-home"
echo "下面会显示一个链接和一串验证码：在手机上打开链接、登录 ChatGPT、输入验证码。"
\$S docker run --rm -it -v "$DIR/codex-home:/codex-home" -e CODEX_HOME=/codex-home qisuo-server codex login --device-auth
echo; echo "登录好了没（下面一行显示 Logged in 就是好了）："
\$S docker run --rm -v "$DIR/codex-home:/codex-home" -e CODEX_HOME=/codex-home qisuo-server codex login status
CODEX_LOGIN
cat > codex-status.sh <<CODEX_STATUS
#!/usr/bin/env bash
S=""; docker ps >/dev/null 2>&1 || S="sudo"
\$S docker run --rm -v "$DIR/codex-home:/codex-home" -e CODEX_HOME=/codex-home qisuo-server codex login status
CODEX_STATUS
chmod +x codex-login.sh codex-status.sh
if CODEX_TRY=$($SUDO docker run --rm -v "$DIR/codex-home:/codex-home" -e CODEX_HOME=/codex-home qisuo-server codex login status 2>&1); then
  echo "  小章鱼的 Codex 登录还好着 ✓"
else
  echo "  小章鱼的 Codex 还没登录（或登录不通）：$(printf '%s' "$CODEX_TRY" | tail -n 1 | cut -c1-120)"
fi

# 仓库执行单独隔离。先验证 Bubblewrap，再替换主容器。
fi
say "检查 Codex 仓库执行环境…"
# Bubblewrap 要在自己的 PID 命名空间里挂载 proc，Docker 的路径遮蔽会拦住它。
WORKER_SECURITY=(--security-opt seccomp=unconfined --security-opt no-new-privileges --security-opt systempaths=unconfined)
if [ -r /sys/module/apparmor/parameters/enabled ] && grep -q '^Y' /sys/module/apparmor/parameters/enabled; then
  if (( ! AUTO )); then
  need apparmor_parser
  # Ubuntu 的 unprivileged_userns 规则需要一个显式声明 userns 的专用 profile。
  printf '%s\n' 'profile qisuo-codex-worker flags=(unconfined) { userns, }' | $SUDO tee /etc/apparmor.d/qisuo-codex-worker >/dev/null
  $SUDO apparmor_parser -r /etc/apparmor.d/qisuo-codex-worker
  fi
  WORKER_SECURITY+=(--security-opt apparmor=qisuo-codex-worker)
fi
if ! $SUDO docker run --rm --network none "${WORKER_SECURITY[@]}" --entrypoint bwrap qisuo-server \
  --unshare-user --unshare-pid --unshare-net --ro-bind / / --proc /proc --dev /dev -- /bin/true; then
  say "Codex 仓库执行环境没通过隔离测试，栖所主容器还在运行。请把这段报错发来。"
  exit 1
fi

if [ ! -e "$DIR/codex-workspaces" ] && [ -d "$DIR/data/codex-chat-work" ]; then
  cp -a "$DIR/data/codex-chat-work" "$DIR/codex-workspaces"
fi
mkdir -p "$DIR/codex-workspaces" "$DIR/codex-worker-ipc/git"
chmod 700 "$DIR/codex-workspaces" "$DIR/codex-worker-ipc" "$DIR/codex-worker-ipc/git"
# 自动切换时先留存旧容器，失败按相反顺序恢复。
services=(qisuo-server qisuo-dsh qisuo-codex-preview qisuo-codex-worker)
rollback() {
  trap - EXIT INT TERM
  set +e
  echo "新版未通过检查，恢复旧容器"
  for name in qisuo-codex-worker qisuo-codex-preview qisuo-dsh qisuo-server; do
    if docker container inspect "$name.previous" >/dev/null 2>&1; then
      docker rm -f "$name" >/dev/null 2>&1
      docker rename "$name.previous" "$name" && docker start "$name"
    fi
  done
  exit 1
}
if (( AUTO )); then
  for name in "${services[@]}"; do
    docker container inspect "$name" >/dev/null
    if docker container inspect "$name.previous" >/dev/null 2>&1; then
      echo "存在未完成的切换 $name.previous，请先检查容器"; exit 1
    fi
  done
  trap rollback EXIT
  trap 'exit 1' INT TERM
  for name in "${services[@]}"; do
    docker rename "$name" "$name.previous"
    docker stop "$name.previous" >/dev/null
  done
fi
(( AUTO )) || $SUDO docker rm -f qisuo-codex-worker >/dev/null 2>&1 || true
rm -f "$DIR/codex-worker-ipc/codex.sock" "$DIR/codex-worker-ipc/git/git.sock"
$SUDO docker run -d --name qisuo-codex-worker --restart unless-stopped --init \
  "${WORKER_SECURITY[@]}" --pids-limit 384 --shm-size 256m \
  -e QISUO_CODEX_WORKER=1 -e QISUO_REAL_GIT=/usr/lib/qisuo/git $CODEX_ENV -v "$DIR/codex-workspaces:/codex-workspaces" \
  -v "$DIR/codex-worker-ipc:/codex-worker-ipc" -v "$DIR/codex-home:/codex-home" \
  qisuo-server sh -ec 'mkdir -p /usr/lib/qisuo; if [ ! -e /usr/lib/qisuo/git ]; then mv /usr/bin/git /usr/lib/qisuo/git; fi; ln -sf /app/qisuo-git.mjs /usr/bin/git; exec node /app/codex-worker.mjs' >/dev/null
for _ in $(seq 1 20); do
  [ ! -S "$DIR/codex-worker-ipc/codex.sock" ] || break
  sleep 1
done
[ -S "$DIR/codex-worker-ipc/codex.sock" ] || { say "仓库执行容器没启动，栖所主容器还在运行"; $SUDO docker logs --tail 20 qisuo-codex-worker; exit 1; }

if ! $SUDO docker exec qisuo-codex-worker node /app/codex-worker.mjs --check; then
  say "Codex 没能在仓库里创建会话，栖所主容器还在运行。"
  exit 1
fi

say "启动独立 Chromium 截图服务…"
mkdir -p "$DIR/codex-previews"
chmod 700 "$DIR/codex-previews"
(( AUTO )) || $SUDO docker rm -f qisuo-codex-preview >/dev/null 2>&1 || true
rm -f "$DIR/codex-previews/preview.sock"
if $SUDO docker run -d --name qisuo-codex-preview --restart unless-stopped --init --network none \
  --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:rw,nosuid,nodev,size=256m \
  --pids-limit 256 --memory 768m --shm-size 128m -e HOME=/tmp -e QISUO_CODEX_PREVIEW=1 \
  -v "$DIR/codex-previews:/codex-previews" qisuo-server node /app/codex-preview.mjs >/dev/null; then
  for _ in $(seq 1 15); do
    [ ! -S "$DIR/codex-previews/preview.sock" ] || break
    sleep 1
  done
  if ! $SUDO docker exec qisuo-codex-preview node /app/codex-preview.mjs --check; then
    if (( AUTO )); then exit 1; fi
    say "Chromium 截图自检没通过，继续更新栖所；截图功能可能暂时不可用。"
  fi
else
    if (( AUTO )); then exit 1; fi
  say "Chromium 截图服务没启动，继续更新栖所。"
fi

say "启动…"
# DSH 只通过 Unix socket 收消息。工作文件放内存，结束这轮后清掉。
$SUDO docker volume create qisuo-dsh-ipc >/dev/null
(( AUTO )) || $SUDO docker rm -f qisuo-dsh >/dev/null 2>&1 || true
$SUDO docker run -d --name qisuo-dsh --restart unless-stopped --init --read-only \
  --network bridge --cap-drop ALL --security-opt no-new-privileges --memory 768m --pids-limit 128 \
  --tmpfs /tmp:rw,nosuid,nodev,size=128m -v qisuo-dsh-ipc:/dsh-ipc qisuo-dsh >/dev/null
dsh_ready=""
for _ in $(seq 1 10); do
  if $SUDO docker exec qisuo-dsh test -S /dsh-ipc/dsh.sock; then dsh_ready=1; break; fi
  sleep 1
done
[ -n "$dsh_ready" ] || { say "DSH 没启动起来，现有栖所主容器还在运行。"; exit 1; }
(( AUTO )) || $SUDO docker rm -f qisuo-server >/dev/null 2>&1 || true
$SUDO docker network rm codex-int >/dev/null 2>&1 || true # 旧的栖所服务器也连着它，拿掉服务器以后才删得掉
UPDATE_MOUNTS=()
if [[ -s update-secret && -d update-events ]]; then
  UPDATE_MOUNTS=(-v "$DIR/update-secret:/run/qisuo-secret:ro" -v "$DIR/update-events:/run/qisuo-update")
fi
MUSI_DOORBELL_ENV=()
[ ! -s "$DIR/musi-doorbell.env" ] || MUSI_DOORBELL_ENV=(--env-file "$DIR/musi-doorbell.env")
# shellcheck disable=SC2086
$SUDO docker run -d --name qisuo-server --restart unless-stopped --network qisuo-net \
  "${UPDATE_MOUNTS[@]}" "${MUSI_DOORBELL_ENV[@]}" \
  -v "$DIR/codex-previews:/codex-previews" -e CODEX_WORKER_SOCKET=/codex-worker-ipc/codex.sock -v "$DIR/codex-worker-ipc:/codex-worker-ipc:ro" -v "$DIR/codex-workspaces:/codex-workspaces" \
  -e DSH_SOCKET=/dsh-ipc/dsh.sock -v qisuo-dsh-ipc:/dsh-ipc:ro \
  -p "127.0.0.1:$PORT:8080" -e PROXY_TOKEN="$TOKEN" $CHROME_ENV $CLAUDE_ENV $CODEX_ENV -v "$DIR/data:/app/data" -v "$DIR/codex-home:/codex-home" qisuo-server >/dev/null

ok=""
for _ in $(seq 1 20); do
  if curl -fsS --max-time 5 "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then ok=1; break; fi
  sleep 2
done
[ -n "$ok" ] || { say "没启动起来，看看日志："; $SUDO docker logs --tail 30 qisuo-server; exit 1; }

if (( AUTO )); then
  curl -fsS --max-time 10 "http://127.0.0.1:$PORT/" >/dev/null
  if [[ -s update-secret ]]; then
    [[ $(curl -sS -m 5 -X POST -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/github/update") == 401 ]] || exit 1
  fi
  printf '%s\n' "$REV" > .deployed.new
  mv .deployed.new .deployed
  trap - EXIT INT TERM
  for name in "${services[@]}"; do
    old=$(docker inspect -f '{{.Image}}' "$name.previous")
    docker rm "$name.previous" >/dev/null
    if [[ $(docker image inspect -f '{{len .RepoTags}}' "$old") == 0 ]]; then docker image rm "$old" >/dev/null 2>&1 || true; fi
  done
  say "已上线 $REV"
  exit 0
fi
say "试试从这台服务器连 OpenRouter…"
code=$(curl -s -o /dev/null -w '%{http_code}' -m 20 "http://127.0.0.1:$PORT/p/$TOKEN/openrouter/v1/models" || true)
if [ "$code" = "200" ]; then echo "  连得上 ✓"; else echo "  没连上（返回 $code）。网页照样能用，API 转发可能不行，把这句截图给我。"; fi

if [ -n "$CLAUDE_ENV" ]; then CLAUDE_INFO="已登录：在栖所「设置 → 小螃蟹」点「请小螃蟹住进来」，接口地址填 https://$DOMAIN/p/$TOKEN/claude/v1"
elif [ "$CLAUDE" = "y" ]; then CLAUDE_INFO="装好了但还没登录：再运行一次安装那一行，按提示登录"
else CLAUDE_INFO="没接（想接：把 settings.env 里的 CLAUDE=n 改成 y，再运行一次安装那一行）"; fi
if [ "$CHROME" = "y" ]; then CHROME_INFO="已安装：在栖所「设置 → 工具 → 浏览器」点「接上浏览器」"
else CHROME_INFO="没装（想装：把 settings.env 里的 CHROME=n 改成 y，再运行一次安装那一行）"; fi
if [ -n "$CODEX_ENV" ]; then CODEX_INFO="GitHub 钥匙已放好；登录状态见下面的命令"; else CODEX_INFO="还没放 GitHub 钥匙：再运行一次安装那一行，按提示粘贴"; fi
INFO="$DIR/栖所服务器信息.txt"
cat > "$INFO" <<INFO_EOF
【还差一步：在 Cloudflare 隧道里加一条】
  Cloudflare → Zero Trust → 网络 → 隧道 → 你的那条隧道 → 公共主机名 → 添加
  子域：${DOMAIN%%.*}　域：${DOMAIN#*.}　服务类型：HTTP　URL：localhost:$PORT
  加好后手机打开 https://$DOMAIN/health 看到 "ok":true 就通了

【栖所网页】
  https://$DOMAIN
  请保存这个网址。设置账号后，新设备在这里输入账号和密码即可同步。

【API 不开梯子：在栖所「设置 → API」里把接口地址换成】
  OpenRouter：https://$DOMAIN/p/$TOKEN/openrouter/v1
  OpenAI：    https://$DOMAIN/p/$TOKEN/openai/v1
  DeepSeek：  https://$DOMAIN/p/$TOKEN/deepseek/v1
  Claude：    https://$DOMAIN/p/$TOKEN/anthropic
  ChatGPT 会员：https://$DOMAIN/p/$TOKEN/chatgpt/v1（Key 随便填，比如 plan；填好后在这条 API 里点「用 ChatGPT 登录」）
  Key 不用改。地址里那串是转发口令，别发给别人。

【旧设备首次迁移专用同步地址（含口令，请勿分享）】
  https://$DOMAIN/p/$TOKEN/sync

【他的浏览器】
  $CHROME_INFO

【小螃蟹（Claude Code）】
  $CLAUDE_INFO
  用的是你的 Claude 订阅额度，和 Claude 网页、Claude Code 共用

【小章鱼派活（Codex，用你的 ChatGPT 订阅登录）】
  $CODEX_INFO
  登录：在服务器终端运行  bash ~/qisuo-server/codex-login.sh   （先在 ChatGPT 网页「设置 → 安全」里打开设备验证码登录）
  看登录状态：bash ~/qisuo-server/codex-status.sh

【把数据搬过来】
  1. 在原设备的「设置 → 数据」导出备份。确认已绑定，设置账号和密码，点「现在同步」并等同步完成。
  2. 用上面的栖所网页网址登录，核对聊天、记忆和文件。已同步的内容无需重复导入。
  3. 确认数据齐全后再移除旧入口。新网址要重新「添加到主屏幕」，推送通知也要在唤醒页重新打开一次。

【以后更新栖所】
  再运行一次安装那一行就行
INFO_EOF
chmod 600 "$INFO"
say "好了！"
cat "$INFO"
echo
echo "以上内容存在：$INFO"
