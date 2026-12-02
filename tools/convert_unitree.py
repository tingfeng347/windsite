"""Convert Unitree official URDF + CAD meshes into compact web GLB + kinematic JSON assets.

Source: https://github.com/unitreerobotics/unitree_ros
License: BSD 3-Clause, Copyright (c) HangZhou YuShu TECHNOLOGY CO.,LTD. (Unitree Robotics)

Produces:
  public/embodied/models/{g1,dex3,go2,b2}.glb
  src/embodied/models/kinematics/{g1,dex3,go2,b2}.json

Usage:
  tools/.venv/bin/python -I tools/convert_unitree.py /tmp/unitree_src/unitree_ros/robots
"""

import json
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import fast_simplification
import numpy as np
import trimesh

ROOT = Path(__file__).resolve().parent.parent
OUT_GLB = ROOT / "public" / "embodied" / "models"
OUT_JSON = ROOT / "src" / "embodied" / "models" / "kinematics"


def floats(s, n=3):
    if s is None:
        return [0.0] * n
    vals = [float(v) for v in s.split()]
    return vals + [0.0] * (n - len(vals))


def origin_matrix(el):
    if el is None:
        return np.eye(4)
    r, p, y = floats(el.get("rpy"))
    m = trimesh.transformations.euler_matrix(r, p, y, "sxyz")
    m[:3, 3] = floats(el.get("xyz"))
    return m


def resolve_mesh(robots_dir, pkg, filename):
    if filename.startswith("package://"):
        return robots_dir / filename[len("package://") :]
    return robots_dir / pkg / filename


def mesh_rgb(mesh):
    try:
        mat = mesh.visual.material
        c = getattr(mat, "main_color", None)
        if c is not None:
            return np.array(c[:3], dtype=float)
    except AttributeError:
        pass
    try:
        fc = mesh.visual.face_colors
        return fc[:, :3].mean(axis=0)
    except Exception:
        return np.array([180.0, 180.0, 180.0])


def decimate(mesh, target):
    mesh = mesh.copy()
    mesh.merge_vertices()
    n = len(mesh.faces)
    if n == 0 or n <= target:
        return mesh
    reduction = float(np.clip(1.0 - target / n, 0.01, 0.98))
    v, f = fast_simplification.simplify(
        mesh.vertices.astype(np.float32), mesh.faces.astype(np.int64), reduction
    )
    return trimesh.Trimesh(vertices=v, faces=f, process=False)


def split_by_face_mask(mesh, mask):
    idx_a = np.nonzero(mask)[0]
    idx_b = np.nonzero(~mask)[0]
    a = mesh.submesh([idx_a], append=True) if len(idx_a) else None
    b = mesh.submesh([idx_b], append=True) if len(idx_b) else None
    return a, b


def extract_visor_loop(head_mesh):
    """Sample the 3D perimeter of Unitree G1's recessed front visor for the cyan U-ring."""
    fc = head_mesh.triangles_center
    fn = head_mesh.face_normals
    mask = (
        (fc[:, 0] > 0.041)
        & (fc[:, 2] > 0.388)
        & (fc[:, 2] < 0.495)
        & (np.abs(fc[:, 1]) < 0.052)
        & (fn[:, 0] > 0.78)
    )
    vv = head_mesh.vertices[np.unique(head_mesh.faces[mask])]
    cz = 0.446
    va = np.arctan2(vv[:, 2] - cz, vv[:, 1])
    pts = []
    for deg in range(0, 360, 12):
        ang = np.radians(deg)
        diff = np.abs((va - ang + np.pi) % (2 * np.pi) - np.pi)
        cand = vv[diff < 0.16]
        if not len(cand):
            cand = vv[diff < 0.30]
        r = np.hypot(cand[:, 1], cand[:, 2] - cz)
        best = cand[np.argmax(r)].copy()
        # Inset slightly from outer bevel and offset +1.2mm along +X so tube sits flush on visor rim
        best[1] *= 0.94
        best[2] = cz + (best[2] - cz) * 0.94
        best[0] += 0.0014
        pts.append([round(float(c), 5) for c in best])
    return mask, pts


def classify_g1_parts(link_name, mesh):
    """Split & tag G1 STL meshes into authentic factory material roles + detachable armor."""
    if link_name == "head_link":
        mask, visor_loop = extract_visor_loop(mesh)
        visor_m, helmet_m = split_by_face_mask(mesh, mask)
        out = []
        if helmet_m is not None:
            out.append(("helmet", "obsidian", helmet_m, None))
        if visor_m is not None:
            out.append(("visor", "visor", visor_m, [0.06, 0.0, 0.01]))
        return out, {"visorLoop": visor_loop, "visorBar": [[0.0485, -0.026, 0.464], [0.0485, 0.026, 0.464]]}

    if link_name == "torso_link":
        front, rear, shell, core = [], [], [], []
        for p in mesh.split(only_watertight=False):
            if len(p.faces) < 12:
                continue
            lo, hi = p.bounds
            nf = len(p.faces)
            if 3800 <= nf <= 4600 and lo[0] >= -0.002:
                front.append(p)
            elif 3400 <= nf <= 4100 and hi[0] <= 0.003:
                rear.append(p)
            elif nf >= 8000:
                shell.append(p)
            else:
                core.append(p)
        out = []
        if shell:
            out.append(("shell", "pearl", trimesh.util.concatenate(shell), None))
        if front:
            out.append(("front", "pearl", trimesh.util.concatenate(front), [0.16, 0.0, 0.02]))
        if rear:
            out.append(("rear", "satin", trimesh.util.concatenate(rear), [-0.16, 0.0, 0.02]))
        if core:
            out.append(("core", "obsidian", trimesh.util.concatenate(core), None))
        return out, None

    if link_name in ("left_knee_link", "right_knee_link"):
        front, rods, cap, inner, outer = [], [], [], [], []
        for p in mesh.split(only_watertight=False):
            if len(p.faces) < 10:
                continue
            lo, hi = p.bounds
            nf = len(p.faces)
            if nf < 260 and abs(hi[2]) < 0.05:
                cap.append(p)
            elif 350 <= nf <= 650 and lo[0] > 0.01 and hi[2] < -0.12:
                rods.append(p)
            elif 2000 <= nf <= 3400 and lo[0] > 0.025:
                front.append(p)
            elif hi[0] < 0.026 and nf < 2500:
                inner.append(p)
            else:
                outer.append(p)
        side_y = 0.04 if "left" in link_name else -0.04
        out = []
        if outer:
            out.append(("outer", "pearl", trimesh.util.concatenate(outer), None))
        if front:
            out.append(("front", "pearl", trimesh.util.concatenate(front), [0.11, side_y, 0.0]))
        if rods:
            out.append(("rods", "chrome", trimesh.util.concatenate(rods), None))
        if cap:
            out.append(("cap", "obsidian", trimesh.util.concatenate(cap), None))
        if inner:
            out.append(("inner", "gunmetal", trimesh.util.concatenate(inner), None))
        return out, None

    if "hand_" in link_name:
        if any(k in link_name for k in ("thumb_2", "index_1", "middle_1")):
            pads, shells = [], []
            for p in mesh.split(only_watertight=False):
                if len(p.faces) < 10:
                    continue
                if len(p.faces) > 15000:
                    pads.append(p)
                else:
                    shells.append(p)
            out = []
            if shells:
                out.append(("shell", "gunmetal", trimesh.util.concatenate(shells), None))
            if pads:
                out.append(("pad", "tactile", trimesh.util.concatenate(pads), None))
            return out, None
        role = "gunmetal" if any(k in link_name for k in ("_0_", "thumb_1")) else "obsidian"
        return [("body", role, mesh, None)], None

    role_map = {
        "logo_link": "obsidian",
        "pelvis": "obsidian",
        "pelvis_contour_link": "gunmetal",
        "waist_yaw_link": "gunmetal",
        "waist_roll_link": "gunmetal",
        "left_hip_pitch_link": "obsidian",
        "right_hip_pitch_link": "obsidian",
        "left_ankle_pitch_link": "steel",
        "right_ankle_pitch_link": "steel",
        "left_ankle_roll_link": "obsidian",
        "right_ankle_roll_link": "obsidian",
        "left_shoulder_pitch_link": "gunmetal",
        "right_shoulder_pitch_link": "gunmetal",
        "left_wrist_roll_link": "obsidian",
        "right_wrist_roll_link": "obsidian",
    }
    role = role_map.get(link_name, "pearl")
    explode_dir = [0.09, 0.0, 0.02] if link_name == "logo_link" else None
    return [("body", role, mesh, explode_dir)], None


def convert_urdf(robots_dir, key, urdf_rel, pkg, budget, min_faces, max_faces, allowed_links=None, root_override=None):
    urdf_path = robots_dir / urdf_rel
    root = ET.parse(urdf_path).getroot()

    links = {}
    part_items = []
    extra_meta = {}

    for link in root.findall("link"):
        name = link.get("name")
        if allowed_links is not None and name not in allowed_links:
            continue
        links[name] = True
        for vis in link.findall("visual"):
            mesh_el = vis.find("geometry/mesh")
            if mesh_el is None:
                continue
            tf = origin_matrix(vis.find("origin"))
            path = resolve_mesh(robots_dir, pkg, mesh_el.get("filename"))
            if path.suffix.lower() == ".stl":
                m = trimesh.load(str(path), force="mesh", process=True)
                m.apply_transform(tf)
                if key in ("g1", "dex3"):
                    classified, meta = classify_g1_parts(name, m)
                    if meta:
                        extra_meta.update(meta)
                    if key == "dex3" and name in ("right_wrist_pitch_link", "right_wrist_yaw_link"):
                        classified = [(sub, "gunmetal", gm, ed) for sub, _, gm, ed in classified]
                    for sub, role, gm, ed in classified:
                        part_items.append((name, sub, role, gm, ed))
                else:
                    part_items.append((name, "body", "pearl", m, None))
            else:
                loaded = trimesh.load(str(path), force="scene", process=True)
                by_role = {}
                for geom in loaded.dump():
                    if not isinstance(geom, trimesh.Trimesh) or len(geom.faces) == 0:
                        continue
                    rgb = mesh_rgb(geom)
                    lum = float(np.dot(rgb / 255.0, [0.2126, 0.7152, 0.0722]))
                    if key == "go2":
                        role = "pearl" if lum > 0.35 else ("gunmetal" if "calf" in name and lum > 0.02 else "obsidian")
                    else:
                        role = "satin" if lum > 0.35 else "obsidian"
                    g = geom.copy()
                    g.apply_transform(tf)
                    by_role.setdefault(role, []).append(g)
                for role, gs in by_role.items():
                    part_items.append((name, role, role, trimesh.util.concatenate(gs), None))

    total_faces = sum(len(gm.faces) for _, _, _, gm, _ in part_items)
    ratio = min(1.0, budget / max(1, total_faces))

    scene = trimesh.Scene()
    mesh_index = {}
    out_faces = 0
    for name, sub, role, gm, explode_dir in part_items:
        part_min = 120 if len(gm.faces) < min_faces else min_faces
        target = int(np.clip(len(gm.faces) * ratio, part_min, max_faces))
        dm = decimate(gm, target)
        out_faces += len(dm.faces)
        node = f"{name}__{sub}__{role}"
        scene.add_geometry(dm, node_name=node, geom_name=node)
        entry = {"node": node, "role": role}
        if explode_dir is not None:
            entry["explode"] = explode_dir
        mesh_index.setdefault(name, []).append(entry)

    joints = []
    for j in root.findall("joint"):
        parent = j.find("parent").get("link")
        child = j.find("child").get("link")
        if parent not in links or child not in links:
            continue
        o = j.find("origin")
        a = j.find("axis")
        lim = j.find("limit")
        joints.append(
            {
                "name": j.get("name"),
                "type": j.get("type"),
                "parent": parent,
                "child": child,
                "xyz": [round(v, 6) for v in floats(o.get("xyz") if o is not None else None)],
                "rpy": [round(v, 6) for v in floats(o.get("rpy") if o is not None else None)],
                "axis": [round(v, 6) for v in floats(a.get("xyz"))] if a is not None else [1.0, 0.0, 0.0],
                "lower": round(float(lim.get("lower")), 5) if lim is not None and lim.get("lower") else None,
                "upper": round(float(lim.get("upper")), 5) if lim is not None and lim.get("upper") else None,
            }
        )

    children = {j["child"] for j in joints}
    roots = [n for n in links if n not in children]
    root_link = root_override or roots[0]

    OUT_GLB.mkdir(parents=True, exist_ok=True)
    OUT_JSON.mkdir(parents=True, exist_ok=True)

    glb = trimesh.exchange.gltf.export_glb(scene, include_normals=False)
    glb_path = OUT_GLB / f"{key}.glb"
    glb_path.write_bytes(glb)

    kin = {
        "robot": key,
        "source": "github.com/unitreerobotics/unitree_ros (BSD-3-Clause)",
        "urdf": urdf_rel,
        "root": root_link,
        "meshes": mesh_index,
        "joints": joints,
        **extra_meta,
    }
    (OUT_JSON / f"{key}.json").write_text(json.dumps(kin, ensure_ascii=False, separators=(",", ":")))
    print(f"[{key:4s}] parts={len(part_items):2d} faces {total_faces:7d} -> {out_faces:6d}  glb={len(glb)/1e6:.2f}MB  root={root_link}")


def main():
    robots_dir = Path(sys.argv[1]).resolve()
    # Clean old temporary *.raw.glb files if present
    for raw_f in OUT_GLB.glob("*.raw.glb"):
        raw_f.unlink()

    convert_urdf(
        robots_dir,
        key="g1",
        urdf_rel="g1_description/g1_29dof_with_hand_rev_1_0.urdf",
        pkg="g1_description",
        budget=135_000,
        min_faces=450,
        max_faces=10_000,
    )

    dex3_links = {
        "right_wrist_pitch_link",
        "right_wrist_yaw_link",
        "right_hand_palm_link",
        "right_hand_thumb_0_link",
        "right_hand_thumb_1_link",
        "right_hand_thumb_2_link",
        "right_hand_middle_0_link",
        "right_hand_middle_1_link",
        "right_hand_index_0_link",
        "right_hand_index_1_link",
    }
    convert_urdf(
        robots_dir,
        key="dex3",
        urdf_rel="g1_description/g1_29dof_with_hand_rev_1_0.urdf",
        pkg="g1_description",
        budget=48_000,
        min_faces=400,
        max_faces=9_000,
        allowed_links=dex3_links,
        root_override="right_wrist_pitch_link",
    )

    convert_urdf(
        robots_dir,
        key="go2",
        urdf_rel="go2_description/urdf/go2_description.urdf",
        pkg="go2_description",
        budget=65_000,
        min_faces=500,
        max_faces=24_000,
    )

    convert_urdf(
        robots_dir,
        key="b2",
        urdf_rel="b2_description/urdf/b2_description.urdf",
        pkg="b2_description",
        budget=75_000,
        min_faces=500,
        max_faces=28_000,
    )


if __name__ == "__main__":
    main()
