# dsh-client-micro-ui 设计

本文记录 `@miorin/dsh-client-micro-ui` 的定位、子路径边界、分发方式与不变量。

## 动机

DeepSeek Harness 客户端插件共享两类强耦合宿主构建与输入协议的轻量原语：

- 延迟面板加载原语 `createLazyPart` 与 `<LazyPanel>`，
  配合 `scripts/build.mts` 生成的独立懒加载块（`client.panel.js` / `__DSH_LOAD_PANEL__`）使用，统一预取、
  300ms 延迟等待文案、失败重试与卸载收尾；
- 行首带参斜杠命令原语 `createSlashCommandSource`、`matchLeadingCommand` 与 `stripLeadingCommand`，
  配合 DSH `inputTriggers.registerSource` 与 `CommandClaim` 契约使用，统一候选筛选、认领、恢复、
  附件拒绝与语义草稿前缀剥离。

此前同包的 11 个宿主无关原语（`script-runs`、`balanced-text`、`title-marquee`、`pointer-list-drag`、`device`、
`platform-icon`、`media`、`use-media`、`keyboard`、`portal` 与 `style`）已迁入 `@miorin/workbench-ui`，
本包不再保留重导出兼容层。

## 定位与边界

本包只收录绑定 DeepSeek Harness 协议与插件构建约定的轻量客户端原语，不提供宿主无关组件、
设置页布局、业务组件、状态存储或主题皮肤。

| 子路径 | 职责 | React 依赖 |
| --- | --- | --- |
| `./lazy-panel` | `createLazyPart`、`LazyPanel` 与对应类型（配合 `scripts/build.mts` 懒加载块） | 仅 React |
| `./slash-command` | `createSlashCommandSource`、`matchLeadingCommand`、`stripLeadingCommand`（行首 `/<name> [content]` 命令源与语义草稿前缀剥离） | 无 |
| `.` | 聚合再导出以上两个子路径 | 仅 React |

## 分发：构建期内联

DSH 不为第三方插件提供共享运行时模块，因此消费者将本包列入 `devDependencies`，在打包时内联所需子路径。

- `package.json` 声明 `dependencies` 为空，将 `react` 声明为可选 `peerDependencies`（`^18.3.0 || ^19.0.0`），
  确保纯逻辑消费者可直接导入 `./slash-command` 而无需安装 React。
- `sideEffects: false` 允许打包器按子路径或符号摇树。
- 构建产物 `dist/**/*.d.ts` 使用 `types: []` 编译，不引用也不泄漏任何 `@deepseek-ai/*` 环境声明。

## 不变量

- **纯逻辑子路径零 React 依赖**：`dist/slash-command.js` 在无 React 的宿主、脚本或构建工具中也可安全导入，
  产物不得出现任何 `react` 或 `react-dom` 导入。
- **延迟面板加载生命周期**：
  `createLazyPart` 在首次 `pointerdown` / `keydown` 或启动 5000ms 后触发一次 `prefetch` 并吞掉预取错误；
  多个挂载点共享同一个进行中的 `load()` 请求；加载中延迟 300ms 才显示等待文案，避免本地快速到达时闪烁；
  失败后展示 `load.failed` 与 `retry` 按钮以重新发起请求；`dispose()` 取消预取、忽略迟到响应，
  并至多调用一次 `uninstall`。
- **行首带参斜杠命令契约**：
  `createSlashCommandSource` 仅在 `position === 'leading'` 时暴露候选并校验命令名（`/^[a-z][a-z0-9-]*$/u`）唯一；
  搜索仅匹配 `name` 与 `label`（忽略说明与参数提示），按精确、前缀、子串、子序列排序；菜单选择、
  空格与草稿恢复统一返回 `CommandClaim`（带尾随空格），直接回车按完整命令名接管并拒绝不支持的附件或不可用状态；
  `matchLeadingCommand` 与 `stripLeadingCommand` 只移除一个分隔单元（`\r\n` 或单个空白字符），保留后续正文缩进，
  并拒绝外部命令芯片或落在前缀内的引用/引文范围。
- **零宿主依赖**：源码与发布产物均不包含 `@deepseek-ai/*` 依赖或类型引用，也不包含第三方改编源码。

## 成功标准

| 场景 | 可观察结果 |
| --- | --- |
| 延迟面板加载 | 预取在首次交互或 5000ms 后触发一次，已释放实例不触发预取或安装迟到结果；并发挂载共享单次请求；等待满 300ms 显示 `loading`，失败后显示 `load.failed` 与 `retry`，重试成功后只安装一次并在 `dispose()` 时只卸载一次。 |
| 行首斜杠命令源 | 非法/重名命令抛错；仅行首显示候选并按名称与标题排序匹配（说明与提示不命中）；菜单、空格、恢复与回车统一进入 `CommandClaim`，附件与不可用路径明确拒绝；剥离前缀后保留正文缩进并正确平移引用与引文偏移。 |
| 类型与声明隔离 | `npm run check` 与 `npm pack --dry-run` 通过，`dist/slash-command.js` 不含 `react`/`react-dom` 导入，`dist/` 仅包含 3 份 `.d.ts` 且不含 `@deepseek-ai/` 引用。 |

安装与用法见 [README.zh.md](README.zh.md) 与 [README.md](README.md)。
