# Voices & Subtitle Style Presets

## Recommended Edge-TTS Neural Voices (Free, No API Key)

### Mandarin Chinese (`zh-CN`)
| Voice ID | Gender | Tone / Best For | Suggested Rate |
| :--- | :---: | :--- | :---: |
| `zh-CN-XiaoxiaoNeural` | Female | Natural, warm, expressive — **best all-round default** for explainers & lifestyle | `+4%` to `+8%` |
| `zh-CN-YunxiNeural` | Male | Clear, youthful, energetic — tech reviews, stories, Shorts/Douyin | `+5%` to `+10%` |
| `zh-CN-YunjianNeural` | Male | Deeper, steady, authoritative — finance, sports, documentaries | `+0%` to `+4%` |
| `zh-CN-YunyangNeural` | Male | News-anchor clarity — business news, product launches, tutorials | `+2%` to `+6%` |
| `zh-CN-XiaoyiNeural` | Female | Lively, conversational — casual vlogs, tips, storytelling | `+5%` to `+8%` |
| `zh-CN-liaoning-XiaobeiNeural` | Female | Humorous Northeastern accent — comedic / casual commentary | `+4%` |

### Traditional Chinese & Cantonese
| Voice ID | Locale | Tone / Best For |
| :--- | :---: | :--- |
| `zh-TW-HsiaoChenNeural` | Taiwan Mandarin | Soft, friendly female narrator |
| `zh-TW-YunJheNeural` | Taiwan Mandarin | Calm male narrator |
| `zh-HK-HiuMaanNeural` | Cantonese | Natural Cantonese female narrator |

### English (`en-US` / `en-GB`)
| Voice ID | Gender | Tone / Best For |
| :--- | :---: | :--- |
| `en-US-AndrewNeural` | Male | Warm, natural YouTube/explainer narrator |
| `en-US-AvaNeural` | Female | Crisp, expressive modern narrator |
| `en-US-BrianNeural` | Male | Calm, documentary/tech narrator |
| `en-GB-SoniaNeural` | Female | Clear British narration |

> To inspect all currently available voices on your machine, run:
> `edge-tts --list-voices`

---

## ASS Subtitle Style Presets (`subtitle_style`)

All presets automatically adapt font size and safe margins for `9:16` (`1080x1920`, bottom margin `280px` above Douyin/Shorts controls) and `16:9` (`1920x1080`, bottom margin `90px`).

| Preset | Visual Look | Best For |
| :--- | :--- | :--- |
| `modern-gold` *(default)* | Bold warm-gold primary text (`#FFD84D`) with crisp thick dark outline & soft drop shadow | High-retention vertical Shorts, Douyin/Reels explainers |
| `clean-white` | Pure crisp white text (`#FFFFFF`) with balanced black outline & subtle shadow | Clean tech tutorials, minimal lifestyle & bilingual videos |
| `cinema-box` | Crisp white text inside a soft translucent dark box (`BorderStyle=3`) | Busy bright footage, documentaries, dense knowledge videos |
