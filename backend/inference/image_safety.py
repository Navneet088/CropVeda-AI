"""Shared Pillow hardening for the ML sidecar.

All user photos are already normalised by Sharp on the Node side (JPEG, max
1024 px). These limits are defence in depth for direct model calls: cap decoded
pixels to stop decompression bombs and disable Pillow's ImageMath eval entry
points, which are unused by this codebase.
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image

MAX_IMAGE_PIXELS = 25_000_000
Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS

# Pillow 13.0.0 has a division-by-zero / memory issue in ImageMath.eval
# (CVE-2026-137940, fixed upstream in a later release). Nothing in CropVeda AI
# uses ImageMath, so disable its evaluators until the patched wheel is available.
try:  # pragma: no cover - depends on Pillow version
    from PIL import ImageMath

    def _disabled_image_math(*_args, **_kwargs):
        raise RuntimeError("ImageMath evaluation is disabled.")

    for _name in ("eval", "lambda_eval", "unsafe_eval"):
        if hasattr(ImageMath, _name):
            setattr(ImageMath, _name, _disabled_image_math)
except Exception:  # pragma: no cover - Pillow without ImageMath
    pass


def load_rgb_image(path: str | Path) -> Image.Image:
    """Open an image with pixel limits and return an RGB copy."""
    with Image.open(path) as image:
        if image.width <= 0 or image.height <= 0:
            raise ValueError("Image has invalid dimensions.")
        if image.width * image.height > MAX_IMAGE_PIXELS:
            raise ValueError("Image has too many pixels.")
        return image.convert("RGB")
