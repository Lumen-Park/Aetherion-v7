"""
Makes every icon file (web, desktop, phone) from dashboard/brand/.
Run it after changing the logo: python dashboard/scripts/make_icons.py
"""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
NAVY = (10, 22, 40)
GLOW = (22, 46, 92)


def load(name):
    image = Image.open(ROOT / f"dashboard/brand/{name}.png").convert("RGBA")
    return image.crop(image.getbbox())


def resized(image, height):
    width = round(image.width * height / image.height)
    return image.resize((width, round(height)), Image.LANCZOS)


def navy(size):
    """Navy square that gets a bit lighter in the middle."""
    small = Image.new("RGB", (64, 64))
    for x in range(64):
        for y in range(64):
            far = min(1, ((x - 31.5) ** 2 + (y - 31.5) ** 2) ** 0.5 / 34)
            color = [round(g + (n - g) * far) for g, n in zip(GLOW, NAVY)]
            small.putpixel((x, y), tuple(color))
    return small.resize((size, size), Image.BICUBIC).convert("RGBA")


def icon(
    name, size, height, background=False, corners=0, white=False, logo=None
):
    image = navy(size) if background else Image.new("RGBA", (size, size))
    logo = resized(logo or feather, size * height)
    if white:
        flat = Image.new("RGBA", logo.size, "white")
        flat.putalpha(logo.getchannel("A"))
        logo = flat
    at = ((size - logo.width) // 2, (size - logo.height) // 2)
    image.alpha_composite(logo, at)
    if corners:
        mask = Image.new("L", (size, size))
        ImageDraw.Draw(mask).rounded_rectangle(
            (0, 0, size - 1, size - 1), size * corners, fill=255
        )
        image.putalpha(mask)
    elif background:
        image = image.convert("RGB")  # iPhones don't like see-through icons
    image.save(ROOT / name, optimize=True)


feather = load("feather")
black = load("feather-light")  # for light mode
icon("dashboard/public/icon-512.png", 512, 0.8, True)
icon("asch-desktop/assets/icon.png", 1024, 0.8, True, 0.22)
icon("asch-mobile/assets/icon.png", 1024, 0.8, True)
# Android cuts these into a circle, so leave room around them
icon("asch-mobile/assets/adaptive-icon.png", 1024, 0.56)
icon("asch-mobile/assets/monochrome-icon.png", 1024, 0.56, white=True)
icon("asch-mobile/assets/splash-icon.png", 1024, 0.9)
icon("asch-mobile/assets/splash-icon-light.png", 1024, 0.9, logo=black)
icon("asch-mobile/assets/favicon.png", 64, 0.9, True, 0.2)
for name, logo in (("logo", feather), ("logo-light", black)):
    for app in ("asch-mobile", "asch-desktop"):
        resized(logo, 480).save(
            ROOT / f"{app}/assets/{name}.png", optimize=True
        )

for name, height in (
    ("feather", 640),
    ("feather-light", 640),
    ("wordmark", 96),
    ("wordmark-light", 96),
):
    resized(load(name), height).save(
        ROOT / f"dashboard/src/brand/{name}.webp", quality=88
    )
