/**
 * SAKIRO — ROBLOX STUDIO HIGH-LEVEL SUITE
 * Extends the official StudioMCP.exe bridge with:
 *   - R6/R15 KeyframeSequence builder with exact Motor6D.Transform conversion:
 *       C0_rot:Inverse() * localPoseCF * C0_rot
 *   - KeyframeMarker insertion & Moon Animator / Animation Editor Dummy setup (`AnimSaves`)
 *   - Interactive QA Playtest runner (WASD / LeftShift / Space + filtered console + frame captures)
 *   - Safe asset & audio insertion wrapped in ChangeHistoryService:TryBeginRecording/FinishRecording
 */

const R6_JOINT_MAP = Object.freeze({
  HumanoidRootPart: null,
  Torso: "RootJoint",
  Head: "Neck",
  "Right Arm": "Right Shoulder",
  "Left Arm": "Left Shoulder",
  "Right Leg": "Right Hip",
  "Left Leg": "Left Hip",
});

const R15_JOINT_MAP = Object.freeze({
  HumanoidRootPart: null,
  LowerTorso: "Root",
  UpperTorso: "Waist",
  Head: "Neck",
  RightUpperArm: "RightShoulder",
  RightLowerArm: "RightElbow",
  RightHand: "RightWrist",
  LeftUpperArm: "LeftShoulder",
  LeftLowerArm: "LeftElbow",
  LeftHand: "LeftWrist",
  RightUpperLeg: "RightHip",
  RightLowerLeg: "RightKnee",
  RightFoot: "RightAnkle",
  LeftUpperLeg: "LeftHip",
  LeftLowerLeg: "LeftKnee",
  LeftFoot: "LeftAnkle",
});

export const ROBLOX_HIGH_LEVEL_ACTIONS = new Set([
  "anim_create_sequence",
  "anim_spawn_dummy",
  "anim_publish_guide",
  "qa_playtest_run",
  "asset_insert_safe",
]);

export function isReadonlyRobloxAction(action) {
  return action === "anim_publish_guide";
}

function luaStr(value) {
  return JSON.stringify(String(value ?? ""));
}

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function buildKeyframeSequenceLuau(args = {}) {
  const rigType = String(args.rig_type || "R15").toUpperCase() === "R6" ? "R6" : "R15";
  const name = String(args.name || `Sakiro_${rigType}_Anim`).trim().slice(0, 80);
  const targetPath = String(args.target_path || "").trim();
  const loop = Boolean(args.loop ?? false);
  const priority = String(args.priority || "Action");
  const validPriorities = new Set(["Core", "Idle", "Movement", "Action", "Action2", "Action3", "Action4"]);
  const safePriority = validPriorities.has(priority) ? priority : "Action";
  const keyframes = Array.isArray(args.keyframes) ? args.keyframes : [];

  const kfBlocks = keyframes.map((kf, idx) => {
    const t = Math.max(0, num(kf?.time, idx * 0.25));
    const poses = kf?.poses && typeof kf.poses === "object" ? kf.poses : {};
    const markers = Array.isArray(kf?.markers) ? kf.markers : [];
    const poseLines = Object.entries(poses).map(([partName, spec]) => {
      const p = spec?.pos || [0, 0, 0];
      const r = spec?.rot_deg || spec?.rot || [0, 0, 0];
      const easing = String(spec?.easing || "Linear");
      const direction = String(spec?.direction || "InOut");
      return `    applyPose(kf, ${luaStr(partName)}, Vector3.new(${num(p[0])}, ${num(p[1])}, ${num(p[2])}), Vector3.new(${num(r[0])}, ${num(r[1])}, ${num(r[2])}), ${luaStr(easing)}, ${luaStr(direction)})`;
    });
    const markerLines = markers.map((m) => {
      const mName = typeof m === "string" ? m : String(m?.name || "Marker");
      const mVal = typeof m === "object" && m?.value !== undefined ? String(m.value) : "";
      return `    do local mk = Instance.new("KeyframeMarker"); mk.Name = ${luaStr(mName)}; mk.Value = ${luaStr(mVal)}; mk.Parent = kf end`;
    });
    return [
      `  do`,
      `    local kf = Instance.new("Keyframe")`,
      `    kf.Time = ${t}`,
      `    kf.Name = "KF_" .. tostring(${idx + 1})`,
      ...poseLines,
      ...markerLines,
      `    kf.Parent = seq`,
      `  end`,
    ].join("\n");
  });

  const jointLookup = rigType === "R6" ? R6_JOINT_MAP : R15_JOINT_MAP;
  const jointMapLua = Object.entries(jointLookup)
    .filter(([, j]) => j !== null)
    .map(([part, joint]) => `  [${luaStr(part)}] = ${luaStr(joint)},`)
    .join("\n");

  return `local ChangeHistoryService = game:GetService("ChangeHistoryService")
local ServerStorage = game:GetService("ServerStorage")

local JOINT_MAP = {
${jointMapLua}
}

local function resolveTargetRig()
  local hint = ${luaStr(targetPath)}
  if hint ~= "" then
    local cur = game
    for seg in string.gmatch(hint, "[^%.]+") do
      cur = cur and cur:FindFirstChild(seg)
    end
    if cur and cur:IsA("Model") then return cur end
  end
  for _, child in ipairs(workspace:GetChildren()) do
    if child:IsA("Model") and child:FindFirstChildOfClass("Humanoid") then
      return child
    end
  end
  return nil
end

local rig = resolveTargetRig()
local motorByPart = {}
if rig then
  for _, d in ipairs(rig:GetDescendants()) do
    if d:IsA("Motor6D") and d.Part1 then
      motorByPart[d.Part1.Name] = d
    end
  end
end

local function convertToMotorSpace(partName, localPoseCF)
  local m = motorByPart[partName]
  if not m then
    return localPoseCF
  end
  local c0Rot = m.C0 - m.C0.Position
  return c0Rot:Inverse() * localPoseCF * c0Rot
end

local function getOrCreatePose(kf, partName)
  local existing = kf:FindFirstChild(partName, true)
  if existing and existing:IsA("Pose") then return existing end
  local rootName = "HumanoidRootPart"
  local rootPose = kf:FindFirstChild(rootName)
  if not rootPose then
    rootPose = Instance.new("Pose")
    rootPose.Name = rootName
    rootPose.Weight = 0
    rootPose.Parent = kf
  end
  local pose = Instance.new("Pose")
  pose.Name = partName
  pose.Weight = 1
  local m = motorByPart[partName]
  if m and m.Part0 then
    pose.Parent = kf:FindFirstChild(m.Part0.Name, true) or rootPose
  else
    pose.Parent = rootPose
  end
  return pose
end

local function applyPose(kf, partName, pos, rotDeg, easingName, dirName)
  local pose = getOrCreatePose(kf, partName)
  local localCF = CFrame.new(pos) * CFrame.Angles(math.rad(rotDeg.X), math.rad(rotDeg.Y), math.rad(rotDeg.Z))
  pose.CFrame = convertToMotorSpace(partName, localCF)
  local okE, eStyle = pcall(function() return Enum.PoseEasingStyle[easingName] end)
  local okD, eDir = pcall(function() return Enum.PoseEasingDirection[dirName] end)
  if okE and eStyle then pose.EasingStyle = eStyle end
  if okD and eDir then pose.EasingDirection = eDir end
end

local rec = ChangeHistoryService:TryBeginRecording("Sakiro_AnimCreate", "Create KeyframeSequence")
local seq = Instance.new("KeyframeSequence")
seq.Name = ${luaStr(name)}
seq.Loop = ${loop ? "true" : "false"}
seq.Priority = Enum.AnimationPriority.${safePriority}

${kfBlocks.join("\n")}

local container = nil
if rig then
  container = rig:FindFirstChild("AnimSaves")
  if not container then
    container = Instance.new("Model")
    container.Name = "AnimSaves"
    container.Parent = rig
  end
else
  container = ServerStorage:FindFirstChild("SakiroAnimSaves")
  if not container then
    container = Instance.new("Folder")
    container.Name = "SakiroAnimSaves"
    container.Parent = ServerStorage
  end
end

local old = container:FindFirstChild(seq.Name)
if old then old:Destroy() end
seq.Parent = container

if rec then
  ChangeHistoryService:FinishRecording(rec, Enum.FinishRecordingOperation.Commit)
end

local markerCount = 0
for _, d in ipairs(seq:GetDescendants()) do
  if d:IsA("KeyframeMarker") then markerCount += 1 end
end

return {
  ok = true,
  rig_type = ${luaStr(rigType)},
  rig_found = rig ~= nil,
  sequence_name = seq.Name,
  parent_path = container:GetFullName(),
  keyframes = ${keyframes.length},
  markers = markerCount,
  motor_space_converted = next(motorByPart) ~= nil,
}`;
}

export function buildSpawnDummyLuau(args = {}) {
  const rigType = String(args.rig_type || "R15").toUpperCase() === "R6" ? "R6" : "R15";
  const name = String(args.name || `Sakiro_${rigType}_Dummy`).trim().slice(0, 64);
  const pos = Array.isArray(args.position) ? args.position : [0, 3, 0];
  return `local ChangeHistoryService = game:GetService("ChangeHistoryService")
local Players = game:GetService("Players")

local rec = ChangeHistoryService:TryBeginRecording("Sakiro_SpawnDummy", "Spawn Animation Dummy")
local desc = Instance.new("HumanoidDescription")
local dummy = Players:CreateHumanoidModelFromDescription(desc, Enum.HumanoidRigType.${rigType})
dummy.Name = ${luaStr(name)}
dummy:PivotTo(CFrame.new(${num(pos[0])}, ${num(pos[1], 3)}, ${num(pos[2])}))

local animSaves = dummy:FindFirstChild("AnimSaves")
if not animSaves then
  animSaves = Instance.new("Model")
  animSaves.Name = "AnimSaves"
  animSaves.Parent = dummy
end

local existing = workspace:FindFirstChild(dummy.Name)
if existing then existing:Destroy() end
dummy.Parent = workspace

if rec then
  ChangeHistoryService:FinishRecording(rec, Enum.FinishRecordingOperation.Commit)
end

return {
  ok = true,
  name = dummy.Name,
  rig_type = ${luaStr(rigType)},
  path = dummy:GetFullName(),
  has_anim_saves = animSaves ~= nil,
  ready_for = {"Moon Animator", "Animation Editor"},
}`;
}

export function buildSafeInsertLuau(args = {}) {
  const assetId = Number(args.asset_id || args.id || 0);
  if (!Number.isInteger(assetId) || assetId <= 0) {
    throw new Error("asset_insert_safe requiere un 'asset_id' entero positivo.");
  }
  const parentName = String(args.parent || "Workspace");
  return `local ChangeHistoryService = game:GetService("ChangeHistoryService")
local InsertService = game:GetService("InsertService")

local rec = ChangeHistoryService:TryBeginRecording("Sakiro_SafeInsert", "Insert Asset ${assetId}")
local ok, model = pcall(function()
  return InsertService:LoadAsset(${assetId})
end)
if not ok or not model then
  if rec then ChangeHistoryService:FinishRecording(rec, Enum.FinishRecordingOperation.Cancel) end
  return { ok = false, asset_id = ${assetId}, error = tostring(model) }
end

local targetParent = workspace
if ${luaStr(parentName)} == "ServerStorage" then
  targetParent = game:GetService("ServerStorage")
elseif ${luaStr(parentName)} == "ReplicatedStorage" then
  targetParent = game:GetService("ReplicatedStorage")
elseif ${luaStr(parentName)} == "SoundService" then
  targetParent = game:GetService("SoundService")
end

local inserted = {}
for _, ch in ipairs(model:GetChildren()) do
  ch.Parent = targetParent
  table.insert(inserted, { name = ch.Name, class_name = ch.ClassName, path = ch:GetFullName() })
end
model:Destroy()

if rec then
  ChangeHistoryService:FinishRecording(rec, Enum.FinishRecordingOperation.Commit)
end

return {
  ok = true,
  asset_id = ${assetId},
  inserted_count = #inserted,
  inserted = inserted,
}`;
}

const NOISE_CONSOLE_RE = /(plugin|cloud_\d+|user_\w+\.rbxmx|builtin_|coregui\.|rbxanalytics|telemetry)/i;

export function filterProjectConsoleErrors(rawText) {
  const lines = String(rawText || "").split(/\r?\n/).filter((l) => l.trim());
  const projectErrors = [];
  const pluginNoise = [];
  for (const line of lines) {
    const isErr = /\b(error|exception|stack begin|attempted to index|is not a valid member|nil value)\b/i.test(line);
    if (!isErr) continue;
    if (NOISE_CONSOLE_RE.test(line)) pluginNoise.push(line.slice(0, 220));
    else projectErrors.push(line.slice(0, 220));
  }
  return {
    total_lines: lines.length,
    project_errors_count: projectErrors.length,
    plugin_noise_count: pluginNoise.length,
    project_errors: projectErrors.slice(0, 40),
    plugin_noise_sample: pluginNoise.slice(0, 10),
  };
}

export async function runRobloxHighLevelAction(action, args, callNative, jsonResult) {
  if (action === "anim_publish_guide") {
    return jsonResult({
      ok: true,
      action,
      options: [
        {
          method: "open_cloud",
          description: "Publicación automatizada vía Roblox Open Cloud (requiere API key en el entorno y action 'open_cloud_invoke' en StudioMCP).",
        },
        {
          method: "studio_editor",
          description: "Abre el Animation Editor o Moon Animator sobre el Dummy creado con 'anim_spawn_dummy', carga la secuencia desde 'AnimSaves' y exporta para obtener el rbxassetid://.",
        },
      ],
    });
  }

  if (action === "anim_create_sequence") {
    const code = buildKeyframeSequenceLuau(args);
    return callNative("execute_luau", { code });
  }

  if (action === "anim_spawn_dummy") {
    const code = buildSpawnDummyLuau(args);
    return callNative("execute_luau", { code });
  }

  if (action === "asset_insert_safe") {
    const code = buildSafeInsertLuau(args);
    return callNative("execute_luau", { code });
  }

  if (action === "qa_playtest_run") {
    const keys = Array.isArray(args.keys) ? args.keys : ["W", "LeftShift", "Space"];
    const durationMs = Math.min(Math.max(Number(args.duration_ms || 1200), 200), 10_000);
    const shouldStop = args.stop_after !== false;
    const captureFrames = Boolean(args.capture_frames ?? true);
    const report = { ok: true, action, started: false, keys_sent: [], frames: 0, console: null, stopped: false };

    await callNative("start_stop_play", { mode: "play" }).catch((err) => {
      report.start_warning = err?.message || String(err);
    });
    report.started = true;

    for (const key of keys.slice(0, 8)) {
      try {
        await callNative("user_keyboard_input", { action: "press", key: String(key), duration_ms: Math.min(durationMs, 1500) });
        report.keys_sent.push(String(key));
      } catch (err) {
        report.input_warning = err?.message || String(err);
      }
    }

    if (captureFrames) {
      try {
        const cap = await callNative("screen_capture", { datamodel_type: "Client" });
        if (cap?.content?.length) report.frames += 1;
      } catch {}
    }

    try {
      const consoleRes = await callNative("get_console_output", {});
      const rawTxt = (consoleRes?.content || []).map((c) => c.text || "").join("\n");
      report.console = filterProjectConsoleErrors(rawTxt);
    } catch (err) {
      report.console_error = err?.message || String(err);
    }

    if (shouldStop) {
      await callNative("start_stop_play", { mode: "stop" }).catch(() => {});
      report.stopped = true;
    }

    report.ok = !report.console || report.console.project_errors_count === 0;
    return jsonResult(report);
  }

  throw new Error(`Acción Roblox de alto nivel no soportada: ${action}`);
}
