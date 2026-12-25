/**
 * AAA ANIMATION & RIGGING DOMAIN:
 * R15/R6 KeyframeSequence builder, IKControl setup, and RenderStepped SpringSolver.
 */
import { validateHumanLuau } from "../roblox-core/luau-human-validator.mjs";

const R15_PARTS = [
  "HumanoidRootPart", "LowerTorso", "UpperTorso", "Head",
  "LeftUpperArm", "LeftLowerArm", "LeftHand",
  "RightUpperArm", "RightLowerArm", "RightHand",
  "LeftUpperLeg", "LeftLowerLeg", "LeftFoot",
  "RightUpperLeg", "RightLowerLeg", "RightFoot",
];

const R6_PARTS = ["HumanoidRootPart", "Torso", "Head", "Left Arm", "Right Arm", "Left Leg", "Right Leg"];
const IK_TYPES = new Set(["Transform", "Position", "Rotation", "LookAt"]);
const PRIORITIES = new Set(["Action", "Movement", "Idle", "Core", "Action2", "Action3", "Action4"]);

function clampNum(val, fallback, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

function buildPresetKeyframes(rigType, preset, duration) {
  const isR6 = rigType === "R6";
  const armPart = isR6 ? "Right Arm" : "RightUpperArm";
  const torsoPart = isR6 ? "Torso" : "UpperTorso";

  if (preset === "wave") {
    return [
      { time: 0, poses: { [torsoPart]: [0, 0, 0], [armPart]: [0, 0, 0] } },
      { time: duration * 0.2, poses: { [torsoPart]: [0, 0, -4], [armPart]: [0, 0, 125] } },
      { time: duration * 0.45, poses: { [torsoPart]: [0, 0, 3], [armPart]: [0, 0, 145] } },
      { time: duration * 0.7, poses: { [torsoPart]: [0, 0, -2], [armPart]: [0, 0, 120] } },
      { time: duration, poses: { [torsoPart]: [0, 0, 0], [armPart]: [0, 0, 0] } },
    ];
  }
  if (preset === "jump") {
    return [
      { time: 0, poses: { [torsoPart]: [0, 0, 0] } },
      { time: duration * 0.18, poses: { [torsoPart]: [-18, 0, 0], [armPart]: [-25, 0, 0] } },
      { time: duration * 0.48, poses: { [torsoPart]: [12, 0, 0], [armPart]: [135, 0, 0] } },
      { time: duration * 0.78, poses: { [torsoPart]: [6, 0, 0], [armPart]: [110, 0, 0] } },
      { time: duration, poses: { [torsoPart]: [0, 0, 0], [armPart]: [0, 0, 0] } },
    ];
  }
  return [
    { time: 0, poses: { [torsoPart]: [0, 0, 0], [armPart]: [0, 0, 0] } },
    { time: duration * 0.2, poses: { [torsoPart]: [0, -22, 0], [armPart]: [120, 0, -25] } },
    { time: duration * 0.45, poses: { [torsoPart]: [10, 34, 0], [armPart]: [-45, 0, 20] } },
    { time: duration * 0.65, poses: { [torsoPart]: [14, 42, 0], [armPart]: [-58, 0, 26] } },
    { time: duration, poses: { [torsoPart]: [0, 0, 0], [armPart]: [0, 0, 0] } },
  ];
}

export function buildSpringMotionModuleSource(options = {}) {
  const stiffness = clampNum(options.stiffness, 180, 10, 2000);
  const damping = clampNum(options.damping, 20, 1, 200);
  return `--!strict
local RunService = game:GetService("RunService")

export type SpringSolver = {
	SetTarget: (self: SpringSolver, target: Vector3) -> (),
	Impulse: (self: SpringSolver, force: Vector3) -> (),
	Step: (self: SpringSolver, dt: number) -> Vector3,
	BindRenderStep: (self: SpringSolver, callback: (value: Vector3, dt: number) -> ()) -> (),
	Destroy: (self: SpringSolver) -> (),
}

type InternalSpring = SpringSolver & {
	Position: Vector3,
	Velocity: Vector3,
	Target: Vector3,
	Stiffness: number,
	Damping: number,
	_connection: RBXScriptConnection?,
}

local SpringSolver = {}
SpringSolver.__index = SpringSolver

function SpringSolver.new(initial: Vector3?, stiffness: number?, damping: number?): SpringSolver
	local startPos = initial or Vector3.zero
	local self: InternalSpring = setmetatable({
		Position = startPos,
		Velocity = Vector3.zero,
		Target = startPos,
		Stiffness = stiffness or ${stiffness},
		Damping = damping or ${damping},
		_connection = nil,
	}, SpringSolver) :: any
	return self
end

function SpringSolver:SetTarget(target: Vector3)
	(self :: InternalSpring).Target = target
end

function SpringSolver:Impulse(force: Vector3)
	local s = self :: InternalSpring
	s.Velocity += force
end

function SpringSolver:Step(dt: number): Vector3
	local s = self :: InternalSpring
	local clampedDt = math.min(dt, 1 / 20)
	local displacement = s.Target - s.Position
	local accel = displacement * s.Stiffness - s.Velocity * s.Damping
	s.Velocity += accel * clampedDt
	s.Position += s.Velocity * clampedDt
	return s.Position
end

function SpringSolver:BindRenderStep(callback: (value: Vector3, dt: number) -> ())
	local s = self :: InternalSpring
	if s._connection then
		s._connection:Disconnect()
		s._connection = nil
	end
	s._connection = RunService.RenderStepped:Connect(function(dt: number)
		callback(s:Step(dt), dt)
	end)
end

function SpringSolver:Destroy()
	local s = self :: InternalSpring
	if s._connection then
		s._connection:Disconnect()
		s._connection = nil
	end
end

return SpringSolver
`;
}

export const ANIMATION_RIG_OPS = {
  create_keyframe_sequence: {
    description:
      "Crea una KeyframeSequence R15 (15+ partes) o R6 (6 partes) con fases de anticipación, pose clave, overshoot y follow-through.",
    params: {
      parent: "string (default game.ReplicatedStorage)",
      name: "string",
      rigType: "R15 | R6 (default R15)",
      preset: "slash | jump | wave | custom (default slash)",
      duration: "number (default 0.8)",
      looped: "boolean (default false)",
      priority: "Action | Movement | Idle | Core",
      keyframes: "Array<{time: number, poses: Record<string, [rx, ry, rz]>}>",
      dryRun: "boolean",
    },
    local: async ({ bridge, args, sessionId, signal }) => {
      const rigType = String(args.rigType || "R15").toUpperCase() === "R6" ? "R6" : "R15";
      const duration = clampNum(args.duration, 0.8, 0.1, 30);
      const priority = PRIORITIES.has(args.priority) ? args.priority : "Action";
      const keyframes = Array.isArray(args.keyframes) && args.keyframes.length > 0
        ? args.keyframes
        : buildPresetKeyframes(rigType, args.preset || "slash", duration);

      const payload = {
        parent: args.parent || "game.ReplicatedStorage",
        name: args.name || `Keyframe_${rigType}_${args.preset || "slash"}`,
        rigType,
        parts: rigType === "R6" ? R6_PARTS : R15_PARTS,
        duration,
        looped: Boolean(args.looped),
        priority,
        keyframes,
      };
      if (args.dryRun) return { ok: true, dryRun: true, spec: payload };
      return bridge.dispatch("Rig", "create_keyframe_sequence", payload, { sessionId, signal });
    },
  },
  setup_ik_control: {
    description: "Configura un IKControl moderno en un Rig R15/R6 con ChainRoot, EndEffector, Target y Pole opcional.",
    params: {
      rigPath: "string",
      name: "string",
      type: "Transform | Position | Rotation | LookAt",
      chainRoot: "string",
      endEffector: "string",
      target: "string",
      pole: "string",
      weight: "number (default 1)",
      smoothTime: "number (default 0.1)",
      dryRun: "boolean",
    },
    local: async ({ bridge, args, sessionId, signal }) => {
      if (!args.rigPath && !args.dryRun) {
        return { ok: false, error: "Se requiere 'rigPath'." };
      }
      const ikType = IK_TYPES.has(args.type) ? args.type : "Transform";
      const payload = {
        rigPath: args.rigPath || "workspace.DummyRig",
        name: args.name || `IK_${ikType}`,
        type: ikType,
        chainRoot: args.chainRoot || "RightUpperArm",
        endEffector: args.endEffector || "RightHand",
        target: args.target || "",
        pole: args.pole || "",
        weight: clampNum(args.weight, 1, 0, 1),
        smoothTime: clampNum(args.smoothTime, 0.1, 0, 5),
      };
      if (args.dryRun) return { ok: true, dryRun: true, spec: payload };
      return bridge.dispatch("Rig", "setup_ik_control", payload, { sessionId, signal });
    },
  },
  scaffold_spring_motion_module: {
    description: "Genera un ModuleScript Luau (--!strict) de SpringSolver en RenderStepped con :Destroy() limpio.",
    params: {
      parent: "string (default game.ReplicatedStorage)",
      moduleName: "string (default SpringSolver)",
      stiffness: "number (default 180)",
      damping: "number (default 20)",
      writeToStudio: "boolean (default true)",
    },
    local: async ({ bridge, args, sessionId, signal }) => {
      const moduleName = String(args.moduleName || "SpringSolver").replace(/[^a-zA-Z0-9_]/g, "_") || "SpringSolver";
      const parent = args.parent || "game.ReplicatedStorage";
      const source = buildSpringMotionModuleSource(args);
      const validation = validateHumanLuau(source);

      let studioResult = null;
      if (args.writeToStudio !== false && bridge) {
        studioResult = await bridge.dispatch(
          "Scripts",
          "upsert",
          { parent, name: moduleName, className: "ModuleScript", source },
          { sessionId, signal }
        );
      }
      return {
        ok: validation.ok && (studioResult ? studioResult.ok !== false : true),
        moduleName,
        parent,
        source,
        validation,
        studioResult,
      };
    },
  },
};
