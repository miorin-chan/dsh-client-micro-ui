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
  与 `scripts/build.mts` 生成的独立懒加载块（`client.panel.js` / `__DSH_LOAD_PANEL__`）配合使用；
- 平台分类与图标（`devicePlatform`、`PlatformIcon`）、媒体查询与减少动态效果订阅（`matchesMedia`、
  `useMediaQuery`）、键盘修饰键与组合输入判定（`isPrimaryModifier`、`observeModifier`）、
  `react-dom` 跨模块形态 Portal 适配（`createPortal`），以及引用计数的 `<style>` 挂载工具（`mountPluginStyle`），
  此前分别散落在 `dsh-atlas-profile`、`dsh-workspace-switcher` 与 `dsh-session-caesura` 等插件中。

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
| `./device` | `Platform`、`PLATFORMS`、`isPlatform`、`presetPlatforms`、`suits`、`homePlatform`、`isPhone`、`devicePlatform` | 无 |
| `./platform-icon` | `<PlatformIcon platform={...} size={...} />` 24x24 `currentColor` 设备图标 | 仅 React |
| `./media` | `REDUCED_MOTION_QUERY`、`matchesMedia`、`prefersReducedMotion`、`observeMediaQuery` | 无 |
| `./use-media` | `useMediaQuery` 与 `usePrefersReducedMotion` | 仅 React |
| `./keyboard` | `isApplePlatform`、`isPrimaryModifier`、`isExclusiveModifier`、`hasAnyModifier`、`hasNoModifiers`、`isComposingEvent`、`observeModifier`、`observePrimaryModifier` | 无 |
| `./portal` | `createPortal`（按调用解析 ESM / CJS / 嵌套 `default` 的 `react-dom` 模块形态） | React + `react-dom` |
| `./style` | `mountPluginStyle`（按 `(doc.head, key ?? pluginId)` 引用计数挂载 `<style>`） | 无 |
| `./slash-command` | `createSlashCommandSource`、`matchLeadingCommand`、`stripLeadingCommand`（行首 `/<name> [content]` 命令源与语义草稿前缀剥离） | 无 |
| `.` | 聚合再导出以上十三个子路径 | React + `react-dom` |

## 分发：构建期内联

DSH 不为第三方插件提供共享运行时模块，因此消费者将本包列入 `devDependencies`，在打包时内联所需子路径。

- `package.json` 声明 `dependencies` 为空，将 `react` 声明为可选 `peerDependencies`（`^18.3.0 || ^19.0.0`），
  确保纯逻辑消费者可直接导入 `./script-runs` 而无需安装 React。
- `sideEffects: false` 允许打包器按子路径或符号摇树。
- 构建产物 `dist/**/*.d.ts` 使用 `types: []` 编译，不引用也不泄漏任何 `@deepseek-ai/*` 环境声明。

## 不变量

- **纯逻辑子路径零 React 依赖**：`dist/script-runs.js`、`dist/device.js`、`dist/media.js`、`dist/keyboard.js`、
  `dist/style.js` 与 `dist/slash-command.js` 在无 React 的宿主、脚本或构建工具中也可安全导入，
  产物不得出现任何 `react` 或 `react-dom` 导入。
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
- **设备判定与媒体查询安全降级**：`devicePlatform` 将手机归为 `mobile`，
  平板（Android、iPad、带多点触控的 Mac）与未知设备返回 `undefined`；
  `matchesMedia` 与 `observeMediaQuery` 在 `matchMedia` 缺失或抛错时安全返回 `false` 或空清理函数，清理函数幂等。
- **键盘修饰键与组合输入一致性**：`isPrimaryModifier`、`isExclusiveModifier`、
  `hasAnyModifier` 与 `hasNoModifiers` 统一按 `keydown` / `keyup` 修正按键自身滞后或缺失的标志位并识别 `AltGraph`；
  `isComposingEvent` 兼顾直接与原生 `isComposing` 及 `keyCode === 229`；
  `observeModifier` 通过 `AbortController` 监听键盘、指针与焦点/可见性事件，在指针输入时校正滞留修饰键并抑制重复通知。
- **Portal 按调用解析与样式引用计数**：`createPortal` 在每次调用时兼容 `{ createPortal }`、
  `{ default: { createPortal } }` 与 `{ default: { default: { createPortal } } }` 三种模块形态，
  仅在 `key !== undefined` 时透传 `key`，缺失时抛出明确错误；`mountPluginStyle` 不调用 `querySelector`，
  按 `(doc.head, options?.key ?? pluginId)` 引用计数并在重复挂载时更新 `textContent`，
  销毁函数幂等且在计数归零时移除节点。
- **零宿主依赖**：源码与发布产物均不包含 `@deepseek-ai/*` 依赖或类型引用；
  改编自 DSH 的 `src/title-marquee.ts` 通过 `THIRD-PARTY-NOTICES.md` 的作用域注释声明归属。
- **行首带参斜杠命令契约**：
  `createSlashCommandSource` 仅在 `position === 'leading'` 时暴露候选并校验命令名（`/^[a-z][a-z0-9-]*$/u`）唯一；
  搜索仅匹配 `name` 与 `label`（忽略说明与参数提示），按精确、前缀、子串、子序列排序；菜单选择、
  空格与草稿恢复统一返回 `CommandClaim`（带尾随空格），直接回车按完整命令名接管并拒绝不支持的附件或不可用状态；
  `matchLeadingCommand` 与 `stripLeadingCommand` 只移除一个分隔单元（`\r\n` 或单个空白字符），保留后续正文缩进，
  并拒绝外部命令芯片或落在前缀内的引用/引文范围。

## 成功标准

| 场景 | 可观察结果 |
| --- | --- |
| 纯脚本分段复用 | 从 `./script-runs` 导入并在无 React 环境运行，`dist/script-runs.js` 不含 `react` 导入；`my-app 前端` 等混合文本按规则分段。 |
| 跨文字标题平衡渲染 | `<BalancedText>` 输出连续的 `<span data-script="...">` 节点，`scriptBalanceCss` 可按需限定作用域前缀。 |
| 悬停标题跑马灯 | 裁剪标题按帧以恒定速度揭示至右端，减少动态效果时直跳，触控忽略，`cancel()` 停帧不回卷，`leave()` 复位并清标记，卸载时取消挂起帧。 |
| 列表拖拽排序 | 越界、阈值、半高交换、多行位移与边界夹紧符合几何契约；缺失指针捕获 API 的环境不抛异常；`blur`、参数变化与卸载均会取消拖拽；`move` 期间保持吸附且失败时清理预览。 |
| 延迟面板加载 | 预取在首次交互或 5000ms 后触发一次，已释放实例不触发预取或安装迟到结果；并发挂载共享单次请求；等待满 300ms 显示 `loading`，失败后显示 `load.failed` 与 `retry`，重试成功后只安装一次并在 `dispose()` 时只卸载一次。 |
| 设备分类与媒体查询 | 手机、桌面、平板及未知设备返回预期平台；`PlatformIcon` 渲染四种独立 `aria-hidden` SVG 图标；`matchMedia` 缺失或抛错不抛异常，`useMediaQuery` 支持回退值与实时更新。 |
| 键盘修饰键与组合输入 | 苹果与非苹果平台按规则解析主修饰键，自身按键标志位与 `AltGraph` 被正确校正；`observeModifier` 抑制重复通知、在指针输入时清除滞留状态并在 `dispose()` 后不再触发。 |
| Portal 与样式挂载 | `createPortal` 兼容三种模块形态并仅在 `key` 已定义时透传，缺失时抛错；`mountPluginStyle` 在最小 DOM 桩（无 `querySelector`）上按 `(head, key)` 引用计数挂载、更新与幂等卸载。 |
| 类型与声明隔离 | `npm run check` 与 `npm pack --dry-run` 通过，`dist/{script-runs,device,media,keyboard,style,slash-command}.js` 不含 `react`/`react-dom` 导入，`dist/**/*.d.ts` 不含 `@deepseek-ai/` 引用，第三方声明检查通过。 |
| 行首斜杠命令源 | 非法/重名命令抛错；仅行首显示候选并按名称与标题排序匹配（说明与提示不命中）；菜单、空格、恢复与回车统一进入 `CommandClaim`，附件与不可用路径明确拒绝；剥离前缀后保留正文缩进并正确平移引用与引文偏移。 |

安装与用法见 [README.zh.md](README.zh.md) 与 [README.md](README.md)。
