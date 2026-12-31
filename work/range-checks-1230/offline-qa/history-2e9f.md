## 正式文件复验

14:28 直接打开主任务 outputs 下的正式 HTML，SHA-256 为 `2e9f48509d04be488a472e787e74baf53e94c5ee1f66642f7e7f6a7124eebf92`。[源码和成品](release-audit.log)及[48 次界面检查](release-text.log)未发现中点。双视口共 16/16 项拆装和切换通过，重载保留进度，无外网请求及已知调试入口。[正式记录](run-SroWSq/report.json) [落桌](run-SroWSq/loose.png) [装回](run-SroWSq/back.png)

# 拆装界面更新与复验

**12 月 30 日 14:24 的独立合并构建**已复核。后文两份旧候选的靠边问题已在原工程修正。游戏源码只改动清册模块、样式末尾及全台取景分支的两行。主任务负责最终打包。

- [文本核验](text-audit.md)覆盖 33 份源码和本次独立 HTML，八款共 48 次页面检查没有分隔点。
- [原清册](lab/baseline/panel.log)在 20 个检查里有 14 个失败。[更新后](lab/updated/panel.log)桌面鼠标及窄屏模拟触摸共 20/20 通过。示例包括 SMLE 内件 E11 切回全部后仍在视口，切到主体后清除隐藏选项的操作，点击受阻对象后跳到对应行，试动时不残留高亮。STEN B2 带三件时显示合计四件，子件标出随匣，拆出装回后仍能辨别归属。清空已拆后返回全部并保留最后选中行。[随匣](lab/updated/mob-pack.png) [受阻](lab/updated/mob-contact.png) [行定位](lab/updated/mob-blocker.png)
- 全台分支只给两款长模型调整初始中心和最小宽度。根据 1366×900 与 390×844 截图的金色区域，Kar98k C3 从左边缘 0/0 px 移到 62/23 px，SMLE C5 从 1/0 px 移到 72/26 px。其余六款取景未改。[桌面镜头](focus-desk.log)与[触摸镜头](focus-phone.log)用独立调试副本观察，实测两款在聚焦后选件与拖动期间相机位置、方向和跨度不变，松手后跨度保持。两款拾起、落桌、装回和试动均通过。[布局](layout.log)在 17 组窗口、两种输入和两种模式下未检出按键重叠或横向溢出。
- [独立离线构建记录](run-2FXrNl/report.json)使用同一版源码的非调试页。双视口 16/16 往返、滚动、重载、切换和小屏件数通过，未观察到外网请求或调试入口。[落桌](run-2FXrNl/loose.png) [装回](run-2FXrNl/back.png)
- 清册复测在本目录按文本核验里的 PowerShell 环境设置后运行 `& $node panel.cjs $html repeat`。截图和日志位于 `lab/repeat`。重跑离线全流程用 `& $node offline.cjs $html`。手机结果来自模拟触摸。受阻样本只验证界面处理，未改物理。

---

# 样枪试制室 八款拆装工作台离线黑盒验收

2026-12-30（本机时间 UTC+8）。指定的 `candidate.html` 与随后出现的 `candidate2.html` 各完成 16/16 次代表件往返。第二版消除了首版小屏不显示件数的问题，额外受阻案例的提示也更准确。没有发现阻断所测主流程的问题。

## 测试对象与证据

| 文件 | 字节 | 本机运行时间 | 报告与画面对照 |
|---|---:|---|---|
| `../candidate.html` | 3,452,429 | 14:13:32–14:14:20 | [日志](run-Al7Pcj/events.log) [记录](run-Al7Pcj/report.json) [落桌](run-Al7Pcj/loose.png) [装回](run-Al7Pcj/back.png) |
| `../candidate2.html` | 3,453,037 | 14:15:05–14:15:54 | [日志](run-svtSg9/events.log) [记录](run-svtSg9/report.json) [落桌](run-svtSg9/loose.png) [装回](run-svtSg9/back.png) |

两轮测试前后文件 SHA-256 均未变化。按表格顺序分别为

```
0e118217eaeb961bb486f3f68f09544394e81b1b7375fa8ddf3fb97d95fb0f0c
c2466e848f6815917dd8a90c3da5d03c4cdf2d47261353f7a618f497ac0547b1
```

验证范围按文件哈希区分。未将旧交付文件、聊天预览或之后不同哈希的构建计入本次验收。

## 可见结果

[第二版桌面枪库](run-svtSg9/desk-cards.png) [触摸枪库](run-svtSg9/touch-cards.png) [小屏滑到底](run-svtSg9/touch-scrolled.png)

- 1440×900 鼠标、390×844 模拟触摸。两个版本每个视口都能点击全部 8 张卡片，页面型号、清册件数和卡片一致。8 张内嵌缩略图均解码为 656×270，图源互异，逐图目视有内容。清册按各款可见行及编号去重统计，共 331 行。
- 通过「枪库」选择款式，进入「拆装」，选「握持」下表编号，点「取下」。核对在位数减一、金色选中件落在下方桌面、绿色原位留在模型上、「已拆」仅有该件。点击「装回」，等待清册恢复、界面显示「在位」和「取下」，「已拆」不可用，再核对画面。全部操作通过鼠标或触控完成。下表每行在两个版本的桌面和模拟触摸中均通过。

| 卡片 | 卡片件数＝清册行数 | 界面编号 | 在位数变化 |
|---|---:|---|---|
| STEN Mk II | 35 | C1 | 35 → 34 → 35 |
| M3 | 40 | C2 | 40 → 39 → 40 |
| Kar98k | 51 | C3 | 51 → 50 → 51 |
| M1911 | 50 | C1 | 50 → 49 → 50 |
| SMLE Mk III | 58 | C5 | 58 → 57 → 58 |
| GLOCK 17 | 30 | C1 | 30 → 29 → 30 |
| P320 | 28 | C1 | 28 → 27 → 28 |
| PDP | 39 | C1 | 39 → 38 → 39 |

- 桌面清册滚轮从 0 到 797 再回 0。模拟触摸清册从 0 到 257 再回 0。360×568 枪库用手势滑到底，首版到 106、第二版到 98 CSS 像素，点最后一张 PDP 成功。主视口各款均无页面横向溢出。
- 两种输入都试了 PDP C1 离位时切换到 STEN，后者保持 35/35。切回 PDP 保留 38/39。重载默认回到整枪，仍选 PDP，再进拆装仍为 38/39，已拆筛选只有 C1。装回后再重载恢复 39/39，枪库也选中 PDP。[重载后](run-svtSg9/touch-reload.png) [装回再加载](run-svtSg9/touch-final.png)

## 问题与复现

1. **首版小屏隐藏件数，第二版已恢复。** 触摸视口 360×640 打开「枪库」，首版只有图、型号和描述，8 个件数均隐藏。320、375 同样，376、390 可见。见 [宽度记录](widths.log)、[360](width-360.png)、[376](width-376.png)。第二版 320、360、375、376 宽均显示 8 个件数，无水平溢出。短屏最下排可通过滑动查看。[第二版 320](run-svtSg9/touch-width-320.png) [第二版 360](run-svtSg9/touch-width-360.png)
2. **额外受阻件 SMLE Mk III A1，第二版状态提示已改善。** 独立新会话，选该卡片，进入拆装，点清册 A1 → 取下，不再输入，观察至 7 秒。首版 57/58 时金色件仍与绿色轮廓重叠，面板写「已取下」，第一次出现「未能对位」，第二次提示碰到另一件。见 [桌面记录](run-ZeB6MA/log.txt)、[7 秒画面](run-ZeB6MA/1-7000.png)、[窄屏初测](phone-loose.png)。第二版桌面和触摸各重复 2 次，0.4 秒时仍短暂写「已取下」，1.8 秒及 7 秒都显示「已松开」和碰撞提示，可装回 58/58。该件持续受阻，未计入落桌通过数。见 [桌面](run-8ujShx/log.txt)、[触摸](run-uRG7Ag/log.txt)、[触摸画面](run-uRG7Ag/1-7000.png)。
3. **全台视角落点靠左。** Kar98k C3 与 SMLE Mk III C5 取下后，金色件落在画布左边缘，窄屏下尤其难找。第二版在两种视口点「聚焦」均能完整居中，再切回「全台」仍可装回。[Kar98k 初始](run-svtSg9/touch-3-C3-loose.png) [聚焦](run-svtSg9/touch-3-C3-focus.png) [SMLE 初始](run-svtSg9/touch-5-C5-loose.png) [聚焦](run-svtSg9/touch-5-C5-focus.png)

## 离线检查与边界

- Windows，Node 24.22.1、Playwright 1.62.1 的 chromium 驱动。未安装 Playwright 独立 Chromium 包，使用本机 Chrome 159.0.8154.113 无头运行。桌面和触摸分别启动独立进程、临时配置和离线上下文，拦截外网请求，验证 `navigator.onLine === false`。初次共用一个进程时触摸环境报告在线，已保留 [失败记录](run-JxhvKu/events.log)，该次不计入验收。
- 每版本每会话仅记录 3 个相同的本地 HTML 请求，含两次重载。没有观察到 HTTP(S)、WebSocket、其他文件加载、脚本异常或控制台错误。每次加载均有一条初始化参数弃用警告。静态 URL 只见 SVG、XHTML 命名空间和 Apache 许可文本。未发现 `inspectGame`、`TEST_HOOK`、调试断点或所查调试全局，存在离线键 `proofroom-physics-v3`。没有读写玩家存档或调用游戏内部调试接口。
- 截图目视判断代表件是否离开模型并落到桌面，未读取物理引擎接触数据。331 行只核对数量与编号，每款操作一件，另测 A1。没有验证所有分件、所有拖动路线、实体手机表现或未走到的网络分支。

## 重跑

在原工程根目录打开 PowerShell。可将 `$html` 改成实际最终 HTML 的绝对路径。每次运行会在 `offline-qa` 下新建独立的 `run-*` 证据目录，不覆盖旧记录。

```powershell
$node = "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe"
$qa = (Resolve-Path 'work/range-checks-1230/offline-qa').Path
$html = (Resolve-Path 'work/range-checks-1230/candidate.html').Path
& $node "$qa/offline.cjs" "$html"
```

主脚本记录上下文、请求、卡片、滚动、状态与前后哈希。核心断言失败时退出码非零。小于 390 宽的件数异常单列为 WARN，需查看 `sessions.touch.narrow`。落桌与缩略图内容需要看截图，脚本退出码只代表自动断言。首轮 320–376 宽度补测见 `widths.cjs`，现已并入主脚本。

可选的截图拼图和受阻复现实验可分别执行

```powershell
$run = Get-ChildItem -LiteralPath $qa -Directory -Filter 'run-*' |
  Where-Object {Test-Path (Join-Path $_.FullName 'report.json')} |
  Sort-Object CreationTime -Descending | Select-Object -First 1
& $node "$qa/sheets.cjs" $run.FullName
& $node "$qa/extra.cjs" "$html"
& $node "$qa/extra.cjs" "$html" touch
```


