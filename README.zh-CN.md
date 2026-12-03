# Auto Video · 一句话短视频工坊 (`agy-auto-video`)

[English](README.md) | **简体中文**

面向 **Google Antigravity** 的轻量、开源（MIT）一句话自动出片插件：输入一句主题或创意，由 Antigravity 自动完成编剧分镜、免费中文神经语音配音（Edge-TTS）、免费高清实拍素材检索（Pexels / Pixabay 或本地素材目录兜底）、同步 ASS 动态中文字幕与 BGM 自动人声闪避混音，并通过 FFmpeg（自动启用 NVIDIA NVENC 硬件加速）输出 1080p 成片 MP4。

---

## 核心特性

- **零外部 LLM 费用**：剧本、分镜拆解与英文素材检索词直接由 Antigravity 生成，无需再配置额外的第三方大模型 API Key。
- **免费中文配音 + 精准字幕同步**：内置微软 `edge-tts`（免 API Key，支持晓晓、云希、云健等自然中文音色），直接提取时间戳生成高颜值 ASS 动态中文字幕（自动按中文标点折行、防出界、支持 3 套视觉预设），无需重型 Whisper / PyTorch 或 ImageMagick。
- **双模式画面素材**：
  - **在线免费高清素材**：支持免费申请的 **Pexels API Key**（主通道）与 **Pixabay API Key**（备选通道），自动按横竖屏筛选 1080p 实拍片段并本地去重缓存。
  - **纯本地素材目录兜底**：支持传入任意本地视频/图片文件夹（支持图片 Ken Burns 缓动缩放），**不配任何 API Key 也能离线出片**。
- **BGM 自动人声闪避（Audio Ducking）**：将免版权 `.mp3`/`.wav` 配乐放入 `~/.agy-auto-video/bgm/`，合成时自动循环铺底并在旁白发声时压低背景音乐音量。
- **纯声明式插件 + 数据完全解耦**：
  - 仅含 `skills/` 与按需执行的 `scripts/`，无常驻 `rules/*.md`、无 `hooks.json`、无后台常驻 MCP 进程；在 **AGY Market** 预检中为 **`🟢 纯声明式技能`**，平时零 Token 常驻消耗。
  - 你的 API Key、Python 虚拟环境、BGM 曲库和素材缓存全部保存在独立的 `~/.agy-auto-video/` 目录，在 AGY Market 中随时**开关、更新或卸载重装插件都不会丢失任何配置**。

---

## 安装方式（通过 AGY Market 一键安装与开关）

### 方式 1：AGY Market 侧边栏「链接添加」（推荐）

1. 打开 Antigravity 右侧边栏的 **AGY Market** 面板。
2. 点击顶部 **「链接添加」**（`Add URL`）。
3. 粘贴本仓库主页链接：
   ```text
   https://github.com/lilifafa754-dotcom/agy-auto-video
   ```
   > 提示：如果仓库设为 **Private（私有）**，需先在 AGY Market 设置中填写你的 GitHub Personal Access Token；设为 **Public（公开）** 则无需 Token 直接拉取。
4. 确认预检结果显示 `🟢 纯声明式技能` 后点击安装。
5. 安装后即可在 AGY Market「已安装」页一键检查更新、卸载，或在 Antigravity 原生 Customizations 页面随时热开关（无需重启）。

### 方式 2：CLI 安装

```powershell
npx --yes github:azwosile/agy-market add https://github.com/lilifafa754-dotcom/agy-auto-video
```

---

## 一次性本机环境准备（Windows）

插件代码本身极轻，首次渲染视频前只需在本地准备两项免费基础工具（**不会改动你现有的系统 Python 3.8**）：

### 1. 安装完整版 FFmpeg 与 `uv`

```powershell
winget install Gyan.FFmpeg
winget install astral-sh.uv
```

安装完成后重启终端（让 `PATH` 生效）。

### 2. 运行插件内置初始化脚本

找到已安装插件目录中的 `scripts/setup.ps1` 并运行（或直接让 Antigravity 帮你执行环境初始化）：

```powershell
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\agy-auto-video\scripts\setup.ps1"
```

脚本会在独立的 `%USERPROFILE%\.agy-auto-video\` 目录下：
- 自动创建隔离的 Python 3.12 虚拟环境（`.venv`），并仅安装 `edge-tts` 与 `httpx` 两个轻量包；
- 生成默认配置文件 `%USERPROFILE%\.agy-auto-video\config.json`（已存在则不会覆盖）；
- 自动运行 `doctor.py` 输出环境自检报告（含 RTX GPU `h264_nvenc` 与中文字体检测）。

### 3. 配置素材与配乐（按需选配）

编辑 `%USERPROFILE%\.agy-auto-video\config.json`：

```json
{
  "pexels_api_key": "",
  "pixabay_api_key": "",
  "default_voice": "zh-CN-XiaoxiaoNeural",
  "default_ratio": "9:16",
  "default_subtitle_style": "modern-gold",
  "bgm_dir": "",
  "output_dir": "",
  "prefer_nvenc": true
}
```

- **免费素材 Key（推荐）**：前往 [pexels.com/api](https://www.pexels.com/api/) 免费注册获取 API Key 填入 `pexels_api_key`（也可通过环境变量 `PEXELS_API_KEY` 提供）。
- **免 Key 本地素材模式**：不填 Key 时，只需在对话中告诉 Antigravity 你的本地素材文件夹路径（对应 `--media-dir`）。
- **BGM 配乐库**：将任意免版权 `.mp3` / `.wav` 文件放入 `%USERPROFILE%\.agy-auto-video\bgm\`（建议文件名带上情绪关键词，如 `calm_piano.mp3`、`tech_upbeat.mp3`、`cinematic_warm.mp3`，渲染器会自动按情绪匹配）。

---

## 对话示例

安装并启用插件后，直接在 Antigravity 中输入：

- `帮我用 auto-video 做一个 45 秒竖屏中文科普短视频：为什么睡眠不足会影响记忆力`
- `用 D:\footage 里的素材做一条 16:9 横屏产品介绍视频，风格稳重，用男声配音`
- `先运行 agy-auto-video 的环境自检，看看 FFmpeg 和 NVENC 是否正常`

---

## 数据目录结构（与插件安装目录隔离）

```text
~/.agy-auto-video/
├── config.json         # 本地个人配置与免费 API Key（绝不进入插件目录或 Git）
├── .venv/              # 独立 Python 3.12 运行时（edge-tts + httpx）
├── bgm/                # 本地免版权 BGM 曲库
└── cache/media/        # 已下载的 Pexels/Pixabay 高清片段缓存
```

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
