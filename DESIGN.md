# dsh-client-micro-ui 设计

本文记录 `@miorin/dsh-client-micro-ui` 的定位、子路径边界、分发方式与不变量。

## 动机

多个 DeepSeek Harness 客户端插件重复维护同一组轻量的排版与指针交互原语：

- 跨文字标题平衡的分段函数 `scriptRuns` 与对应样式规则，此前靠各插件拷贝工作区脚本保持一致；
- 单行标题悬停跑马灯 `useTitleMarquee`，此前分散在 `dsh-workspace-switcher` 与 `dsh-preview-file-navigation` 中，
  后者还漏掉了卸载时的 `cancelAnimationFrame` 清理；
- 一维纵向指针捕获列表拖拽排序几何与 Hook，此前在 `dsh-model-presets` 与 `dsh-quick-phrases` 中各自复制一份，
  前者缺少对 `setPointerCapture` 与 `hasPointerCapture` 的可选链防护；
- 延迟面板加载原语 `createLazyPart` 与 `<LazyPanel>`，此前通过 `tools/dsh-plugin-ts` 模板分发到各插件仓库，
  与 `scripts/build.mts` 生成的独立懒加载块（`client.panel.js` / `__DSH_LOAD_PANEL__`）配合使用。

把这些原语收口到同一个零运行时依赖的共享包后，缺陷修复只需改动一次，消费者仍按构建期内联方式保持独立分发。

## 定位与边界

本包只收录小而稳定的客户端排版与交互原语，不提供宿主设置页布局、业务组件、状态存储或主题皮肤。

| 子路径 | 职责 | React 依赖 |
| --- | --- | --- |
| `./script-runs` | `scriptRuns` 文本脚本分段、`SCRIPT_BALANCE_CSS` 与 `scriptBalanceCss` | 无 |
| `./balanced-text` | `<BalancedText text={...} />` 渲染 `<span data-script="...">` 分段 | 仅 React |
| `./title-marquee` | `useTitleMarquee` 悬停揭示裁剪标题、减少动态效果直跳与卸载清理 | 仅 React |
| `./pointer-list-drag` | `dragIntent`、`dragPlacement`、`rowOffset` 与 `usePointerListDrag` | 仅 React |
| `./lazy-panel` | `createLazyPart`、`LazyPanel` 与对应类型（配合 `scripts/build.mts` 懒加载块） | 仅 React |
| `.` | 聚合再导出以上五个子路径 | 仅 React |

## 分发：构建期内联

DSH 不为第三方插件提供共享运行时模块，因此消费者将本包列入 `devDependencies`，在打包时内联所需子路径。

- `package.json` 声明 `dependencies` 为空，将 `react` 声明为可选 `peerDependencies`（`^18.3.0 || ^19.0.0`），
  确保纯逻辑消费者可直接导入 `./script-runs` 而无需安装 React。
- `sideEffects: false` 允许打包器按子路径或符号摇树。
- 构建产物 `dist/**/*.d.ts` 使用 `types: []` 编译，不引用也不泄漏任何 `@deepseek-ai/*` 环境声明。

## 不变量

- **`dist/script-runs.js` 零 React 依赖**：该子路径在无 React 的宿主、脚本或构建工具中也可安全导入，
  产物不得出现任何 `react` 导入。
- **跨文字分段语义稳定**：中性字符（数字、空格、标点、组合记号）延续前一段；前导中性字符并入首个已分类段；
  纯中性或其它脚本归入 `other`。
- **标题跑马灯安全收尾**：`pointerType === 'touch'` 忽略触发；溢出不超过 `minRevealPx`（默认 `8`）保持静止；
  `prefers-reduced-motion: reduce` 直接跳到末尾；`cancel()` 只停止帧调度而不重置滚动位置；
  `leave()` 恢复起点并清除 `data-scrolled` 与 `data-clipped`；组件卸载时取消未完成的 `requestAnimationFrame`。
- **列表拖拽防护与一致性**：`dragIntent` 先按 `outsideMarginPx`（默认 `0`）判定越界，
  再按 `thresholdPx`（默认 `5`）区分等待与起拖；
  `dragPlacement` 在跨越相邻行精确一半高度时交换目标位置，并避免产生 `-0` 的 `snap`；
  Hook 统一使用可选链调用 `setPointerCapture` 与 `hasPointerCapture` / `releasePointerCapture`，在窗口失焦、
  `enabled` 或 `revision` 变化及卸载时释放捕获与动画帧，并在 `move` 结算前保持目标吸附预览。
- **延迟面板加载生命周期**：
  `createLazyPart` 在首次 `pointerdown` / `keydown` 或启动 5000ms 后触发一次 `prefetch` 并吞掉预取错误；
  多个挂载点共享同一个进行中的 `load()` 请求；加载中延迟 300ms 才显示等待文案，避免本地快速到达时闪烁；
  失败后展示 `load.failed` 与 `retry` 按钮以重新发起请求；`dispose()` 取消预取、忽略迟到响应，
  并至多调用一次 `uninstall`。
- **零宿主依赖**：源码与发布产物均不包含 `@deepseek-ai/*` 依赖或类型引用；
  改编自 DSH 的 `src/title-marquee.ts` 通过 `THIRD-PARTY-NOTICES.md` 的作用域注释声明归属。

## 成功标准

| 场景 | 可观察结果 |
| --- | --- |
| 纯脚本分段复用 | 从 `./script-runs` 导入并在无 React 环境运行，`dist/script-runs.js` 不含 `react` 导入；`my-app 前端` 等混合文本按规则分段。 |
| 跨文字标题平衡渲染 | `<BalancedText>` 输出连续的 `<span data-script="...">` 节点，`scriptBalanceCss` 可按需限定作用域前缀。 |
| 悬停标题跑马灯 | 裁剪标题按帧以恒定速度揭示至右端，减少动态效果时直跳，触控忽略，`cancel()` 停帧不回卷，`leave()` 复位并清标记，卸载时取消挂起帧。 |
| 列表拖拽排序 | 越界、阈值、半高交换、多行位移与边界夹紧符合几何契约；缺失指针捕获 API 的环境不抛异常；`blur`、参数变化与卸载均会取消拖拽；`move` 期间保持吸附且失败时清理预览。 |
| 延迟面板加载 | 预取在首次交互或 5000ms 后触发一次，已释放实例不触发预取或安装迟到结果；并发挂载共享单次请求；等待满 300ms 显示 `loading`，失败后显示 `load.failed` 与 `retry`，重试成功后只安装一次并在 `dispose()` 时只卸载一次。 |
| 类型与声明隔离 | `npm run check` 与 `npm pack --dry-run` 通过，`dist/**/*.d.ts` 不含 `@deepseek-ai/` 引用，第三方声明检查通过。 |

安装与用法见 [README.zh.md](README.zh.md) 与 [README.md](README.md)。
