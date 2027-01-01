# 涉水录音素材（CC0）与加工记录

这些是实时行走页 `/walk/` 的 wade 脚步与入水 splash 使用的**真实录音**。其余干地脚步、环境底床、回声等仍由 `audio.js` 程序化合成。没有背景音乐，没有 `<audio>` 元素。

## 来源与许可

- 标题：**Wading in Shallow Water.wav**
- 作者：**ryansitz**（Freesound）
- 原页面：https://freesound.org/people/ryansitz/sounds/342932/
- 许可：**Creative Commons 0 (CC0 1.0 Universal)**。页面原文允许 copy、modify、distribute、perform，包含商用，无需另行请求许可。
- 原文件：WAV，26.401 s，48 kHz，32-bit stereo，9.7 MB；原 WAV 下载需 Freesound 登录。
- 本目录实际使用：页面公开提供的 HQ MP3 预览（`wade_ryansitz_342932_hq.mp3`，500,400 bytes）解码出的 PCM；它不是原 WAV。原始预览文件保留作来源追溯，运行时不 fetch 这个 MP3。
- 页面描述（原文摘要）：wading through shallow water, picking your feet out and putting them back in；用 Zoom H4N 与指向麦录制。页面许可标注 CC0。

## 本目录文件

| 文件 | 时长 | 源时间段 | 用途 |
|---|---:|---:|---|
| `wade_01.wav` | 0.43 s | 0.57–1.00 s | 涉水单步变体 1 |
| `wade_02.wav` | 0.52 s | 1.60–2.12 s | 变体 2 |
| `wade_03.wav` | 0.52 s | 3.78–4.30 s | 变体 3 |
| `wade_04.wav` | 0.67 s | 4.78–5.45 s | 变体 4 |
| `wade_05.wav` | 0.52 s | 5.80–6.32 s | 变体 5 |
| `wade_06.wav` | 0.51 s | 6.34–6.85 s | 变体 6 |
| `wade_07.wav` | 0.61 s | 7.59–8.20 s | 变体 7 |
| `wade_08.wav` | 0.51 s | 9.09–9.60 s | 变体 8 |
| `wade_09.wav` | 0.64 s | 12.36–13.00 s | 变体 9 |
| `wade_10.wav` | 0.60 s | 14.42–15.02 s | 变体 10 |
| `wade_11.wav` | 0.66 s | 15.44–16.10 s | 变体 11 |
| `wade_12.wav` | 0.60 s | 18.78–19.38 s | 变体 12 |
| `splash_entry.wav` | 1.12 s | 12.28–13.40 s | 首次从干地进入水域时的入水 splash |
| `wade_ryansitz_342932_hq.mp3` | 26.40 s | 全段 | 仅来源 / 可复现切片；运行时**不加载** |

所有 WAV 均为 **48 kHz 单声道 PCM16**（由 Edge `OfflineAudioContext` 解码 48 kHz 立体声后 L/R 平均），逐段去直流、**6 ms 淡入、85 ms 淡出**，按 RMS 归一化（wade 目标 0.075、splash 目标 0.085），峰值上限 0.92。详细数值（源 RMS/peak、增益、最终 peak、帧数）见 [`../../qa/wade_samples.json`](../../qa/wade_samples.json)。

生成脚本：[`../../../../scripts/walk_audio_slice.mjs`](../../../../scripts/walk_audio_slice.mjs)。切片在 Edge 中直接解码所选 MP3 并导出，不依赖 ffmpeg / 第三方库。

## 运行时接入

- `audio.js` 的 `preloadWade()` 仅由 `/walk/` 的 `enterWalk()` 调用；抓取本目录的 12 个 `wade_*.wav` + `splash_entry.wav`（共 13 个短 WAV），不抓取原 MP3。360° 照片查看器不会调用它，因此不下载这些文件。
- wade 单步：随机、不连续重复地选 1 个 buffer；`playbackRate` 随机 0.94–1.06，gain 0.60+0.14×intensity 再乘 0.88–1.08 随机；声像 / 回声 / 卷积混响仍走原有节点。若尚未加载完成，才短暂回退到旧的水声合成 fallback。
- 入水：`audio.splash(strength, pan)` 用 `splash_entry.wav`（rate 0.97–1.03，gain 随入水深度 0.55–1.0），仅从干地首次进入水域时触发一次；不再使用合成 splash。
- 不更改干地石砖 / 马赛克 / 甬道脚步、碰撞 bump、UI tick、底床、滴水 / 管敲、回声参数的合成实现。

## 说明

- CC0 不要求署名；本文件保留来源、作者与许可是为了可追溯与方便再分发。
- 切片自动按 RMS 包络和听感候选窗口选取，**未由真人试听全部 12 个切片**；如某个变体听起来不合适，可在 `walk_audio_slice.mjs` 调整窗口重新生成。
- 该录音是户外浅水，不是陶瓷泳池；只保留它的水声瞬态 / 泡沫质感，空间感由现有池厅回声与卷积混响补充。没有做频谱匹配或降噪，以免破坏自然质感。
