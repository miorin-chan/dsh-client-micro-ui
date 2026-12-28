# @miorin/dsh-client-micro-ui

供 DeepSeek Harness 客户端插件复用的跨文字标题平衡、悬停标题跑马灯、指针捕获列表拖拽与延迟面板加载原语。

本包零运行时依赖，将 `react` 设为可选 `peerDependencies`，不依赖任何 `@deepseek-ai/*` 包。
定位、子路径边界与不变量见 [DESIGN.md](DESIGN.md)。

## 安装

将本包列为 `devDependencies`，由插件打包器按子路径内联并保持 `react` 外置。

```sh
pnpm add -D @miorin/dsh-client-micro-ui
```

## 子路径

- `@miorin/dsh-client-micro-ui/script-runs`：纯 TypeScript（零 React 依赖），导出 `scriptRuns`、
  `SCRIPT_BALANCE_CSS`、`scriptBalanceCss` 与对应类型。
- `@miorin/dsh-client-micro-ui/balanced-text`：导出 `BalancedText` 与 `BalancedTextProps`，
  按脚本段渲染 `<span data-script="...">`。
- `@miorin/dsh-client-micro-ui/title-marquee`：导出 `useTitleMarquee`（默认 `minRevealPx = 8`、`pxPerMs = 0.03`），
  支持减少动态效果直跳、忽略触控、`cancel()` 仅停帧不回卷、`leave()` 复位与卸载自动取消动画帧。
- `@miorin/dsh-client-micro-ui/pointer-list-drag`：导出 `dragIntent`、`dragPlacement`、
  `rowOffset` 与 `usePointerListDrag`，支持边缘自动滚动、窗口失焦 / `enabled` / `revision` 变更与卸载取消，
  以及 `setPointerCapture` / `hasPointerCapture` 可选链防护。
- `@miorin/dsh-client-micro-ui/lazy-panel`：导出 `createLazyPart`、`LazyPanel` 与对应类型，
  配合 `scripts/build.mts` 生成的懒加载块（`client.panel.js` / `__DSH_LOAD_PANEL__`）实现启动后预取、
  300ms 延迟等待文案、失败重试与卸载忽略迟到响应。
- `@miorin/dsh-client-micro-ui`：聚合再导出以上五个子路径。

完整示例与开发命令见 [README.md](README.md)。
