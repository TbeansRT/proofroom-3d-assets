# 通用机械工作台蓝图与运行接口

这个版本实现了[开发计划](../../outputs/样枪试制室-通用机械物理引擎开发计划.md)第 01 至 07 阶段的可运行原型。运行时只加载当前蓝图。以[试验台约束表](rigs/constraints.md)查看每条连接。第 08 阶段使用同一求解器和[迁移约束表](migration/constraints.md)。旧版网页和存档独立保留。

## 试着改一台新装置

打开网页，点「打开」和「导入文件」。导入 [天平初版](evidence/author/balance-v1.json)，运行一秒后留意两边秤盘的高度。在「试验记录」里选择「保留作对照」。选择左盘，点「编辑」，把密度从 200 改为 180 kg/m³，按体积计算质量。应用到新试验后再运行并回看相同时刻。也可以直接导入[第二版](evidence/author/balance-v2.json)。这两份文件都通过网页导入，不依赖开发调试入口。

## 坐标与物理参数

长度、质量和时间以米、千克、秒计。角度以弧度计，能量以焦耳计。+Y 向上，+Z 指向正面。位置是零件局部坐标原点，质心取自形体。旋转为 [x, y, z, w] 顺序的单位四元数。局部作用点跟随各自刚体。旧资产导入时，每个旧单位按 0.1 m 换算一次。网页视图使用固定的世界参考范围，改变缩放只改变相机。

蓝图为 JSON，格式版本为 1。下表列出关键字段。可直接从任意内置试验通过「打开」中的「导出蓝图」取得完整示例。

| 字段 | 含义 |
|---|---|
| version、id、revision、name、note | 格式版本、稳定标识、修订号、显示名称和说明。标识不依赖数组顺序 |
| gravity、selected | 重力向量，缺省为 [0, -9.81, 0]。selected 仅指定界面初选 |
| parts | 每项给 id、shape、p。可给初始 q、线速度 v 和角速度 w。mass 为正时，以质量除以真实体积作为等效密度。只有世界边界可声明 fixed 和非空 source |
| materials | 材料表。density、friction、restitution 为密度、摩擦系数和回复系数。可选 slidingFriction、transitionSpeed、wearRate、specificHeat。color、metalness、roughness 只供渲染 |
| links | 每项给 id、type、a、b、pa、pb 和 source，后者写明物理来源。a 和 b 为独立物体，pa 和 pb 分别在其局部坐标系中。受约束轴向 axis 为局部单位向量 |
| controls | 每项给 id、name、type、body、vector，可选 point。force 或 torque 表示世界系外力或力矩。point 在局部坐标系，缺省为质心。空格只提交第一项控件，手动储能按钮由无传感器的端口提供 |
| stores | 独立储能表。两端与连接使用同样的编号和局部锚点，source 给出作用来源。energy 是初值，duration 是时窗，缺省为一个物理步。ratedForce 仅在显式给出时长时适用，单位 N。link 指定传力所依赖的连接。sensor 可选，见下文 |

## 迁移资产的扩展字段

| 字段 | 含义 |
|---|---|
| shapes 与 parts[].shape | 形状可按名称引用同一份绘图。每个实例持有独立刚体、碰撞体、载荷和储量 |
| sheet、meshes、cells | 薄壳从各绘图面的 vertices、indices 生成，显式给出正质量。原表标明 nonSolid 的绘制标记不承力。cells 允许将已验证的闭合凸单元提交为凸面网格，未通过几何检查时仍用原三角面 |
| mount | kind、ends、links、source 指定支承来源。point、direction、travel 只影响工具施力目标。单独点击取下不保证离开相邻表面 |
| compound、socket | compound 仅用于明确的刚性薄壳固定组，拆分时继承实际速度。实体 slider 和 cylinder 以 socket 指明复装接点，分开后须在接点重合时连接。没有接点的旧版理想轨道沿轴连续 |
| planar | 面法向 axis 与关节局部第一轴一致。保留面内两项平移及绕法向转动，接合检查原局部锚点 |
| controls[].local | 为真时力或力矩随控件所属刚体旋转 |
| fixture、relay、pads | fixture.body 是外部握持点的所属件。relay 是游戏测力夹具，用上一物理步选定表面的接触冲量驱动一对反向外力，功单列。pads 引用可拆的外部弹性支承 |
| sensor.supportRadius | 可选。法向合冲量作用线至测力盘中心的距离，需在给定半径内才产生读数。保留整面接触和全部反力，不改刚体运动。未提供时沿用原读法 |
| sensor.axis、minImpulse、window | 可选局部测力面、最低投影冲量和连续靠近的采样时窗。只计算实际承载点，接触中断或停止靠近即结束本次累积 |
| hold、pull | hold 改变握持施力。pull 提交零件 id 和 remove、fit 或 stop，释放连接后由工具牵引，停止时撤力，支承条件按实测接点复核 |
| plate.capStart | 新增的单一凸板可用 minXY 指定碰撞三角扇的共同起点。手绘笔顺、可见轮廓及没有此字段的旧记录不变 |

## 形体与连接

| 类型 | 形体字段与方向 |
|---|---|
| box | size 为 X、Y、Z 的全长，凸体保留六个完整平面 |
| ball | radius 为半径。碰撞使用解析球，显示按相同半径生成有限三角面 |
| cylinder | radius 为半径，depth 为全厚，轴向为局部 Z。内接 224 边形用于体积、显示和接触 |
| plate | outline 和 holes 为局部 XY 多边形和内环。depth 沿 Z 对称拉伸。重叠孔、自交及求解精度下的退化面拒绝导入 |
| turned | profile 依次给出轴向 X 和外半径，segments 默认为 48。显示使用完整外壳，接触和惯量来自同一批外圈构成的闭合凸片。曲面明暗只插值法线 |

每个活动体初有六个自由度。fixed 固接、hinge 转动副、slider 滑动副、cylinder 圆柱副和 ball 球副分别保留 0、1、1、2、3 个相对自由度。spring 在 pa 和 pb 之间传递线性弹性和阻尼，不减自由度，给出 rest、stiffness 和 damping。连接的示意螺旋只显示端点和长度，不具有独立簧丝质量或接触。需要实体弯曲和受挡时使用分段实体、hinge 与 bend。接点容差为 0.0001 m，方向比较容差约为 0.001 rad。接合失败保留实际位姿。拆掉固定件仅解除对应连接，仍可能受到实体接触或其他支承。

bend 含 stiffness、damping、可选 rest 和 yieldTorque。屈服改变材料的自然角。fixed 的 fracture.energy 声明预制接缝的功阈值，spring 的 tear.energy 声明受拉断裂功。现阶段只会拆开蓝图中已有的实体，不对任意网格动态切裂。磨损开关只控制后续表面磨损累计。表面发热采用两接触面各一半的游戏假设，未求解导热。

sensor.on 指定接触所属端，center 和 radius 选取局部表面范围，speed 是游戏事件的最低接近速度。激活只读新出现的受力接触，不能由控件直接赋予。外力、接触、启动事件和接面分离各自独立。双端载荷通过同一组局部端点传力，先在世界副本求解本段可给出的功，再在主世界成对施力。外界反推时单向储能不回充。虚拟弹是无重力环境下的两个实心试块，采用放大的游戏尺寸和假定质量。试验参数只用于软件验收。

## 引擎与存档

从 engine.mjs 导入 createLab 和 restoreLab。下例与网页共用同一个求解入口，运行环境为 Node.js 24 或支持 WebAssembly 的现代浏览器。

```js
import {createLab, restoreLab} from './engine.mjs'
import {energyRigs} from './rigs/energy.mjs'

const lab = await createLab(energyRigs[0], {dt: 1 / 240})
lab.command({type: 'control', id: 'push', on: true})
lab.step(59)
const copy = await restoreLab(JSON.parse(JSON.stringify(lab.save())))
copy.command({type: 'control', id: 'push', on: false})
copy.step(4)
console.log(copy.snapshot().stores, copy.inspect('shell'))
copy.dispose()
lab.dispose()
```

step 推进整数个物理步。command 将外部操作按顺序提交到下一步。impulse 和 torqueImpulse 需 id 和 vector。grab 需输入源 key、零件 id、局部 point 和世界 target，move 更新同一源的 target，letGo 撤去外力。control 提交控件 id 和布尔 on，wear 控制磨损。detach 和 attach 指向连接 id。activate 仅用于无传感器端口。

inspect 给出相对主连接的六轴和每一条有效连接的来源，斜轴联动只算一个独立方向。接触标记不代表锁轴。snapshot 给出物体、接触、关节、损伤、能量和事件记录。法向冲量是受力点标量和，不能直接替代净动量变化。数值功和未解释残差单列。save 记录蓝图、步长、步号、输入、待执行队列和终态校验。restoreLab 从初态重算并检查终态，重新打开较长记录需要时间。不同内核版本的存档可能无法逐值复现，遇到差异保留原记录，可导入其中的 design 重新试验。
