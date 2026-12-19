# 아트 디렉션 테스트 렌더: 같은 테이블 장면을 스타일별 재질·조명으로 렌더한다.
# 실행: blender -b --python tools/blender/art_test.py -- <style> <out.png> [samples] [width]
#   style: montecarlo | vegas | noir
import bpy, sys, math, os
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
STYLE = argv[0] if argv else 'montecarlo'
OUT = argv[1] if len(argv) > 1 else '/tmp/art.png'
SAMPLES = int(argv[2]) if len(argv) > 2 else 32
WIDTH = int(argv[3]) if len(argv) > 3 else 960
HERE = os.path.dirname(os.path.abspath(__file__))
HDRI_DIR = os.path.join(HERE, '..', '..', 'assets_src', 'hdri')

S = {
    'montecarlo': dict(  # 클래식 몬테카를로: 숲초록 펠트, 마호가니, 황동, 아이보리, 따뜻한 텅스텐
        felt=(0.012, 0.075, 0.038), rail=(0.055, 0.022, 0.012), rail_rough=0.42,
        wood=((0.16, 0.045, 0.02), (0.07, 0.016, 0.007)), metal=(0.95, 0.72, 0.38), metal_rough=0.3,
        line=(0.85, 0.68, 0.36),
        chips=[(0.92, 0.88, 0.78), (0.42, 0.05, 0.06), (0.05, 0.10, 0.28), (0.05, 0.05, 0.05), (0.80, 0.60, 0.20)],
        back=(0.38, 0.04, 0.06), light=(1.0, 0.76, 0.52), power=300, spot=0.72, hdri='warm_bar_2k.hdr', hdri_s=0.16,
        led=None, haze=0.0, floor=(0.09, 0.025, 0.02)),
    'vegas': dict(  # 모던 라스베이거스 하이롤러: 짙은 로열블루 펠트, 검은 래커, 샴페인 골드, LED
        felt=(0.006, 0.018, 0.09), rail=(0.012, 0.012, 0.014), rail_rough=0.25,
        wood=((0.018, 0.018, 0.02), (0.008, 0.008, 0.01)), metal=(0.98, 0.86, 0.62), metal_rough=0.18,
        line=(0.95, 0.85, 0.6),
        chips=[(0.95, 0.95, 0.95), (0.85, 0.08, 0.12), (0.06, 0.45, 0.85), (0.08, 0.6, 0.3), (0.05, 0.05, 0.06)],
        back=(0.04, 0.04, 0.05), light=(1.0, 0.93, 0.85), power=380, spot=0.8, hdri='warm_restaurant_night_2k.hdr', hdri_s=0.22,
        led=(0.9, 0.55, 0.15), haze=0.0, floor=(0.02, 0.02, 0.03)),
    'noir': dict(  # 느와르 지하 클럽: 옥스블러드 펠트, 검은 가죽, 낡은 구리, 단일 펜던트, 연기
        felt=(0.075, 0.009, 0.011), rail=(0.018, 0.012, 0.010), rail_rough=0.55,
        wood=((0.05, 0.03, 0.018), (0.018, 0.010, 0.006)), metal=(0.80, 0.45, 0.30), metal_rough=0.42,
        line=(0.75, 0.55, 0.35),
        chips=[(0.78, 0.74, 0.64), (0.10, 0.10, 0.10), (0.30, 0.04, 0.04), (0.16, 0.20, 0.14), (0.55, 0.38, 0.18)],
        back=(0.06, 0.06, 0.07), light=(1.0, 0.70, 0.42), power=420, spot=0.62, hdri='warm_bar_2k.hdr', hdri_s=0.08,
        led=None, haze=0.09, floor=(0.02, 0.016, 0.014)),
}[STYLE]

# ---------- 기본 설정 ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = SAMPLES
sc.cycles.use_denoising = True
try: sc.cycles.denoiser = 'OPENIMAGEDENOISE'
except Exception: pass
sc.cycles.max_bounces = 6
sc.cycles.volume_bounces = 0
sc.render.resolution_x = WIDTH
sc.render.resolution_y = WIDTH * 9 // 16
sc.render.film_transparent = False
try: sc.view_settings.view_transform = 'AgX'
except Exception: pass
for lk in ('AgX - Medium High Contrast', 'Medium High Contrast'):
    try: sc.view_settings.look = lk; break
    except Exception: pass
sc.view_settings.exposure = -0.6
sc.render.image_settings.file_format = 'PNG'

def inp(node, names, val):
    for n in (names if isinstance(names, (list, tuple)) else [names]):
        if n in node.inputs:
            node.inputs[n].default_value = val
            return

def mat(name, color, rough=0.5, metal=0.0, sheen=0.0, coat=0.0, bump=0.0, bump_scale=60.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    inp(b, 'Base Color', (*color, 1)); inp(b, 'Roughness', rough); inp(b, 'Metallic', metal)
    if sheen: inp(b, ['Sheen Weight', 'Sheen'], sheen); inp(b, 'Sheen Roughness', 0.5); inp(b, 'Sheen Tint', (*[min(1, c * 3 + 0.1) for c in color], 1))
    if coat: inp(b, ['Coat Weight', 'Clearcoat'], coat); inp(b, ['Coat Roughness', 'Clearcoat Roughness'], 0.08)
    if bump:
        tex = nt.nodes.new('ShaderNodeTexNoise'); inp(tex, 'Scale', bump_scale); inp(tex, 'Detail', 8.0)
        bp = nt.nodes.new('ShaderNodeBump'); inp(bp, 'Strength', bump)
        nt.links.new(tex.outputs['Fac'], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
        # 거칠기에도 노이즈를 조금 섞는다(플라스틱처럼 매끈하지 않게)
        mr = nt.nodes.new('ShaderNodeMapRange'); inp(mr, 'To Min', rough * 0.85); inp(mr, 'To Max', min(1, rough * 1.15))
        nt.links.new(tex.outputs['Fac'], mr.inputs['Value']); nt.links.new(mr.outputs['Result'], b.inputs['Roughness'])
    return m

def wood_mat(name, c1, c2):
    m = mat(name, c1, rough=0.32, coat=0.6)
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.0, 1.0, 14.0)
    nz = nt.nodes.new('ShaderNodeTexNoise'); inp(nz, 'Scale', 3.0); inp(nz, 'Detail', 6.0)
    wv = nt.nodes.new('ShaderNodeTexWave'); wv.wave_type = 'RINGS'; inp(wv, 'Scale', 6.0); inp(wv, 'Distortion', 9.0); inp(wv, 'Detail', 4.0)
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (*c2, 1); ramp.color_ramp.elements[1].color = (*c1, 1)
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], wv.inputs['Vector'])
    nt.links.new(wv.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    return m

def chip_mat(name, base, stripe):
    """칩: 옆면 줄무늬(6칸) + 윗면 가장자리 링. 클리어코트."""
    m = mat(name, base, rough=0.38, coat=0.35)
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Object'], sep.inputs['Vector'])
    at = nt.nodes.new('ShaderNodeMath'); at.operation = 'ARCTAN2'
    nt.links.new(sep.outputs['Y'], at.inputs[0]); nt.links.new(sep.outputs['X'], at.inputs[1])
    mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = 3 / math.pi
    nt.links.new(at.outputs[0], mul.inputs[0])
    fr = nt.nodes.new('ShaderNodeMath'); fr.operation = 'FRACT'; nt.links.new(mul.outputs[0], fr.inputs[0])
    gt = nt.nodes.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = 0.8
    nt.links.new(fr.outputs[0], gt.inputs[0])
    # 반지름(정규화) → 가장자리 링
    ln = nt.nodes.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'
    cm = nt.nodes.new('ShaderNodeCombineXYZ'); nt.links.new(sep.outputs['X'], cm.inputs['X']); nt.links.new(sep.outputs['Y'], cm.inputs['Y'])
    nt.links.new(cm.outputs['Vector'], ln.inputs[0])
    ring = nt.nodes.new('ShaderNodeMath'); ring.operation = 'GREATER_THAN'; ring.inputs[1].default_value = 0.84 * CH_R
    nt.links.new(ln.outputs['Value'], ring.inputs[0])
    both = nt.nodes.new('ShaderNodeMath'); both.operation = 'MULTIPLY'
    nt.links.new(gt.outputs[0], both.inputs[0]); nt.links.new(ring.outputs[0], both.inputs[1])
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'
    mix.inputs['A'].default_value = (*base, 1); mix.inputs['B'].default_value = (*stripe, 1)
    nt.links.new(both.outputs[0], mix.inputs['Factor'])
    nt.links.new(mix.outputs['Result'], b.inputs['Base Color'])
    # 엠보싱 느낌의 미세 범프
    nz = nt.nodes.new('ShaderNodeTexNoise'); inp(nz, 'Scale', 400.0)
    bp = nt.nodes.new('ShaderNodeBump'); inp(bp, 'Strength', 0.08)
    nt.links.new(nz.outputs['Fac'], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    return m

def card_mat(name, back):
    """카드 뒷면: 흰 테두리 + 마름모 무늬. 카드지 약간 광택."""
    m = mat(name, back, rough=0.33, coat=0.15)
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['UV'], sep.inputs['Vector'])
    def edge(sock):
        a = nt.nodes.new('ShaderNodeMath'); a.operation = 'SUBTRACT'; a.inputs[0].default_value = 1.0
        nt.links.new(sock, a.inputs[1])
        mn = nt.nodes.new('ShaderNodeMath'); mn.operation = 'MINIMUM'
        nt.links.new(sock, mn.inputs[0]); nt.links.new(a.outputs[0], mn.inputs[1]); return mn
    ex, ey = edge(sep.outputs['X']), edge(sep.outputs['Y'])
    mn = nt.nodes.new('ShaderNodeMath'); mn.operation = 'MINIMUM'
    nt.links.new(ex.outputs[0], mn.inputs[0]); nt.links.new(ey.outputs[0], mn.inputs[1])
    bd = nt.nodes.new('ShaderNodeMath'); bd.operation = 'LESS_THAN'; bd.inputs[1].default_value = 0.07
    nt.links.new(mn.outputs[0], bd.inputs[0])
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, 0, math.radians(45)); mp.inputs['Scale'].default_value = (14, 20, 1)
    nt.links.new(tc.outputs['UV'], mp.inputs['Vector'])
    ck = nt.nodes.new('ShaderNodeTexChecker'); inp(ck, 'Scale', 1.0)
    ck.inputs['Color1'].default_value = (*back, 1)
    ck.inputs['Color2'].default_value = tuple(min(1, c * 1.9 + 0.02) for c in back) + (1,)
    nt.links.new(mp.outputs['Vector'], ck.inputs['Vector'])
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'
    mix.inputs['B'].default_value = (0.86, 0.84, 0.80, 1)
    nt.links.new(ck.outputs['Color'], mix.inputs['A']); nt.links.new(bd.outputs[0], mix.inputs['Factor'])
    nt.links.new(mix.outputs['Result'], b.inputs['Base Color'])
    return m

def add(obj, m):
    obj.data.materials.append(m)
    for p in obj.data.polygons: p.use_smooth = True
    return obj

# ---------- 테이블 ----------
R, TOP = 0.95, 0.78
bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=R, depth=0.03, location=(0, 0, TOP - 0.015))
felt = add(bpy.context.object, mat('felt', S['felt'], rough=0.95, sheen=0.25, bump=0.3, bump_scale=900.0))
for p in felt.data.polygons: p.use_smooth = False
bpy.ops.mesh.primitive_torus_add(major_radius=R + 0.035, minor_radius=0.065, major_segments=160, minor_segments=32, location=(0, 0, TOP + 0.02))
rail = add(bpy.context.object, mat('rail', S['rail'], rough=S['rail_rough'], sheen=0.15, bump=0.25, bump_scale=180.0))
rail.scale.z = 0.72
bpy.ops.mesh.primitive_torus_add(major_radius=R - 0.005, minor_radius=0.008, major_segments=160, minor_segments=12, location=(0, 0, TOP + 0.002))
add(bpy.context.object, mat('inlay', S['metal'], rough=S['metal_rough'], metal=1.0))
bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=R + 0.09, depth=0.09, location=(0, 0, TOP - 0.06))
add(bpy.context.object, wood_mat('apron', *S['wood']))
# 펠트에 인쇄된 베팅 라인(얇은 링)
bpy.ops.mesh.primitive_torus_add(major_radius=R * 0.62, minor_radius=0.0025, major_segments=160, minor_segments=6, location=(0, 0, TOP + 0.0005))
add(bpy.context.object, mat('line', S['line'], rough=0.7))
if S['led']:
    bpy.ops.mesh.primitive_torus_add(major_radius=R - 0.03, minor_radius=0.004, major_segments=160, minor_segments=8, location=(0, 0, TOP + 0.001))
    led = bpy.context.object; m = mat('led', (0, 0, 0)); b = m.node_tree.nodes['Principled BSDF']
    inp(b, ['Emission Color', 'Emission'], (*S['led'], 1)); inp(b, 'Emission Strength', 5.0); add(led, m)

# ---------- 칩 ----------
CH_R, CH_H = 0.0195, 0.0034
chip_mats = [chip_mat(f'chip{i}', c, (0.92, 0.90, 0.86) if sum(c) < 2.4 else (0.45, 0.05, 0.06)) for i, c in enumerate(S['chips'])]
import random
random.seed(7)
def stack(x, y, n, mi):
    for k in range(n):
        bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=CH_R, depth=CH_H, location=(x + random.uniform(-0.0012, 0.0012), y + random.uniform(-0.0012, 0.0012), TOP + CH_H / 2 + k * CH_H))
        o = bpy.context.object; o.rotation_euler.z = random.uniform(0, 6.28)
        bpy.ops.object.modifier_add(type='BEVEL'); o.modifiers[-1].width = 0.0008; o.modifiers[-1].segments = 2
        add(o, chip_mats[mi])
# 내 칩(앞쪽)
for i, (x, n) in enumerate([(-0.16, 12), (-0.115, 8), (-0.07, 15), (-0.025, 5)]):
    stack(x, -0.62, n, i % 5)
# 팟(가운데)
for (x, y, n, mi) in [(0.05, -0.05, 9, 1), (0.09, -0.02, 6, 2), (0.06, 0.02, 4, 4), (0.0, 0.0, 7, 0)]:
    stack(x, y, n, mi)
# 흩어진 칩
for (x, y, mi) in [(0.14, -0.1, 3), (-0.05, -0.08, 1), (0.12, 0.06, 0)]:
    stack(x, y, 1, mi)

# ---------- 카드 ----------
cm = card_mat('cardback', S['back'])
face = mat('cardface', (0.88, 0.86, 0.82), rough=0.3, coat=0.15)
CW, CHh = 0.063, 0.088
def card(x, y, rot, up=False):
    bpy.ops.mesh.primitive_plane_add(size=1, location=(x, y, TOP + 0.0006))
    o = bpy.context.object; o.scale = (CW, CHh, 1); o.rotation_euler.z = rot
    bpy.ops.object.transform_apply(scale=True)
    bpy.ops.object.modifier_add(type='SOLIDIFY'); o.modifiers[-1].thickness = 0.0004
    o.data.materials.append(face if up else cm)
    return o
for i in range(5):
    c = card(-0.17 + i * 0.07, 0.02, random.uniform(-0.02, 0.02), up=i < 3)
# 앞면 카드에 글자(A, K, 7)
for i, (t, red) in enumerate([('A', False), ('K', True), ('7', True)]):
    bpy.ops.object.text_add(location=(-0.17 + i * 0.07 - 0.024, 0.02 + 0.012, TOP + 0.0012))
    tx = bpy.context.object; tx.data.body = t; tx.data.size = 0.032; tx.data.extrude = 0.0001
    tx.data.materials.append(mat('ink' + t, (0.55, 0.03, 0.04) if red else (0.02, 0.02, 0.02), rough=0.4))
card(-0.05, -0.47, 0.18); c2 = card(0.0, -0.475, -0.08); c2.location.z += 0.0009  # 내 패 두 장(뒷면)

# ---------- 바닥·환경 ----------
bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
add(bpy.context.object, mat('floor', S['floor'], rough=0.85, bump=0.4, bump_scale=300.0))
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
wn = w.node_tree; bg = wn.nodes['Background']
hdri = os.path.join(HDRI_DIR, S['hdri'])
if os.path.exists(hdri):
    env = wn.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(hdri)
    mp = wn.nodes.new('ShaderNodeMapping'); tc = wn.nodes.new('ShaderNodeTexCoord')
    mp.inputs['Rotation'].default_value = (0, 0, math.radians(110))
    wn.links.new(tc.outputs['Generated'], mp.inputs['Vector']); wn.links.new(mp.outputs['Vector'], env.inputs['Vector'])
    wn.links.new(env.outputs['Color'], bg.inputs['Color'])
else:
    print('HDRI 없음:', hdri); bg.inputs['Color'].default_value = (0.02, 0.015, 0.01, 1)
bg.inputs['Strength'].default_value = S['hdri_s']

# ---------- 조명 ----------
def light(kind, loc, energy, color, size=0.3, rot=(0, 0, 0), spot=None):
    ld = bpy.data.lights.new(kind, kind); ld.energy = energy; ld.color = color
    if kind == 'AREA': ld.size = size
    if kind == 'SPOT': ld.spot_size = spot or 1.2; ld.spot_blend = 0.55; ld.shadow_soft_size = size
    o = bpy.data.objects.new(kind, ld); o.location = loc; o.rotation_euler = rot; sc.collection.objects.link(o)
    return o
light('SPOT', (0, -0.1, 2.25), S['power'], S['light'], size=0.18, spot=S['spot'])
light('AREA', (0.0, 1.9, 1.7), 40, (0.75, 0.82, 1.0), size=1.2, rot=(math.radians(-60), 0, 0))  # 뒤쪽 림
light('AREA', (-1.6, -1.2, 1.5), 6, S['light'], size=1.5, rot=(math.radians(55), 0, math.radians(-50)))  # 약한 채움
if S['haze']:
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 1.6)); hz = bpy.context.object; hz.scale = (1.6, 1.6, 1.6)
    hm = bpy.data.materials.new('haze'); hm.use_nodes = True; nt = hm.node_tree
    nt.nodes.remove(nt.nodes['Principled BSDF'])
    vs = nt.nodes.new('ShaderNodeVolumeScatter'); inp(vs, 'Density', S['haze']); inp(vs, 'Anisotropy', 0.4)
    nt.links.new(vs.outputs[0], nt.nodes['Material Output'].inputs['Volume']); hz.data.materials.append(hm)

# ---------- 카메라(앉은 플레이어 시점, 35mm) ----------
cd = bpy.data.cameras.new('cam'); cd.lens = 35
cd.dof.use_dof = True; cd.dof.aperture_fstop = 2.8
cam = bpy.data.objects.new('cam', cd); sc.collection.objects.link(cam); sc.camera = cam
cam.location = (0.0, -1.18, 1.16)
tgt = Vector((0.0, -0.12, TOP))
cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
cd.dof.focus_distance = (Vector((0.03, -0.1, TOP)) - cam.location).length

sc.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print('저장:', OUT)
