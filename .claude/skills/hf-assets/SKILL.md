---
name: hf-assets
description: Make or improve game assets (textures, item icons, skies, concept art, sound effects, 3D models) with free Hugging Face Spaces. Use whenever a task needs a new or better asset for this game. Free version only.
---

# Free Hugging Face assets

Use `tools/hf_assets.py` to make assets with free Hugging Face Spaces. Free version only: never pick a paid Inference Endpoint, a PRO-only Space, or anything that needs a credit card.

## Setup

- `pip install gradio_client`
- Free token: read `HF_TOKEN` from the environment (a free "Read" token from https://huggingface.co/settings/tokens). Never write the token into a file in this repo, a commit, or the dev log. If it is missing, try without it, and if the free quota error appears, ask Melo to set it.

## Commands

| Need | Command | Space (license) |
|---|---|---|
| Texture, icon, sky, art | `python3 tools/hf_assets.py image "<subject>" --out <path> --style texture\|icon\|sky\|art --size 512` | FLUX.1-schnell (Apache-2.0) |
| Sound effect (up to ~10 s) | `python3 tools/hf_assets.py sfx "<sound>" --out <path>.wav --seconds 3` | Stable Audio Open (free under $1M/yr revenue) |
| 3D model from an image | `python3 tools/hf_assets.py model <image> --out <path>.glb` | TRELLIS (MIT) |

Make an `icon` image first, then turn it into a 3D model with `model`.

## Rules

1. **Keep the game's look.** The styles in the script add "anime cel-shaded, flat colors". Don't remove them.
2. **Keep files small for phones.** Textures 512 px (1024 px only when asked), WebP. Sounds: convert WAV to OGG/MP3 with ffmpeg before adding them. Models: keep under about 2 MB.
3. **Put files in `assets/`** (`assets/tex`, `assets/icons`, `assets/sfx`, `assets/models`), add them to the service worker cache list if the game caches files offline, and look at every image (or listen to every sound) before using it.
4. **Avoid licenses that block a game.** Don't use MusicGen (non-commercial) or Hunyuan3D-2 (restricted regions) for shipped assets.
5. **Free Spaces can be busy or out of quota.** Retry once later. If it still fails, tell Melo instead of switching to a paid service.
6. **Ask before replacing** an existing look in the game. Record new assets in DEVLOG.md.
