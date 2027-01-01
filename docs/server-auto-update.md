# 自建栖所自动更新

仅适用于已用 setup.sh 安装、有 systemd、git 和 flock 的 Linux 主机。使用原安装账号，需能直接执行 docker ps，并有 sudo 或 root 权限。先备份 ~/qisuo-server。确认信任 main 的提交者，合并后代码会在服务容器中运行并访问现有数据和凭据。

将本版合入 main 后，在服务器执行一次：

```bash
curl -fsSL https://raw.githubusercontent.com/zhouyesyes/Dwellingplace/main/deploy/qisuo-server/setup.sh -o ~/qisuo-enable.sh && bash ~/qisuo-enable.sh --enable-auto
```

立即检查一次，此后约每五分钟检查一次。首次会重建。使用本地保存的安装脚本，按 main 的提交构建网页、主服务、仓库执行、截图和 DSH 服务。切换会短暂中断请求，可能打断正在执行的任务。独立浏览器和宿主机安装脚本不自动替换，部署方式变更时需重新安装并启用。

- 查看定时器用 `systemctl list-timers qisuo-update.timer`，查看版本与失败原因用 `sudo journalctl -u qisuo-update -n 50`。
- 暂停用 `sudo systemctl disable --now qisuo-update.timer`，不打断本轮。恢复用 `sudo systemctl enable --now qisuo-update.timer`。
- 构建失败保留运行中的服务。切换期间检查失败会尝试恢复原容器，不回滚挂载目录中的数据。断电或强制终止可能留下 .previous 容器，此时先检查 docker ps -a 和日志，勿直接删除旧容器。
