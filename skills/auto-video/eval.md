# Auto Video Quality Checks

Answer each check yes or no before delivering the final video. Fix any no first.

## Script and Clean Canvas

1. Does the opening 3 seconds pose a concrete visual hook, question, or tension that reads clearly with sound off?
2. Does the final scene directly resolve the opening hook?
3. Are facts, numbers, and claims verified against primary sources or user files?
4. Is the video at or under `Max duration` (`120s` default, aiming for `45 to 75s`)?
5. Is the canvas **completely free of presenter/host avatars** and **free of any `Explainer`, `Motion`, `3D`, `Illustrated`, or `SCENE` corner tags/watermarks**?

## Visual Craft and Audio

6. Does the render match the chosen `Mode` (`motion`, `illustrated`, `3d`, or `hybrid`) with full-frame visuals (60–85% of viewport) that visibly transform every 2–3 seconds (and deliberate Light ↔ Dark polarity breathing in `hybrid` MVs)?
7. Did a full-1080p inspection of `work/qa/heroes/*.jpg` (plus `contact.jpg` and `opening.jpg`) confirm 5-layer cinema depth (atmosphere, mirror/grounded floor, beveled 3D or vector-brush hero, asymmetric scale hierarchy without equal-row stickers, optical bokeh/shutter polish), zero slide-like frames, zero clip-art/1px-CAD look, and a striking first 15 seconds?
8. Are all on-screen labels concise (1–4 words), high-contrast, camera-facing in `3d`, and positioned safely above the bottom caption band (`y < 860` on `16:9`, `y < 1400` on `9:16`)?
9. Are Chinese/bilingual captions crisp, properly wrapped, free of extra spaces between CJK characters, and tightly synced to speech?

## QA and Review

10. Does `qa.py` pass all `10/10` checks (`duration_cap`, `motion_liveliness`, `-15 to -13 LUFS`, peak `<= -1.0 dBFS`, 1-frame AV sync, zero black frames, and `hyperframes check` `errors=0, warnings=0`)?
11. Were all browser review notes applied and acknowledged (`review.py --ack`) before the final render?
