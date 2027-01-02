# @miorin/dsh-client-micro-ui

供 DeepSeek Harness 客户端插件复用的延迟面板加载与行首带参斜杠命令原语。

本包零运行时依赖，将 `react` 设为可选 `peerDependencies`，不依赖任何 `@deepseek-ai/*` 包。
原同包的 11 个宿主无关子路径（`script-runs`、`balanced-text`、`title-marquee`、`pointer-list-drag`、`device`、
`platform-icon`、`media`、`use-media`、`keyboard`、`style` 与 `portal`）已迁入 `@miorin/workbench-ui`。
定位、子路径边界与不变量见 [DESIGN.md](DESIGN.md)。

## 安装

将本包列为 `devDependencies`，由插件打包器按子路径内联并保持 `react` 外置。

```sh
pnpm add -D @miorin/dsh-client-micro-ui
```

## 子路径

- `@miorin/dsh-client-micro-ui/lazy-panel`：导出 `createLazyPart`、`LazyPanel` 与对应类型，
  配合 `scripts/build.mts` 生成的懒加载块（`client.panel.js` / `__DSH_LOAD_PANEL__`）实现启动后预取、
  300ms 延迟等待文案、失败重试与卸载忽略迟到响应。
- `@miorin/dsh-client-micro-ui/slash-command`：纯 TypeScript（零 React 依赖），导出 `createSlashCommandSource`、
  `matchLeadingCommand`、`stripLeadingCommand` 与对应类型，供行首带参斜杠命令（`/<name> [content]`）统一处理候选筛选、
  认领、恢复、附件拒绝与语义草稿前缀剥离。
- `@miorin/dsh-client-micro-ui`：聚合再导出以上两个子路径。

完整示例与开发命令见 [README.md](README.md)。
