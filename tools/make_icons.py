#!/usr/bin/env python3
"""Генерация иконок PWA без внешних зависимостей, кроме Pillow."""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "icons"
SIZE = 1024
CENTER = (SIZE // 2, 590)
RADIUS = 270
ARC_WIDTH = 62


def hex_to_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    return tuple(int(value[i : i + 2], 16) for i in (0, 2, 4))


def gradient(size: int) -> Image.Image:
    top = hex_to_rgb("#0f766e")
    bottom = hex_to_rgb("#134e4a")
    image = Image.new("RGB", (size, size))
    pixels = image.load()
    for y in range(size):
        t = y / max(size - 1, 1)
        # Небольшой диагональный сдвиг, чтобы градиент не был плоским.
        for x in range(size):
            u = (x / max(size - 1, 1) - 0.5) * 0.18
            k = max(0.0, min(1.0, t + u))
            pixels[x, y] = (
                round(top[0] * (1 - k) + bottom[0] * k),
                round(top[1] * (1 - k) + bottom[1] * k),
                round(top[2] * (1 - k) + bottom[2] * k),
            )
    return image


def polar(cx: float, cy: float, radius: float, angle_deg: float) -> tuple[float, float]:
    angle = math.radians(angle_deg)
    return cx + radius * math.cos(angle), cy + radius * math.sin(angle)


def draw_gauge(image: Image.Image, scale: float = 1.0) -> None:
    overlay = Image.new("RGBA", image.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    cx, cy = CENTER
    r = RADIUS * scale
    arc_width = max(2, round(ARC_WIDTH * scale))

    # Мягкое свечение под циферблатом.
    glow = Image.new("RGBA", image.size, (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse(
        [cx - r * 1.05, cy - r * 1.05, cx + r * 1.05, cy + r * 1.05],
        fill=(255, 255, 255, 26),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(40))
    image.alpha_composite(glow)

    # Дуга.
    bbox = [cx - r, cy - r, cx + r, cy + r]
    draw.arc(bbox, start=150, end=390, fill=(255, 255, 255, 245), width=arc_width)

    # Круглые концы дуги.
    for angle in (150, 390):
        px, py = polar(cx, cy, r, angle)
        draw.ellipse(
            [px - arc_width / 2, py - arc_width / 2, px + arc_width / 2, py + arc_width / 2],
            fill=(255, 255, 255, 245),
        )

    # Деления.
    for angle in (150, 210, 270, 330, 390):
        x1, y1 = polar(cx, cy, r - 42 * scale, angle)
        x2, y2 = polar(cx, cy, r + 26 * scale, angle)
        draw.line([x1, y1, x2, y2], fill=(255, 255, 255, 190), width=max(2, round(14 * scale)))

    # Стрелка.
    needle_angle = 330
    tip_x, tip_y = polar(cx, cy, r * 0.78, needle_angle)
    base_angle = math.radians(needle_angle)
    perpendicular = base_angle + math.pi / 2
    half = 20 * scale
    bx1 = cx + half * math.cos(perpendicular)
    by1 = cy + half * math.sin(perpendicular)
    bx2 = cx - half * math.cos(perpendicular)
    by2 = cy - half * math.sin(perpendicular)
    draw.polygon([(bx1, by1), (tip_x, tip_y), (bx2, by2)], fill=(251, 191, 36, 255))

    # Центр.
    center_r = 46 * scale
    draw.ellipse([cx - center_r, cy - center_r, cx + center_r, cy + center_r], fill=(251, 191, 36, 255))
    inner_r = 19 * scale
    draw.ellipse([cx - inner_r, cy - inner_r, cx + inner_r, cy + inner_r], fill=(19, 78, 74, 255))

    # Блик на стекле.
    draw.arc(
        [cx - r * 0.2, cy - r * 0.72, cx + r * 1.2, cy + r * 0.7],
        start=205,
        end=245,
        fill=(255, 255, 255, 70),
        width=max(2, round(10 * scale)),
    )

    image.alpha_composite(overlay)


def make_icon(maskable: bool) -> Image.Image:
    base = gradient(SIZE).convert("RGBA")
    scale = 0.82 if maskable else 1.0
    draw_gauge(base, scale=scale)
    return base


def main() -> None:
    ICONS.mkdir(parents=True, exist_ok=True)

    regular = make_icon(maskable=False)
    maskable = make_icon(maskable=True)

    regular.resize((512, 512), Image.Resampling.LANCZOS).save(ICONS / "icon-512.png")
    regular.resize((192, 192), Image.Resampling.LANCZOS).save(ICONS / "icon-192.png")
    regular.resize((180, 180), Image.Resampling.LANCZOS).save(ICONS / "apple-touch-icon.png")
    maskable.resize((512, 512), Image.Resampling.LANCZOS).save(ICONS / "icon-512-maskable.png")
    regular.resize((1024, 1024), Image.Resampling.LANCZOS).save(ICONS / "icon-1024.png")

    print("Иконки готовы:", ", ".join(sorted(path.name for path in ICONS.glob("*.png"))))


if __name__ == "__main__":
    main()
