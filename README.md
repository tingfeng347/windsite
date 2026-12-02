# 3D 在线展览

一个可部署到静态服务器的双主题展览网站，使用 Three.js 和 WebGL 展示机器人结构与风景画卷。主页分别进入两个独立展厅，各展厅通过「返回主页」回到入口。

## 展厅

- **具身智能**（`embodied.html`）展示 Unitree G1 起身与全身序贯拆解、Dex3-1 灵巧手，以及 Go2、B2 四足机器人。支持滚动拆解与装配、手动拆解滑块、模型环视和机型参数表。
- **山河万象**（`panorama.html`）展示 17 幅风景画卷的立体视差效果，包含蒙太奇、水墨晕染、滑动变焦、穿景和子弹时间等转场。
- **主页**（`index.html`）作为两个展厅的独立入口。

## 本地运行

需要 Node.js 20.19+ 或 22.12+。

```bash
npm ci
npm run dev
```

Vite 会在 `http://localhost:5173` 启动开发服务器。生产构建与测试命令如下：

```bash
npm run build
npm test
npm run preview
```

构建产物输出到 `dist/`，可通过 Vite preview 在本地查看。

## 部署

这是纯静态网站，无需后端服务。将 `npm run build` 生成的整个 `dist/` 目录上传到服务器静态站点根目录即可。项目使用相对资源路径，可部署在域名根目录或子目录下。

仓库已配置 GitHub Pages 工作流。将仓库推送至 `main` 后，工作流会构建并发布 `dist/`。首次使用时，在 GitHub 仓库的 **Settings → Pages** 中将构建来源设置为 **GitHub Actions**。

## 目录说明

- `src/`：主页、风景展厅、具身智能展厅的页面逻辑与样式。
- `images/`：风景图原始图片，用于需要时重新生成网页资源。
- `public/scenes/`：网站使用的风景图、缩略图和深度图。
- `public/embodied/models/`：网页加载的机器人 GLB 网格。
- `src/embodied/models/kinematics/`：对应机器人关节与运动学数据。
- `tests/`：全身拆解次序、左右对称与膝关节拆装测试。
- `.agents/skills/`：项目使用的动效与视觉制作技能。

## 重新生成资源

`tools/make_depth.py` 从 `images/` 读取风景原图，使用 Depth Anything V2 生成 `public/scenes/` 下的 WebP、缩略图和深度图。该脚本需要安装 PyTorch、NumPy、Pillow、SciPy、Transformers，并会从 Hugging Face 获取模型权重。

`tools/convert_unitree.py` 可从 Unitree 官方 `unitree_ros` 仓库的机器人 URDF 与网格重新生成 GLB 和运动学 JSON。网页内使用的 Unitree 模型源自该仓库，相关许可与版权信息见参数表说明及转换脚本。
