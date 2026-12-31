# 八款拆装工作台正式成品复验

2026-12-30 14:29–14:34（UTC+8）。本轮直接加载原工程的 `outputs/样枪试制室-斯登与M3.html`，3,455,855 字节。正式文件各组测试前后 SHA-256 均与主任务指定版本相同，未观察到换版。

```
05F9B909520756DC309AD6967FFC419A5C8D5B5064C1C247ACBC1F7392A5DB5E
```

**结果**　离线主流程 16/16，清册 28/28，桌面组合件局部装回 16/16。窄屏 16 种界面状态均未发现页头重叠或横向越界。文字分隔点检查 0 命中。原清册脚本曾因旧受阻预期超时，下面保留了首次失败和修订重测的证据。

| 检查 | 结果与证据 | 哈希 |
|---|---|---|
| 离线主流程 | [报告](run-zKeOS9/report.json)和[日志](run-zKeOS9/events.log)。1440×900 鼠标和 390×844 触摸下，八款各有一件完成[落桌](run-zKeOS9/loose.png)和[装回](run-zKeOS9/back.png) | [前后](verify-05f9-offline.sha.log) |
| 清册 | [28 项断言](verify-05f9-panel2.log)涵盖 1366×900 鼠标与 390×844 触摸，检查切换筛选、选中行进入视口、隐藏项停用、真实受阻、试动、随匣件与清空已拆 | [前后](verify-05f9-panel2.sha.log) |
| 组合件 | [每款一件，两个视口](verify-05f9-group.log)。1366×900 鼠标及 320×568 触摸均能把子件放回桌面组合件，再整组装回 | [前后](verify-05f9-group.sha.log) |
| 标题布局 | [16 个场景](verify-05f9-narrow.log)均为两行 97 px。320×568 下 8 款拆装页的 12 个页头按钮均无重叠和越界。[整枪](lab/narrow-05f9/outside-320.png) [拆装](lab/narrow-05f9/model-5.png) [试动](lab/narrow-05f9/try.png) | [前后](verify-05f9-narrow.sha.log) |
| 文字审计 | [静态和运行时结果](text-audit.md)覆盖 33 个源文件、正式 HTML、八款各 6 次页面检查 | [静态](verify-05f9-audit.sha.log) [动态](verify-05f9-live.sha.log) |

## 清册脚本首次超时的原因

首次运行[原脚本](lab/release-05f9/first-panel.cjs)时，在两个视口选择 SMLE Mk III A1，点「取下」，等待受阻按钮 7 秒都未出现。[原始失败](verify-05f9-panel.log)和[首尾哈希](verify-05f9-panel.sha.log)已保留。截图中选中件已落桌，状态为「已取下」，在位数 57/58。[桌面](lab/release-05f9/desk-error.png) [触摸](lab/release-05f9/mob-error.png)

新脚本将两个测试目的分开。SMLE A1 的[落桌](lab/checked-05f9/mob-smle-out.png)与[恢复 58/58](lab/checked-05f9/mob-smle-back.png)通过。实际触发阻挡的案例使用 Kar98k A1。选中其他行再选回后仍有[接触提示](lab/checked-05f9/mob-contact.png)，点击提示按钮可[转到对应行](lab/checked-05f9/mob-blocker.png)，试动无残留选中，切回后能恢复 51/51。保留了原有受阻断言。

## 滚动、组合件和存档

- 八张卡片都能切换，8 张 656×270 缩略图均内嵌、可解码且来源互异。卡片与清册按款对应 35、40、51、50、58、30、28、39 件，合计 331 行。320、360、375、376 宽下件数都显示。桌面清册滚动 0 → 797 → 0，触摸 0 → 257 → 0，短屏枪库可滑到底选 PDP。
- 组合件的「随匣」子件拆出时改为独立件，局部装回后恢复随匣状态。两步均不重复扣减或提前补回在位数，整组归位才恢复满数。以 STEN 为例，[拆出](group-8j5hI5/320-1-apart.png)与[局部装回](group-8j5hI5/320-1-rejoin.png)均为 31/35，整组装回后恢复 35/35。另见 [SMLE](group-8j5hI5/320-5-rejoin.png)和 [PDP](group-8j5hI5/desktop-8-rejoin.png)。
- PDP C1 离位后切换 STEN，后者保持 35/35。切回及重载后 PDP 仍为 38/39，已拆仅 C1。装回再重载为 39/39，枪库仍选中 PDP。
- 离线测试每个浏览器仅请求三次相同的本地 HTML，含两次重载。未见外网请求、页面异常或已知调试入口。发现每次加载有一条初始化参数弃用警告。两个命名空间和 Apache 许可 URL 未产生请求。

## 重跑

从原工程根目录运行 PowerShell。独立无头 Chrome 159.0.8154.113，Playwright 1.62.1，Node 24.22.1。脚本不调用游戏调试接口，浏览器使用临时配置。测试仅覆盖列出的界面和样本，不代表真机表现或全部分件组合。

```powershell
$node = "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe"
$html = (Resolve-Path 'outputs/样枪试制室-斯登与M3.html').Path
Set-Location 'work/range-checks-1230/offline-qa'
$env:TEMP = $env:TMP = (Get-Location).Path
$before = (Get-FileHash -LiteralPath $html).Hash
& $node offline.cjs $html
& $node panel.cjs $html (Get-Date -Format 'yyyyMMdd-HHmmss')
& $node group-ui.cjs $html
& $node narrow.cjs $html
& $node audit.cjs $html
& $node text-live.cjs $html
$before
(Get-FileHash -LiteralPath $html).Hash
```

重跑后要检查最新目录中的落桌截图。静态审计若有文本匹配会列出文件和行号。首次超时的原版清册脚本仅存档。较早的交付和候选版本见 [历史验收](history-2e9f.md)。
