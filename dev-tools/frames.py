# Per-frame CPU from dev-tools/perf.mjs profiles: python3 dev-tools/frames.py <TAG> [<TAG2> ...]
# Per-frame CPU from a harness cpuprofile: each frame = samples between idle gaps; GPU = time under GL calls.
import json, os, sys
GL = {'drawImage', 'bufferSubData', 'drawArrays', 'drawElements', 'clear', 'bufferData', 'texSubImage3D', 'readPixels', 'getError'}
def frames(path):
    p = json.load(open(path)); nodes = {n['id']: n for n in p['nodes']}; par = {}
    for n in p['nodes']:
        for c in n.get('children', []): par[c] = n['id']
    gl_cache = {}
    def under_gl(i):
        if i in gl_cache: return gl_cache[i]
        j, r = i, False
        while j is not None:
            if nodes[j]['callFrame']['functionName'] in GL: r = True; break
            j = par.get(j)
        gl_cache[i] = r; return r
    out, cur = [], None
    for k, s in enumerate(p['samples']):
        dt = p['timeDeltas'][k + 1] / 1000 if k + 1 < len(p['timeDeltas']) else 0
        fn = nodes[s]['callFrame']['functionName']
        if fn == '(idle)':
            if cur and cur[0] > 0: out.append(cur)
            cur = None; continue
        if cur is None: cur = [0.0, 0.0]
        cur[0] += dt
        if under_gl(s): cur[1] += dt
    if cur: out.append(cur)
    return [t - g for t, g in out if t > 2]
for tag in sys.argv[1:]:
    row = []
    for sc in ['stand_downtown', 'drive_metro', 'fly_low', 'fly_high_night']:
        if not os.path.exists(f'/tmp/prof-{tag}-{sc}.cpuprofile'): continue   # perf.mjs can run a subset
        f = sorted(frames(f'/tmp/prof-{tag}-{sc}.cpuprofile')); n = len(f)
        row.append(f"{sc}: p50 {f[n//2]:.1f} p95 {f[int(n*.95)]:.1f} worst {f[-1]:.0f} ms (n{n})")
    print(tag); print('\n'.join('  ' + r for r in row))
