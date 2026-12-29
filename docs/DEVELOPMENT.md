# 开发手册

浏览器里跑：Three.js r188 + 自写物理 + Node 主机。纯 ES Module，没有构建步骤，改完刷新网页就生效（改 `server/` 要重开主机）。

## 目录
| 目录 | 内容 |
|---|---|
| `client/` | 网页端：画面、界面、声音、输入、断线恢复 |
| `client/skins/` | 额外角色，默认为空 |
| `server/` | 主机：HTTP、WebSocket、房间、存档 |
| `shared/` | 两边共用：物理、手感常量、关卡 |
| `tools/` | 关卡检查、机器人试跑、联机测试、打包 |
| `tests/` | 联机和断线重连测试 |

## 联机怎么做的
主机每秒跑 60 次 `shared/sim.js`，说了算；网页端用同一份代码提前算，收到主机快照后回滚重算。所以 **`sim.js` 里不能用随机数、当前时间这类两边会算出不同结果的东西**。

## 几条规矩
- 运动和碰撞尺度以 `shared/constants.js` 为准：胶囊半径 0.42、高 1.5，`pos` 是脚底中心；y 向上；单位米；yaw=0 面朝 +Z。
- 网页跑在 http 局域网地址上，只在安全上下文可用的 API（AudioWorklet、WebGPU、剪贴板等）要有退路。
- 素材都用代码生成：几何体、canvas 贴图、WebAudio 合成声音。角色、场景、音乐、文案要原创，不照搬现成的角色、品牌或别的游戏的关卡。

## 改完怎么验
```
npm run check-level    # 改了关卡：每一步跳不跳得过去
npm test               # 物理、联机、断线重连（需要装 Chrome，路径不同就设 CHROME_PATH）
npm run watch          # 开 http://localhost:7790 看四个机器人自己爬
```

## 物理 API（shared/sim.js）
`compileLevel(level)→L`，`createState(L,{checkpoints,sour})→s`，`addPlayer(L,s,slot)`，`step(L,s,inputs,events)`，`cloneState`，`linksOf(s)→[{a,b,i}]`，`linkPath(L,s,pa,pb)→{d,e,x,y,z}`（e=1 时铁链绕过平台边的支点），`solidTransform(cs,tick,drive)→{x,y,z,m}`（m 行主序 3x3），`crumbleGone(cs,s)`。`L.solids[i]`、`L.byId.get(id)`。
输入 `{mx,mz,b}`：mx/mz -127..127 世界坐标；b 位：JUMP=1 ANCHOR=2（蹲地/赖着不走）REEL=4（收链）RESET=8（按住 1 秒全队回存档点）。
玩家字段：`on x y z vx vy vz yaw gr(着地) gid(脚下物体序号，-2-n 表示踩在 n 号玩家头上) anc(蹲地) reel stun`。`s.len[i]` 铁链当前长度（最长 5.0），`s.cp` 存档点序号，`s.fin` 通关 tick，`s.sour/s.sy` 过期酸奶模式及液面高度，`s.falls` 全队重来次数。
手感：跑速 5.6，跳高 1.7，平地跑跳水平约 4.0 m，铁链 5.0。站着时下面吊人会被慢慢拖走，蹲地能稳住；按住收链能把人拉上来/自己爬上去。
事件 `{t,s,...}`：jump、land(v 落地速度,id)、ledge、bounce(id)、stomp(o)、knock(id)、crumble(id)、break(id)、plateOn/plateOff(id)、checkpoint(i)、reset、dead、finish。

## 区段文件格式（shared/level/zoneN.js，默认导出）
```js
{ id:'z1', name:'冷库', subtitle:'……', mood:'cold', exit:[x,y,z],
  solids:[ plat('start',0,0,0,8,8,{h:1,mat:'steel'}), … ],   // 必须有 start：顶面在 (0,0,0)
  winds:[{pos,size,force:[ax,ay,az] 加速度, period?,phase?,duty?}],
  checkpoints:[{pos:[x,顶面y,z], r:3, name}],  // 区段起点会自动加存档点，中间最多再加 1 个
  route:[{on:'start'},{on:'id', at:[dx,dz]}, …],  // 主路线，每步是下一个落脚物体；连续两项同一物体=走过去
  deco:[{kind, pos, rot:[度], scale, …参数}],    // 纯装饰，无碰撞
  hints:[{pos,size,text}],                      // 玩家进入盒子时浮出的一句提示
  finish:{pos,size}                             // 只有最后一段有
}
```
局部坐标以本段 start 平台顶面中心为原点，水平范围 |x|,|z| ≤ 18。`exit` 是下一段 start（8×8 平台）的顶面中心，水平偏移 ≤ 9，最后一步要跳得上去。
物体通用字段：`id,type:'box'|'cyl'|'sph',pos(中心),size(box:[宽,高,深]; cyl:[半径,高]; sph:[半径]),rot:[rx,ry,rz]度,mat`。辅助函数见 `shared/level/helpers.js`（plat 按顶面摆）。
机关字段（一个物体最多一种位移 + spin）：
- `move:{to:[dx,dy,dz],period 秒,pause,phase 0..1}` 往返；`orbit:{radius,speed 度/秒,phase,plane:'xz'|'xy'|'zy'}` 绕圈（自身不转）；`spin:{axis,speed,phase}` 自转；`swing:{axis:'x'|'z',amp 度,period,phase,arm 摆臂长}` 吊着摆。
- `belt:[vx,vz]` 传送带（局部方向，m/s）；`ice:true`；`bounce:初速度`（9.2≈普通跳，14→弹高约 4 m）；`knock:速度` 会动的物体撞飞人（6–10）；`crumble:{delay,respawn}` 踩了会塌。
- `plate:{need:2,latch:true}` 踩踏板，`drive:{plate:'踏板id',to:[dx,dy,dz],time}` 被踏板驱动的机关。人数不足时 need 自动降低。
- `ghost:true` 只看得见没有碰撞；`noLedge:true` 不给自动蹭上边。
材质 `mat`：steel ice belt foam cardboard crate glass hazard(黄黑警示) concrete wood rubber milk paint pipe neon gold invisible。可选 `color:'#rrggbb'` 覆盖。
装饰 `kind`（世界渲染负责实现；关卡作者只用这些）：shelf(w,h,d) crateStack(n) fridgeDoor pipe(to:[x,y,z],r) tank(r,h) sign(text,w,h,style:'warn'|'info'|'neon'|'paper') lamp fan(r) conveyorLegs(h) gear(r) hook(len) crane antenna billboard(text,w,h) cloud truck waterTower cable(to) icicle(n) barrel boxPile(n) vent cone。

## 五个区段
| 段 | 名字 | 高度 | 主题与新机关 | 难度 |
|---|---|---|---|---|
| z1 | 冷库 | 18 | 货架、冰面、冷气；教跳跃、蹲地、收链 | 很轻松 |
| z2 | 灌装线 | 22 | 传送带、压盖机上下平台、推杆 knock | 轻松→中 |
| z3 | 搅拌塔 | 24 | 旋转搅拌臂、齿轮、奶泡弹床、绕圈平台 | 中 |
| z4 | 码垛仓 | 24 | 会塌的纸箱、吊钩摆台、双人踏板 | 中偏难 |
| z5 | 屋顶 | 22 | 大风扇、广告牌、窄梁、日出；终点是停在楼顶的送奶三轮车 | 难→爽 |
关卡设计准则：每段 14–20 步；普通步高差 ≤1.25、边到边间隙 ≤2.6；难步高差 ≤1.5、间隙 ≤3.2；四个人要站得下，主路线平台多数 ≥3×3，每 4–5 步给一个 ≥5×5 的歇脚台；失误多数时候能掉在下面不远处；平台上方净空 ≥3.2；新机关先在安全处亮相，再加难度，再和旧机关组合；每段至少一个会让四个人笑出来的“坑队友时刻”。路线绕着竖井盘旋，镜头要能看清下一步。

## 渲染模块接口
- `render/world.js`：`createWorld({scene,camera,renderer,L,quality}) → { update(dt, {tick, s, focus:Vector3, zone}), setQuality(q), dispose() }`。用 `L.level.solids/deco/zones`，每帧用 `solidTransform` 摆动态物体；负责灯光、天空、雾、竖井墙体、材质、装饰、过期酸奶液面、存档点旗标。quality: 'low'|'mid'|'high'。
- `render/renderer.js`：`createRenderer(canvas,quality) → {renderer, render(scene,camera), resize(w,h), setQuality(q)}`。ACESFilmic + sRGB，high 才有泛光等后期。
- `render/character.js`：`createCharacter({slot,name,flavor}) → { root:Object3D, update(dt,p), emote(id), dispose() }`，p={x,y,z,yaw,vx,vy,vz,gr,anc,reel,stun,hanging,tension 0..1,chainDir:Vector3}。造型单独放 `render/looks/<造型>.js`。
- `render/chain.js`：`createChain({scene,L}) → { update(dt, a:Vector3, b:Vector3, len, pivot:Vector3|null, reeling), dispose() }`，a/b 是两端拴点。
- `render/fx.js`：`createFx({scene,quality}) → { event(e, pos:Vector3, extra), update(dt), dispose() }`。
- `audio.js`：`createAudio() → { unlock(), play(name,{pos,gain,rate}), setListener(pos,yaw), setZone(mood), setIntensity(0..1), setVolumes({master,music,sfx}), stopMusic(), finale() }`。
- `ui.js`：标题页、大厅、HUD、暂停和结算，文案集中在 `ui-text.js`，图形在 `ui-art.js`。
