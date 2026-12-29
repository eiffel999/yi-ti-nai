# 造型接口（给下一个建模的人）

动作系统 `../character.js` 只认下面这个接口，不关心角色长什么样。加角色：在 `client/skins/<名>/` 下写好模型，再到 `client/skins/list.js` 加一行。原版奶盒在 `carton.js`，可以照着看。造型必须是原创的，不照搬现成角色或品牌。

```js
export function build({ slot, flavor }) → {
  root,            // Object3D。原点 = 脚底中心，y 向上，脸朝 +Z，单位米。高约 1.5、宽约 0.9
  parts: { body, armL, armR, legL, legR, eyes, mouth, … },  // 四肢缺哪个就跳过哪个；L = 角色自己的左手 = +X
  chainAnchorY,    // 铁链拴点高度
  dims,            // 见下，都可省
  setFace(name),   // 换表情；不认识的名字请退回 calm
  dispose(),
  // ↓ 全部可选，没有就跳过
  setGaze(x, y),               // 视线 -1..1，x 正 = 角色左边，y 正 = 上
  setLimb(name, elbow, point), // 'armL'/'armR'；elbow 0..1 肘弯，point 0..1 伸食指
  setTop(k),                   // 盒顶（头盖）掀开 0..1，会冲过头到 1.15
  deform({bendX, bendZ, bulge, twist, sloshX, sloshZ}), // 软身体，每帧摆好四肢后调用
  update(dt),                  // 每帧最后调用：眨眼、表情过渡
}
```

## 四肢怎么摆
- `armL/armR/legL/legR` 是 Object3D，**原点放在关节上**（肩、胯），**自然状态朝 -Y 伸**，旋转为 0，直接挂在 `root` 下。
- 动作系统每帧改写它们的 position / rotation（顺序 XZY）/ scale.y，以 build 返回时的位置和缩放为静止值。自己不要再动；肩膀要跟着身体变形，就在 `deform` 里加偏移。
- 手臂掌心朝 +Z，肘往 +Z 弯。腿长约 0.27，鞋底正好在 y=0。
- 整体挤压拉伸由动作系统缩放 `root` 完成。

## dims（默认值）
`height 1.5` `width 0.8` `depth 0.64` 身体尺寸；`hipY 0.25` 身体底面高度（坐下时下沉这么多）；`headY 1` 冒汗高度；`topY 1.6` 头顶（名字牌、星星）；`faceY 0.85 faceZ 0.4 eyeX 0.14` 眼泪位置；`openY` 掀盖喷奶的高度。

## 表情名
calm 放空 / strain 憋劲 / panic 惊恐 / dead 死鱼眼 / smug 得意 / cry 哭 / dizzy 晕 / laugh 大笑 / howl 笑疯（配合 setTop，嘴可以不画）/ ko 装死 / oh 哦

## deform 的量级
bendX/bendZ：位移 = 值 × (离盒底高度)²，常见 ±0.3；bulge：-0.05 瘪 … 0.17 胀成球；twist：弧度，±0.4；slosh：±0.14。

## 性能
同口味的几何和贴图要在模块里缓存共享，`dispose()` 只清自己新建的材质和实例。单角色 draw call ≤ 12（不含阴影），会投影的 Mesh 越少越好。

## 看效果
`/dev/character.html`：按钮切状态、表情、镜头。`?sheet=1`、`2`、`emote`、`face` 是总表；`?state=sit&flavor=2&cam=q&t=2` 定格某一帧。
