# 카드 라운지 캐릭터 생성기 (Blender 5.x + MPFB 2.0, MakeHuman CC0 에셋)
# 사용: blender -b --python make_char.py -- <설정.json> <출력폴더> [이름들...]
# 결과: <출력폴더>/<이름>.glb  (스킨 메시 + game_engine 뼈대 + ARKit 표정 모프) 와 미리보기 png
import bpy, sys, os, json, glob, math, time

from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService
from bl_ext.user_default.mpfb.services.faceservice import FaceService
from bl_ext.user_default.mpfb.services.exportservice import ExportService
from bl_ext.user_default.mpfb.services.locationservice import LocationService
from bl_ext.user_default.mpfb.services.objectservice import ObjectService

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
CFG = json.load(open(argv[0], encoding='utf-8'))
OUT = argv[1]
ONLY = set(a for a in argv[2:] if not a.startswith('--'))
DRY = '--dry' in argv
os.makedirs(OUT, exist_ok=True)
D = LocationService.get_user_data('')

# 게임에서 쓰는 표정 채널만 남긴다 (모프가 적을수록 파일이 작고 빠르다)
KEEP = ['eyeBlinkLeft', 'eyeBlinkRight', 'eyeWideLeft', 'eyeWideRight', 'eyeSquintLeft', 'eyeSquintRight',
        'browDownLeft', 'browDownRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight',
        'mouthSmileLeft', 'mouthSmileRight', 'mouthFrownLeft', 'mouthFrownRight', 'jawOpen', 'mouthPucker',
        'mouthPressLeft', 'mouthPressRight', 'mouthStretchLeft', 'mouthStretchRight', 'mouthRollLower',
        'mouthShrugUpper', 'noseSneerLeft', 'noseSneerRight', 'cheekSquintLeft', 'cheekSquintRight', 'mouthLeft', 'mouthRight']


def asset(kind, name, ext='.mhclo'):
    hits = glob.glob(os.path.join(D, kind, name, '*' + ext))
    if not hits:
        raise FileNotFoundError(kind + '/' + name)
    return hits[0]


def first(kind, ext='.mhclo'):
    return sorted(glob.glob(os.path.join(D, kind, '*', '*' + ext)))[0]


def clear():
    bpy.ops.wm.read_homefile(use_empty=True)


def build(c):
    clear()
    macro = TargetService.get_default_macro_info_dict()
    macro.update({k: c[k] for k in ('gender', 'age', 'muscle', 'weight', 'height', 'proportions') if k in c})
    macro['race'] = c.get('race', macro['race'])
    base = HumanService.create_human(macro_detail_dict=macro, feet_on_ground=True, scale=0.1)
    base.name = c['name']
    HumanService.set_character_skin(asset('skins', c['skin'], '.mhmat'), base, skin_type='GAMEENGINE')
    add = lambda path, kind, **kw: HumanService.add_mhclo_asset(path, base, asset_type=kind, subdiv_levels=0, material_type='MAKESKIN', **kw)
    add(asset('eyes', 'low-poly'), 'Eyes')
    add(asset('eyebrows', c.get('brows', 'eyebrow001')), 'Eyebrows')
    add(first('eyelashes'), 'Eyelashes')
    add(first('teeth'), 'Teeth')
    add(first('tongue'), 'Tongue')
    if c.get('hair'):
        add(asset('hair', c['hair']), 'Hair')
    for cl in c.get('clothes', []):
        add(asset('clothes', cl), 'Clothes')
    rig = HumanService.add_builtin_rig(base, 'game_engine')
    # 체형 타깃을 메시에 굳히고, 표정 채널만 새로 싣는다
    TargetService.bake_targets(base)
    FaceService.load_targets(base, load_microsoft_visemes=False, load_arkit_faceunits=True)
    keys = base.data.shape_keys.key_blocks
    for kb in list(keys):
        if kb.name != 'Basis' and TargetService.shapekey_name_to_expression_name(kb.name) not in KEEP and kb.name not in KEEP:
            base.shape_key_remove(kb)
    # MPFB는 뼈대 바로 아래 자식만 훑는데 눈썹·속눈썹·머리·옷은 몸 아래에 달려 있다.
    # 잠깐 몸을 뼈대에서 떼어(몸이 맨 위가 되게) 표정 모프를 옮긴 뒤 다시 붙인다.
    rp, mw = base.parent, base.matrix_world.copy()
    base.parent = None; base.matrix_world = mw
    FaceService.interpolate_targets(base)
    base.parent = rp; base.matrix_world = mw
    from bl_ext.user_default.mpfb.services.clothesservice import ClothesService
    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH' and ob != base:
            sk = ob.data.shape_keys
            print('CHILD', ob.name, 'parent=', ob.parent and ob.parent.name, 'keys=', len(sk.key_blocks) if sk else 0, 'mhclo=', ClothesService.find_clothes_absolute_path(ob))
    print('BASEKEYS', [k.name for k in base.data.shape_keys.key_blocks][:6], len(base.data.shape_keys.key_blocks))
    ExportService.bake_modifiers_remove_helpers(base, bake_masks=True, bake_subdiv=False, remove_helpers=True, also_proxy=False)
    return base, rig


def eye_color(c):
    # 눈 재질은 기본 갈색 그림을 쓴다: 그림 파일만 원하는 색으로 바꿔 끼운다
    want = c.get('eyes', 'brown')
    path = os.path.join(D, 'eyes', 'materials', want + '_eye.png')
    if want == 'brown' or not os.path.exists(path):
        return
    for img in bpy.data.images:
        if 'brown_eye' in img.name:
            img.filepath = path; img.reload(); img.name = want + '_eye'


def tint(c):
    # 옷 색을 캐릭터마다 바꾼다 (같은 정장도 다르게 보이도록)
    cols = c.get('colors', {})
    for ob in bpy.data.objects:
        if ob.type != 'MESH':
            continue
        for slot in ob.material_slots:
            m = slot.material
            if not m or not m.use_nodes:
                continue
            for key, rgb in cols.items():
                if key.lower() in ob.name.lower():
                    for n in m.node_tree.nodes:
                        if n.type == 'BSDF_PRINCIPLED':
                            img = next((l.from_node for l in m.node_tree.links if l.to_node == n and l.to_socket.name == 'Base Color' and l.from_node.type == 'TEX_IMAGE'), None)
                            if img:
                                mix = m.node_tree.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
                                mix.inputs[0].default_value = 1.0
                                m.node_tree.links.new(img.outputs['Color'], mix.inputs[6])
                                mix.inputs[7].default_value = (*rgb, 1)
                                m.node_tree.links.new(mix.outputs[2], n.inputs['Base Color'])
                            else:
                                n.inputs['Base Color'].default_value = (*rgb, 1)


def shrink_textures(limit):
    for img in bpy.data.images:
        if img.size[0] > limit or img.size[1] > limit:
            k = limit / max(img.size)
            img.scale(max(1, int(img.size[0] * k)), max(1, int(img.size[1] * k)))


def preview(c, path):
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x, sc.render.resolution_y = 600, 800
    world = bpy.data.worlds.new('w'); world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.03, 0.025, 0.02, 1); sc.world = world
    def light(name, loc, energy, col):
        L = bpy.data.lights.new(name, 'AREA'); L.energy = energy; L.color = col; L.size = 1.2
        o = bpy.data.objects.new(name, L); o.location = loc; sc.collection.objects.link(o)
        o.rotation_euler = (0, 0, 0)
        con = o.constraints.new('TRACK_TO'); con.target = head_target; con.track_axis = 'TRACK_NEGATIVE_Z'; con.up_axis = 'UP_Y'
    global head_target
    head_target = bpy.data.objects.new('ht', None); head_target.location = (0, 0, 1.55 * c.get('hscale', 1)); sc.collection.objects.link(head_target)
    light('key', (0.9, -1.4, 2.2), 120, (1, 0.86, 0.7))
    light('rim', (-1.0, 1.2, 2.0), 80, (0.6, 0.8, 1))
    light('fill', (-1.2, -1.3, 1.4), 25, (1, 0.9, 0.8))
    cam = bpy.data.cameras.new('cam'); cam.lens = 85
    co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
    co.location = (0, -1.55, 1.52)
    con = co.constraints.new('TRACK_TO'); con.target = head_target; con.track_axis = 'TRACK_NEGATIVE_Z'; con.up_axis = 'UP_Y'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def export(base, rig, path):
    # 장면에는 이 캐릭터 하나만 있다: 뼈대와 모든 메시(몸·눈·눈썹·속눈썹·이·혀·머리카락·옷)를 함께 내보낸다
    bpy.ops.object.select_all(action='DESELECT')
    for ob in bpy.context.scene.objects:
        if ob.type in ('MESH', 'ARMATURE'):
            ob.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=False,
                              export_morph=True, export_morph_normal=False, export_skins=True, export_animations=False,
                              export_image_format='WEBP', export_image_quality=82, export_yup=True, export_extras=False)


report = []
for c in CFG['characters']:
    if ONLY and c['name'] not in ONLY:
        continue
    t0 = time.time()
    base, rig = build(c)
    if DRY:
        continue
    eye_color(c)
    tint(c)
    shrink_textures(CFG.get('texture', 1024))
    stats = {'name': c['name'], 'objects': [], 'morphs': len(base.data.shape_keys.key_blocks) - 1 if base.data.shape_keys else 0}
    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH':
            stats['objects'].append([ob.name, len(ob.data.polygons), len(ob.data.vertices), [s.material.name for s in ob.material_slots if s.material]])
    stats['bones'] = len(rig.data.bones)
    stats['bone_names'] = [b.name for b in rig.data.bones]
    export(base, rig, os.path.join(OUT, c['name'] + '.glb'))
    if CFG.get('preview', True):
        preview(c, os.path.join(OUT, c['name'] + '_preview.png'))
    stats['sec'] = round(time.time() - t0, 1)
    stats['glb_kb'] = round(os.path.getsize(os.path.join(OUT, c['name'] + '.glb')) / 1024)
    report.append(stats)
    print('MADE', json.dumps({k: stats[k] for k in ('name', 'morphs', 'bones', 'sec', 'glb_kb')}))
json.dump(report, open(os.path.join(OUT, 'report.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
