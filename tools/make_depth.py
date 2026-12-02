"""Generate web-ready color + depth assets for every image in ../images.

Usage:  tools/.venv/bin/python tools/make_depth.py
Outputs: public/scenes/<id>.webp (color, 2560w) and public/scenes/<id>-depth.png (1376w)

Depth comes from Depth Anything V2 (relative inverse depth: bright = near).
It is normalised per image with percentiles, then the near layer is slightly
dilated and blurred so the displaced mesh tears less at depth edges.
"""
import sys
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from scipy import ndimage
from transformers import AutoImageProcessor, AutoModelForDepthEstimation

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "images"
OUT = ROOT / "public" / "scenes"
OUT.mkdir(parents=True, exist_ok=True)

# filename stem -> scene id (order of the site is decided in src/scenes.js)
NAMES = {
    "Gemini_Generated_Image_2f429b2f429b2f42": "forbidden-city",
    "Gemini_Generated_Image_582jyh582jyh582j": "mount-tai",
    "Gemini_Generated_Image_6kwasn6kwasn6kwa": "taj-mahal",
    "Gemini_Generated_Image_b4etq3b4etq3b4et": "crescent-lake",
    "Gemini_Generated_Image_cxq1l8cxq1l8cxq1": "hanging-temple",
    "Gemini_Generated_Image_ff06cuff06cuff06": "petra",
    "Gemini_Generated_Image_ftxctlftxctlftxc": "giza",
    "Gemini_Generated_Image_h8li6ph8li6ph8li": "red-square",
    "Gemini_Generated_Image_lki2brlki2brlki2": "great-wave",
    "Gemini_Generated_Image_mc34n2mc34n2mc34": "paris",
    "Gemini_Generated_Image_o8ckido8ckido8ck": "longmen",
    "Gemini_Generated_Image_oqww67oqww67oqww": "tulou",
    "Gemini_Generated_Image_p32a59p32a59p32a": "colosseum",
    "Gemini_Generated_Image_pie6t5pie6t5pie6": "angkor-wat",
    "Gemini_Generated_Image_u2orz5u2orz5u2or": "guilin",
    "Gemini_Generated_Image_wn4vl9wn4vl9wn4v": "potala",
    "Gemini_Generated_Image_z8ywinz8ywinz8yw": "machu-picchu",
}

MODEL = "depth-anything/Depth-Anything-V2-Large-hf"


def main():
    only = set(sys.argv[1:])
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    proc = AutoImageProcessor.from_pretrained(MODEL)
    model = AutoModelForDepthEstimation.from_pretrained(MODEL).to(device).eval()

    for stem, sid in NAMES.items():
        if only and sid not in only:
            continue
        img = Image.open(SRC / f"{stem}.jpeg").convert("RGB")
        W, H = img.size

        # colour: 2560 wide webp
        cw = 2560
        img.resize((cw, round(H * cw / W)), Image.LANCZOS).save(
            OUT / f"{sid}.webp", "WEBP", quality=84, method=6
        )
        # small placeholder for the loader / progressive reveal
        img.resize((96, round(H * 96 / W)), Image.LANCZOS).save(
            OUT / f"{sid}-thumb.webp", "WEBP", quality=70
        )

        # depth at higher inference res for detail (multiple of 14)
        inp = proc(images=img, return_tensors="pt", size={"height": 770, "width": 1372},
                   keep_aspect_ratio=False, do_resize=True)
        with torch.no_grad():
            pred = model(pixel_values=inp["pixel_values"].to(device)).predicted_depth
        dw, dh = 1376, round(H * 1376 / W)
        d = torch.nn.functional.interpolate(pred[:, None], size=(dh, dw), mode="bicubic",
                                            align_corners=False)[0, 0].cpu().numpy()
        lo, hi = np.percentile(d, 0.5), np.percentile(d, 99.5)
        d = np.clip((d - lo) / (hi - lo + 1e-6), 0, 1)
        # grow the near layer a little over the far one, then soften
        d = ndimage.grey_dilation(d, size=(5, 5))
        d = ndimage.gaussian_filter(d, sigma=1.6)
        Image.fromarray((d * 255).round().astype(np.uint8), "L").save(OUT / f"{sid}-depth.png",
                                                                      optimize=True)
        print("ok", sid, flush=True)


if __name__ == "__main__":
    main()
