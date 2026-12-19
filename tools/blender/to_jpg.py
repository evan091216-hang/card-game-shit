# PNG → JPG(품질 88) 변환. 실행: blender -b --python tools/blender/to_jpg.py -- <in.png> <out.jpg> [...]
import bpy, sys
a = sys.argv[sys.argv.index('--') + 1:]
sc = bpy.context.scene
sc.render.image_settings.file_format = 'JPEG'
sc.render.image_settings.quality = 88
try: sc.view_settings.view_transform = 'Standard'
except Exception: pass
for i in range(0, len(a), 2):
    img = bpy.data.images.load(a[i])
    img.save_render(a[i + 1], scene=sc)
    print('저장:', a[i + 1])
