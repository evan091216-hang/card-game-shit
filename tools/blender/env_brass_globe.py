# 로비 지구본 받침(황동): 자오선 고리(23.4° 기울기), 수평 고리(넓은 띠, 눈금), 네 개의 휜 다리, 가운데 기둥, 세 발 받침.
# 굽지 않는다(금속은 시점마다 반사가 달라야 하므로 게임의 환경광으로 그린다). 지구는 게임이 그린다(중심 높이 1.36m, 반지름 0.42m).
# 실행: blender -b --python tools/blender/env_brass_globe.py
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_common import *

reset(16)
brass = mat('brass', (0.78, 0.55, 0.24), 0.28, 1.0)
dark = mat('brass_dark', (0.35, 0.22, 0.09), 0.38, 1.0)
wood = noise_mat('globewood', (0.06, 0.025, 0.012), (0.14, 0.06, 0.025), scale=8, rough=0.4, wave=True)
C = 1.36       # 지구 중심 높이
R = 0.42
objs = []

def smooth(o):
    for p in o.data.polygons: p.use_smooth = True
    return o

# 자오선 고리: 지구를 둘러싼 반원보다 조금 큰 고리, 기울기 23.4°
bpy.ops.mesh.primitive_torus_add(major_radius=R + 0.045, minor_radius=0.012, major_segments=96, minor_segments=10, location=(0, 0, C), rotation=(math.pi / 2, math.radians(23.4), 0))
mer = smooth(bpy.context.active_object); mer.data.materials.append(brass); objs.append(mer)
# 축 끝 꼭지(남북)
ax = Vector((math.sin(math.radians(23.4)), 0, math.cos(math.radians(23.4))))
for sgn in (1, -1):
    p = Vector((0, 0, C)) + ax * (R + 0.05) * sgn
    o = prim('sphere', 'pin', loc=tuple(p), scale=(0.018, 0.018, 0.018), m=brass, segments=12, ring_count=8); objs.append(smooth(o))
# 수평 고리: 넓고 납작한 띠 + 안팎 테두리
bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=R + 0.11, depth=0.018, location=(0, 0, C))
hz = bpy.context.active_object
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.inset(thickness=0.055); bpy.ops.mesh.delete(type='FACE')
bpy.ops.object.mode_set(mode='OBJECT')
hz.data.materials.append(dark); objs.append(smooth(hz))
for rr in (R + 0.11, R + 0.055):
    bpy.ops.mesh.primitive_torus_add(major_radius=rr, minor_radius=0.007, major_segments=96, minor_segments=8, location=(0, 0, C + 0.009))
    t = smooth(bpy.context.active_object); t.data.materials.append(brass); objs.append(t)
# 눈금(수평 고리 위 작은 막대 72개)
for i in range(72):
    a = 2 * math.pi * i / 72; r0 = R + 0.06; L = 0.035 if i % 6 == 0 else 0.018
    o = prim('cube', 'tick', loc=((r0 + L / 2) * math.cos(a), (r0 + L / 2) * math.sin(a), C + 0.0105), scale=(L / 2, 0.0018, 0.0015), rot=(0, 0, a), m=brass)
    objs.append(o)
# 휜 다리 4개: 수평 고리에서 기둥 머리로
for k in range(4):
    a = math.pi / 4 + k * math.pi / 2
    pts = []
    for j in range(13):
        t = j / 12
        r = (R + 0.085) * (1 - t) + 0.06 * t + math.sin(math.pi * t) * 0.09
        z = C - 0.005 - t * (C - 0.78) - math.sin(math.pi * t) * 0.02
        pts.append(Vector((r * math.cos(a), r * math.sin(a), z)))
    cu = bpy.data.curves.new('leg', 'CURVE'); cu.dimensions = '3D'
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts): sp.points[i].co = (p.x, p.y, p.z, 1)
    cu.bevel_depth = 0.012; cu.bevel_resolution = 3; cu.fill_mode = 'FULL'
    o = bpy.data.objects.new('leg', cu); link(o); o.data.materials.append(brass)
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.convert(target='MESH'); o.select_set(False)
    objs.append(smooth(o))
# 기둥: 돌림 모양(라테)
prof = [(0.0, 0.80), (0.075, 0.80), (0.08, 0.78), (0.05, 0.75), (0.045, 0.6), (0.06, 0.52), (0.035, 0.42), (0.04, 0.3), (0.07, 0.24), (0.11, 0.2), (0.11, 0.17), (0.0, 0.17)]
verts, faces, n = [], [], 40
for (r, z) in prof:
    for i in range(n): a = 2 * math.pi * i / n; verts.append((r * math.cos(a), r * math.sin(a), z))
for j in range(len(prof) - 1):
    for i in range(n):
        a0, a1 = j * n + i, j * n + (i + 1) % n
        faces.append((a0, a1, a1 + n, a0 + n))
col = smooth(mesh_obj('column', verts, faces, brass)); objs.append(col)
# 세 발: 나무 다리 + 황동 발톱
for k in range(3):
    a = 2 * math.pi * k / 3 + math.pi / 2
    x0, y0 = 0.09 * math.cos(a), 0.09 * math.sin(a)
    x1, y1 = 0.42 * math.cos(a), 0.42 * math.sin(a)
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    ln = math.hypot(x1 - x0, y1 - y0)
    o = prim('cube', 'foot', loc=(mx, my, 0.12), scale=(ln / 2, 0.028, 0.05), rot=(0, math.radians(14), a), m=wood); objs.append(o)
    o = prim('sphere', 'claw', loc=(x1, y1, 0.035), scale=(0.04, 0.04, 0.035), m=brass, segments=14, ring_count=8); objs.append(smooth(o))

G = join(objs, 'brass_globe_stand')
for p in G.data.polygons: p.use_smooth = True
export_glb([G], os.path.join(OUT_DIR, 'brass_globe.glb'), 80)
