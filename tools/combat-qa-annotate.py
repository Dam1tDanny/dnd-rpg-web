#!/usr/bin/env python3
"""Annotate the combat v3 QA sheet: floating HP/AC labels, dice popup,
and the tap-hero wheel (panel 1), matching the DOM overlays in app.ts.

Usage: python3 tools/combat-qa-annotate.py in.ppm out.png
"""
import math
import sys
from PIL import Image, ImageDraw, ImageFont

src, dst = sys.argv[1], sys.argv[2]
img = Image.open(src).convert("RGB")
W, H = 430, 440
d = ImageDraw.Draw(img, "RGBA")

def font(size, bold=True):
    names = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold
        else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf" if bold
        else "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ]
    for n in names:
        try:
            return ImageFont.truetype(n, size)
        except OSError:
            continue
    return ImageFont.load_default()

GOLD = (212, 175, 55)
TEXT = (232, 224, 208)
PANEL = (20, 16, 29, 215)

def label(cx, top, name, ac, hp_frac, hp_text, name_color=TEXT):
    w, h = 168, 52
    x0, y0 = cx - w // 2, top
    d.rounded_rectangle([x0, y0, x0 + w, y0 + h], 10, fill=PANEL, outline=GOLD + (170,), width=1)
    d.text((x0 + 9, y0 + 6), name, font=font(15), fill=name_color)
    chip = f"AC {ac}"
    tw = d.textlength(chip, font=font(13))
    d.rounded_rectangle([x0 + w - tw - 18, y0 + 5, x0 + w - 7, y0 + 25], 9,
                        fill=(74, 90, 116, 230), outline=(138, 148, 168))
    d.text((x0 + w - tw - 12, y0 + 7), chip, font=font(13), fill=(207, 227, 255))
    bx0, by0, bx1 = x0 + 9, y0 + 32, x0 + w - 48
    d.rounded_rectangle([bx0, by0, bx1, by0 + 12], 6, fill=(40, 34, 54))
    d.rounded_rectangle([bx0, by0, bx0 + (bx1 - bx0) * hp_frac, by0 + 12], 6,
                        fill=(192, 57, 43) if hp_frac < 0.5 else (74, 160, 90))
    d.text((bx1 + 6, by0 - 2), hp_text, font=font(14), fill=TEXT)

monsters = [("Goblin Scout", 12, "7"), ("Dire Wolf", 14, "18"), ("Owlbear", 13, "45")]
for i, (name, ac, hp) in enumerate(monsters):
    ox = i * W
    # Monster label upper-right, hero label lower-left (arena anchors).
    label(ox + 292, 74 if name != "Owlbear" else 26, name, ac, 1.0, hp, (255, 180, 162))
    label(ox + 118, 252, "TimTom Lv 1", 13, 1.0, "8/8")
    d.text((ox + 14, H - 26), f"vs {name}", font=font(16), fill=GOLD)

# Dice popup over the goblin (panel 1).
px, py = 292, 132
d.rounded_rectangle([px - 92, py, px + 92, py + 58], 12, fill=(20, 16, 29, 240), outline=GOLD, width=2)
d.text((px - 78, py + 7), "d20  14+3 = 17 vs AC 12", font=font(16), fill=TEXT)
d.text((px - 78, py + 31), "HIT!", font=font(17), fill=GOLD)
d.text((px + 8, py + 27), "-6", font=font(24), fill=(255, 138, 112))

# Wheel menu around the hero (panel 1): Attack/Move/Ability/Bag/Flee arc.
cx, cy, R = 118, 348, 104
d.ellipse([cx - R, cy - R, cx + R, cy + R], outline=GOLD + (150,), width=2)
order = ["Attack", "Move", "Ability", "Bag", "Flee"]
angles = {"Attack": -90, "Move": -148, "Ability": -32, "Bag": 168, "Flee": 12}
for name in order:
    a = math.radians(angles[name])
    x, y = cx + R * math.cos(a), cy + R * math.sin(a)
    x = max(46, min(W - 46, x)); y = max(46, min(H - 46, y))
    d.ellipse([x - 42, y - 42, x + 42, y + 42], fill=(34, 26, 48, 242), outline=(154, 127, 42), width=2)
    tw = d.textlength(name, font=font(14))
    d.text((x - tw / 2, y - 9), name, font=font(14), fill=TEXT)
d.text((cx - 52, cy - 8), "tap hero", font=font(13, bold=False), fill=(154, 143, 176))

img.save(dst)
print(f"wrote {dst} {img.size}")
