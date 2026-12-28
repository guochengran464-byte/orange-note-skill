# Orange Note v5.1.0 更新说明

本版主要改善 macOS 上大文件下载的速度及中断恢复能力。

- 对至少 8 MiB 的新下载默认使用 durable 模式，最多并发六个 16 MiB HTTP 分段，直接写入本机目标目录。
- 支持不连续的已提交分块恢复；重新核对分块摘要，仅补传缺失或损坏的数据，并对临时服务错误进行退避重试。
- 默认通过后台 SHA-256 作业验证完整文件后再原子发布；也支持 `--expected-sha256` 指定可信摘要，以及 `--resume-from` 复用稳定连续前缀。
- 保留原有 range 与 parallel 传输模式；DCS 登录凭据留在浏览器，临时接收服务仅绑定本机 IPv4 回环地址。
- 修复 CLI 中断后的恢复提示，维持既有会话及后台任务管理方式。

本地 Mac Python 3.12 单元测试和 Node 运行时测试通过。Windows/Linux 的持续集成测试与真实 DCS 大文件传输验证属于不同层次；本次发布不宣称跨平台实机性能或未验证的传输速度。升级方式及边界见 [SKILL.md](../SKILL.md) 和 [COMPATIBILITY.md](../COMPATIBILITY.md)。
