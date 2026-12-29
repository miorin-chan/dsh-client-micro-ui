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
- `@miorin/dsh-client-micro-ui/device`：纯 TypeScript（零 React 依赖），导出 `Platform`、
  `PLATFORMS`、`isPlatform`、`presetPlatforms`、`suits`、`homePlatform`、`isPhone` 与 `devicePlatform`。
- `@miorin/dsh-client-micro-ui/platform-icon`：导出 `PlatformIcon` 与 `PlatformIconProps`，
  渲染四种 24x24 `currentColor` `aria-hidden` 设备 SVG 图标。
- `@miorin/dsh-client-micro-ui/media`：纯 TypeScript（零 React 依赖），导出 `REDUCED_MOTION_QUERY`、
  `matchesMedia`、`prefersReducedMotion` 与 `observeMediaQuery`，在 `matchMedia` 缺失或抛错时安全降级。
- `@miorin/dsh-client-micro-ui/use-media`：导出 `useMediaQuery` 与 `usePrefersReducedMotion`。
- `@miorin/dsh-client-micro-ui/keyboard`：纯 TypeScript（零 React 依赖），导出 `isApplePlatform`、
  `isPrimaryModifier`、`isExclusiveModifier`、`hasAnyModifier`、`hasNoModifiers`、`isComposingEvent`、
  `observeModifier` 与 `observePrimaryModifier`。
- `@miorin/dsh-client-micro-ui/portal`：导出 `createPortal`，
  按调用解析 ESM / CJS / 嵌套 `default` 的 `react-dom` 模块形态，仅在 `key !== undefined` 时透传 `key`。
- `@miorin/dsh-client-micro-ui/style`：纯 TypeScript（零 React 依赖），导出 `mountPluginStyle`，
  按 `(doc.head, key ?? pluginId)` 引用计数挂载、更新与幂等移除 `<style>`（不调用 `querySelector`）。
- `@miorin/dsh-client-micro-ui/slash-command`：纯 TypeScript（零 React 依赖），导出 `createSlashCommandSource`、
  `matchLeadingCommand`、`stripLeadingCommand` 与对应类型，供行首带参斜杠命令（`/<name> [content]`）统一处理候选筛选、
  认领、恢复、附件拒绝与语义草稿前缀剥离。
- `@miorin/dsh-client-micro-ui`：聚合再导出以上十三个子路径。

完整示例与开发命令见 [README.md](README.md)。
