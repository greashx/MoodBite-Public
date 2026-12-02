import os
import sys
from PIL import Image, ImageDraw


def generate_icons():
    emblem_path = os.path.normpath("public/icons/moodbite-emblem-transparent.png")
    squircle_path = os.path.normpath("public/icons/moodbite-icon-master-squircle.png")
    fullbleed_path = os.path.normpath("public/icons/moodbite-icon-master-fullbleed.png")

    if not os.path.exists(squircle_path) or not os.path.exists(fullbleed_path):
        print("Error: Master icons not found. Run 'node scripts/render_figma_icon.mjs' first.")
        sys.exit(1)

    print("Loading vector master icons...")
    master_squircle = Image.open(squircle_path).convert("RGBA")
    master_fullbleed = Image.open(fullbleed_path).convert("RGBA")
    master_emblem = Image.open(emblem_path).convert("RGBA")

    # 1. PWA Web Icons
    # - icon-512.png & icon-192.png: Transparent-corner squircles
    # - icon-maskable-512.png & icon-maskable-192.png: Full-bleed
    # - apple-touch-icon.png: Full-bleed 180x180
    for sz in (512, 192):
        sq_path = os.path.normpath(f"public/icon-{sz}.png")
        master_squircle.resize((sz, sz), Image.Resampling.LANCZOS).save(sq_path, "PNG", optimize=True)
        print(f"  Generated {sq_path} ({sz}x{sz} transparent-corner squircle)")

        maskable_path = os.path.normpath(f"public/icon-maskable-{sz}.png")
        master_fullbleed.resize((sz, sz), Image.Resampling.LANCZOS).save(maskable_path, "PNG", optimize=True)
        print(f"  Generated {maskable_path} ({sz}x{sz} full-bleed maskable)")

    apple_path = os.path.normpath("public/apple-touch-icon.png")
    master_fullbleed.resize((180, 180), Image.Resampling.LANCZOS).save(apple_path, "PNG", optimize=True)
    print(f"  Generated {apple_path} (180x180 full-bleed iOS icon)")

    # 2. Multi-size Favicon ICO
    fav_path = os.path.normpath("public/favicon.ico")
    fav_16 = master_squircle.resize((16, 16), Image.Resampling.LANCZOS)
    fav_32 = master_squircle.resize((32, 32), Image.Resampling.LANCZOS)
    fav_48 = master_squircle.resize((48, 48), Image.Resampling.LANCZOS)
    fav_48.save(fav_path, format="ICO", sizes=[(16, 16), (32, 32), (48, 48)], append_images=[fav_16, fav_32])
    print(f"  Generated {fav_path} (16, 32, 48)")

    # 3. Android Mipmap Icons
    densities = [
        ("mdpi", 48, 108),
        ("hdpi", 72, 162),
        ("xhdpi", 96, 216),
        ("xxhdpi", 144, 324),
        ("xxxhdpi", 192, 432),
    ]

    res_root = os.path.normpath("android/app/src/main/res")

    for density, icon_sz, fg_sz in densities:
        mip_dir = os.path.join(res_root, f"mipmap-{density}")
        os.makedirs(mip_dir, exist_ok=True)

        # Standard launcher squircle
        launcher_img = master_squircle.resize((icon_sz, icon_sz), Image.Resampling.LANCZOS)
        launcher_img.save(os.path.join(mip_dir, "ic_launcher.png"), "PNG", optimize=True)

        # Round launcher icon
        ss_sz = icon_sz * 4
        mask_ss = Image.new("L", (ss_sz, ss_sz), 0)
        draw = ImageDraw.Draw(mask_ss)
        draw.ellipse((0, 0, ss_sz - 1, ss_sz - 1), fill=255)
        outer_mask = mask_ss.resize((icon_sz, icon_sz), Image.Resampling.LANCZOS)

        round_base = master_fullbleed.resize((icon_sz, icon_sz), Image.Resampling.LANCZOS)
        round_img = Image.new("RGBA", (icon_sz, icon_sz), (0, 0, 0, 0))
        round_img.paste(round_base, (0, 0), mask=outer_mask)
        round_img.save(os.path.join(mip_dir, "ic_launcher_round.png"), "PNG", optimize=True)

        # Adaptive launcher foreground: pure transparent background + centered emblem
        emblem_sz = int(round(fg_sz * 0.72))
        offset = (fg_sz - emblem_sz) // 2
        emblem_resized = master_emblem.resize((emblem_sz, emblem_sz), Image.Resampling.LANCZOS)
        fg_img = Image.new("RGBA", (fg_sz, fg_sz), (0, 0, 0, 0))
        fg_img.paste(emblem_resized, (offset, offset), emblem_resized)
        fg_img.save(os.path.join(mip_dir, "ic_launcher_foreground.png"), "PNG", optimize=True)

        print(f"  Generated {density}: ic_launcher ({icon_sz}x{icon_sz}), round, foreground ({fg_sz}x{fg_sz})")

    # 4. Android ic_launcher_background.xml
    bg_xml_path = os.path.join(res_root, "values", "ic_launcher_background.xml")
    with open(bg_xml_path, "w", encoding="utf-8") as f:
        f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#FAF8F5</color>\n</resources>\n')
    print(f"  Verified {bg_xml_path} (#FAF8F5)")

    print("\nAll MoodBite icons regenerated successfully from Figma vector design!")


if __name__ == "__main__":
    generate_icons()
