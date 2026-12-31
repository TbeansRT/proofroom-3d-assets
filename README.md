# 样枪试制室 · 3D 版本归档

解压后，用支持 WebGL 2 的 Chrome 或 Edge 打开 `outputs` 中的 HTML。两个成品都能离线使用，各自只有一个网页文件。只想试玩时，单独复制所选 HTML 即可。

| 版本 | 打开文件 | 分件清册 | 历史记录 |
| --- | --- | ---: | --- |
| 3D 原版 | [样枪试制室-斯登与M3.html](outputs/样枪试制室-斯登与M3.html) | 331 | [原版验收](outputs/样枪试制室-分件与验收.md) |
| 通用引擎 3D 试玩版 | [样枪试制室-通用引擎版.html](outputs/样枪试制室-通用引擎版.html) | 333 | [迁移验收与已知问题](outputs/通用引擎迁移验收.md) |

原版文件名沿用早期名称，内含全部八款。试玩版保留发布时的物理问题。这次恢复核对了源文件重建、离线打开、模型显示、切换和分件清册，未重新验收机械循环。

![3D 原版枪库](previews/原版枪库.png)

## 模型与图稿

每行的缩略图、工作台实录截图和数据都使用相同的档案编号。缩略图来自原版内嵌 WebP。每款的 PNG 贴图保留原始字节，重复引用见 [资产索引](assets/index.json)。

| 缩略图 | 款式 | 原版 / 试玩版件数 | 工作台截图 | 资产 |
| --- | --- | ---: | --- | --- |
| <img src="assets/gallery/C049.webp" width="120" alt="STEN Mk II"> | STEN Mk II · C049 | 35 / 35 | [原版](previews/classic/C049.png) · [试玩版](previews/studio/C049.png) | [贴图](assets/textures/C049) · [源视图](assets/migration-source/C049.png) · [蓝图](work/mechanics/migration/blueprints/C049.json) |
| <img src="assets/gallery/C065.webp" width="120" alt="M3"> | M3 · C065 | 40 / 40 | [原版](previews/classic/C065.png) · [试玩版](previews/studio/C065.png) | [贴图](assets/textures/C065) · [源视图](assets/migration-source/C065.png) · [蓝图](work/mechanics/migration/blueprints/C065.json) |
| <img src="assets/gallery/C027.webp" width="120" alt="Kar98k"> | Kar98k · C027 | 51 / 53 | [原版](previews/classic/C027.png) · [试玩版](previews/studio/C027.png) | [贴图](assets/textures/C027) · [源视图](assets/migration-source/C027.png) · [蓝图](work/mechanics/migration/blueprints/C027.json) |
| <img src="assets/gallery/B055.webp" width="120" alt="M1911"> | M1911 · B055 | 50 / 50 | [原版](previews/classic/B055.png) · [试玩版](previews/studio/B055.png) | [贴图](assets/textures/B055) · [源视图](assets/migration-source/B055.png) · [蓝图](work/mechanics/migration/blueprints/B055.json) |
| <img src="assets/gallery/B047.webp" width="120" alt="SMLE Mk III"> | SMLE Mk III · B047 | 58 / 58 | [原版](previews/classic/B047.png) · [试玩版](previews/studio/B047.png) | [贴图](assets/textures/B047) · [源视图](assets/migration-source/B047.png) · [蓝图](work/mechanics/migration/blueprints/B047.json) |
| <img src="assets/gallery/D074.webp" width="120" alt="GLOCK 17"> | GLOCK 17 · D074 | 30 / 30 | [原版](previews/classic/D074.png) · [试玩版](previews/studio/D074.png) | [贴图](assets/textures/D074) · [源视图](assets/migration-source/D074.png) · [蓝图](work/mechanics/migration/blueprints/D074.json) |
| <img src="assets/gallery/D164.webp" width="120" alt="P320"> | P320 · D164 | 28 / 28 | [原版](previews/classic/D164.png) · [试玩版](previews/studio/D164.png) | [贴图](assets/textures/D164) · [源视图](assets/migration-source/D164.png) · [蓝图](work/mechanics/migration/blueprints/D164.json) |
| <img src="assets/gallery/D181.webp" width="120" alt="PDP"> | PDP · D181 | 39 / 39 | [原版](previews/classic/D181.png) · [试玩版](previews/studio/D181.png) | [贴图](assets/textures/D181) · [源视图](assets/migration-source/D181.png) · [蓝图](work/mechanics/migration/blueprints/D181.json) |

## 接手项目

- [原版发布源码](history/classic-release/range) 中的 `models.mjs`、`gallery-long.mjs`、`gallery-short.mjs` 和 `stage.mjs` 等文件生成 3D 场景、网格与画布贴图。`sound.mjs` 在运行时合成音效。
- [迁移工作稿](work/range) 保存后续开发状态。[迁移素材](work/mechanics/migration) 包含原始导出、库存、目录、蓝图与转换脚本。[迁移时的原始视图](assets/migration-source) 按相同编号整理。
- [试玩版工作台](work/mechanics/studio) 使用迁移到 2D 前备份的构建入口。[引擎](work/mechanics) 与 [原生模块](work/mech-native) 保留随项目保存的源码、补丁和 WebAssembly。网页重建直接使用仓库里已有的引擎模块。
- [历史源码快照](history/classic-source.zip) 包含 31 个开发检查点。[历史页面](history/classic-pages.zip) 保留其中 52 份历史网页。部分早期页面可能依赖当时的嵌入环境。另存有[早期引擎源码包](history/通用物理引擎源码.zip)和[历史设计记录](outputs/样枪试制室-通用机械物理引擎开发计划.md)。
- [离线检查记录](checks) 对应两份发布文件的内容哈希。历史验收文档所引用的本机路径已在随附记录中改为相对路径。归档不包含个人浏览器配置、用户存档、编译缓存或独立的 2D 工作台。
- [依赖包](vendor) 包含 Three.js 0.170.0、Rapier 3D Compat 0.17.3 和 Windows x64 版 esbuild 0.24.2。第三方许可见 [licenses](licenses)、[Apache 2.0](work/build/Apache.txt) 及各原始源码包。原有署名和许可保留。

## 离线校验与重建

在仓库根目录使用 Python 3.11 或更高版本。校验只读取文件，不联网。重建另需 Windows x64 和 Node.js，复核环境使用 Node.js 24.22.3。

```powershell
python tools/check.py
python tools/rebuild.py
```

第一条命令按 [SHA256SUMS](SHA256SUMS) 校验文件，并对照试玩版内嵌的八份数据。第二条命令在新临时目录中解包依赖和构建，打印结果路径，逐一比较两个成品的 SHA-256。两行 `MATCH` 表示成品与历史版本逐字节一致。直接运行历史目录里的构建入口可能写回旧输出路径，建议使用上述重建命令。
