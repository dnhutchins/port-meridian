# Compare two folders of camera-shots.mjs images: python3 dev-tools/shots-diff.py <outA> <outB> [limit=0.1] [sheet.png]
# Prints the share of pixels that clearly differ (by more than 24/255) per shot, worst first; exits 1 if any is
# over the limit or a shot is missing. With a sheet path, writes the worst six side by side with their difference.
import os, sys
from PIL import Image, ImageChops
a, b = sys.argv[1:3]; limit = float(sys.argv[3]) if len(sys.argv) > 3 else .1; sheet = sys.argv[4] if len(sys.argv) > 4 else None
names = lambda d: {f for f in os.listdir(d) if f.endswith('.png')}
A, B = names(a), names(b); missing = sorted(A ^ B); rows = []
if not A & B: sys.exit('no shots in common')
for f in A & B:
    h = ImageChops.difference(*[Image.open(os.path.join(d, f)).convert('RGB') for d in (a, b)]).convert('L').histogram()
    rows.append((100 * sum(h[25:]) / sum(h), f))
rows.sort(reverse=True); over = [r for r in rows if r[0] > limit]
print(f'{len(rows)} shots, {len(over)} over {limit}%'); [print(f'  {v:6.2f}%  {f}') for v, f in (over or rows[:5])]
if missing: print('only in one folder:', ', '.join(missing))
if sheet:
    w, h = 640, 360; S = Image.new('RGB', (w * 3, h * min(6, len(rows))))
    for j, (v, f) in enumerate(rows[:6]):
        p, q = [Image.open(os.path.join(d, f)).convert('RGB') for d in (a, b)]
        for i, im in enumerate((p, q, ImageChops.difference(p, q).point(lambda x: min(255, x * 4)))): S.paste(im.resize((w, h)), (i * w, j * h))
    S.save(sheet)
sys.exit(1 if over or missing else 0)
