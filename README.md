# 星光圣诞树 · 3D Particle Gesture-Interactive Christmas Tree

基于 **Three.js + 自定义 GLSL Shader + MediaPipe HandLandmarker** 打造的实时 3D 粒子手势交互圣诞树。支持在圣诞树与星云两种形态间平滑变形，内置双主题配色、本地照片上传星云墙、魔法棒拖尾与引力光球等交互彩蛋，无摄像头也可通过鼠标与键盘完整体验。

> An interactive 3D particle Christmas tree built with Three.js, custom GLSL shaders, and MediaPipe hand tracking. Smoothly morphs between a tree and a nebula photo wall with dual color palettes, magic wand trails, and gravity orb physics. Works seamlessly with mouse/keyboard or webcam hand gestures.

---

## 核心特性

- **实时 3D 粒子圣诞树 & 星云形态变形**：自定义顶点/片元着色器，呈现细腻的辉光闪烁、景深与层次感，支持圣诞树 ↔ 星云自由切换。
- **MediaPipe 实时手势交互**（按需启用摄像头，本地浏览器端推理，画面不上传）：
  - 手势驱动视角与圣诞树/星云形态切换。
  - 可随时展开/收起右下角迷你摄像头骨架预览窗口。
- **双主题配色**：
  - `经典香槟金`（Classic Champagne Gold）
  - `极光冰雪蓝`（Aurora Ice Blue）
- **星云彩蛋系统**：
  - 支持四种模式循环切换：`混合` / `照片` / `文字` / `关闭`。
  - 支持上传本地照片（可多选，仅保存在当前浏览器内存中）打造专属星云照片墙。
- **趣味交互道具**：
  - **魔法棒（`magicWand.js`）**：跟随光标或手势绘出星尘粒子轨迹。
  - **引力光球（`gravityOrb.js`）**：按住 `G` 键召唤引力光球，吸引并扰动周围粒子。

---

## 快捷键与操作

| 按键 / 操作 | 功能 |
| --- | --- |
| 鼠标拖拽 / 滚轮 | 旋转视角 / 缩放距离 |
| `Space` | 切换 **圣诞树 / 星云** 形态 |
| `C` | 切换配色主题（经典香槟金 / 极光冰雪蓝） |
| `E` | 切换星云彩蛋模式（混合 / 照片 / 文字 / 关闭） |
| `H` | 展开 / 收起摄像头手势预览并启用手势 |
| 按住 `G` | 激活引力光球（Gravity Orb） |
| 左下角照片图标 | 上传本地照片到星云照片墙（支持多选） |

---

## 快速开始（本地运行）

### 环境要求

- [Node.js](https://nodejs.org/) 18+（推荐 20 LTS 或 22 LTS）
- 支持 WebGL 2 的现代浏览器（Chrome / Edge / Safari / Firefox）

> **注意**：请勿直接双击打开 `index.html`（`file://` 协议下 ES Module 与摄像头权限无法工作），必须通过本地 HTTP 服务启动。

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

## 在线部署

项目已内置完整的静态部署配置：

- **GitHub Pages**：已配置 [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)，推送至 `main` 分支后在仓库 **Settings → Pages → Source** 选择 **GitHub Actions** 即可自动构建发布。
- **Netlify**：已包含 [`netlify.toml`](netlify.toml)，直接导入仓库即可自动部署。

> 提示：浏览器摄像头手势功能需要 **HTTPS** 或 **`http://localhost`** 环境。

---

## 项目结构

```text
particle-christmas-tree/
├── .github/workflows/deploy.yml   # GitHub Pages 自动部署流水线
├── index.html                     # 页面入口与 UI 骨架
├── netlify.toml                   # Netlify 部署配置
├── package.json                   # 依赖与脚本
├── vite.config.js                 # Vite 开发/预览配置
├── public/                        # 静态资源
└── src/
    ├── main.js                    # 主渲染循环、事件绑定与模块编排
    ├── config.js                  # 粒子参数、手势平滑与双配色主题配置
    ├── shaders.js                 # 自定义 GLSL 顶点/片元着色器
    ├── treeParticles.js           # 圣诞树与星云粒子系统
    ├── cameraRig.js               # 镜头阻尼与轨道控制
    ├── handTracker.js             # MediaPipe 手势识别与平滑
    ├── easterEgg.js               # 星云照片墙与文字彩蛋
    ├── magicWand.js               # 魔法棒粒子拖尾效果
    ├── gravityOrb.js              # 引力光球交互（按住 G）
    ├── ui.js                      # 极简毛玻璃 UI 控件
    └── style.css                  # 界面样式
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
