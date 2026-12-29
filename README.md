# 星光圣诞树 · 3D Particle Gesture-Interactive Christmas Tree

基于 **Three.js + 自定义 GLSL Shader + MediaPipe HandLandmarker + Web Audio API** 打造的电影级 3D 粒子手势交互圣诞树。支持圣诞树与星云丝滑变形、流动极光天幕、三股流光丝带、八芒星芒、上升萤火与流星雨、星愿天灯烟花、水晶八音盒律动、双手引力奇点球，以及可生成专属分享链接的 **星光 DIY 定制工坊**。

> A cinema-grade interactive 3D particle Christmas tree built with Three.js, custom GLSL shaders, MediaPipe two-hand tracking, and procedural Web Audio. Includes aurora sky curtains, 3-strand ribbons, 8-point diamond glints, wish lanterns & willow fireworks, a procedural celesta music box, a live DIY Studio with shareable URLs, Cinema Auto-Tour, and HD postcard export.

---

## 核心特性

- **电影级多层粒子架构（35,000+ GPU 粒子）**：
  - 24,000 粒子斐波那契螺旋树冠、3 股交织流光丝带、380 颗八芒钻石星芒宝石、1,350 粒子立体树顶星与轴向光束、3,200 粒子同心涟漪倒影底座、1,600 景深飘雪、650 上升螺旋萤火与 6 组深空流星雨。
  - 实时流动的极光天幕（`BACKGROUND_FRAG`）与 `UnrealBloomPass` 电影级辉光，配合自适应 DPR 帧率保护。
- **双手 MediaPipe 手势交互**（浏览器本地推理，画面不上传）：
  - **握拳 / 张开手掌**：圣诞树 ↔ 璀璨三旋臂星云丝滑变形。
  - **掌心移动 / 双指捏合**：惯性环绕视角 / 平滑缩放景深。
  - **单指指向（指尖魔杖）**：GPU 排斥与旋涡微扰拨动星尘 + 流光拖尾。
  - **双手汇聚（引力奇点球）**：双手间形成高速旋转的微型星系球体，张开即触发烟花冲击波。
  - **✌️ 剪刀手许愿**：即时放飞 3D 粒子星愿天灯与双层柳叶星尘烟花。
- **星光 DIY 定制工坊 & 专属链接分享**：
  - 4 套大师配色（香槟金 / 极光蓝 / 绯樱粉 / 星辰紫）+ 自由主色染韵。
  - 实时自定义中/英文 3D 粒子祝福语、梦幻辉光、星树自转、星芒大小、螺旋韵律与飘雪开关（自动本地记忆）。
  - 一键生成 **专属 DIY 分享链接**（URL 参数还原），以及一键导出 **高清电影级签名贺卡 PNG**。
- **沉浸式氛围体验**：
  - 零外部音频依赖的 **水晶八音盒（Celesta）**，实时驱动整棵树随旋律脉动。
  - **星云照片墙**支持多选上传本地照片、防 Bloom 过曝保护与点击任意卡片居中聚焦。
  - **电影运镜巡游模式（Cinema Tour）** 与 **纯净影院模式（Zen Mode）**，适合大屏展示与录屏。

---

## 快捷键与操作

| 按键 / 操作 | 功能 |
| --- | --- |
| 鼠标拖拽 / 滚轮 | 旋转视角 / 缩放距离 |
| 双击画布 / `W` | 放飞 **3D 星愿天灯 + 柳叶星尘烟花** |
| `Space` | 切换 **圣诞树 / 星云** 形态 |
| `D` | 打开 / 收起 **星光 DIY 定制工坊** |
| `C` | 切换基础配色主题（香槟金 / 极光蓝） |
| `E` | 切换星云彩蛋模式（混合 / 照片 / 文字 / 关闭） |
| `M` | 开启 / 静音 **水晶八音盒与星光律动** |
| `S` | 一键保存 **高清电影级签名贺卡 PNG** |
| `T` | 开启 / 关闭 **电影运镜巡游模式** |
| `Z` / `Esc` | 开启 / 退出 **纯净影院模式**（隐藏全部 UI） |
| `H` | 展开 / 收起摄像头手势预览并启用手势 |
| 按住 `G` | 激活 **引力奇点球**（松开绽放复原） |
| 星云态单击照片 | 平滑旋转并居中聚焦该照片卡片 |

---

## 快速开始（本地运行）

### 环境要求

- [Node.js](https://nodejs.org/) 18+（推荐 20 LTS 或 22 LTS）
- 支持 WebGL 2 的现代浏览器（Chrome / Edge / Safari / Firefox）

> **注意**：请勿直接双击打开 `index.html`（`file://` 协议下 ES Module 与摄像头权限无法工作），必须通过本地 HTTP 服务启动（Windows 用户可直接双击 `启动星光圣诞树.bat`）。

### 安装与运行

```bash
git clone https://github.com/WZX73938-maker/particle-christmas-tree.git
cd particle-christmas-tree
npm install
npm run dev
```

浏览器打开终端输出的地址（默认 `http://localhost:5173/`）即可体验。

### 构建生产版本

```bash
npm run build
npm run preview
```

---

## 项目结构

```text
particle-christmas-tree/
├── .github/workflows/deploy.yml   # GitHub Pages 自动部署流水线
├── index.html                     # 页面入口、毛玻璃 HUD 与 DIY 定制工坊
├── netlify.toml                   # Netlify 部署配置
├── package.json                   # 依赖与脚本
├── vite.config.js                 # Vite 拆包构建与开发/预览配置
└── src/
    ├── main.js                    # 主渲染循环、自适应帧率、贺卡导出与模块编排
    ├── config.js                  # 粒子密度、辉光、DIY 预设与音频/许愿参数配置
    ├── shaders.js                 # 自定义 GLSL 着色器（极光天幕、八芒星芒、萤火、流星等）
    ├── treeParticles.js           # 多层圣诞树与星云粒子系统
    ├── diyStudio.js               # DIY 定制工坊、本地记忆与 URL 专属链接编解码
    ├── wishSystem.js              # 3D 粒子星愿天灯、柳叶烟花与星辉扫描光波
    ├── soundscape.js              # 纯 Web Audio 水晶八音盒与声波脉冲引擎
    ├── easterEgg.js               # 星云 3D 粒子祝福文字与悬浮照片墙
    ├── magicWand.js               # 指尖魔杖粒子微扰与流光拖尾
    ├── gravityOrb.js              # 双手 / KeyG 引力奇点球与冲击波
    ├── cameraRig.js               # 轨道惯性、竖屏自适应构图与电影巡游运镜
    ├── handTracker.js             # MediaPipe 双手手势追踪与防抖滤波
    ├── ui.js                      # 极简毛玻璃状态栏控制器
    └── style.css                  # 桌面与移动端响应式毛玻璃样式
```

---

## 技术栈

- **Three.js** `^0.187.0`
- **@mediapipe/tasks-vision** `^1.3.0`
- **Vite** `^8.4.1`

---

## 作者与许可

- 作者：**WZX73938-maker**（<wzx73938@gmail.com>）
- 许可证：[MIT License](LICENSE)
