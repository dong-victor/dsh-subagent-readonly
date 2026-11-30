# dsh-subagent-readonly

给 DSH 增加一个**只读子代理**模式：模型调用 `subagent_readonly` 创建的子代理只能读文件、检索和报告，不能修改文件、不能执行会写状态的命令。

装完后一个 profile 会得到三样东西：

| 组成 | 作用 |
| --- | --- |
| `subagent_readonly` 工具 | 固定使用 `subagent-readonly` 预设，不开放 `agent_preset` 选择 |
| `subagent-readonly` Agent 预设 | 只读 persona + 无 write/edit/applyPatch 的 `tool-fs` + 只读检索 |
| guard（本包 `index.js`） | 会话创建时把子代理沙箱钉成 `read-only`，并把继承来的工具裁剪到 `read` / `read_image` / `glob` / `grep` |

guard 的限制失败会让子代理创建直接报错，不会静默降级。

## 安装

前提：DSH 0.2.2（本包按 `0.2.2-rc.5` 验证）。

本包只提供一种安装方式：从 npmjs 安装发布包
[`dsh-subagent-readonly`](https://www.npmjs.com/package/dsh-subagent-readonly)。

```sh
# 进入 DSH profile 目录（默认 web）：
#   Linux/macOS: ~/.dsh/profiles/web
#   Windows:     %USERPROFILE%\.dsh\profiles\web
cd ~/.dsh/profiles/web

# 从 npmjs 安装（需要固定版本时写 dsh-subagent-readonly@0.1.0）
npm install dsh-subagent-readonly
```

打开该目录的 `package.json`，把包名追加进 `dsh.profile.bundles`（在
`@deepseek-ai/dsh-web-app` 之后，一般放数组末尾即可）：

```json
"dsh": {
  "profile": {
    "bundles": [
      "@deepseek-ai/dsh-base",
      "@deepseek-ai/dsh-web-app",
      "dsh-subagent-readonly"
    ]
  }
}
```

最后重启 DSH，并**新开会话**：oh-my-claude 引擎的 Claude 进程在启动时缓存工具列表，已有会话看不到
新工具。

## 验证

让新会话调用 `subagent_readonly`，子代理应当报告：

- 系统上下文里有 `Current DSH file policy: read-only.`
- 工具列表只剩只读工具
- 尝试 Write / Bash 写入会被拒绝

也可以直接查子会话日志：`origin: "subagent"`、`agentPreset: "subagent-readonly"`
之后应有一条 `sandbox/mode = read-only` 事件。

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
# Linux/macOS: cd ~/.dsh/profiles/web
# Windows:     cd %USERPROFILE%\.dsh\profiles\web

cd ~/.dsh/profiles/web
npm uninstall dsh-subagent-readonly
```

再从 `dsh.profile.bundles` 删除 `dsh-subagent-readonly`，重启 DSH。
