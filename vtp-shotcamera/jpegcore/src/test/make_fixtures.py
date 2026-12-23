"""Sinh ảnh mẫu tổng hợp cho kiểm thử jpegcore: python3 make_fixtures.py <thư mục>"""
import sys, io, numpy as np
from PIL import Image, ImageDraw
out = sys.argv[1]
def scene(w, h, seed=1):
    r = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w]
    a = np.stack([127+120*np.sin(x/17)*np.cos(y/23), 127+120*np.sin((x+y)/31), 127+120*np.cos(x/11-y/19)], -1)
    im = Image.fromarray(np.clip(a + r.normal(0, 12, a.shape), 0, 255).astype('uint8'))
    d = ImageDraw.Draw(im)
    for i in range(0, w, 14): d.line([(i, 0), (w-i, h)], fill=(255*(i%28 == 0),)*3)
    return im
im = scene(203, 157)
ex = Image.Exif(); ex[0x0112] = 6; ex[0x010F] = "HONOR"
im.save(f"{out}/420.jpg", quality=95, subsampling=2, exif=ex)
im.save(f"{out}/422.jpg", quality=92, subsampling=1)
im.save(f"{out}/444.jpg", quality=98, subsampling=0)
im.save(f"{out}/420_opt.jpg", quality=60, subsampling=2, optimize=True)
im.save(f"{out}/420_rst.jpg", quality=90, subsampling=2, restart_marker_blocks=3)
im.save(f"{out}/progressive.jpg", quality=90, progressive=True)
im.convert("L").save(f"{out}/gray.jpg", quality=90)
# JPEG hai ảnh kiểu MPF (cùng cơ chế với Ultra HDR)
im.save(f"{out}/mpf.jpg", format="MPO", quality=93, save_all=True, append_images=[scene(80, 60, 5)])
