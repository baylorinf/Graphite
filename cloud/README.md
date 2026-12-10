# Graphite 网页版（cloud/）

把 Graphite 放在一台服务器上，电脑和手机的浏览器都能用。

## 它怎么工作

- `cloud.js` 是入口：登录页、账号、会话，以及把请求转给每个人自己的 Graphite。
- 每个账号有自己的笔记库文件夹（`GRAPHITE_DATA/vaults/<id>`），以及一个只服务这个笔记库的 Graphite 进程（`worker.js`）。进程在第一次访问时启动，空闲 20 分钟后停止。
- 进入方式有三种：
  - **游客**：一键进入，拿到一份示例笔记库（`sample-vault/`），2 天没有访问就删除。
  - **Graphite 账号**：用户名 + 密码。游客可以在“账号”里注册，笔记一起保留。
  - **jAccount**：申请到 jAccount OAuth 客户端后，在 `cloud.env` 里填好就会出现。
- 网页版（`GRAPHITE_CLOUD=1`）关掉了所有会碰到服务器本机文件或程序的功能，包括：打开文件夹、本地智能体（Claude Code、Codex、DeepSeek Harness）、导入电脑上的课程文件、插件安装、代替网页访问网址。
- Canvas 用访问令牌连接：同学在 Canvas 的“账户 → 设置 → 新访问许可证”里生成令牌，粘贴到 Graphite。令牌加密存在这个账号自己的目录（`GRAPHITE_DATA/homes/<id>/canvas.enc`），不放进笔记库；密钥由 `GRAPHITE_DATA/secret.key` 按账号派生，只交给这个账号的进程。网页版不能代交作业，断开连接时只在 Graphite 里删掉令牌，不会去 Canvas 作废它。
- 导入到桌面版：在“账号 → 导入到桌面版”里生成一条 15 分钟有效的链接（`/cloud/export/<code>`），粘贴到桌面版的“设置 → 通用 → 从网页版导入”。这条链接只能读取这个账号的笔记库（不含隐藏文件夹）。桌面版逐个复制文件：内容相同的跳过，不同的另存为“名字 (网页版).扩展名”，从不覆盖。
- AI 只能用 API。用户没有填自己的密钥时，用服务器的模型（`GRAPHITE_AI_*`）：网页只拿到占位符 `cloud`，真正的密钥由 `cloud.js` 在转发时补上，而且只发往服务器配置的那家服务商和地址。服务器的模型按账号限次：`GRAPHITE_AI_DAILY_LIMIT`（比如 20，表示每个账号每天 20 次；不填就是 0，不限），另外还有全站每天的总次数 `GRAPHITE_AI_GLOBAL_DAILY_LIMIT`（比如 300，防止有人开一堆游客账号刷额度）。用户填了自己的密钥不受这两个限制。

## 部署到致远一号云主机

1. 按网络信息中心的指南创建云主机：Ubuntu，安全组选 Sys-WebServer，自动分配弹性公网 IP。
2. 在本机仓库里打包：

   ```powershell
   git archive --format=tar.gz -o graphite-web.tar.gz HEAD
   ```

3. 上传并安装（需要校园网或交大 VPN）：

   ```powershell
   scp graphite-web.tar.gz cloud/setup-server.sh root@<IP>:/root/
   ssh root@<IP> "bash /root/setup-server.sh /root/graphite-web.tar.gz"
   ```

4. 在服务器上编辑 `/opt/graphite/cloud/cloud.env`，填好 AI 密钥，然后执行 `systemctl restart graphite`。
5. 浏览器打开 `http://<IP>/`。

以后更新时，重复第 2、3 步即可。账号和笔记（`/srv/graphite-data`）以及 `cloud.env` 都会保留。

## 本机试运行

```powershell
$env:PORT=3140; $env:HOST="127.0.0.1"; node cloud/cloud.js
```

## 示例笔记库

`sample-vault/` 由 `node docs/video/make-demo-vault.js cloud/sample-vault` 生成。其中的课件 PDF 由 `docs/video/make-lecture-pdf.js` 生成，`特征值复习.html` 学习页是另外手写的。重新生成时，记得保留这个学习页。
