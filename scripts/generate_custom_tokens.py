"""
Genera y exporta 4 fichas 3D personalizadas para Monopoly Creator:
  cadena.glb  · esfera plateada con púas, cadena de eslabones y cruz arriba
  rubik.glb   · cubo 3x3x3 con cuerpo negro biselado y 54 pegatinas redondeadas
  chuyin.glb  · muñeco estilo "vinyl toy": gorro con bandas y cruz, overol, botas y arma de juguete con llama emisiva
  caballo.glb · caballo encabritado, simétrico en X, con jinete de azul claro y brazo levantado

Son diseños ORIGINALES inspirados en las referencias (no copias de obras ni de personajes existentes).

USO (sin internet, sin archivos externos):
  · Con Blender instalado:   blender --background --python scripts/generate_custom_tokens.py
  · Con el módulo bpy (pip): python scripts/generate_custom_tokens.py
  · Dentro de Blender (un clic): pestaña Scripting → abrir este archivo → "Run Script"
Opcional:  ... -- --out ruta/de/salida   (por defecto: public/models junto a la raíz del proyecto)

Convenciones: unidades arbitrarias (el juego normaliza el tamaño), pieza centrada en X=0 e Y=0, base apoyada
en Z=0, frente hacia -Y de Blender (= +Z en glTF, que usa +Y arriba). Materiales PBR sencillos, menos de 300 KB por pieza.
"""
import math
import os
import sys

import bpy  # debe importarse antes que bmesh (con el módulo pip)
import bmesh
from mathutils import Vector

# ───────────────────────── utilidades ─────────────────────────


def argv_out():
    if "--" in sys.argv:
        a = sys.argv[sys.argv.index("--") + 1:]
        if "--out" in a:
            return a[a.index("--out") + 1]
    here = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.getcwd()
    return os.path.normpath(os.path.join(here, "..", "public", "models"))


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


_mats = {}


def mat(name, color, metallic=0.0, rough=0.5, emission=None, strength=0.0):
    key = (name,)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    if emission:
        b.inputs["Emission Color"].default_value = (*emission, 1.0)
        b.inputs["Emission Strength"].default_value = strength
    _mats[key] = m
    return m


def hexc(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    srgb = lambda v: ((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92  # noqa: E731
    return tuple(srgb(v) for v in c)


class Part:
    """Acumula mallas de un token y las une en un solo objeto al final."""

    def __init__(self):
        self.objs = []

    def _add(self, obj, material, smooth=True):
        obj.data.materials.append(material)
        if smooth:
            for p in obj.data.polygons:
                p.use_smooth = True
        self.objs.append(obj)
        return obj

    def sphere(self, loc, r, material, scale=(1, 1, 1), seg=16, rings=10, rot=(0, 0, 0)):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=r, location=loc, rotation=rot)
        o = bpy.context.object
        o.scale = scale
        return self._add(o, material)

    def box(self, loc, size, material, rot=(0, 0, 0), bevel=0.0, smooth=False, segs=2):
        bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
        o = bpy.context.object
        o.scale = size
        bpy.ops.object.transform_apply(scale=True)
        if bevel > 0:
            m = o.modifiers.new("bevel", "BEVEL")
            m.width = bevel
            m.segments = segs
            m.limit_method = "NONE"
            bpy.ops.object.modifier_apply(modifier=m.name)
        return self._add(o, material, smooth)

    def cyl(self, loc, r, depth, material, rot=(0, 0, 0), seg=16, r2=None):
        if r2 is None:
            bpy.ops.mesh.primitive_cylinder_add(vertices=seg, radius=r, depth=depth, location=loc, rotation=rot)
        else:
            bpy.ops.mesh.primitive_cone_add(vertices=seg, radius1=r, radius2=r2, depth=depth, location=loc, rotation=rot)
        return self._add(bpy.context.object, material)

    def limb(self, a, b, ra, rb, material, seg=12):
        """Cono truncado entre dos puntos a (radio ra) y b (radio rb)."""
        a, b = Vector(a), Vector(b)
        d = b - a
        mid = (a + b) / 2
        bpy.ops.mesh.primitive_cone_add(vertices=seg, radius1=ra, radius2=rb, depth=d.length, location=mid)
        o = bpy.context.object
        o.rotation_mode = "QUATERNION"
        o.rotation_quaternion = d.to_track_quat("Z", "Y")
        return self._add(o, material)

    def torus(self, loc, major, minor, material, rot=(0, 0, 0), scale=(1, 1, 1), seg=16, minseg=8):
        bpy.ops.mesh.primitive_torus_add(location=loc, rotation=rot, major_radius=major, minor_radius=minor,
                                         major_segments=seg, minor_segments=minseg)
        o = bpy.context.object
        o.scale = scale
        return self._add(o, material)

    def finish(self, name, base_pad=0.0):
        """Une todo, centra en X/Y, apoya la base en Z=0 y deja el origen en la base."""
        bpy.ops.object.select_all(action="DESELECT")
        for o in self.objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = self.objs[0]
        bpy.ops.object.join()
        o = bpy.context.object
        o.name = name
        o.data.name = name
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        pts = [o.matrix_world @ v.co for v in o.data.vertices]
        mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        o.location = Vector((-(mn.x + mx.x) / 2, -(mn.y + mx.y) / 2, -mn.z))
        bpy.ops.object.transform_apply(location=True)
        # recorta la malla: fusiona vértices duplicados para ahorrar peso
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bm.to_mesh(o.data)
        bm.free()
        return o


def export(obj, out_dir, filename):
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    path = os.path.join(out_dir, filename)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, use_selection=True,
                              export_apply=True, export_materials="EXPORT", export_cameras=False, export_lights=False,
                              export_image_format="AUTO")
    kb = os.path.getsize(path) / 1024
    print(f"  {filename:<12} {kb:6.1f} KB  ·  {len(obj.data.polygons)} caras")
    assert kb < 300, f"{filename} supera 300 KB"
    return path


def mirror_x(p):
    return (-p[0], p[1], p[2])


# ───────────────────────── 1) cadena ─────────────────────────


def make_cadena():
    P = Part()
    silver = mat("plata", hexc("#cfd3d8"), 1.0, 0.22)
    dark = mat("plata_oscura", hexc("#8d939b"), 1.0, 0.35)
    eye = mat("ojo", hexc("#f2f4f6"), 0.0, 0.25)
    pupil = mat("pupila", hexc("#15181c"), 0.0, 0.3)
    R = 1.0
    cz = 0.55 + R  # centro de la esfera, sobre la peana
    # peana discreta
    P.cyl((0, 0, 0.08), 0.95, 0.16, dark, seg=32)
    P.cyl((0, 0, 0.24), 0.62, 0.16, dark, seg=32, r2=0.5)
    P.sphere((0, 0, cz), R, silver, seg=28, rings=18)

    # púas cónicas repartidas por una icosfera (simétricas); las 6 grandes salen en diagonal
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
    verts = [v.co.copy() for v in bm.verts]
    bm.free()
    for v in verts:
        if v.y < -0.35 and abs(v.x) < 0.75 and v.z > -0.5:  # deja libre la cara (frente = -Y)
            continue
        if v.z < -0.8:
            continue
        n = v.normalized()
        long_ = 0.62 if abs(n.z) < 0.6 else 0.42
        base = cz and Vector((0, 0, cz)) + n * (R - 0.05)
        tip = Vector((0, 0, cz)) + n * (R + long_)
        P.limb(base, tip, 0.17, 0.0, silver, seg=10)
    # 4 púas grandes en diagonal (como el dije original: dos arriba y dos abajo)
    for sx in (-1, 1):
        for sz in (-1, 1):
            n = Vector((sx * 0.8, 0.05, sz * 0.6)).normalized()
            P.limb(Vector((0, 0, cz)) + n * (R - 0.1), Vector((0, 0, cz)) + n * (R + 1.5), 0.3, 0.0, silver, seg=12)

    # cara estilizada: cejas, ojos y pupilas (hacia -Y)
    for sx in (-1, 1):
        P.sphere((sx * 0.36, -0.86, cz + 0.12), 0.2, eye, scale=(1, 0.5, 1.1), seg=14, rings=8)
        P.sphere((sx * 0.36, -0.95, cz + 0.1), 0.1, pupil, scale=(1, 0.5, 1), seg=10, rings=6)
        P.limb((sx * 0.6, -0.84, cz + 0.42), (sx * 0.15, -0.9, cz + 0.32), 0.07, 0.06, silver, seg=8)

    # cadena: eslabones alternos en un óvalo vertical sobre la esfera
    top = cz + R * 0.55
    links = 10
    cx, cz0 = 0.0, top + 0.95
    rx, rz = 0.55, 0.95
    for i in range(links):
        t = 2 * math.pi * i / links
        x, z = cx + rx * math.cos(t), cz0 + rz * math.sin(t)
        tangent = math.atan2(rz * math.cos(t), -rx * math.sin(t))  # dirección de la cadena en el plano XZ
        if i % 2 == 0:  # eslabón de frente
            P.torus((x, 0, z), 0.17, 0.065, silver, rot=(math.pi / 2, 0, 0), scale=(1.5, 1, 1), seg=14, minseg=6)
            # (el torus de eje Y queda "visto" de frente; se gira para seguir la tangente)
            P.objs[-1].rotation_euler = (math.pi / 2, tangent, 0)
        else:  # eslabón de canto
            P.torus((x, 0, z), 0.17, 0.065, silver, rot=(0, 0, 0), scale=(1.5, 1, 1), seg=14, minseg=6)
            P.objs[-1].rotation_euler = (0, -tangent, 0)
    # remache superior y cruz lisa
    zc = cz0 + rz + 0.1
    P.box((0, 0, zc + 0.12), (0.34, 0.22, 0.24), silver, bevel=0.05)
    P.box((0, 0, zc + 0.95), (0.2, 0.14, 1.5), silver, bevel=0.04)
    P.box((0, 0, zc + 1.28), (0.95, 0.14, 0.2), silver, bevel=0.04)
    return P.finish("cadena")


# ───────────────────────── 2) rubik ─────────────────────────


def make_rubik():
    P = Part()
    black = mat("negro", hexc("#101114"), 0.0, 0.45)
    cols = {
        "+z": mat("amarillo", hexc("#ffd500"), 0.0, 0.3),
        "-z": mat("blanco", hexc("#f4f4f4"), 0.0, 0.3),
        "+x": mat("rojo", hexc("#d4141c"), 0.0, 0.3),
        "-x": mat("naranja", hexc("#ff6a00"), 0.0, 0.3),
        "-y": mat("azul", hexc("#0a3fd4"), 0.0, 0.3),   # frente (-Y)
        "+y": mat("verde", hexc("#0c9a3c"), 0.0, 0.3),
    }
    S = 3.0  # lado del cubo
    # cuerpo biselado
    P.box((0, 0, S / 2), (S, S, S), black, bevel=0.1, smooth=False)
    c = S / 3
    st = c * 0.84  # lado del cuadro
    th = 0.07      # espesor (sobresale ligeramente)
    for i in range(3):
        for j in range(3):
            u = (i - 1) * c
            v = (j - 1) * c
            h = S / 2
            z0 = S / 2
            P.box((u, v, z0 + h + th / 2 - 0.02), (st, st, th), cols["+z"], bevel=0.05, segs=1)
            P.box((u, v, z0 - h - th / 2 + 0.02), (st, st, th), cols["-z"], bevel=0.05, segs=1)
            P.box((h + th / 2 - 0.02, u, z0 + v), (th, st, st), cols["+x"], bevel=0.05, segs=1)
            P.box((-h - th / 2 + 0.02, u, z0 + v), (th, st, st), cols["-x"], bevel=0.05, segs=1)
            P.box((u, h + th / 2 - 0.02, z0 + v), (st, th, st), cols["+y"], bevel=0.05, segs=1)
            P.box((u, -h - th / 2 + 0.02, z0 + v), (st, th, st), cols["-y"], bevel=0.05, segs=1)
    o = P.finish("rubik")
    # gira 45° para que una arista mire al frente, como en la referencia (dos caras visibles)
    o.rotation_euler = (0, 0, math.radians(45))
    bpy.ops.object.transform_apply(rotation=True)
    return o


# ───────────────────────── 3) chuyin (muñeco "vinyl toy") ─────────────────────────


def make_chuyin():
    P = Part()
    skin = mat("piel", hexc("#e9b896"), 0.0, 0.6)
    overol = mat("overol", hexc("#b8581f"), 0.0, 0.65)
    gorro = mat("gorro", hexc("#efe6d2"), 0.0, 0.9)
    banda = mat("banda", hexc("#cf2a2a"), 0.0, 0.7)
    negro = mat("negro", hexc("#14151a"), 0.1, 0.5)
    bota = mat("bota", hexc("#f2c200"), 0.0, 0.55)
    arma = mat("arma", hexc("#2a2c33"), 0.7, 0.35)
    llama1 = mat("llama_naranja", hexc("#ff7a10"), 0.0, 0.5, emission=hexc("#ff7a10"), strength=4.0)
    llama2 = mat("llama_amarilla", hexc("#ffd23a"), 0.0, 0.5, emission=hexc("#ffd23a"), strength=5.0)
    blanco = mat("blanco", hexc("#fafafa"), 0.0, 0.4)

    # peana
    P.cyl((0, 0, 0.07), 1.05, 0.14, negro, seg=32)
    # botas y piernas (sentado/acuclillado, ligeramente adelantado)
    for s in (-1, 1):
        P.box((s * 0.42, -0.25, 0.4), (0.5, 0.9, 0.5), bota, bevel=0.12, smooth=True)
        P.limb((s * 0.42, 0.05, 0.75), (s * 0.4, 0.15, 1.35), 0.27, 0.3, overol)
    # torso / overol
    P.sphere((0, 0.15, 1.75), 0.72, overol, scale=(1, 0.85, 1.0), seg=20, rings=12)
    P.box((0, -0.45, 1.8), (0.55, 0.06, 0.4), overol, bevel=0.03)  # peto
    P.box((0, -0.49, 1.8), (0.25, 0.03, 0.2), negro, bevel=0.01)  # insignia
    # brazos: el derecho (+x) sostiene el arma hacia el frente (-Y)
    for s in (-1, 1):
        P.limb((s * 0.7, 0.1, 2.0), (s * 0.85, -0.45, 1.75), 0.2, 0.17, overol)
        P.sphere((s * 0.85, -0.55, 1.72), 0.2, skin)
    # cabeza grande y gorro
    P.sphere((0, 0.0, 2.9), 0.95, skin, scale=(1, 0.95, 0.95), seg=24, rings=14)
    P.sphere((0, 0.05, 3.15), 1.0, gorro, scale=(1, 0.95, 0.72), seg=24, rings=12)       # copa del gorro
    P.torus((0, 0.0, 3.0), 0.97, 0.13, gorro, scale=(1, 0.95, 1), seg=32, minseg=8)       # borde tejido
    P.torus((0, 0.05, 3.3), 0.92, 0.055, banda, scale=(1, 0.95, 1), seg=32, minseg=6)     # banda roja
    P.sphere((0, 0.1, 3.95), 0.2, gorro, seg=12, rings=8)                                  # pompón
    # cruz roja en la frente (generica, sobre el gorro)
    P.box((0, -0.92, 3.1), (0.12, 0.05, 0.42), banda, bevel=0.01)
    P.box((0, -0.92, 3.1), (0.34, 0.05, 0.12), banda, bevel=0.01)
    # rostro estilizado
    for s in (-1, 1):
        P.sphere((s * 0.33, -0.86, 2.88), 0.16, blanco, scale=(1, 0.5, 1.15), seg=12, rings=8)
        P.sphere((s * 0.33, -0.95, 2.88), 0.085, negro, scale=(1, 0.5, 1.15), seg=10, rings=6)
        P.sphere((s * 0.58, -0.78, 2.62), 0.16, mat("mejilla", hexc("#e58a7d"), 0.0, 0.7), scale=(1, 0.4, 0.8), seg=10, rings=6)
    P.limb((-0.2, -0.93, 2.5), (0.2, -0.93, 2.5), 0.045, 0.045, negro, seg=8)           # boca
    # arma de juguete + llama emisiva hacia el frente (-Y)
    gx, gz = 0.85, 1.75
    P.box((gx, -0.95, gz), (0.22, 1.0, 0.24), arma, bevel=0.04)
    P.box((gx, -0.55, gz - 0.28), (0.18, 0.2, 0.34), arma, bevel=0.03)
    P.cyl((gx, -1.6, gz), 0.1, 0.5, arma, rot=(math.pi / 2, 0, 0), seg=12)
    # llama: dos conos emisivos concéntricos
    P.limb((gx, -1.85, gz), (gx, -3.6, gz + 0.1), 0.05, 0.38, llama1, seg=14)
    P.limb((gx, -1.85, gz), (gx, -3.2, gz + 0.08), 0.03, 0.2, llama2, seg=12)
    return P.finish("chuyin")


# ───────────────────────── 4) caballo (simétrico en X) ─────────────────────────


def make_caballo():
    P = Part()
    pelo = mat("pelaje", hexc("#9a4a22"), 0.0, 0.65)
    pelo2 = mat("crin", hexc("#4a2210"), 0.0, 0.7)
    casco = mat("casco", hexc("#26211d"), 0.1, 0.5)
    azul = mat("ropa_azul", hexc("#8fb6e0"), 0.0, 0.7)
    piel = mat("piel", hexc("#e0b394"), 0.0, 0.6)
    silla = mat("silla", hexc("#5b3a1e"), 0.0, 0.6)
    base = mat("peana", hexc("#3a3a40"), 0.2, 0.6)

    # peana
    P.box((0, 0, 0.1), (2.6, 3.6, 0.2), base, bevel=0.1, smooth=True)
    # Todo el volumen es simétrico respecto del plano X=0: las piezas pares se crean con +x y -x.
    # Cuerpo inclinado (encabritado): pecho arriba-delante (-Y), grupa abajo-atrás (+Y)
    chest = Vector((0, -0.55, 2.55))
    rump = Vector((0, 0.95, 1.55))
    P.limb(rump, chest, 0.62, 0.7, pelo, seg=20)
    P.sphere(tuple(chest), 0.72, pelo, seg=18, rings=12)
    P.sphere(tuple(rump), 0.66, pelo, seg=18, rings=12)
    # cuello y cabeza
    neck_b, neck_t = Vector((0, -0.6, 2.7)), Vector((0, -1.1, 3.75))
    P.limb(neck_b, neck_t, 0.46, 0.3, pelo, seg=16)
    P.sphere(tuple(neck_t), 0.3, pelo)
    head_b, head_t = neck_t + Vector((0, -0.05, 0.12)), neck_t + Vector((0, -0.75, 0.15))
    P.limb(head_b, head_t, 0.28, 0.2, pelo, seg=14)
    P.sphere(tuple(head_t), 0.2, pelo, seg=12, rings=8)
    for s in (-1, 1):  # orejas, ojos, ollares
        P.limb((s * 0.15, -1.1, 4.0), (s * 0.2, -1.05, 4.38), 0.08, 0.0, pelo, seg=8)
        P.sphere((s * 0.22, -1.35, 3.95), 0.05, casco, seg=8, rings=6)
        P.sphere((s * 0.09, -1.86, 3.92), 0.045, casco, seg=8, rings=6)
    # crin (cuello) y cola
    P.limb((0, -0.35, 3.9), (0, 0.15, 2.85), 0.09, 0.13, pelo2, seg=10)
    P.limb(tuple(rump + Vector((0, 0.5, 0.2))), (0, 1.9, 0.55), 0.17, 0.05, pelo2, seg=10)
    P.limb((0, 1.9, 0.55), (0, 1.7, 0.1), 0.05, 0.03, pelo2, seg=8)
    # patas delanteras levantadas (flexionadas) y traseras apoyadas
    for s in (-1, 1):
        sh = Vector((s * 0.38, -0.8, 2.3))
        kn = Vector((s * 0.45, -1.55, 2.75))
        ho = Vector((s * 0.5, -1.7, 2.0))
        P.limb(sh, kn, 0.24, 0.17, pelo, seg=10)
        P.limb(kn, ho, 0.16, 0.12, pelo, seg=10)
        P.sphere(tuple(ho + Vector((0, -0.02, -0.07))), 0.15, casco, scale=(1, 1.1, 0.8), seg=10, rings=6)
        hip = Vector((s * 0.4, 1.1, 1.6))
        hk = Vector((s * 0.5, 0.45, 0.95))
        hf = Vector((s * 0.5, 0.85, 0.28))
        P.limb(hip, hk, 0.3, 0.19, pelo, seg=10)
        P.limb(hk, hf, 0.17, 0.12, pelo, seg=10)
        P.sphere((s * 0.5, 0.88, 0.2), 0.16, casco, scale=(1, 1.2, 0.8), seg=10, rings=6)
    # silla y jinete (centrado, inclinado hacia atrás)
    P.box((0, 0.1, 2.22), (0.95, 0.9, 0.16), silla, bevel=0.05, smooth=True)
    P.limb((0, 0.15, 2.4), (0, 0.2, 3.35), 0.34, 0.3, azul, seg=14)       # torso
    P.sphere((0, 0.2, 3.75), 0.25, piel, seg=14, rings=10)                # cabeza
    for s in (-1, 1):
        P.limb((s * 0.2, 0.1, 2.35), (s * 0.55, -0.55, 2.0), 0.16, 0.12, azul, seg=10)   # muslos
        P.limb((s * 0.55, -0.55, 2.0), (s * 0.58, -0.45, 1.45), 0.12, 0.1, azul, seg=10)  # piernas
    # brazo derecho levantado (+x) y el izquierdo sujetando las riendas (-x)
    P.limb((0.3, 0.2, 3.25), (0.62, 0.1, 4.0), 0.12, 0.1, azul, seg=10)
    P.limb((0.62, 0.1, 4.0), (0.7, 0.05, 4.55), 0.1, 0.09, azul, seg=10)
    P.sphere((0.7, 0.05, 4.65), 0.1, piel)
    P.limb((-0.3, 0.2, 3.2), (-0.45, -0.4, 2.9), 0.12, 0.1, azul, seg=10)
    P.limb((-0.45, -0.4, 2.9), (-0.25, -0.95, 3.2), 0.1, 0.08, azul, seg=10)
    P.limb((-0.25, -0.95, 3.2), (0, -1.05, 3.7), 0.015, 0.015, silla, seg=6)  # rienda
    return P.finish("caballo")


# ───────────────────────── principal ─────────────────────────


def main():
    out = argv_out()
    print(f"Exportando a: {out}")
    for name, fn in (("cadena", make_cadena), ("rubik", make_rubik), ("chuyin", make_chuyin), ("caballo", make_caballo)):
        reset_scene()
        _mats.clear()
        obj = fn()
        export(obj, out, f"{name}.glb")
    print("Listo.")


if __name__ == "__main__":
    main()
