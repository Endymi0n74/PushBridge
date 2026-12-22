"""Génère les icônes PNG des extensions (Firefox, Chrome / Edge) et les icônes classiques Android.

Usage : python scripts/generate_icons.py
Dépendance : Pillow.
"""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def make_icon(size=512):
    # Dégradé diagonal en trois temps : indigo → violet → cyan.
    stops = [
        (0.0, (67, 56, 202)),
        (0.48, (99, 102, 241)),
        (1.0, (34, 211, 238)),
    ]

    def color_at(t):
        for i in range(len(stops) - 1):
            t0, c0 = stops[i]
            t1, c1 = stops[i + 1]
            if t <= t1:
                local = 0.0 if t1 == t0 else (t - t0) / (t1 - t0)
                return lerp(c0, c1, max(0.0, min(1.0, local)))
        return stops[-1][1]

    gradient = Image.new("RGBA", (size, size))
    pixels = gradient.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * (size - 1))
            r, g, b = color_at(t)
            pixels[x, y] = (r, g, b, 255)

    # Léger halo clair en haut à gauche pour donner du relief.
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse(
        (-size * 0.35, -size * 0.45, size * 0.55, size * 0.45),
        fill=(255, 255, 255, 42),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(size * 0.08))
    gradient = Image.alpha_composite(gradient, glow)

    radius = int(size * 0.22)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    icon = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    icon.paste(gradient, (0, 0), mask)

    # Avion en papier (même géométrie que l'icône « send » de l'interface).
    scale = size * 0.0322
    ox = size * 0.113 - 2 * scale
    oy = size * 0.113 - 2 * scale

    def pt(x, y):
        return (ox + x * scale, oy + y * scale)

    plane_points = [pt(22, 2), pt(15, 22), pt(11, 13), pt(2, 9)]

    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).polygon(
        [(x, y + size * 0.028) for x, y in plane_points], fill=(15, 23, 42, 95)
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(size * 0.022))
    clamped = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    clamped.paste(shadow, (0, 0), mask)
    icon = Image.alpha_composite(icon, clamped)

    draw = ImageDraw.Draw(icon)
    draw.polygon(plane_points, fill=(255, 255, 255, 255))
    # Pli central de l'avion.
    fold_a = pt(22, 2)
    fold_b = pt(11, 13)
    draw.line([fold_a, fold_b], fill=(79, 70, 229, 120), width=max(2, int(size * 0.012)))
    # Petite diagonale secondaire pour suggérer le relief.
    inner_a = pt(15, 22)
    draw.line([fold_b, inner_a], fill=(224, 231, 255, 130), width=max(1, int(size * 0.006)))
    return icon


def save_resized(base, size, destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    if size == base.width:
        base.save(destination, "PNG")
    else:
        base.resize((size, size), Image.Resampling.LANCZOS).save(destination, "PNG")


def main():
    base = make_icon(512)

    extension_sizes = {16: "icon-16.png", 32: "icon-32.png", 48: "icon-48.png", 128: "icon-128.png"}
    for size, name in extension_sizes.items():
        save_resized(base, size, ROOT / "extension" / "icons" / name)

    android_densities = {
        48: "mipmap-mdpi",
        72: "mipmap-hdpi",
        96: "mipmap-xhdpi",
        144: "mipmap-xxhdpi",
        192: "mipmap-xxxhdpi",
    }
    for size, folder in android_densities.items():
        save_resized(
            base,
            size,
            ROOT / "android" / "app" / "src" / "main" / "res" / folder / "ic_launcher.png",
        )
        save_resized(
            base,
            size,
            ROOT / "android" / "app" / "src" / "main" / "res" / folder / "ic_launcher_round.png",
        )

    # Icône 512 px utile pour la fiche du store ou la documentation.
    save_resized(base, 512, ROOT / "extension" / "icons" / "icon-512.png")
    print("Icônes générées.")


if __name__ == "__main__":
    main()
