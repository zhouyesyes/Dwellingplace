# 自建栖所随 main 推送更新

适用于已经用 setup.sh 安装的 Linux 主机。需要 systemd、git、flock、可直接使用 Docker 的原安装账号和 sudo 或 root 权限。先备份 ~/qisuo-server。只允许可信人员合入 main，容器会访问已有数据及凭据。

## 推荐用 GitHub Actions 和 SSH

用原安装账号在服务器执行下方命令。需要 OpenSSH、sudo、visudo 和 GitHub 托管执行器可达的 SSH 端口。首次部署会短暂中断服务。

```bash
curl -fsSL https://raw.githubusercontent.com/zhouyesyes/Dwellingplace/main/deploy/qisuo-server/setup.sh -o ~/qisuo-enable.sh && bash ~/qisuo-enable.sh --enable-actions
```

若原账号的 gh 已登录并有仓库管理权限，按提示输入公网 IPv4 和 SSH 端口，脚本写入 Actions 配置并请求首次部署。否则在仓库 Settings → Secrets and variables → Actions 中手动添加以下 Repository secrets。

- QISUO_HOST 填服务器公网 IPv4
- QISUO_HOST_KEY 填 `cat /etc/ssh/ssh_host_ed25519_key.pub` 输出
- QISUO_TRIGGER_KEY 填 `sudo cat /var/lib/qisuo-actions/id_ed25519` 完整内容。只粘贴进 GitHub Secret，勿发到聊天或日志。
- SSH 端口非 22 时，在 Variables 新建 QISUO_PORT 填端口号。

手动配置后在 Actions → Qisuo deploy → Run workflow 选择 main 执行。确认部署成功并核对服务器 `cat ~/qisuo-server/.deployed`。首次 SSH 更新成功后才停旧定时器或路径监听。若以前创建过 Webhook，确认后可在 GitHub 删除对应通知。无需新建 Webhook。暂停 SSH 部署可禁用该工作流。只允许可信人员修改工作流和 main。密钥仅可启动固定的更新命令。

## 旧方式（仅供已使用 Webhook 的主机参考）

合入 main 后在服务器运行。脚本停用旧定时器，首次主动构建并检查服务。切换时会短暂中断请求，请避开正在执行的任务。

```bash
curl -fsSL https://raw.githubusercontent.com/zhouyesyes/Dwellingplace/main/deploy/qisuo-server/setup.sh -o ~/qisuo-enable.sh && bash ~/qisuo-enable.sh --enable-auto
```

打开 [GitHub Webhooks](https://github.com/zhouyesyes/Dwellingplace/settings/hooks)，选择 Add webhook。填入脚本打印的 HTTPS 地址，选择 application/json，Secret 用服务器上执行 `cat ~/qisuo-server/update-secret` 得到的值，勿发给任何人。保留 SSL 验证，选 Just the push event 和 Active。创建后在 Recent Deliveries 确认 ping 返回 204。若有访问网关，GitHub 必须能访问该路径。

## 核验和恢复

- 服务验证原始请求体的 HMAC-SHA256，限定仓库和 main。有效推送返回 202 代表已接收。systemd.path 监听本机标记文件，不再定时查询 GitHub。构建时到达的推送合并为下一轮检查，更新器总是从固定仓库读取最新 main，同版本跳过构建。
- 用 `sudo journalctl -u qisuo-update -n 50` 查看日志，用 `cat ~/qisuo-server/.deployed` 核对成功版本。脚本更新网页、主服务、仓库执行、截图和 DSH。独立浏览器和宿主机脚本需要单独更新。
- 服务切换期间可能漏收通知，GitHub 不会自动重发失败的投递。可在 Recent Deliveries 点 Redeliver，或运行 `sudo systemctl start qisuo-update.service` 补一次。请求体上限 2 MiB。
- 暂停用 `sudo systemctl disable --now qisuo-update.path`，恢复用 `sudo systemctl enable --now qisuo-update.path`。暂停不会打断当前更新。
- 构建失败保留现有服务。切换检查失败尝试恢复旧容器，不回滚挂载数据。断电或强制终止可能留下 .previous 容器，先检查 docker ps -a 和日志，勿直接删除旧容器。
