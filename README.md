# dsh-subagent-readonly

给 DSH 增加一个**只读子代理**模式：模型调用 `subagent_readonly` 创建的子代理只能读文件、检索和报告，不能修改文件、不能执行会写状态的命令。

装完后一个 profile 会得到三样东西：

| 组成 | 作用 |
| --- | --- |
| `subagent_readonly` 工具 | 固定使用 `subagent-readonly` 预设，不开放 `agent_preset` 选择；可按次指定思考等级 `reasoning_effort`（见[思考等级](#思考等级)） |
| `subagent-readonly` Agent 预设 | 只读 persona + 无 write/edit/applyPatch 的 `tool-fs` + 只读检索 |
| guard（本包 `index.js`） | 会话创建时把子代理沙箱钉成 `read-only`，并把继承来的工具裁剪到 `read` / `read_image` / `glob` / `grep` |

guard 的限制失败会让子代理创建直接报错，不会静默降级。

## 安装

前提：DSH 0.2.2（本包按 `0.2.2-rc.5` 验证）。

本包只提供一种安装方式：从 npmjs 安装发布包
[`dsh-subagent-readonly`](https://www.npmjs.com/package/dsh-subagent-readonly)。

一条命令装完（把 `web` 换成要装进的 profile 名；本机默认的 profile 就是 `web`）：

```sh
dsh plugin --profile web add dsh-subagent-readonly
```

- 需要固定版本时写 `dsh-subagent-readonly@0.2.0`。
- 不用 `cd` 到任何目录，也不用手改 `package.json`：这条命令在 profile 目录
  （Linux/macOS `~/.dsh/profiles/web`，Windows `%USERPROFILE%\.dsh\profiles\web`）
  里执行 pnpm 安装，并自动把包登记进 `dsh.profile.bundles`。

> 不要直接在 profile 目录里跑 `npm install`：profile 由 pnpm 管理，npm 装出来的包
> 不会登记进 `dsh.profile.bundles`（插件不会被加载），还会多出一份 `package-lock.json`
> 与现有的 `pnpm-lock.yaml` 打架。

最后重启 DSH，并**新开会话**：oh-my-claude 引擎的 Claude 进程在启动时缓存工具列表，已有会话看不到
新工具。

## 验证

让新会话调用 `subagent_readonly`，子代理应当报告：

- 系统上下文里有 `Current DSH file policy: read-only.`
- 工具列表只剩只读工具
- 尝试 Write / Bash 写入会被拒绝

也可以直接查子会话日志：`origin: "subagent"`、`agentPreset: "subagent-readonly"`
之后应有一条 `sandbox/mode = read-only` 事件。

## 思考等级

`subagent_readonly` 开启了模型路由选择（`modelSelection: true`），调用方可以按次给子代理
指定思考等级：

```jsonc
{
  "description": "静态审查",
  "prompt": "检查 src/ 下的并发问题并给出报告",
  "provider": "<当前会话的 provider>",
  "model": "<当前会话的 model>",
  "reasoning_effort": "high"
}
```

规则来自 DSH 上游 `@deepseek-ai/dsh-tool-subagent`：

- `reasoning_effort` **不能单独传**，必须与 `provider`、`model` 同传；只传等级会直接报错，
  不会创建子代理。
- 三者全部省略时沿用子代理默认值（父会话的模型与思考等级）。
- 具体可用等级由模型路由决定（例如 `low` / `medium` / `high`）；`list_subagent_models`
  能列出当前可选的 provider、model 与 effort。
- 会话记录了模型白名单时，显式选择只能落在白名单内的 provider/model；没有白名单时只能
  使用父会话当前的 provider/model，但思考等级仍可自由选择。

只读约束与思考等级互不影响：换模型或调高等级都不会放宽沙箱或工具面，guard 仍会把子代理
钉在 `read-only`。

## 在别处使用这个预设

预设 id 是 `subagent-readonly`，任何 `@deepseek-ai/dsh-tool-subagent` 行都可以引用它：

```yaml
- id: my-readonly-checker
  name: '@deepseek-ai/dsh-tool-subagent'
  config:
    provider: spawn
    toolName: readonly_checker
    agentPreset: subagent-readonly
```

放在 profile 的 `cordis.patch.yml` 的 `insert` 下即可。

## 限制

- **改思考等级必然同时开放模型选择**：DSH 的 `reasoning_effort` 必须与 `provider`、`model`
  同传，所以本包用 `modelSelection: true` 实现按次调等级时，调用方也能选同一白名单内的其他
  模型。如果只允许改等级、禁止换模型，需要自建一个 delegation 工具，不能用上游工具行。
- **预设是全局注册的**：它会出现在「新建会话」的预设选择里，DSH 注册表没有 hidden
  字段，无法只对子代理可见。顶层会话选中它时同样会被 guard 钉成只读。
- **标准 `subagent` 工具不会自动获得只读选项**。要让标准 `subagent` 支持按次传
  `agent_preset: "subagent-readonly"`，需要给 `standard` 预设里 `delegation` 组的
  `tool-subagent` 行加 `allowedAgentPresets: [subagent-readonly]`。这属于 profile 层
  改动，不属于本包（包内 preset 文件会被 DSH 更新替换）。
- **guard 依赖 DSH 内部 API**：`agent/created` 事件、`session.append('sandbox/mode')`、
  `tools.restrict`、`session.header.agentPreset`。DSH 升级后请重跑一次验证；其中事件
  改名会静默失效（`ctx.on` 不报错），其余失败会显式报错。
- **Claude 原生工具靠审批策略兜底**：oh-my-claude 会把 `read-only` 映射为 Claude 的
  plan 模式，但无头模式下 plan 模式可被 ExitPlanMode 退出；退出后原生 Write/Bash 由
  DSH 审批策略拒绝（委托子代理默认 `never`）。若某 profile 把审批改成 `ask`，用户仍可
  批准写入——「只读」在那种配置下不是硬保证。
- **残余绕过面**：oh-my-claude 的 bridge 自带 `open_session` / `prompt_session` /
  `wait_session`，不经 DSH 工具注册表；退出 plan 模式后理论上可开可写会话。本包无法
  拦截，只能靠 persona 约束。

## 从手工 profile 行迁移

如果设备上已经按手工方式装了同样的三行，先删掉再装本包，避免 id / 工具名重复：

1. 备份 profile 的 `cordis.patch.yml`。
2. 删除 `preset-read-only`、`subagent-readonly`、`read-only-guard` 三段 insert，以及
   同目录的 `read-only-guard.mjs`。
3. 按上文安装本包。
4. 新开会话验证。

## 卸载

```sh
dsh plugin --profile web remove dsh-subagent-readonly
```

这条命令同时删除依赖和 `dsh.profile.bundles` 里的登记，然后重启 DSH。
