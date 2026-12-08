"""Cut skins out of their backgrounds for the site.

usage: python cutout.py <model.onnx> <outDir> id=path[:lo:hi] [id=path ...]

For every image it writes
  <id>.jpg  card art (original framing, max 1000px tall)
  <id>.png  transparent cutout, trimmed, max 1300px tall
and prints a JSON summary with the dominant accent colour of each cutout.
The segmentation model is BiRefNet (general) or ISNet, run with onnxruntime;
the model type is detected from its input name.
"""
import json
import sys

import numpy as np
import onnxruntime as ort
from PIL import Image
from scipy import ndimage

R = 1024


def predict(sess, im):
    name = sess.get_inputs()[0].name
    x = np.asarray(im.convert('RGB').resize((R, R), Image.BILINEAR), dtype=np.float32)
    if name == 'input_image':  # BiRefNet: ImageNet normalisation, logits out
        x = (x / 255.0 - np.array([0.485, 0.456, 0.406], np.float32)) / np.array([0.229, 0.224, 0.225], np.float32)
        m = sess.run(None, {name: x.transpose(2, 0, 1)[None].astype(np.float32)})[0][0, 0]
        return 1 / (1 + np.exp(-m))
    x = (x - 128.0) / 256.0  # ISNet
    return np.clip(sess.run(None, {name: x.transpose(2, 0, 1)[None]})[0][0, 0], 0, 1)


def mask_for(sess, im, lo=0.08, hi=0.92, fill=False):
    m = predict(sess, im)
    mi = Image.fromarray((m * 255).astype(np.uint8)).resize(im.size, Image.BICUBIC)
    a = np.asarray(mi, dtype=np.float32) / 255.0
    # level stretch: weak bodies (busy backgrounds) need a lower window
    a = np.clip((a - lo) / (hi - lo), 0, 1)
    a = a * a * (3 - 2 * a)
    # keep the main figure (plus any big pieces), fill holes inside it
    solid = a > 0.5
    lab, n = ndimage.label(solid)
    if n:
        sizes = ndimage.sum(solid, lab, range(1, n + 1))
        keep = np.isin(lab, 1 + np.where(sizes >= max(sizes.max() * 0.04, 400))[0])
        filled = ndimage.binary_fill_holes(keep) if fill else keep
        near = ndimage.binary_dilation(filled, iterations=6)
        soft = ndimage.gaussian_filter(filled.astype(np.float32), 1.2)
        a = np.where(near, np.maximum(a, soft), 0)
    return a


def _box(a, r, axis):
    n = a.shape[axis]
    c = np.cumsum(np.pad(a, [(r + 1, r) if i == axis else (0, 0) for i in range(a.ndim)], mode='edge'), axis=axis)
    hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis)
    lo = np.take(c, np.arange(0, n), axis=axis)
    return (hi - lo) / (2 * r + 1)


def blur(arr, r):
    """Approximate gaussian blur: three separable box passes."""
    out = arr.astype(np.float64)
    k = max(1, r // 2)
    for _ in range(3):
        out = _box(out, k, 0)
        out = _box(out, k, 1)
    return out.astype(np.float32)


def decontaminate(rgb, a):
    """Remove background colour bleeding into semi transparent edge pixels."""
    inv = (1 - a)[..., None]
    num = blur((rgb * inv).astype(np.float32), 24)
    den = blur(np.repeat(inv, 3, axis=2).astype(np.float32), 24) + 1e-4
    bg = num / den
    aa = np.maximum(a, 0.04)[..., None]
    fg = (rgb - (1 - aa) * bg) / aa
    fg = np.clip(fg, 0, 255)
    edge = ((a > 0.01) & (a < 0.97))[..., None]
    return np.where(edge, fg, rgb)


def accent(rgb, a):
    m = a > 0.6
    px = rgb[m]
    if len(px) == 0:
        return '#45d6d9'
    hsv = np.asarray(Image.fromarray(px.reshape(-1, 1, 3).astype(np.uint8)).convert('HSV'), dtype=np.float32).reshape(-1, 3)
    w = (hsv[:, 1] / 255.0) ** 2 * (hsv[:, 2] / 255.0)
    keep = w > np.quantile(w, 0.85)
    c = np.average(px[keep], axis=0, weights=w[keep] + 1e-6)
    # push towards a lively accent
    h, s, v = Image.fromarray(c.reshape(1, 1, 3).astype(np.uint8)).convert('HSV').getpixel((0, 0))
    s = max(s, 150); v = max(v, 210)
    r, g, b = Image.new('HSV', (1, 1), (h, s, v)).convert('RGB').getpixel((0, 0))
    return '#%02x%02x%02x' % (r, g, b)


def main():
    model, out = sys.argv[1], sys.argv[2]
    sess = ort.InferenceSession(model, providers=['CPUExecutionProvider'])
    info = {}
    for arg in sys.argv[3:]:
        sid, rest = arg.split('=', 1)
        path, *lv = rest.split(':')
        lo, hi = (float(lv[0]), float(lv[1])) if len(lv) >= 2 else (0.08, 0.92)
        fill = 'fill' in lv
        im = Image.open(path).convert('RGB')
        # card art
        card = im.copy()
        if card.height > 1000:
            card = card.resize((round(card.width * 1000 / card.height), 1000), Image.LANCZOS)
        card.save(f'{out}/{sid}.jpg', quality=86, optimize=True, progressive=True)
        # cutout
        a = mask_for(sess, im, lo, hi, fill)
        rgb = np.asarray(im, dtype=np.float32)
        rgb = decontaminate(rgb, a)
        rgba = np.dstack([rgb, a * 255]).astype(np.uint8)
        cut = Image.fromarray(rgba, 'RGBA')
        ys, xs = np.where(a > 0.05)
        pad = 6
        box = (max(0, xs.min() - pad), max(0, ys.min() - pad), min(im.width, xs.max() + pad + 1), min(im.height, ys.max() + pad + 1))
        cut = cut.crop(box)
        if cut.height > 1300:
            cut = cut.resize((round(cut.width * 1300 / cut.height), 1300), Image.LANCZOS)
        cut.save(f'{out}/{sid}.png', optimize=True)
        # does the figure touch the bottom edge (a bust) or stand on feet?
        bottom = float(a[-3:, :].mean())
        info[sid] = {
            'w': cut.width, 'h': cut.height, 'accent': accent(np.asarray(im, dtype=np.float32), a),
            'bust': bottom > 0.08, 'cardW': card.width, 'cardH': card.height,
        }
        print(sid, info[sid], file=sys.stderr)
    print(json.dumps(info, indent=1))


if __name__ == '__main__':
    main()
