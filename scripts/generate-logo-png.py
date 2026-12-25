# Generates a clean 512x512 RGBA PNG logo at assets/logo.png using pure Python stdlib (no Pillow required)
import math
import struct
import zlib
from pathlib import Path

W, H = 512, 512
OUT = Path(__file__).resolve().parent.parent / "assets" / "logo.png"

def clamp(x, lo=0.0, hi=1.0):
    return lo if x < lo else hi if x > hi else x

def mix(a, b, t):
    return a + (b - a) * t

def sd_rounded_box(px, py, bx, by, r):
    qx = abs(px) - bx + r
    qy = abs(py) - by + r
    return math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - r

def sd_segment(px, py, ax, ay, bx, by):
    pax, pay = px - ax, py - ay
    bax, bay = bx - ax, by - ay
    h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay + 1e-9))
    return math.hypot(pax - bax * h, pay - bay * h)

def in_shield(x, y):
    # Shield spanning x in [120..392], y in [80..436]
    cx = abs(x - 256.0)
    if y < 80.0 or y > 436.0:
        return False, 999.0
    if y <= 136.0:
        # angled top edge from (256,80) to (392,136)
        max_x = (y - 80.0) / 56.0 * 136.0
        d = cx - max_x
        return d <= 0.0, abs(d)
    if y <= 260.0:
        d = cx - 136.0
        return d <= 0.0, abs(d)
    # lower tapered curve from y=260..436
    t = (y - 260.0) / 176.0
    max_x = 136.0 * math.sqrt(max(0.0, 1.0 - t * t))
    d = cx - max_x
    return d <= 0.0, abs(d)

rows = []
for y in range(H):
    row = bytearray([0])  # PNG filter type 0
    for x in range(W):
        # Background rounded square
        d_bg = sd_rounded_box(x - 256.0, y - 256.0, 252.0, 252.0, 88.0)
        if d_bg > 1.0:
            row.extend((0, 0, 0, 0))
            continue

        t_diag = clamp((x + y) / (W + H))
        r = mix(11.0, 20.0, t_diag)
        g = mix(31.0, 48.0, t_diag)
        b = mix(26.0, 39.0, t_diag)
        a = clamp(1.0 - max(0.0, d_bg)) * 255.0

        # Subtle inner border ring
        d_ring = abs(sd_rounded_box(x - 256.0, y - 256.0, 234.0, 234.0, 74.0))
        if d_ring < 2.2:
            k = clamp(1.0 - d_ring / 2.2) * 0.35
            r = mix(r, 53.0, k)
            g = mix(g, 208.0, k)
            b = mix(b, 127.0, k)

        inside, edge_dist = in_shield(float(x), float(y))
        if inside:
            r, g, b = 15.0, 41.0, 34.0

        # Gold-to-Celo-green gradient shield border
        if edge_dist < 10.5 and 74 <= y <= 442:
            k = clamp((10.5 - edge_dist) / 2.0)
            gt = clamp((y - 80.0) / 356.0)
            gr = mix(252.0, 53.0, gt)
            gg = mix(255.0, 208.0, gt)
            gb = mix(82.0, 127.0, gt)
            r = mix(r, gr, k)
            g = mix(g, gg, k)
            b = mix(b, gb, k)

        # Two telemetry nodes inside shield
        for nx, ny, col in [(182.0, 184.0, (252.0, 255.0, 82.0)), (330.0, 184.0, (53.0, 208.0, 127.0))]:
            dn = math.hypot(x - nx, y - ny)
            if dn < 11.0:
                k = clamp((11.0 - dn) / 2.0)
                r = mix(r, col[0], k)
                g = mix(g, col[1], k)
                b = mix(b, col[2], k)

        # Crisp checkmark inside shield
        d_c1 = sd_segment(float(x), float(y), 192.0, 266.0, 240.0, 314.0)
        d_c2 = sd_segment(float(x), float(y), 240.0, 314.0, 332.0, 214.0)
        d_chk = min(d_c1, d_c2)
        if d_chk < 15.0:
            k = clamp((15.0 - d_chk) / 2.2)
            ct = clamp((x - 190.0) / 145.0)
            cr = mix(252.0, 53.0, ct)
            cg = mix(255.0, 208.0, ct)
            cb = mix(82.0, 127.0, ct)
            r = mix(r, cr, k)
            g = mix(g, cg, k)
            b = mix(b, cb, k)

        row.extend((int(clamp(r, 0, 255)), int(clamp(g, 0, 255)), int(clamp(b, 0, 255)), int(clamp(a, 0, 255))))
    rows.append(bytes(row))

raw = b"".join(rows)

def chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff)

png = (
    b"\x89PNG\r\n\x1a\n"
    + chunk(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 6, 0, 0, 0))
    + chunk(b"IDAT", zlib.compress(raw, level=9))
    + chunk(b"IEND", b"")
)
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_bytes(png)
print(f"Generated {OUT} ({len(png)} bytes)")
