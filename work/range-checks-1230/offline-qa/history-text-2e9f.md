## 正式文件复验

14:28 直接打开主任务 outputs 下的正式 HTML，SHA-256 为 `2e9f48509d04be488a472e787e74baf53e94c5ee1f66642f7e7f6a7124eebf92`。[源码和成品](release-audit.log)及[48 次界面检查](release-text.log)未发现中点。双视口共 16/16 项拆装和切换通过，重载保留进度，无外网请求及已知调试入口。[正式记录](run-SroWSq/report.json) [落桌](run-SroWSq/loose.png) [装回](run-SroWSq/back.png)

# 玩家可见文本复核

12 月 30 日 14:24 合并源码的独立构建，SHA-256 为 `d11995682b627c1769618bf57af8744cdcdde79e0b9a7a52d3757ac3e248e6ae`。

旧候选 `candidate2.html` 内有 88 处匹配，含许可注释。清册行标题由本协作线程改为「名称（状态）」。主线程处理其余文件，检查时定位到的原文分布如下。

| 文件 | 匹配数 | 范围 |
|---|---:|---|
| bench-panel.mjs | 1 | 行标题 |
| index.html | 16 | 工具栏、按键、参考、菜单、说明 |
| app.mjs | 36 | 实时提示、信息栏、运动记录、状态 |
| catalog.mjs | 16 | 八款简介及透视信息 |
| hands.mjs | 11 | 抓取与触控反馈 |
| editor.mjs | 5 | 编辑、模式、材质和计数 |
| worktable.mjs | 1 | 装回反馈 |
| build.cjs | 2 | 标题及许可注释 |

[静态扫描](audit.log)覆盖 33 个入口、模板及运行依赖文件和合并后的独立离线 HTML。中点、近似分隔符及所查转义形式均 0 命中。[实际页面](text-live.log)逐款检查枪库、整枪、透视、编辑、拆装、操作说明，共 48 次。检查可见文字、标题、提示、选项、辅助标签和替代文字，0 命中，0 页面异常。未改旧归档和共享构建产物。

在 `offline-qa` 中可用本机 Node 重跑。将文件参数换成主任务的交付路径即可验收最终版。

```powershell
$node = "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe"
$env:TEMP = $env:TMP = (Get-Location).Path
$html = "lab/outputs/样枪试制室-斯登与M3.html"
& $node audit.cjs $html
& $node text-live.cjs $html
```

