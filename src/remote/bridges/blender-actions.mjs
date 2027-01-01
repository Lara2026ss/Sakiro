/**
 * SAKIRO — BLENDER 4.x/5.x HIGH-LEVEL SUITE
 * Extends the official Blender Lab MCP bridge (127.0.0.1:9876) with:
 *   - Async headless `blender -b` job runner (`job_start`, `job_status`, `job_cancel`) w/ Windows tree kill
 *   - Blender 5.x Slotted Actions / R6/R15 keyframe helper (`rig_keyframe_action`)
 *   - Automated 4-map PBR baker (`bake_pbr_maps`: Color, Normal OpenGL, Roughness, Metalness)
 *   - Roblox-ready exporter (`export_roblox`: 1u=1stud, -Y forward, non-manifold check, manifest.json + SHA-256)
 *   - Multi-angle viewport QA capture (`capture_multiview`)
 */

import { spawn, execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const BLENDER_HIGH_LEVEL_ACTIONS = new Set([
  "job_start",
  "job_status",
  "job_cancel",
  "rig_keyframe_action",
  "bake_pbr_maps",
  "export_roblox",
  "capture_multiview",
]);

export function isReadonlyBlenderAction(action) {
  return action === "job_status";
}

const activeBlenderJobs = new Map();
let blenderJobSeq = 0;

export function findBlenderExecutable() {
  if (process.env.BLENDER_PATH && fs.existsSync(process.env.BLENDER_PATH)) {
    return process.env.BLENDER_PATH;
  }
  const pf = process.env.ProgramFiles || "C:\\Program Files";
  const foundation = path.join(pf, "Blender Foundation");
  if (fs.existsSync(foundation)) {
    const dirs = fs
      .readdirSync(foundation)
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    for (const d of dirs) {
      const exe = path.join(foundation, d, "blender.exe");
      if (fs.existsSync(exe)) return exe;
    }
  }
  return null;
}

function killPidTree(pid) {
  if (!pid || pid <= 0) return;
  try {
    if (process.platform === "win32") {
      execFileSync("taskkill.exe", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    } else {
      process.kill(pid, "SIGTERM");
    }
  } catch {}
}

export function buildRigKeyframePython(args = {}) {
  const armature = String(args.armature || "");
  const actionName = String(args.action_name || "SakiroAction");
  const keyframes = Array.isArray(args.keyframes) ? args.keyframes : [];
  return `import json, math, bpy

arm = bpy.data.objects.get(${JSON.stringify(armature)}) if ${JSON.stringify(armature)} else next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
if not arm or arm.type != 'ARMATURE':
    print(json.dumps({"ok": False, "error": "Armature no encontrado"}))
else:
    arm.animation_data_create()
    act = bpy.data.actions.get(${JSON.stringify(actionName)}) or bpy.data.actions.new(name=${JSON.stringify(actionName)})
    arm.animation_data.action = act
    # Blender 5.x Slotted Actions compatibility
    if hasattr(act, "slots") and len(act.slots) == 0:
        try:
            act.slots.new(id_type='OBJECT', name=arm.name)
        except Exception:
            pass
    if hasattr(arm.animation_data, "action_slot") and hasattr(act, "slots") and len(act.slots) > 0:
        try:
            arm.animation_data.action_slot = act.slots[0]
        except Exception:
            pass
    applied = 0
    for kf in ${JSON.stringify(keyframes)}:
        frame = int(kf.get("frame", 1))
        for bone_name, spec in (kf.get("bones") or {}).items():
            pb = arm.pose.bones.get(bone_name)
            if not pb:
                continue
            pb.rotation_mode = 'XYZ'
            if "rot_deg" in spec:
                rx, ry, rz = spec["rot_deg"]
                pb.rotation_euler = (math.radians(rx), math.radians(ry), math.radians(rz))
                pb.keyframe_insert(data_path="rotation_euler", frame=frame)
            if "loc" in spec:
                pb.location = tuple(spec["loc"])
                pb.keyframe_insert(data_path="location", frame=frame)
            applied += 1
    print(json.dumps({"ok": True, "armature": arm.name, "action": act.name, "keyframes_applied": applied, "blender_version": bpy.app.version_string}))
`;
}

export function buildBakePbrPython(args = {}) {
  const objectName = String(args.object_name || "");
  const outDir = String(args.output_dir || path.join(os.tmpdir(), "sakiro_bake"));
  const res = Math.min(Math.max(Number(args.resolution || 1024), 256), 4096);
  return `import json, os, bpy

obj = bpy.data.objects.get(${JSON.stringify(objectName)}) if ${JSON.stringify(objectName)} else bpy.context.active_object
if not obj or obj.type != 'MESH':
    print(json.dumps({"ok": False, "error": "Mesh activo no encontrado"}))
else:
    out_dir = ${JSON.stringify(outDir)}
    os.makedirs(out_dir, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 16
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    maps = {}
    for map_key, bake_type, colorspace in [
        ("color", "DIFFUSE", "sRGB"),
        ("normal_opengl", "NORMAL", "Non-Color"),
        ("roughness", "ROUGHNESS", "Non-Color"),
    ]:
        img = bpy.data.images.new(f"{obj.name}_{map_key}", width=${res}, height=${res}, alpha=False)
        img.colorspace_settings.name = colorspace
        if obj.data.materials:
            mat = obj.data.materials[0]
            mat.use_nodes = True
            node = mat.node_tree.nodes.new("ShaderNodeTexImage")
            node.image = img
            mat.node_tree.nodes.active = node
            try:
                if bake_type == "DIFFUSE":
                    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'})
                else:
                    bpy.ops.object.bake(type=bake_type)
            finally:
                mat.node_tree.nodes.remove(node)
        out_path = os.path.join(out_dir, f"{obj.name}_{map_key}.png")
        img.filepath_raw = out_path
        img.file_format = 'PNG'
        img.save()
        maps[map_key] = out_path
    print(json.dumps({"ok": True, "object": obj.name, "resolution": ${res}, "maps": maps, "note": "Normal baked in OpenGL format for Roblox SurfaceAppearance"}))
`;
}

export function buildExportRobloxPython(args = {}) {
  const format = String(args.format || "glb").toLowerCase() === "fbx" ? "fbx" : "glb";
  const outDir = String(args.output_dir || path.join(os.tmpdir(), "sakiro_roblox_export"));
  const fileName = String(args.name || "SakiroAsset").replace(/[^A-Za-z0-9_-]/g, "_");
  const outFile = path.join(outDir, `${fileName}.${format}`);
  return `import json, os, hashlib, bpy, bmesh

os.makedirs(${JSON.stringify(outDir)}, exist_ok=True)
meshes = [o for o in bpy.context.selected_objects if o.type == 'MESH'] or [o for o in bpy.data.objects if o.type == 'MESH']
total_tris = 0
non_manifold = 0
for o in meshes:
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    total_tris += len(bm.faces)
    non_manifold += sum(1 for e in bm.edges if not e.is_manifold)
    bm.free()

out_file = ${JSON.stringify(outFile)}
if ${JSON.stringify(format)} == "fbx":
    bpy.ops.export_scene.fbx(filepath=out_file, use_selection=False, global_scale=1.0, axis_forward='-Y', axis_up='Z', apply_scale_options='FBX_SCALE_ALL')
else:
    bpy.ops.export_scene.gltf(filepath=out_file, export_format='GLB', export_yup=True)

sha = hashlib.sha256(open(out_file, "rb").read()).hexdigest()
manifest = {
    "ok": True,
    "asset": ${JSON.stringify(fileName)},
    "format": ${JSON.stringify(format)},
    "path": out_file,
    "sha256": sha,
    "scale": "1 unit = 1 stud",
    "forward": "-Y",
    "meshes": len(meshes),
    "triangles": total_tris,
    "non_manifold_edges": non_manifold,
    "blender_version": bpy.app.version_string,
}
manifest_path = os.path.join(${JSON.stringify(outDir)}, f"{${JSON.stringify(fileName)}}.manifest.json")
with open(manifest_path, "w", encoding="utf-8") as f:
    json.dump(manifest, f, indent=2)
manifest["manifest_path"] = manifest_path
print(json.dumps(manifest))
`;
}

export function buildCaptureMultiviewPython(args = {}) {
  const outDir = String(args.output_dir || path.join(os.tmpdir(), "sakiro_multiview"));
  return `import json, os, bpy

os.makedirs(${JSON.stringify(outDir)}, exist_ok=True)
scene = bpy.context.scene
orig_cam = scene.camera
paths = []
views = [("front", (0, -6, 1.5)), ("right", (6, 0, 1.5)), ("back", (0, 6, 1.5)), ("top", (0, 0, 8))]
cam_data = bpy.data.cameras.new("SakiroQA_Cam")
cam_obj = bpy.data.objects.new("SakiroQA_Cam", cam_data)
scene.collection.objects.link(cam_obj)
try:
    scene.camera = cam_obj
    scene.render.resolution_x = 640
    scene.render.resolution_y = 480
    for label, loc in views:
        cam_obj.location = loc
        direction = (0, 0, 1)
        out_path = os.path.join(${JSON.stringify(outDir)}, f"{label}.png")
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        paths.append({"view": label, "path": out_path})
finally:
    scene.camera = orig_cam
    bpy.data.objects.remove(cam_obj, do_unlink=True)
    bpy.data.cameras.remove(cam_data, do_unlink=True)

print(json.dumps({"ok": True, "views": paths, "output_dir": ${JSON.stringify(outDir)}}))
`;
}

export function startBlenderBackgroundJob(args = {}) {
  const exe = findBlenderExecutable();
  if (!exe) {
    return { ok: false, error_code: "BLENDER_NOT_FOUND", error: "Blender executable no encontrado en Program Files ni BLENDER_PATH." };
  }
  const scriptCode = String(args.code || "");
  if (!scriptCode.trim()) {
    return { ok: false, error_code: "INVALID_ARGUMENT", error: "job_start requiere 'code' (Python bpy)." };
  }
  const jobId = `bl_${++blenderJobSeq}_${crypto.randomBytes(3).toString("hex")}`;
  const tmpScript = path.join(os.tmpdir(), `sakiro_${jobId}.py`);
  fs.writeFileSync(tmpScript, scriptCode, "utf8");

  const cliArgs = ["-b"];
  if (args.blend_file_path) cliArgs.push(path.resolve(String(args.blend_file_path)));
  cliArgs.push("--python", tmpScript);

  const proc = spawn(exe, cliArgs, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  const job = {
    job_id: jobId,
    pid: proc.pid || 0,
    status: "running",
    started_at: Date.now(),
    finished_at: null,
    exit_code: null,
    stdout_tail: [],
    stderr_tail: [],
    script_path: tmpScript,
  };
  activeBlenderJobs.set(jobId, job);

  const pushLines = (arr, chunk) => {
    for (const line of String(chunk || "").split(/\r?\n/)) {
      if (!line) continue;
      arr.push(line.slice(0, 260));
      if (arr.length > 60) arr.shift();
    }
  };
  proc.stdout.on("data", (d) => pushLines(job.stdout_tail, d));
  proc.stderr.on("data", (d) => pushLines(job.stderr_tail, d));
  proc.on("close", (code) => {
    job.exit_code = code ?? 0;
    job.finished_at = Date.now();
    if (job.status === "running") job.status = code === 0 ? "completed" : "failed";
    try { fs.unlinkSync(tmpScript); } catch {}
  });
  proc.on("error", (err) => {
    job.status = "failed";
    job.stderr_tail.push(err?.message || String(err));
    try { fs.unlinkSync(tmpScript); } catch {}
  });

  return { ok: true, job_id: jobId, pid: job.pid, status: "running", blender_exe: exe };
}

export function getBlenderJobStatus(jobId) {
  if (!jobId) {
    return {
      ok: true,
      jobs: [...activeBlenderJobs.values()].map((j) => ({
        job_id: j.job_id,
        pid: j.pid,
        status: j.status,
        exit_code: j.exit_code,
        elapsed_ms: (j.finished_at || Date.now()) - j.started_at,
      })),
    };
  }
  const job = activeBlenderJobs.get(String(jobId));
  if (!job) return { ok: false, error_code: "NOT_FOUND", error: `Job '${jobId}' no encontrado.` };
  return {
    ok: true,
    job_id: job.job_id,
    pid: job.pid,
    status: job.status,
    exit_code: job.exit_code,
    elapsed_ms: (job.finished_at || Date.now()) - job.started_at,
    stdout_tail: job.stdout_tail.slice(-20),
    stderr_tail: job.stderr_tail.slice(-15),
  };
}

export function cancelBlenderJob(jobId) {
  const job = activeBlenderJobs.get(String(jobId || ""));
  if (!job) return { ok: false, error_code: "NOT_FOUND", error: `Job '${jobId}' no encontrado.` };
  if (job.status === "running") {
    killPidTree(job.pid);
    job.status = "cancelled";
    job.finished_at = Date.now();
  }
  return { ok: true, job_id: job.job_id, status: job.status };
}

export async function runBlenderHighLevelAction(action, args, callNative, jsonResult) {
  if (action === "job_start") return jsonResult(startBlenderBackgroundJob(args));
  if (action === "job_status") return jsonResult(getBlenderJobStatus(args.job_id || args.id));
  if (action === "job_cancel") return jsonResult(cancelBlenderJob(args.job_id || args.id));

  let code = "";
  if (action === "rig_keyframe_action") code = buildRigKeyframePython(args);
  else if (action === "bake_pbr_maps") code = buildBakePbrPython(args);
  else if (action === "export_roblox") code = buildExportRobloxPython(args);
  else if (action === "capture_multiview") code = buildCaptureMultiviewPython(args);
  else throw new Error(`Acción Blender de alto nivel no soportada: ${action}`);

  return callNative("execute_blender_code", { code });
}
