# HAMMony film production

[Back to the project](../README.md) · [Watch the explainer](../dist/media/film.mp4) · [Open the homepage loop](../dist/media/product.mp4)

The website ships with both finished MP4 files and their WebP posters. You can run the app without Python or FFmpeg. Use this folder only to inspect the artwork, change the timing or render a new cut.

| Cut | Picture | Visual source | Original music |
| --- | --- | --- | --- |
| **Watch the film** | 30 s, 1920 × 1080, 24 fps | [explainer.py](explainer.py) | [explainer_score.py](explainer_score.py) |
| **Homepage loop** | 30 s, 1440 × 1260, 24 fps | [hero30.py](hero30.py) | [hero_score.py](hero_score.py) |

Both cuts use H.264 video with stereo AAC. The scores are synthesized at 48 kHz and 120 BPM. The two cuts share [phone screen artwork](screens.py) and have different camera work and arrangements. The artwork is an illustration of the customer journey. Prices and times rendered into a video cannot reflect current rates.

## Find a change

- **Story and type.** The chapter sequence and full-screen captions live in `explainer.py`. The two-bar rhythm covers measuring, rates, the recipient, postage, sorting, the route and handoff, followed by the wordmark.
- **Phone.** `screens.py` draws the individual states. `hero30.py` sets the camera path, reflections and loop timing. [product.py](product.py) supplies geometry, projection and studio lighting.
- **Parcel and score.** [film.py](film.py) supplies the parcel drawing. [score.py](score.py) is the original score helper. Use the two cut-specific score scripts above to recreate the current audio tracks.
- **Playback.** [index.html](../dist/index.html) selects the posters and MP4s. [site.js](../dist/site.js) coordinates sound, playback, visibility and reduced motion.

## Render on Windows

Run these commands from the **repository root**. The production scripts use Arial Regular and Bold at the Windows system font paths and the [bundled Manrope font](../dist/media/manrope.ttf). The Windows fonts are not redistributed. For another platform point the Arial lookups in the Python sources to equivalent fonts you have the right to use. Check text widths if substituting fonts.

The recorded toolchain used Python 3.13, the [pinned packages](requirements.txt) and FFmpeg with the `libx264` and AAC encoders. Make sure `ffmpeg` is available on PATH or pass the absolute executable path as the final argument.

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r film-source/requirements.txt
.\.venv\Scripts\python.exe film-source/explainer_score.py
.\.venv\Scripts\python.exe film-source/hero_score.py
.\.venv\Scripts\python.exe film-source/explainer.py ffmpeg
.\.venv\Scripts\python.exe film-source/hero30.py ffmpeg
```

Omit the final `ffmpeg` argument from each visual script for a quick poster check. The explainer also writes a storyboard. The renders and generated audio are ignored by Git.

| Staged render | Published asset |
| --- | --- |
| `.review/film30.mp4` | `dist/media/film.mp4` |
| `.review/story30.webp` | `dist/media/film.webp` |
| `.review/product30.mp4` | `dist/media/product.mp4` |
| `.review/product30.webp` | `dist/media/product.webp` |

Compare the render to the published cuts before replacing any assets. Check the seam, phone crop, caption contrast, audio and reduced-motion posters. Encoder builds and fonts can change the bytes. [The build checks](../checks/verify.mjs) pin the approved MP4 hashes. Update those digests only when intentionally replacing a master. Keep the poster and matching video together and adjust cache keys in `index.html` when needed.
