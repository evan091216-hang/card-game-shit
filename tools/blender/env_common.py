# 대회 환경 공용: 스타디움 테이블·의자·실루엣 사람 만들기, 조명 굽기(라이트맵), GLB 내보내기
# Blender 5.x 헤드리스(CPU)용. env_*.py에서 import한다.
import bpy, bmesh, math, os, sys, random
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT_DIR = os.path.join(REPO, 'assets', 'env')
TAU = math.pi * 2


def args():
    return sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def reset(samples=128):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.max_bounces = 4
    sc.cycles.diffuse_bounces = 3
    sc.cycles.glossy_bounces = 1
    sc.cycles.transmission_bounces = 1
    sc.cycles.use_denoising = True
    try:
        sc.view_settings.view_transform = 'AgX'
    except Exception:
        pass
    w = bpy.data.worlds.new('world'); sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes.get('Background')
    bg.inputs[0].default_value = (0.004, 0.004, 0.006, 1); bg.inputs[1].default_value = 1.0
    random.seed(7)
    return sc


def mat(name, color, rough=0.6, metal=0.0, emit=None, emit_k=0.0, coat=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if coat:
        try: p.inputs['Coat Weight'].default_value = coat
        except Exception: pass
    if emit is not None:
        p.inputs['Emission Color'].default_value = (*emit, 1)
        p.inputs['Emission Strength'].default_value = emit_k
    return m


def noise_mat(name, c1, c2, scale=40.0, rough=0.7, bump=0.0, wave=False):
    """절차 무늬(카펫·나무·가죽): 굽기 때 색이 그대로 들어간다"""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes.get('Principled BSDF')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    tex = nt.nodes.new('ShaderNodeTexWave' if wave else 'ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value = scale
    if wave:
        tex.inputs['Distortion'].default_value = 6.0
    else:
        tex.inputs['Detail'].default_value = 6.0
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (*c1, 1); ramp.color_ramp.elements[1].color = (*c2, 1)
    nt.links.new(tc.outputs['Object'], tex.inputs['Vector'])
    nt.links.new(tex.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = rough
    if bump:
        b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = bump
        nt.links.new(tex.outputs['Fac'], b.inputs['Height']); nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
    return m


def link(obj, coll=None):
    (coll or bpy.context.scene.collection).objects.link(obj)
    return obj


def mesh_obj(name, verts, faces, m=None):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    o = bpy.data.objects.new(name, me); link(o)
    if m: o.data.materials.append(m)
    return o


def prim(kind, name, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), m=None, **kw):
    fn = {'cube': bpy.ops.mesh.primitive_cube_add, 'cyl': bpy.ops.mesh.primitive_cylinder_add,
          'sphere': bpy.ops.mesh.primitive_uv_sphere_add, 'cone': bpy.ops.mesh.primitive_cone_add,
          'plane': bpy.ops.mesh.primitive_plane_add, 'torus': bpy.ops.mesh.primitive_torus_add}[kind]
    fn(location=loc, rotation=rot, **kw)
    o = bpy.context.active_object; o.name = name; o.scale = scale
    if m: o.data.materials.append(m)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return o


# ---------- 스타디움(긴 사각형 + 양쪽 반원) ----------
def stadium_pts(L, W, n=24, inset=0.0):
    """XZ 평면(블렌더 XY) 외곽선. 긴 축 = X. inset만큼 안쪽으로"""
    r = W / 2 - inset; hx = L / 2 - W / 2
    pts = []
    for k in range(n + 1):  # 오른쪽 반원 (-90°→90°)
        a = -math.pi / 2 + math.pi * k / n
        pts.append((hx + math.cos(a) * r, math.sin(a) * r))
    for k in range(n + 1):  # 왼쪽 반원 (90°→270°)
        a = math.pi / 2 + math.pi * k / n
        pts.append((-hx + math.cos(a) * r, math.sin(a) * r))
    return pts


def ring_mesh(name, outer, inner, z0, z1, m):
    """두 외곽선 사이 띠(윗면) + 바깥 옆면"""
    n = len(outer); verts = []; faces = []
    for (x, y) in outer: verts.append((x, y, z1))
    for (x, y) in inner: verts.append((x, y, z1))
    for (x, y) in outer: verts.append((x, y, z0))
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
        faces.append((2 * n + i, 2 * n + j, j, i))
    return mesh_obj(name, verts, faces, m)


def tube_along(name, pts, z, radius, m, seg=10):
    """닫힌 외곽선을 따라 둥근 관(가죽 레일)"""
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for i, (x, y) in enumerate(pts): sp.points[i].co = (x, y, z, 1)
    sp.use_cyclic_u = True
    cu.bevel_depth = radius; cu.bevel_resolution = max(1, seg // 4); cu.fill_mode = 'FULL'
    o = bpy.data.objects.new(name, cu); link(o)
    o.data.materials.append(m)
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.convert(target='MESH')
    o.select_set(False)
    return o


def stadium_table(prefix, x=0.0, y=0.0, L=2.4, W=1.2, H=0.76, mats=None, n=20, felt_sep=False):
    """대회 테이블. 블렌더 좌표: X = 긴 축, Y = 깊이, Z = 위. 반환: 오브젝트 목록"""
    M = mats or {}
    objs = []
    outer = stadium_pts(L, W, n)
    felt_pts = stadium_pts(L, W, n, inset=0.12)
    wood_pts = stadium_pts(L, W, n, inset=0.07)
    # 펠트(채운 면)
    verts = [(px, py, H) for (px, py) in felt_pts] + [(0, 0, H)]
    c = len(felt_pts)
    faces = [(i, (i + 1) % c, c) for i in range(c)]
    felt = mesh_obj(prefix + '_felt', verts, faces, M.get('felt'))
    objs.append(felt)
    # 나무 띠(펠트와 레일 사이)
    objs.append(ring_mesh(prefix + '_wood', wood_pts, felt_pts, H - 0.01, H + 0.008, M.get('wood')))
    # 가죽 레일
    rail_pts = stadium_pts(L, W, n, inset=0.035)
    objs.append(tube_along(prefix + '_rail', rail_pts, H + 0.03, 0.06, M.get('rail')))
    # 앞치마(테이블 옆면)
    ap_out = stadium_pts(L, W, n, inset=0.02)
    ap_in = stadium_pts(L, W, n, inset=0.08)
    objs.append(ring_mesh(prefix + '_apron', ap_out, ap_in, H - 0.12, H - 0.0, M.get('apron')))
    # 받침 둘
    for sx in (-1, 1):
        objs.append(prim('cyl', f'{prefix}_ped{sx}', loc=(sx * (L / 2 - W / 2) * 0.7, 0, (H - 0.1) / 2), scale=(0.16, 0.16, (H - 0.1) / 2), m=M.get('metal'), vertices=16))
        objs.append(prim('cyl', f'{prefix}_foot{sx}', loc=(sx * (L / 2 - W / 2) * 0.7, 0, 0.02), scale=(0.42, 0.3, 0.02), m=M.get('metal'), vertices=20))
    for o in objs:
        o.location.x += x; o.location.y += y
    return objs


def stadium_seat_pts(L, W, count, out=0.42):
    """테이블 둘레(바깥으로 out) 위 자리: 딜러는 +Y 긴 변 가운데(뒤), 자리 0(나)은 -Y 가운데(앞)"""
    pts = stadium_pts(L + out * 2, W + out * 2, 40)
    # 둘레 길이로 고르게
    seg = [math.dist(pts[i], pts[(i + 1) % len(pts)]) for i in range(len(pts))]
    P = sum(seg)

    def at(s):
        s %= P; acc = 0
        for i, d in enumerate(seg):
            if acc + d >= s:
                t = (s - acc) / d; a = pts[i]; b = pts[(i + 1) % len(pts)]
                return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
            acc += d
        return pts[0]
    # stadium_pts는 오른쪽 반원 아래(-Y)에서 시작해 반시계로 돈다 → 앞 가운데(-Y, x=0)를 찾는다
    best = min(range(400), key=lambda k: abs(at(P * k / 400)[0]) + (0 if at(P * k / 400)[1] < 0 else 99))
    s0 = P * best / 400
    fr = {1: [0.5], 2: [0.33, 0.67], 3: [0.25, 0.4, 0.75], 4: [0.17, 0.36, 0.64, 0.83], 5: [0.15, 0.29, 0.415, 0.65, 0.82]}
    seats = [at(s0)] + [at(s0 + P * f) for f in fr.get(count - 1, [])]
    dealer = at(s0 + P * 0.5)
    return seats, dealer


def chair(name, x, y, yaw, m_seat, m_leg):
    objs = []
    objs.append(prim('cube', name + '_s', loc=(0, 0, 0.46), scale=(0.23, 0.23, 0.04), m=m_seat))
    objs.append(prim('cube', name + '_b', loc=(0, 0.21, 0.78), scale=(0.22, 0.04, 0.28), m=m_seat))
    objs.append(prim('cyl', name + '_l', loc=(0, 0, 0.22), scale=(0.03, 0.03, 0.22), m=m_leg, vertices=8))
    objs.append(prim('cyl', name + '_f', loc=(0, 0, 0.015), scale=(0.25, 0.25, 0.015), m=m_leg, vertices=12))
    for o in objs:
        o.location = Vector(o.location)
        v = o.location.copy(); c, s = math.cos(yaw), math.sin(yaw)
        o.location = Vector((x + v.x * c - v.y * s, y + v.x * s + v.y * c, v.z))
        o.rotation_euler.z = yaw
    return objs


def person(name, x, y, yaw, m_body, m_head, seated=True, scale=1.0):
    """저폴리 실루엣 사람(앉음/섬). 얼굴은 없다"""
    objs = []
    base = 0.46 if seated else 0.0
    torso_h = 0.58
    objs.append(prim('cyl', name + '_t', loc=(0, 0.02, base + 0.05 + torso_h / 2), scale=(0.19, 0.12, torso_h / 2), m=m_body, vertices=10))
    objs.append(prim('sphere', name + '_h', loc=(0, 0.0, base + torso_h + 0.2), scale=(0.1, 0.11, 0.12), m=m_head, segments=12, ring_count=8))
    objs.append(prim('cyl', name + '_n', loc=(0, 0.01, base + torso_h + 0.07), scale=(0.045, 0.045, 0.05), m=m_head, vertices=8))
    # 팔: 테이블 쪽으로 뻗음
    for sx in (-1, 1):
        objs.append(prim('cyl', f'{name}_a{sx}', loc=(sx * 0.2, -0.18, base + torso_h - 0.1), scale=(0.045, 0.045, 0.2), rot=(math.radians(70), 0, 0), m=m_body, vertices=8))
    if seated:
        for sx in (-1, 1):
            objs.append(prim('cyl', f'{name}_g{sx}', loc=(sx * 0.09, -0.2, base + 0.04), scale=(0.07, 0.07, 0.2), rot=(math.radians(90), 0, 0), m=m_body, vertices=8))
            objs.append(prim('cyl', f'{name}_c{sx}', loc=(sx * 0.09, -0.4, base / 2), scale=(0.055, 0.055, base / 2), m=m_body, vertices=8))
    else:
        for sx in (-1, 1):
            objs.append(prim('cyl', f'{name}_g{sx}', loc=(sx * 0.1, 0, 0.42), scale=(0.075, 0.075, 0.42), m=m_body, vertices=8))
    for o in objs:
        v = o.location.copy() * scale; c, s = math.cos(yaw), math.sin(yaw)
        o.location = Vector((x + v.x * c - v.y * s, y + v.x * s + v.y * c, v.z))
        o.rotation_euler.z += yaw
        o.scale = o.scale * scale
    return objs


# ---------- 굽기 ----------
def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    objs = [o for o in objs if o and o.type == 'MESH']
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    o = bpy.context.active_object; o.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return o


def uv_unwrap(o, margin=0.004):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    me = o.data
    while len(me.uv_layers): me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=margin, area_weight=1.0, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')


def bake_lightmap(o, size, name, exposure=1.0, out_png=None):
    """조명+색을 한 장에 굽는다(시점과 무관한 확산광 + 발광). 결과 재질은 'baked_<name>' 하나.
    인자에 reuse가 있고 out_png가 이미 있으면 굽지 않고 그 그림을 다시 쓴다(내보내기만 다시 할 때)"""
    if 'reuse' in args() and out_png and os.path.exists(out_png):
        out = bpy.data.images.load(out_png); out.name = name
        return _apply_baked(o, name, out)
    img = bpy.data.images.new(name + '_lin', size, size, float_buffer=True, alpha=False)
    for m in o.data.materials:
        if not m: continue
        nt = m.node_tree
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = img; n.select = True; nt.nodes.active = n
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    sc = bpy.context.scene
    sc.render.bake.margin = 6
    bpy.ops.object.bake(type='COMBINED', pass_filter={'EMIT', 'DIRECT', 'INDIRECT', 'DIFFUSE'}, margin=6)
    # 부드러운 톤매핑 + 감마 → 8비트 이미지
    px = np.array(img.pixels[:], dtype=np.float32).reshape(size, size, 4)
    rgb = px[..., :3] * exposure
    rgb = 1.0 - np.exp(-rgb * 1.6)          # 밝은 곳은 부드럽게 눌러 준다
    # 3x3 평균으로 잡티를 조금 줄인다(가장자리 margin 덕에 섬 밖으로 번지지 않음)
    pad = np.pad(rgb, ((1, 1), (1, 1), (0, 0)), mode='edge')
    rgb = sum(pad[dy:dy + size, dx:dx + size] for dy in range(3) for dx in range(3)) / 9.0
    rgb = np.clip(rgb, 0, 1) ** (1 / 2.2)
    out = bpy.data.images.new(name, size, size, alpha=False)
    out.pixels = np.concatenate([rgb, np.ones((size, size, 1), np.float32)], axis=2).ravel().tolist()
    if out_png:
        out.filepath_raw = out_png; out.file_format = 'PNG'; out.save()
    return _apply_baked(o, name, out)


def _apply_baked(o, name, out):
    # 재질 하나로 바꾼다
    bm = bpy.data.materials.new('baked_' + name); bm.use_nodes = True
    p = bm.node_tree.nodes.get('Principled BSDF')
    t = bm.node_tree.nodes.new('ShaderNodeTexImage'); t.image = out
    bm.node_tree.links.new(t.outputs['Color'], p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = 1.0
    o.data.materials.clear(); o.data.materials.append(bm)
    for poly in o.data.polygons: poly.material_index = 0
    return out


def decimate(o, ratio):
    """구운 뒤 정점 수 줄이기(UV는 보간으로 유지)"""
    md = o.modifiers.new('dec', 'DECIMATE'); md.ratio = ratio
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=md.name)


def export_glb(objs, path, quality=80, normals=True):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
              export_texcoords=True, export_normals=normals, export_materials='EXPORT', export_animations=False)
    try:
        bpy.ops.export_scene.gltf(**kw, export_image_format='WEBP', export_image_quality=quality)
    except TypeError:
        bpy.ops.export_scene.gltf(**kw, export_image_format='JPEG')
    print('EXPORTED', path, os.path.getsize(path) // 1024, 'KB')


def preview(path, cam_loc, look, lens=24, samples=24, res=(960, 540)):
    """확인용 렌더(굽기 결과를 직접 본다)"""
    sc = bpy.context.scene
    cam = bpy.data.objects.get('PreviewCam')
    if not cam:
        cd = bpy.data.cameras.new('PreviewCam'); cam = bpy.data.objects.new('PreviewCam', cd); link(cam)
    cam.data.lens = lens
    cam.location = cam_loc
    d = Vector(look) - Vector(cam_loc); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam
    sc.cycles.samples = samples
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.filepath = path
    sc.render.image_settings.file_format = 'JPEG'
    bpy.ops.render.render(write_still=True)
