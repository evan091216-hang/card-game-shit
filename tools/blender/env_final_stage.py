# 파이널 테이블 무대: 가운데 둥근 무대(내 테이블 자리는 비움: 게임이 실시간 테이블을 놓는다),
# 무대 가장자리 계단과 빛 띠, 뒤쪽 대형 LED 스크린(재질 'screen'), 둥근 조명 링과 빛줄기(재질 'beam'),
# 세 방향 계단식 관중석과 앉은 관중 실루엣, 투어 색 배너(재질 'banner').
# 좌표: Blender +Y = 딜러 쪽(게임 화면 안쪽), -Y = 내 자리(카메라) 쪽.
# 실행: blender -b --python tools/blender/env_final_stage.py -- [samples=96] [size=1024] [preview]
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_common import *

A = args()
SAMPLES = int(A[0]) if len(A) > 0 else 96
SIZE = int(A[1]) if len(A) > 1 else 1024
PREVIEW_ONLY = 'preview' in A
sc = reset(SAMPLES)

floor_m = noise_mat('stagefloor', (0.01, 0.01, 0.014), (0.03, 0.028, 0.035), scale=8, rough=0.35)
stage_m = mat('stagetop', (0.02, 0.02, 0.025), 0.3, 0.2)
edge_m = mat('stageedge', (0.6, 0.5, 0.3), 0.4, emit=(1.0, 0.82, 0.5), emit_k=8)
step_m = mat('steps', (0.03, 0.03, 0.035), 0.5)
seat_m = mat('bleacher', (0.03, 0.03, 0.04), 0.7)
rail_m = mat('brail', (0.2, 0.2, 0.22), 0.35, 0.9)
truss_m = mat('truss', (0.1, 0.1, 0.11), 0.4, 0.9)
lens_m = mat('lens', (1, 1, 1), 0.3, emit=(1.0, 0.95, 0.85), emit_k=25)
wall_m = mat('void', (0.006, 0.006, 0.008), 0.9)
body_m = mat('silhouette', (0.03, 0.03, 0.036), 0.8)
head_m = mat('silhead', (0.07, 0.055, 0.05), 0.7)
banner_m = mat('banner', (0.2, 0.2, 0.2), 0.8)
screen_m = mat('screen', (0.05, 0.05, 0.08), 0.4, emit=(0.15, 0.2, 0.4), emit_k=1.5)
beam_m = mat('beam', (1, 1, 1), 1.0)

room, people, swap, beams = [], [], [], []

# ---------- 바닥·무대 ----------
room.append(mesh_obj('floor', [(-16, -12, -0.45), (16, -12, -0.45), (16, 18, -0.45), (-16, 18, -0.45)], [(0, 1, 2, 3)], floor_m))
# 둥근 무대: 위판(z=0)과 옆면, 가장자리 빛 띠, 두 단 계단
RX, RY = 4.6, 3.6
def ellipse(rx, ry, n=64): return [(rx * math.cos(2 * math.pi * i / n), ry * math.sin(2 * math.pi * i / n)) for i in range(n)]
top = ellipse(RX, RY)
room.append(mesh_obj('stagetop', [(x, y, 0) for x, y in top], [tuple(range(len(top)))], stage_m))
def band(name, pts_in, pts_out, z0, z1, m):
    vs, fs = [], []
    n = len(pts_in)
    for (x, y) in pts_out: vs += [(x, y, z0), (x, y, z1)]
    for i in range(n):
        a, b = i * 2, ((i + 1) % n) * 2
        fs.append((a, b, b + 1, a + 1))
    return mesh_obj(name, vs, fs, m)
room.append(band('stageside', top, top, -0.45, -0.02, step_m))
room.append(band('stageled', top, ellipse(RX + 0.005, RY + 0.005), -0.03, 0.0, edge_m))
for k, (ex, z) in enumerate([(0.5, -0.15), (1.0, -0.3)]):
    o = ellipse(RX + ex, RY + ex)
    room.append(mesh_obj(f'step{k}', [(x, y, z) for x, y in o], [tuple(range(len(o)))], step_m))
    room.append(band(f'stepside{k}', o, o, -0.45, z, step_m))

# ---------- 뒤쪽 LED 스크린 + 어두운 벽 ----------
room.append(mesh_obj('backwall', [(-16, 17.5, -0.45), (16, 17.5, -0.45), (16, 17.5, 11), (-16, 17.5, 11)], [(0, 1, 2, 3)], wall_m))
scr = mesh_obj('screen', [(-5.6, 9.6, 2.4), (5.6, 9.6, 2.4), (5.6, 9.6, 8.6), (-5.6, 9.6, 8.6)], [(0, 1, 2, 3)], screen_m)
scr.data.uv_layers.new(name='UVMap')
for li, uv in zip(scr.data.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]): scr.data.uv_layers[0].data[li.index].uv = uv
swap.append(scr)
room.append(prim('cube', 'screenframe', loc=(0, 9.7, 5.5), scale=(5.8, 0.08, 3.3), m=truss_m))
for k, x in enumerate((-8.2, 8.2)):
    b = mesh_obj(f'banner_{k}', [(x - 1.1, 9.6, 8.6), (x + 1.1, 9.6, 8.6), (x + 1.1, 9.6, 2.0), (x - 1.1, 9.6, 2.0)], [(0, 1, 2, 3)], banner_m)
    b.data.uv_layers.new(name='UVMap')
    for li, uv in zip(b.data.loops, [(0, 1), (1, 1), (1, 0), (0, 0)]): b.data.uv_layers[0].data[li.index].uv = uv
    swap.append(b)

# ---------- 관중석: 뒤(스크린 아래 양옆)와 좌우, 4단 ----------
def bleacher(cx, cy, length, yaw, rows=4, name='bl'):
    objs, ppl = [], []
    c, s = math.cos(yaw), math.sin(yaw)
    tr = lambda u, v: (cx + u * c - v * s, cy + u * s + v * c)
    for r in range(rows):
        z = -0.45 + 0.42 * (r + 1)
        u0, v0 = 0, r * 0.85
        x, y = tr(u0, v0 + 0.42)
        o = prim('cube', f'{name}_r{r}', loc=(x, y, (z - 0.45) / 2 - 0.0), scale=(length / 2, 0.43, (z + 0.45) / 2), rot=(0, 0, yaw), m=seat_m)
        objs.append(o)
        n = int(length / 0.62)
        for i in range(n):
            if (i * 7 + r * 3) % 9 == 0: continue  # 빈자리 조금
            u = -length / 2 + 0.31 + i * 0.62
            px, py = tr(u, v0 + 0.5)
            parts = person(f'{name}{r}_{i}', px, py, yaw, body_m, head_m, seated=True, scale=0.95)
            for p in parts: p.location.z += z - 0.46
            ppl += parts
    x, y = tr(0, -0.1)
    objs.append(prim('cube', f'{name}_rail', loc=(x, y, -0.45 + 1.0), scale=(length / 2, 0.02, 0.02), rot=(0, 0, yaw), m=rail_m))
    return objs, ppl

for (cx, cy, ln, yaw, nm) in [(-9.5, 6.5, 7.0, 0.0, 'bb1'), (9.5, 6.5, 7.0, 0.0, 'bb2'),
                              (-9.0, -0.5, 9.0, math.pi / 2, 'bl'), (9.0, -0.5, 9.0, -math.pi / 2, 'br')]:
    o, p = bleacher(cx, cy, ln, yaw, name=nm)
    room += o; people += p

# ---------- 조명 링 + 실제 스폿 + 빛줄기(가짜 볼륨) ----------
ring_pts = ellipse(5.6, 4.8, 48)
room.append(tube_along('ring', ring_pts, 7.2, 0.08, truss_m))
for i in range(10):
    a = 2 * math.pi * i / 10
    lx, ly = 5.6 * math.cos(a), 4.8 * math.sin(a)
    room.append(prim('cyl', 'lamp', loc=(lx, ly, 7.0), scale=(0.16, 0.16, 0.22), m=lens_m, vertices=12))
    sp = bpy.data.lights.new('spot', 'SPOT'); sp.energy = 1400; sp.spot_size = math.radians(34); sp.spot_blend = 0.4
    sp.color = (1.0, 0.95, 0.86); sp.shadow_soft_size = 0.2
    lo = bpy.data.objects.new('spot', sp); link(lo); lo.location = (lx, ly, 6.9)
    d = Vector((0, 0, 0.8)) - Vector(lo.location); lo.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    # 빛줄기 원뿔(굽지 않음, 게임에서 가산 혼합)
    bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=0.12, radius2=1.3, depth=d.length * 0.92, end_fill_type='NOTHING')
    cone = bpy.context.active_object; cone.name = 'beam'
    cone.location = Vector(lo.location) + d * 0.46
    cone.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    cone.data.materials.append(beam_m); beams.append(cone)
for (x, y, e) in [(0, 0, 220), (-9, 3, 200), (9, 3, 200), (0, 8, 160)]:
    ar = bpy.data.lights.new('fill', 'AREA'); ar.energy = e; ar.size = 5; ar.color = (0.7, 0.78, 1.0)
    ao = bpy.data.objects.new('fill', ar); link(ao); ao.location = (x, y, 9)

if PREVIEW_ONLY:
    for b in beams: b.hide_render = True
    preview(os.path.join(REPO, 'tests', 'shots', 'final_preview.jpg'), (0, -5.2, 2.4), (0, 4, 1.5), lens=22, samples=SAMPLES)
    sys.exit(0)

os.makedirs(os.path.join(REPO, 'assets_src', 'env'), exist_ok=True)
for b in beams: b.hide_render = True
R = join(room, 'final_room'); uv_unwrap(R, 0.002)
Pp = join(people, 'final_people'); uv_unwrap(Pp, 0.004)
bake_lightmap(R, SIZE, 'final_room', 1.0, os.path.join(REPO, 'assets_src', 'env', 'final_room.png'))
bake_lightmap(Pp, SIZE // 2, 'final_people', 1.0, os.path.join(REPO, 'assets_src', 'env', 'final_people.png'))
B = join(beams, 'final_beams')
decimate(Pp, 0.4)
export_glb([R, Pp, B] + swap, os.path.join(OUT_DIR, 'final_stage.glb'), 78, normals=False)
