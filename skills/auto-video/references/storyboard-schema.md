# Storyboard JSON Schema (`storyboard.json`)

Use this schema when authoring `storyboard.json` for `scripts/render_video.py`.

## Complete Example (45s Chinese 9:16 Explainer)

```json
{
  "title": "为什么睡眠不足会让你变笨",
  "language": "zh-CN",
  "aspect_ratio": "9:16",
  "fps": 30,
  "voice": "zh-CN-XiaoxiaoNeural",
  "rate": "+5%",
  "pitch": "+0Hz",
  "subtitle_style": "modern-gold",
  "bgm_mood": "calm",
  "bgm_volume_db": -18,
  "scene_pause_sec": 0.22,
  "scenes": [
    {
      "id": 1,
      "narration": "熬夜一晚之后，为什么连最简单的词都会突然想不起来？",
      "visual_queries": [
        "tired person working laptop late night dark room",
        "exhausted office worker rubbing eyes night"
      ]
    },
    {
      "id": 2,
      "narration": "其实不是你记性差，而是大脑里的垃圾清理车昨晚罢工了。",
      "visual_queries": [
        "glowing digital brain neural network abstract",
        "city night lights timelapse neon"
      ]
    },
    {
      "id": 3,
      "narration": "深度睡眠时，脑脊液会冲刷白天积累的代谢废物，帮神经元腾出空间。",
      "visual_queries": [
        "calm ocean waves flowing blue light",
        "microscopic water droplets abstract slow motion"
      ]
    },
    {
      "id": 4,
      "narration": "一旦长期睡不够七小时，负责短期记忆的海马体效率就会断崖式下降。",
      "visual_queries": [
        "clock ticking midnight closeup dark",
        "stressed student desk books night"
      ]
    },
    {
      "id": 5,
      "narration": "今晚试着提前半小时放下手机，把最好的算力还给明天的大脑。",
      "visual_queries": [
        "person putting smartphone away bedroom warm light",
        "peaceful morning sunrise window bedroom"
      ]
    }
  ]
}
```

## Field Reference

| Field | Type | Required | Default | Notes |
| :--- | :--- | :---: | :--- | :--- |
| `title` | string | Yes | — | Short human-readable title used for metadata and logs. |
| `language` | string | No | `"zh-CN"` | Primary language tag (`zh-CN`, `en-US`, etc.). |
| `aspect_ratio` | `"9:16"` \| `"16:9"` | No | `"9:16"` | `"9:16"` → `1080x1920`; `"16:9"` → `1920x1080`. |
| `fps` | integer | No | `30` | Output frame rate (`24`, `30`, or `60`). |
| `voice` | string | No | config / `"zh-CN-XiaoxiaoNeural"` | Any valid `edge-tts` voice short name. |
| `rate` | string | No | `"+4%"` | Edge-TTS speed adjustment, e.g. `"-5%"`, `"+0%"`, `"+10%"`. |
| `pitch` | string | No | `"+0Hz"` | Edge-TTS pitch adjustment, e.g. `"-2Hz"`, `"+2Hz"`. |
| `subtitle_style` | string | No | `"modern-gold"` | One of `modern-gold`, `clean-white`, `cinema-box`. |
| `subtitle_font` | string | No | auto-detect | Explicit system font family name (e.g. `"Microsoft YaHei"`). |
| `bgm_mood` | string | No | `"calm"` | Keyword matched against filenames in `~/.agy-auto-video/bgm/`, or `"none"`. |
| `bgm_volume_db` | number | No | `-18` | Base BGM gain in dB before sidechain ducking (typically `-22` to `-14`). |
| `scene_pause_sec` | number | No | `0.22` | Natural breathing pause inserted between scenes (`0.0`–`1.0`). |
| `scenes` | array | Yes | — | Non-empty ordered list of scene objects. |

### Scene Object Fields

| Field | Type | Required | Notes |
| :--- | :--- | :---: | :--- |
| `id` | integer | No | 1-based sequence number. |
| `narration` | string | Yes | Spoken line for this scene. Keep between 10 and 45 Chinese chars (or 8–30 English words) for clean visual rhythm. |
| `visual_queries` | string[] | Recommended | 2–4 concrete **English** visual queries for Pexels/Pixabay search. |
| `local_media` | string | Optional | Explicit path to a specific local `.mp4`/`.mov`/`.jpg`/`.png` file to pin for this scene. |
| `subtitle_text` | string | Optional | Override on-screen caption text if different from spoken `narration`. |

## Tips for Better Stock Footage Matching

1. Always write `visual_queries` in **English**, 3–6 words each, focusing on concrete camera subjects + lighting + setting (e.g. `"barista pouring latte art cafe"`, not `"coffee culture"`).
2. Provide at least **2 fallback queries** per scene: the first specific, the second broader so search never comes up empty.
3. For 9:16 vertical shorts, avoid overly wide panoramic landscape subjects if closer medium/vertical shots fit the narration better.
