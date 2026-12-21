# 대회장 홀: 스타디움 테이블 12개(내 자리 칸은 비워 둠: 게임이 실시간 테이블을 그 자리에 놓는다),
# 천장 TV 조명 트러스, 투어 색 배너 자리(재질 'banner'), 관중 펜스, 대형 순위 스크린 자리(재질 'screen').
# 조명은 Cycles CPU로 구워(라이트맵) 그림자·반사광이 들어간 텍스처로 내보낸다.
# 실행: blender -b --python tools/blender/env_tourney_hall.py -- [samples=128] [size=2048] [preview]
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_common import *

A = args()
SAMPLES = int(A[0]) if len(A) > 0 else 128
SIZE = int(A[1]) if len(A) > 1 else 2048
PREVIEW_ONLY = 'preview' in A
sc = reset(SAMPLES)

# ---------- 재질 ----------
M = {
    'felt': mat('felt', (0.03, 0.09, 0.2), 0.9),
    'wood': noise_mat('wood', (0.09, 0.035, 0.015), (0.18, 0.08, 0.035), scale=6, rough=0.45, wave=True),
    'rail': mat('rail', (0.02, 0.015, 0.014), 0.45),
    'apron': mat('apron', (0.03, 0.025, 0.025), 0.5),
    'metal': mat('metal', (0.15, 0.15, 0.16), 0.4, 0.8),
}
carpet = noise_mat('carpet', (0.012, 0.014, 0.035), (0.04, 0.016, 0.026), scale=3.5, rough=0.95)
wall = mat('wall', (0.04, 0.035, 0.04), 0.85)
ceil = mat('ceil', (0.01, 0.01, 0.012), 0.9)
truss_m = mat('truss', (0.1, 0.1, 0.11), 0.4, 0.9)
lamp_m = mat('lampbody', (0.02, 0.02, 0.02), 0.5, 0.5)
lens_m = mat('lens', (1, 1, 1), 0.3, emit=(1.0, 0.95, 0.85), emit_k=25)
fence_m = mat('fence', (0.025, 0.025, 0.03), 0.5, 0.3)
rope_m = mat('rope', (0.35, 0.05, 0.06), 0.6)
seat_m = mat('chair', (0.04, 0.03, 0.03), 0.55)
leg_m = mat('chairleg', (0.2, 0.2, 0.21), 0.35, 0.9)
body_m = mat('silhouette', (0.035, 0.035, 0.04), 0.8)
head_m = mat('silhead', (0.08, 0.06, 0.055), 0.7)
dealer_m = mat('dealerbody', (0.05, 0.05, 0.055), 0.7)
strip_m = mat('ledstrip', (0.2, 0.3, 0.6), 0.5, emit=(0.35, 0.55, 1.0), emit_k=6)
banner_m = mat('banner', (0.2, 0.2, 0.2), 0.8)           # 게임이 투어 색 그림으로 바꿔 끼운다
screen_m = mat('screen', (0.05, 0.05, 0.08), 0.4, emit=(0.15, 0.2, 0.4), emit_k=1.5)  # 순위 스크린(게임이 그린다)

room, tables, people, swap = [], [], [], []

# ---------- 방 ----------
X0, X1, Y0, Y1, HT = -14, 14, -9, 16, 7.5
room.append(mesh_obj('floor', [(X0, Y0, 0), (X1, Y0, 0), (X1, Y1, 0), (X0, Y1, 0)], [(0, 1, 2, 3)], carpet))
room.append(mesh_obj('ceiling', [(X0, Y0, HT), (X0, Y1, HT), (X1, Y1, HT), (X1, Y0, HT)], [(0, 1, 2, 3)], ceil))
for (a, b) in [((X0, Y1), (X1, Y1)), ((X1, Y1), (X1, Y0)), ((X1, Y0), (X0, Y0)), ((X0, Y0), (X0, Y1))]:
    room.append(mesh_obj('wall', [(a[0], a[1], 0), (b[0], b[1], 0), (b[0], b[1], HT), (a[0], a[1], HT)], [(0, 1, 2, 3)], wall))
# 벽 아래 LED 띠(투어 색 분위기)
for y in (Y1 - 0.05,):
    room.append(prim('cube', 'strip', loc=(0, y, 0.25), scale=(13.8, 0.02, 0.03), m=strip_m))
for x in (X0 + 0.05, X1 - 0.05):
    room.append(prim('cube', 'strip', loc=(x, (Y0 + Y1) / 2, 0.25), scale=(0.02, 12.4, 0.03), m=strip_m))

# ---------- 테이블 배치: 내 자리(0,0)는 비운다 ----------
L, W = 2.4, 1.2
slots = [(x, 0.0) for x in (-8, -4, 4, 8)] + [(x, 4.4) for x in (-8, -4, 0, 4, 8)] + [(x, 8.8) for x in (-4, 0, 4)]
for k, (x, y) in enumerate(slots):
    tables += stadium_table(f't{k}', x, y, L, W, mats=M)
    seats, dealer = stadium_seat_pts(L, W, 6)
    n = 4 + (k % 3)  # 테이블마다 남은 인원이 다르다
    for j, (sx, sy) in enumerate(seats[:n]):
        yaw = math.atan2(-sx, sy)  # 테이블 가운데를 본다
        tables += chair(f't{k}c{j}', x + sx * 1.08, y + sy * 1.08, yaw, seat_m, leg_m)
        people += person(f't{k}p{j}', x + sx, y + sy, yaw, body_m, head_m, seated=True)
    # 딜러(서 있음)
    dx, dy = dealer
    people += person(f't{k}d', x + dx * 0.92, y + dy * 0.92, math.atan2(-dx, dy), dealer_m, head_m, seated=False)
# 내 테이블 자리의 의자만 둔다(게임 테이블과 캐릭터가 그 위에 온다) → 의자도 게임이 그리므로 비운다

# ---------- 천장 TV 조명 트러스 + 실제 조명 ----------
def truss(y, x0, x1, z):
    objs = []
    for dz, dy in ((0, -0.25), (0, 0.25), (-0.45, 0)):
        objs.append(prim('cyl', 'truss', loc=((x0 + x1) / 2, y + dy, z + dz), scale=(0.035, 0.035, (x1 - x0) / 2), rot=(0, math.pi / 2, 0), m=truss_m, vertices=8))
    k = int((x1 - x0) / 0.6)
    for i in range(k + 1):
        x = x0 + (x1 - x0) * i / k
        objs.append(prim('cyl', 'tb', loc=(x, y, z - 0.22), scale=(0.015, 0.015, 0.3), rot=(math.radians(30 if i % 2 else -30), 0, 0), m=truss_m, vertices=6))
    return objs


for y in (-1.6, 2.2, 6.6, 11.0):
    room += truss(y, -12.5, 12.5, 5.6)
for (x, y) in slots + [(0.0, 0.0)]:
    for dx in (-0.7, 0.7):
        # 램프 몸통 + 빛나는 렌즈(굽기용 발광) + 실제 스폿
        ly = y - 1.6 if y < 2 else y - 2.2 if y < 6 else y - 2.2
        room.append(prim('cyl', 'lamp', loc=(x + dx, ly, 5.15), scale=(0.13, 0.13, 0.18), rot=(math.radians(-35), 0, 0), m=lamp_m, vertices=12))
        sp = bpy.data.lights.new('spot', 'SPOT'); sp.energy = 900; sp.spot_size = math.radians(48); sp.spot_blend = 0.5
        sp.color = (1.0, 0.94, 0.84); sp.shadow_soft_size = 0.25
        lo = bpy.data.objects.new('spot', sp); link(lo)
        lo.location = (x + dx, ly, 5.0)
        d = Vector((x, y, 0.76)) - Vector(lo.location); lo.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
# 전체를 은은하게 채우는 천장 면광
for (x, y) in [(-8, 4), (0, 4), (8, 4), (0, -5), (0, 13)]:
    ar = bpy.data.lights.new('fill', 'AREA'); ar.energy = 140; ar.size = 6; ar.color = (0.75, 0.8, 1.0)
    ao = bpy.data.objects.new('fill', ar); link(ao); ao.location = (x, y, HT - 0.3)

# ---------- 관중 펜스(뒤쪽·양옆) + 서 있는 관중 ----------
def fence(p0, p1):
    objs = []
    n = max(2, int(math.dist(p0, p1) / 1.6))
    for i in range(n + 1):
        t = i / n; x = p0[0] + (p1[0] - p0[0]) * t; y = p0[1] + (p1[1] - p0[1]) * t
        objs.append(prim('cyl', 'post', loc=(x, y, 0.5), scale=(0.035, 0.035, 0.5), m=fence_m, vertices=8))
        objs.append(prim('cyl', 'pbase', loc=(x, y, 0.02), scale=(0.16, 0.16, 0.02), m=fence_m, vertices=10))
    mid = ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2); ln = math.dist(p0, p1); ang = math.atan2(p1[1] - p0[1], p1[0] - p0[0])
    objs.append(prim('cube', 'rope', loc=(mid[0], mid[1], 0.92), scale=(ln / 2, 0.02, 0.03), rot=(0, 0, ang), m=rope_m))
    return objs


room += fence((-12, -5.2), (12, -5.2)) + fence((-12, -5.2), (-12, 13)) + fence((12, -5.2), (12, 13))
for i in range(26):
    x = -11 + i * 0.88 + (i % 3) * 0.1
    people += person(f'crowd{i}', x, -6.0 - (i % 2) * 0.7, math.pi, body_m, head_m, seated=False, scale=0.98 + (i % 4) * 0.02)
for i in range(16):
    y = -3 + i * 1.0
    people += person(f'crowdL{i}', -12.8 - (i % 2) * 0.5, y, math.pi / 2, body_m, head_m, seated=False)
    people += person(f'crowdR{i}', 12.8 + (i % 2) * 0.5, y + 0.4, -math.pi / 2, body_m, head_m, seated=False)

# ---------- 배너(바꿔 끼울 재질) · 순위 스크린 ----------
for k, x in enumerate((-10.5, -6.3, -2.1, 2.1, 6.3, 10.5)):
    b = mesh_obj(f'banner_{k}', [(x - 0.7, 15.85, 6.9), (x + 0.7, 15.85, 6.9), (x + 0.7, 15.85, 2.7), (x - 0.7, 15.85, 2.7)], [(0, 1, 2, 3)], banner_m)
    b.data.uv_layers.new(name='UVMap')
    for li, uv in zip(b.data.loops, [(0, 1), (1, 1), (1, 0), (0, 0)]): b.data.uv_layers[0].data[li.index].uv = uv
    if abs(x) < 4: b.hide_render = True; b.hide_set(True); bpy.data.objects.remove(b); continue
    swap.append(b)
for k, (x, y) in enumerate([(-13.9, 2.5), (-13.9, 9.5), (13.9, 2.5), (13.9, 9.5)]):
    sx = 1 if x < 0 else -1
    vs = [(x, y - 0.7, 6.6), (x, y + 0.7, 6.6), (x, y + 0.7, 2.4), (x, y - 0.7, 2.4)]
    if sx < 0: vs = [vs[1], vs[0], vs[3], vs[2]]
    b = mesh_obj(f'banner_s{k}', vs, [(0, 1, 2, 3)], banner_m)
    b.data.uv_layers.new(name='UVMap')
    for li, uv in zip(b.data.loops, [(0, 1), (1, 1), (1, 0), (0, 0)]): b.data.uv_layers[0].data[li.index].uv = uv
    swap.append(b)
scr = mesh_obj('screen', [(-4.2, 15.8, 2.2), (4.2, 15.8, 2.2), (4.2, 15.8, 6.9), (-4.2, 15.8, 6.9)], [(0, 1, 2, 3)], screen_m)
scr.data.uv_layers.new(name='UVMap')
for li, uv in zip(scr.data.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]): scr.data.uv_layers[0].data[li.index].uv = uv
swap.append(scr)
room.append(prim('cube', 'screenframe', loc=(0, 15.9, 4.55), scale=(4.4, 0.06, 2.5), m=truss_m))

if PREVIEW_ONLY:
    preview(os.path.join(REPO, 'tests', 'shots', 'hall_preview.jpg'), (0, -4.2, 3.2), (0, 6, 0.8), lens=22, samples=SAMPLES)
    sys.exit(0)

# ---------- 굽기 → 내보내기 ----------
os.makedirs(os.path.join(REPO, 'assets_src', 'env'), exist_ok=True)
R = join(room, 'hall_room'); uv_unwrap(R, 0.002)
Tb = join(tables, 'hall_tables'); uv_unwrap(Tb, 0.003)
Pp = join(people, 'hall_people'); uv_unwrap(Pp, 0.004)
bake_lightmap(R, SIZE, 'hall_room', 1.0, os.path.join(REPO, 'assets_src', 'env', 'hall_room.png'))
bake_lightmap(Tb, SIZE, 'hall_tables', 1.0, os.path.join(REPO, 'assets_src', 'env', 'hall_tables.png'))
bake_lightmap(Pp, SIZE // 2, 'hall_people', 1.0, os.path.join(REPO, 'assets_src', 'env', 'hall_people.png'))
# 확인용: 구운 결과만으로 렌더(조명 끄고 발광으로)
# 게임은 구운 색만 쓰므로(조명 계산 없음) 법선은 빼고, 실루엣은 정점을 줄인다 → 3MB 이하
decimate(Pp, 0.4); decimate(Tb, 0.6)
export_glb([R, Tb, Pp] + swap, os.path.join(OUT_DIR, 'tourney_hall.glb'), 78, normals=False)
