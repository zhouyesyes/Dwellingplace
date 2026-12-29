# 给小机绑定外部邮箱

每个小机可以单独绑定一个外部邮箱。栖所里两个人互相写信的信箱照旧使用。

## 手机里怎么用

1. 先在「设置 → 多设备同步」绑定当前设备。打开小机的邮箱，点「绑定邮箱」。
2. Outlook（含 Hotmail）和 Gmail 会弹出微软或 Google 官方登录页。授权后回栖所确认账号。授权窗口十分钟内有效。
3. QQ 和 163 要先在邮箱官网的设置中开启 IMAP/SMTP，生成客户端授权码。输入完整的 @qq.com 或 @163.com 地址和授权码，切勿填网页登录密码。验证只检查连接，不发测试信。
4. 确认小机和邮箱地址后再绑定。点「管理邮箱」可以换绑或解除绑定。确认换绑前，旧邮箱仍能用。旧的手动邮箱 MCP 配置会保留，解除绑定后会恢复使用。

授权后，ta 可以查信、读信、发信、回复、标为已读或未读，也能在服务支持时归档。笔友统计取最近 90 天内最多 50 封往来。每次搜索最多 20 封，正文最多返回 15000 个字符。Gmail 和 IMAP 的原始邮件超过 3 MiB 时请去官网看。QQ 和 163 的归档需要已有归档文件夹和服务器支持 MOVE。发送超时时先查已发送文件夹，避免重复发信。

## 服务器一次性配置

推上线后，在原来的服务器重新运行 [安装脚本](../deploy/qisuo-server/setup.sh)。它会在构建服务器镜像时安装邮件依赖。确保 HTTPS 反向代理把 /api/mail/ 下的请求转发到栖所服务器，不缓存、不记录授权回调的查询参数或请求头。多设备同步和邮箱绑定使用同一个服务器域名。

只用 QQ 或 163 可以跳过下方官方登录配置。服务器需要能通过 TLS 访问对应服务的 IMAP 993 和 SMTP 465 端口。

### Gmail

在 [Google Cloud](https://console.cloud.google.com/) 创建项目，启用 Gmail API，设置 OAuth 同意屏幕，申请 `https://www.googleapis.com/auth/gmail.modify` 权限。创建「Web 应用」客户端，将 `https://example.com/api/mail/callback/gmail` 登记为授权重定向 URI，域名换成自己的。若处于外部测试阶段，把要登录的账号加入测试用户，刷新授权通常在七天后过期。公开使用前按 Google 要求完成相应验证。

### Outlook

在 [Microsoft Entra](https://entra.microsoft.com/) 注册应用，账号类型选择支持任意组织目录和个人 Microsoft 账号。添加 Web 平台，回调地址使用 `https://example.com/api/mail/callback/outlook`，同样换成自己的域名。添加 Microsoft Graph 委托权限 `User.Read`、`Mail.ReadWrite`、`Mail.Send` 和 `offline_access`。创建客户端密码，保存密码的值和应用程序客户端 ID。部分组织需要管理员批准。

### 配置文件

在服务器创建 `$HOME/qisuo-server/data/mail-oauth.json`，仅允许所有者读写（权限 600）。origin 要和同步服务器的 HTTPS 来源完全一致，不带路径和末尾斜杠。只配置一家时，可以删掉另一家的字段。服务会在授权时读取这个文件。

```json
{
  "origin": "https://example.com",
  "gmail": { "clientId": "Google 客户端 ID", "clientSecret": "Google 客户端密钥" },
  "outlook": { "clientId": "微软应用程序客户端 ID", "clientSecret": "微软客户端密码值" }
}
```

## 隐私与撤销

- 授权码、访问令牌和刷新令牌由服务器加密保存。加密密钥和加密文件都在服务器的 data/mail 目录里，保管好服务器和备份。配置文件和密钥都不要放进仓库或聊天。
- 同步的 MCP 配置中包含地址和专用于单个邮箱的访问凭证。持有这份凭证就能收发该邮箱的邮件。开启自动醒来后，中转也可能使用这份凭证。读到的邮件内容可能传给所选模型，请只绑定愿意让 ta 管理的邮箱。
- 换绑或解绑后，旧的邮箱工具凭证失效。已发出的邮件、笔友备注和已有聊天保留。要彻底撤销上游授权，在 Google 或微软账户中移除应用授权，或在 QQ、163 官网撤销客户端授权码。设备遗失后请同时撤销设备并换绑邮箱，让旧凭证失效。
- 邮件任务按需启动，完成后进程退出，同时最多两个任务，单个任务超时为 45 秒。没有后台常驻的 IMAP 连接。

开发时在仓库根目录运行 `npm ci --prefix deploy/qisuo-server --ignore-scripts` 安装服务器依赖，再运行 `node --test tests/mail-binding.test.mjs deploy/qisuo-server/test/imap.test.mjs`。测试使用模拟账号和接口。
