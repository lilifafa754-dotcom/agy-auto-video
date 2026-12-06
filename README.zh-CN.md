# Auto Video · 代码动效、3D 大片与多美学 MV 工坊 (`agy-auto-video v2.3`)

[English](README.md) | **简体中文**

面向 **Google Antigravity** 的开源（MIT）电影级代码驱动视频与 MV 创作插件，深度融合 **HyperFrames + HTML/SVG/GSAP + 东方宣纸水墨与瑞士排版网格 + Three.js GLSL 光线步进与 3D 物理排版 + LRC/SRT 歌词节拍驱动 + 无框电影字幕 + 免费中文 Edge-TTS + 10 项视觉 QA + 浏览器逐帧审片 + 原生 `/swarm` 多章节协作**，全面适配 **Windows + 中文环境 + AGY Market**。

---

## 核心特性（v2.3 Cinema-4D 电影质感与反初学者导演流升级）

1. **四大电影级视觉引擎（支持单引擎大片 & 多美学融合 MV）**：
   - **`motion`（2D 动效与瑞士平面排版）**：全画幅动态矢量、1px 瑞士建筑网格、竖排汉字、拼音注音与博物馆边注（`stage.js` + `stage.css`）。
   - **`illustrated`（绘本水粉 & 东方宣纸水墨）**：欧美水粉/粉彩与 10fps 线稿抖动，外加暖调纤维宣纸（`xuanPaper`）、飞白枯笔墨迹（`inkStroke`）与做旧朱砂印章（`drawSeal`）。
   - **`3d`（Three.js + GLSL + `studio3d_kit.js` 13 套电影级 3D 构造器）**：自动适配暖金/冷蓝博物馆 PMREM 环境光，内置 **真倒角 3D 立体汉字挤出（`makeExtrudedGlyph`，含帝国鎏金 / 黑曜玉 / 3D FBM 熔岩火焰着色器）**、**实时镜面反光水波地板（`makeReflectorFloor`）**、**体积大气微光穹顶（`makeAtmosphere`）**、**3D 景深光学散景粒子/上升火星（`makeBokehParticles`）**、**体积发光管线（`makeGlowTube`）**、立体发光古筝弦、Catmull-Rom / `whip` / `overshoot` 一镜到底空间站（`createStationRig`）、光笔十字星芒与 **无状态快门动态模糊（`shutter`）**。
   - **`hybrid`（多美学混合与逐幕多档转场）**：单部影片内自由混搭宣纸亮场反色、部首分色矢量汉字、瑞士网格与连续 3D 空间站章节，支持逐幕指定 `[cut]` / `[flash]` / `[whip]` / `[light]` 极性翻转与电影叠化。
2. **洁净画布 · Ruby 顶部注音卡拉 OK 字幕 · 叙事里程表 HUD**：
   - 零虚拟主播形象，零 `Explainer` / `Motion` / `3D` / `SCENE` 角标水印。
   - 新增 **`obsidian-gold`** 预设（漆黑 `#040406` + 象牙白 + 帝国金 + 朱砂红），纯 CSS Flex `{字|zì}` 顶部注音卡拉 OK 字幕（`hyperframes check` 零警告）、切亮场自动反色为墨黑，以及 **`Odometer:` 叙事里程表 HUD** 无缝刻入终幕 3D 纪念碑基座。
   - 支持 `-WithCjkFonts -WithHanziData` 离线缓存 SIL OFL **思源宋体 / 霞鹜文楷** 与 **Make Me a Hanzi** 汉字笔画/部首/拼音库，并内置 **生僻字 IDS 矢量复体合成**（自动合成 `燚`/`龘`/`骉`/`犇` 等稀有复体汉字的真笔画轮廓），搭配 `qa.py` 全分辨率 **1080p 每幕英雄静帧（`work/qa/heroes/*.jpg`）** 海报级质检。
3. **配音驱动 & 多轨鼓点/切点节拍引擎**：
   - 既支持免费中文 `edge-tts`、本地 `kokoro`、`gemini` TTS，也支持 **`Voice: none` + `Music:` + `Lyrics: .lrc/.srt`**（TTS 自动剥离注音符号，输出保留拼音与单字时间戳）。
   - `audio_analyze.py` 新增低频重击 `kicks`、高频切点 `transients` 与宏观段落能量 `sectionEnergy`；`sfx.py` 新增 `synth:guofeng` 五声和弦与 `pluck` / `stamp` / `crack` / `flash` 物理音效；`render.py` 新增 `--preview --smart` 与 `--scene`/`--range` 单章快渲。
4. **`--preview` 快检 → 10 项 `qa.py` → 浏览器逐帧迭代（`v1 → v2 → v3`）**：
   - 10 项自动化质检适配纯黑明暗艺术镜头（`cinema-film` / `Allow dark frames: on`），搭配浏览器分镜时间线打点批注热刷新。
5. **原生 `/swarm` 1 导演 + 多制作人协作**：
   - 既支持单文件三幕模块化（`graphics/acts/act1.js`..`act3.js`），也支持 3–4 分钟大型多美学 MV **多章节独立 HTML 并发制片（`graphics/ch01.html`..`chNN.html`）**。
6. **100% 适配 AGY Market**：
   - 纯声明式技能（`🟢 declarative-only`），运行环境、浏览器与可选字体全部隔离在 `~/.agy-auto-video/`。

---

## 安装方式（通过 AGY Market 一键安装与开关）

1. 打开 Antigravity 右侧边栏 **AGY Market** 面板，点击顶部 **「链接添加」**。
2. 粘贴仓库地址：
   ```text
   https://github.com/lilifafa754-dotcom/agy-auto-video
   ```
3. 确认预检显示 **`🟢 纯声明式技能`** 后安装；此后可在 AGY Market「已安装」页一键检查更新、卸载或随时切换开关。

---

## 一次性本机环境准备（Windows）

需要本机有 **Node.js 22+**、**FFmpeg** 和 **`uv`**（不修改系统旧 Python）：

```powershell
winget install Gyan.FFmpeg
winget install astral-sh.uv
# 重启终端后执行插件内置初始化脚本（可选缓存思源宋体/霞鹜文楷与 Make Me a Hanzi 汉字笔画/部首库）：
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\lilifafa754-dotcom--agy-auto-video\scripts\setup.ps1" -WithCjkFonts -WithHanziData
```

初始化脚本会自动在 `~/.agy-auto-video/.venv` 安装 `numpy`、`edge-tts`、`httpx`，通过 `npx.cmd` 拉取 HyperFrames 无头 Chrome（约 390 MB），并离线缓存 `three.min.js`。

---

## 对话示例

- **普通出片**（默认 16:9，开拍前询问选择 Motion / Illustrated / 3D）：
  `用 auto-video 做一个 45 秒的黑洞形成过程视频`
- **直接指定 3D 大片**：
  `用 auto-video 做一个 45 秒 16:9 的 3D 黑洞形成视频，中文配音+中文字幕+宇宙配乐`
- **开启 `/swarm` 迷你皮克斯工作室**：
  `/swarm 用 auto-video 组织 @director 和 @act1、@act2、@act3 并行制作一条 60 秒 3D 宇宙演化短片，由导演打磨每一幕直到成片`

---

## 开源协议与致谢

本项目基于 [MIT License](LICENSE) 开源；前端动效/3D 引擎核心架构源自 MIT 开源项目 [petergyang/video-explainer](https://github.com/petergyang/video-explainer)，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
