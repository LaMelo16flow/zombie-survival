#!/usr/bin/env python3
"""Make game assets with free Hugging Face Spaces (free account, no paid plan).

Usage:
  python3 tools/hf_assets.py image "cracked asphalt road" --out assets/tex/asphalt.webp --size 512 --style texture
  python3 tools/hf_assets.py sfx   "zombie groan, close, wet" --out assets/sfx/groan.wav --seconds 3
  python3 tools/hf_assets.py model "assets/ref/bat.webp" --out assets/models/bat.glb

Needs: pip install gradio_client
Free token (recommended): set HF_TOKEN to a free "Read" token from
https://huggingface.co/settings/tokens. Without it, the anonymous free quota
runs out fast. Never commit the token.
"""
import argparse
import os
import shutil
import sys

# Free Spaces, chosen because their licenses allow use in a game.
SPACES = {
    "image": "black-forest-labs/FLUX.1-schnell",        # Apache-2.0
    "sfx": "artificialguybr/Stable-Audio-Open-Zero",    # Stability Community License (free under $1M/yr revenue)
    "model": "trellis-community/TRELLIS",               # MIT
}

# Keeps every image in the game's anime cel-shaded look.
STYLES = {
    "real": "seamless tileable photographic texture, top-down, realistic, high detail, no text, of: ",   # realistic cast (v0.51+)
    "texture": "seamless tileable texture, top-down, anime cel-shaded style, flat colors, clean shapes, no text, of: ",
    "icon": "game item icon, centered, plain white background, anime cel-shaded style, bold outline, flat colors, no text, of: ",
    "sky": "wide panoramic sky background, anime cel-shaded style, painted clouds, no text, of: ",
    "art": "anime cel-shaded style illustration, post-apocalyptic zombie survival game, of: ",
    "none": "",
}


def client(name):
    try:
        from gradio_client import Client
    except ImportError:
        sys.exit("Missing gradio_client. Run: pip install gradio_client")
    token = os.environ.get("HF_TOKEN") or None
    return Client(SPACES[name], token=token, verbose=False)


def save(result_path, out):
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    shutil.copy(result_path, out)
    print(f"saved {out} ({os.path.getsize(out) // 1024} KB)")


def image(a):
    prompt = STYLES[a.style] + a.prompt
    r = client("image").predict(prompt=prompt, seed=a.seed, randomize_seed=a.seed == 0,
                                width=a.size, height=a.size, num_inference_steps=4, api_name="/infer")
    save(r[0], a.out)


def sfx(a):
    r = client("sfx").predict(prompt=a.prompt, seconds_total=a.seconds, steps=100,
                              cfg_scale=7, api_name="/predict")
    save(r, a.out)


def model(a):
    from gradio_client import handle_file
    c = client("model")
    c.predict(api_name="/start_session")
    r = c.predict(image=handle_file(a.prompt), multiimages=[], seed=a.seed,
                  ss_guidance_strength=7.5, ss_sampling_steps=12,
                  slat_guidance_strength=3, slat_sampling_steps=12,
                  multiimage_algo="stochastic", mesh_simplify=0.95, texture_size=1024,
                  api_name="/generate_and_extract_glb")
    glb = next(x for x in (r if isinstance(r, (list, tuple)) else [r])
               if isinstance(x, str) and x.endswith(".glb"))
    save(glb, a.out)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    i = sub.add_parser("image"); i.add_argument("prompt"); i.add_argument("--out", required=True)
    i.add_argument("--size", type=int, default=512); i.add_argument("--style", choices=STYLES, default="texture")
    i.add_argument("--seed", type=int, default=0)
    s = sub.add_parser("sfx"); s.add_argument("prompt"); s.add_argument("--out", required=True)
    s.add_argument("--seconds", type=int, default=3)
    m = sub.add_parser("model", help="image file -> .glb 3D model")
    m.add_argument("prompt", help="path to a reference image"); m.add_argument("--out", required=True)
    m.add_argument("--seed", type=int, default=0)
    a = p.parse_args()
    try:
        {"image": image, "sfx": sfx, "model": model}[a.cmd](a)
    except Exception as e:  # free Spaces can be busy or out of quota
        msg = str(e)
        if "quota" in msg.lower() or "limit" in msg.lower():
            msg += "\nFree quota used up. Set HF_TOKEN (free) or wait and retry later."
        sys.exit(f"Hugging Face error: {msg}")


if __name__ == "__main__":
    main()
