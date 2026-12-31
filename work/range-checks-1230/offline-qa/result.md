# 八款拆装工作台正式文件复验

2026-12-30 14:52:08 至 14:55:04（UTC+8）。本轮直接加载原工程的 `outputs/样枪试制室-斯登与M3.html`，3,456,832 字节。[执行记录](verify-4a4d/runs.log)列出了六组测试的顺序、执行时间和每组开始、结束时的 SHA-256。十二次读数均与指定版本一致。

```
4A4D4FC7BBDD2C99EA7E2E89C0E409CE1C0CCF4517343FCF9DC2850194CBC175
```


## 六组检查均通过

| 检查 | 覆盖范围 | 结果 |
|---|---|---|
| [离线及重载](verify-4a4d/offline.log) | 1440×900 鼠标及 390×844 模拟触摸，每款各取下一件再装回 | 16/16 通过，[落桌](run-zAUnsm/loose.png)、[装回](run-zAUnsm/back.png)及[数据](run-zAUnsm/report.json) |
| [清册](verify-4a4d/panel.log) | 1366×900 及 390×844，选中、滚动、筛选、受阻、随匣件 | 28/28 通过 |
| [桌面组合件](verify-4a4d/group-ui.log) | 1366×900 及 320×568，分离、局部装回、整组归位 | 16/16 通过 |
| [静态文字](verify-4a4d/audit.log) | 33 个工程文件与正式 HTML | 0 处匹配 |
| [界面文字](verify-4a4d/text-live.log) | 8 款各 6 个界面 | 48 次，0 处匹配 |
| [窄屏](verify-4a4d/narrow.log) | 7 个视口宽度，另测 8 款拆装及 1 个试动场景 | 16/16 通过，未见页头按钮重叠或横向越界 |

文字和布局细节见[审计记录](text-audit.md)。 [交叉核对记录](verify-4a4d/check-logs.log)列出重载结果、受阻跳转和滚动读数。

## 观察结果

- 两个视口下均能选择八款，清册逐款有 35、40、51、50、58、30、28、39 行，合计 331 行。8 张内嵌缩略图均为 656×270，来源互异且能解码。[触摸枪库](run-zAUnsm/touch-width-320.png)在 320、360、375 和 376 宽均显示 8 个件数。桌面清册滚动 0 → 797 → 0，触摸清册 0 → 257 → 0，[短屏枪库](run-zAUnsm/touch-scrolled.png)滑到底可选 PDP。
- PDP C1 取下后切到 STEN，后者为 35/35。切回 PDP 并重载，重新进入拆装后仍为 [38/39](run-zAUnsm/touch-reload.png)，已拆仅 C1。装回再重载为 [39/39](run-zAUnsm/touch-final.png)。
- 清册切换类别后，选中行可滚回视口，筛走的行无法操作。SMLE Mk III A1 [落桌](lab/checked-4a4d/mob-smle-out.png)后可[恢复满数](lab/checked-4a4d/mob-smle-back.png)。Kar98k A1 受阻后重选仍显示「已松开」。本轮两端[提示的接触对象](lab/checked-4a4d/mob-contact.png)均为 A12，点按后只高亮[对应行](lab/checked-4a4d/mob-blocker.png)。[桌面跳转](lab/checked-4a4d/desk-blocker.png)也与[提示](lab/checked-4a4d/desk-contact.png)一致。切换试动不残留选中，装回后已拆列表清空。
- 每款检查一个随匣件。分离和重新归入桌面组合件时，在位数保持不变，整组归位时才恢复满数。以 STEN 为例，[拆出](group-yXOcWy/320-1-apart.png)和[局部装回](group-yXOcWy/320-1-rejoin.png)均为 31/35，整组归位恢复 35/35。
- 离线重载检查中的两个浏览器会话各自只请求同一份本地 HTML 三次，包括两次重载。所测路径未观察到远程请求、额外文件、页面异常或已知调试入口。静态 URL 仅为两个命名空间和许可地址。每次加载仍有一条初始化参数弃用警告，不影响本轮流程。

## 复跑和范围

Windows，Node 24.22.1、Playwright 1.62.1、无头 Chrome 159.0.8154.113。六个脚本依次执行，保留单个脚本内原有的桌面和触摸会话。没有重建或修改共享成品，没有调用游戏内部调试接口。窄屏脚本的截图目录固定，本轮在 `verify-4a4d` 中运行脚本的相同副本，避免覆盖上轮截图。

以下命令从原工程根目录在 PowerShell 中执行，使用新的证据目录。

```powershell
$node = "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe"
$html = (Resolve-Path 'outputs/样枪试制室-斯登与M3.html').Path
Set-Location 'work/range-checks-1230/offline-qa'
$tag = Get-Date -Format 'yyyyMMdd-HHmmss'
$run = New-Item -ItemType Directory -Path $tag
$env:TEMP = $env:TMP = $run.FullName
Copy-Item -LiteralPath 'narrow.cjs' -Destination $run.FullName
Get-FileHash -LiteralPath $html
& $node offline.cjs $html
& $node panel.cjs $html $tag
& $node group-ui.cjs $html
& $node audit.cjs $html
& $node text-live.cjs $html
& $node (Join-Path $run.FullName 'narrow.cjs') $html
Get-FileHash -LiteralPath $html
```

本轮由清册操作驱动，使用截图核对落桌和归位。重载检查读取加载结束后的可见状态，没有逐帧验证读档首帧。设备为浏览器模拟，未验证实体手机、全部分件排列、长件手拖接缝时机、受阻状态重载、试射或网格性能。直接手拖与专项验收由主任务负责。上一版的记录见[历史验收](history-da9e.md)。
