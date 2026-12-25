/**
 * AAA WORLD, STREAMING, VEHICLE REPLICATION, PARALLEL LUAU & PERFORMANCE AUDIT DOMAIN.
 */
import fs from "node:fs";
import path from "node:path";
import { validateHumanLuau } from "../roblox-core/luau-human-validator.mjs";

const STREAMING_MODES = new Set(["Atomic", "Persistent", "PersistentPerPlayer", "Nonatomic", "Default"]);
const STREAM_OUT_BEHAVIORS = new Set(["Default", "LowMemory", "Opportunistic"]);
const RENDER_FIDELITIES = new Set(["Automatic", "Performance", "Precise"]);
const ROLE_COLLISION_MAP = {
  decorative: "Box",
  prop: "Box",
  chassis: "Hull",
  facade: "Hull",
  architecture: "Hull",
  precise: "PreciseConvexDecomposition",
};
const VALID_COLLISION_FIDELITIES = new Set(["Box", "Hull", "Default", "PreciseConvexDecomposition"]);

function clampNum(val, fallback, min, max) {
  const n = Number(val);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
}

export function buildVehicleReplicationSources(options = {}) {
  const remoteName = String(options.remoteName || "VehicleStateStream").replace(/[^a-zA-Z0-9_]/g, "_") || "VehicleStateStream";
  const tickRateHz = clampNum(options.tickRateHz, 20, 5, 60);

  const serverSource = `--!strict
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local TICK_INTERVAL = 1 / ${tickRateHz}
local MAX_SPEED_STUDS = 280
local streamRemote = ReplicatedStorage:FindFirstChild("${remoteName}") :: UnreliableRemoteEvent?
if not streamRemote then
	local created = Instance.new("UnreliableRemoteEvent")
	created.Name = "${remoteName}"
	created.Parent = ReplicatedStorage
	streamRemote = created
end

local trackedVehicles: { [Model]: BasePart } = {}
local lastStates: { [Model]: CFrame } = {}
local accumulator = 0

local function registerVehicle(model: Model)
	local primary = model.PrimaryPart or model:FindFirstChildWhichIsA("BasePart")
	if primary then
		trackedVehicles[model] = primary
		lastStates[model] = primary.CFrame
	end
end

local heartbeatConn = RunService.Heartbeat:Connect(function(dt: number)
	accumulator += dt
	if accumulator < TICK_INTERVAL then return end
	accumulator -= TICK_INTERVAL
	local payload: { { model: Model, cframe: CFrame } } = {}
	for model, root in pairs(trackedVehicles) do
		if model.Parent and root.Parent then
			local prev = lastStates[model]
			if not prev or (root.Position - prev.Position).Magnitude <= MAX_SPEED_STUDS * TICK_INTERVAL * 4 then
				lastStates[model] = root.CFrame
				table.insert(payload, { model = model, cframe = root.CFrame })
			end
		else
			trackedVehicles[model] = nil
			lastStates[model] = nil
		end
	end
	if #payload > 0 and streamRemote then streamRemote:FireAllClients(payload) end
end)

local playerRemovingConn = Players.PlayerRemoving:Connect(function(player: Player)
	for model in pairs(trackedVehicles) do
		if model:GetAttribute("OwnerUserId") == player.UserId then
			trackedVehicles[model] = nil
			lastStates[model] = nil
		end
	end
end)

script.Destroying:Connect(function()
	heartbeatConn:Disconnect()
	playerRemovingConn:Disconnect()
end)

return { RegisterVehicle = registerVehicle }
`;

  const clientSource = `--!strict
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

export type VehicleInterpolator = { Destroy: (self: VehicleInterpolator) -> () }
type InternalInterpolator = VehicleInterpolator & {
	_targets: { [BasePart]: CFrame },
	_connections: { RBXScriptConnection },
	_destroyed: boolean,
}

local VehicleInterpolator = {}
VehicleInterpolator.__index = VehicleInterpolator

function VehicleInterpolator.start(remoteName: string?): VehicleInterpolator
	local stream = ReplicatedStorage:WaitForChild(remoteName or "${remoteName}") :: UnreliableRemoteEvent
	local self: InternalInterpolator = setmetatable({
		_targets = {},
		_connections = {},
		_destroyed = false,
	}, VehicleInterpolator) :: any

	table.insert(self._connections, stream.OnClientEvent:Connect(function(batch: { { model: Model, cframe: CFrame } })
		if type(batch) ~= "table" then return end
		for _, entry in ipairs(batch) do
			local root = entry.model and (entry.model.PrimaryPart or entry.model:FindFirstChildWhichIsA("BasePart"))
			if root then self._targets[root] = entry.cframe end
		end
	end))

	table.insert(self._connections, RunService.RenderStepped:Connect(function(dt: number)
		local parts: { BasePart } = {}
		local cframes: { CFrame } = {}
		local alpha = math.clamp(0.25 * (dt * 60), 0.05, 1)
		for part, targetCf in pairs(self._targets) do
			if part.Parent then
				table.insert(parts, part)
				table.insert(cframes, part.CFrame:Lerp(targetCf, alpha))
			else
				self._targets[part] = nil
			end
		end
		if #parts > 0 then workspace:BulkMoveTo(parts, cframes, Enum.BulkMoveMode.FireCFrameChanged) end
	end))
	return self
end

function VehicleInterpolator:Destroy()
	local inst = self :: InternalInterpolator
	if inst._destroyed then return end
	inst._destroyed = true
	for _, conn in ipairs(inst._connections) do conn:Disconnect() end
	table.clear(inst._connections)
	table.clear(inst._targets)
end

return VehicleInterpolator
`;

  return { remoteName, tickRateHz, serverSource, clientSource };
}

export function buildParallelActorWorkerSource(options = {}) {
  const workerName = String(options.poolName || "SimulationWorker").replace(/[^a-zA-Z0-9_]/g, "_") || "SimulationWorker";
  return `--!strict
local RunService = game:GetService("RunService")
local actor = script:GetActor()
assert(actor ~= nil, "${workerName} must run inside an Actor instance.")

local config = require(script.Parent:WaitForChild("SimulationConfig")) :: { MaxDistance: number }
local pendingUpdates: { { part: BasePart, cframe: CFrame } } = {}

local conn = actor:BindToMessageParallel("SimulateStep", function(items: { { part: BasePart, target: Vector3 } }, dt: number)
	task.desynchronize()
	table.clear(pendingUpdates)
	for _, item in ipairs(items) do
		local pos = item.part.Position
		if (pos - item.target).Magnitude <= config.MaxDistance then
			table.insert(pendingUpdates, { part = item.part, cframe = CFrame.new(pos:Lerp(item.target, math.clamp(dt * 4, 0, 1))) })
		end
	end
	task.synchronize()
	if #pendingUpdates > 0 and not RunService:IsClient() then
		local parts: { BasePart } = {}
		local cframes: { CFrame } = {}
		for _, u in ipairs(pendingUpdates) do
			if u.part.Parent then
				table.insert(parts, u.part)
				table.insert(cframes, u.cframe)
			end
		end
		if #parts > 0 then workspace:BulkMoveTo(parts, cframes, Enum.BulkMoveMode.FireCFrameChanged) end
	end
end)

script.Destroying:Connect(function() conn:Disconnect() end)
`;
}

export async function importBlenderPackage({ bridge, args, sessionId, signal }) {
  if (!args.manifestPath || typeof args.manifestPath !== "string") {
    return { ok: false, error: "Se requiere 'manifestPath' (ruta al JSON generado por blender.exportForRoblox)." };
  }
  const resolved = path.resolve(args.manifestPath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return { ok: false, error: `Manifiesto no encontrado: ${resolved}` };
  }
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(resolved, "utf8").replace(/^\uFEFF/, ""));
  } catch (err) {
    return { ok: false, error: `JSON inválido en manifiesto: ${err.message}` };
  }

  const roleOverrides = args.roleOverrides && typeof args.roleOverrides === "object" ? args.roleOverrides : {};
  const meshIds = args.meshIds && typeof args.meshIds === "object" ? args.meshIds : {};
  const pbrMaps = args.pbrMaps && typeof args.pbrMaps === "object" ? args.pbrMaps : {};
  const streamingMode = STREAMING_MODES.has(args.modelStreamingMode) ? args.modelStreamingMode : "Atomic";
  const renderFidelity = RENDER_FIDELITIES.has(args.renderFidelity) ? args.renderFidelity : "Automatic";
  const warnings = [];

  const mappedObjects = (Array.isArray(manifest.objects) ? manifest.objects : []).map((obj) => {
    const name = String(obj.name || "MeshPart");
    const tris = Number(obj.triangles || 0);
    if (tris > 20000) warnings.push(`${name}: ${tris} tris excede el límite duro de Roblox MeshPart (20,000).`);
    else if (tris > 10000) warnings.push(`${name}: ${tris} tris supera la recomendación de 10,000 tris.`);

    const role = String(roleOverrides[name] || obj.role || "architecture").toLowerCase();
    const mappedCollision = ROLE_COLLISION_MAP[role]
      || (VALID_COLLISION_FIDELITIES.has(manifest.collisionFidelity) ? manifest.collisionFidelity : "Hull");
    if (mappedCollision === "PreciseConvexDecomposition") warnings.push(`${name}: usando PreciseConvexDecomposition; úsalo con moderación.`);

    const isDecorative = role === "decorative" || role === "prop";
    const pbr = pbrMaps[name] || obj.pbr || null;
    return {
      name, role, triangles: tris, meshId: meshIds[name] || obj.meshId || null,
      collisionFidelity: mappedCollision, renderFidelity,
      canQuery: !isDecorative, canTouch: !isDecorative, anchored: obj.anchored !== false,
      sizeStuds: obj.sizeStuds || [4, 4, 4], centerStuds: obj.centerStuds || [0, 0, 0],
      surfaceAppearance: pbr ? { colorMap: pbr.colorMap || "", normalMap: pbr.normalMap || "", roughnessMap: pbr.roughnessMap || "", metalnessMap: pbr.metalnessMap || "" } : null,
    };
  });

  const payload = { assetName: String(manifest.assetName || "BlenderPackage"), parent: args.parent || "workspace", modelStreamingMode: streamingMode, objects: mappedObjects, warnings };
  if (args.dryRun) return { ok: true, dryRun: true, package: payload };
  const res = await bridge.dispatch("World", "import_blender_package", payload, { sessionId, signal });
  return { ...res, warnings };
}

export const AAA_WORLD_OPS = {
  import_blender_package: {
    description: "Importa un paquete Blender desde su manifiesto JSON: SurfaceAppearance PBR, CollisionFidelity por rol, RenderFidelity, CanQuery/CanTouch y ModelStreamingMode.",
    params: { manifestPath: "string", parent: "string", modelStreamingMode: "Atomic | Persistent | PersistentPerPlayer | Nonatomic | Default", renderFidelity: "Automatic | Performance | Precise", roleOverrides: "object", meshIds: "object", pbrMaps: "object", dryRun: "boolean" },
    local: importBlenderPackage,
  },
  configure_streaming_world: {
    description: "Configura Workspace.StreamingEnabled, StreamingMinRadius, StreamingTargetRadius, StreamOutBehavior y carpetas de chunks con atributos LOD.",
    params: { streamingEnabled: "boolean", minRadius: "number", targetRadius: "number", streamOutBehavior: "Default | LowMemory | Opportunistic", chunksFolderName: "string", chunkNames: "string[]", dryRun: "boolean" },
    local: async ({ bridge, args, sessionId, signal }) => {
      const payload = {
        streamingEnabled: args.streamingEnabled !== false,
        minRadius: clampNum(args.minRadius, 128, 32, 2048),
        targetRadius: clampNum(args.targetRadius, 512, 64, 4096),
        streamOutBehavior: STREAM_OUT_BEHAVIORS.has(args.streamOutBehavior) ? args.streamOutBehavior : "Opportunistic",
        chunksFolderName: String(args.chunksFolderName || "WorldChunks"),
        chunkNames: Array.isArray(args.chunkNames) ? args.chunkNames.map(String) : ["Chunk_0_0", "Chunk_1_0"],
      };
      if (args.dryRun) return { ok: true, dryRun: true, config: payload };
      return bridge.dispatch("World", "configure_streaming_world", payload, { sessionId, signal });
    },
  },
};

export const AAA_PLAYTEST_OPS = {
  scaffold_vehicle_replication: {
    description: "Genera servidor autoritativo con UnreliableRemoteEvent e interpolador cliente con workspace:BulkMoveTo (--!strict).",
    params: { remoteName: "string", tickRateHz: "number", serverParent: "string", clientParent: "string", writeToStudio: "boolean" },
    local: async ({ bridge, args, sessionId, signal }) => {
      const built = buildVehicleReplicationSources(args);
      const serverVal = validateHumanLuau(built.serverSource);
      const clientVal = validateHumanLuau(built.clientSource);
      let studioResults = null;
      if (args.writeToStudio !== false && bridge) {
        const srv = await bridge.dispatch("Scripts", "upsert", { parent: args.serverParent || "game.ServerScriptService", name: `${built.remoteName}Server`, className: "Script", source: built.serverSource }, { sessionId, signal });
        const cli = await bridge.dispatch("Scripts", "upsert", { parent: args.clientParent || "game.ReplicatedStorage", name: `${built.remoteName}Client`, className: "ModuleScript", source: built.clientSource }, { sessionId, signal });
        studioResults = { server: srv, client: cli };
      }
      return { ok: serverVal.ok && clientVal.ok, ...built, validation: { server: serverVal, client: clientVal }, studioResults };
    },
  },
  scaffold_parallel_actor_pool: {
    description: "Genera plantilla Actor + Worker Parallel Luau (task.desynchronize/task.synchronize) segura para simulación/LOD.",
    params: { parent: "string", poolName: "string", workerCount: "number", writeToStudio: "boolean" },
    local: async ({ bridge, args, sessionId, signal }) => {
      const poolName = String(args.poolName || "SimulationActorPool").replace(/[^a-zA-Z0-9_]/g, "_") || "SimulationActorPool";
      const workerCount = clampNum(args.workerCount, 4, 1, 16);
      const workerSource = buildParallelActorWorkerSource({ poolName });
      const validation = validateHumanLuau(workerSource);
      const configSource = `--!strict\nreturn {\n\tMaxDistance = 400,\n\tWorkerCount = ${workerCount},\n}\n`;
      const configValidation = validateHumanLuau(configSource);
      let studioResult = null;
      if (args.writeToStudio !== false && bridge) {
        studioResult = await bridge.dispatch("Playtest", "create_parallel_actor_pool", { parent: args.parent || "game.ServerScriptService", poolName, workerCount, workerSource, configSource }, { sessionId, signal });
      }
      return { ok: validation.ok && configValidation.ok, poolName, workerCount, workerSource, configSource, validation: { worker: validation, config: configValidation }, studioResult };
    },
  },
  audit_place_performance: {
    description: "Audita rendimiento AAA del Place: triángulos, PreciseConvexDecomposition, CanTouch/CanQuery en decorativos, ParticleEmitter.Rate y fugas de conexiones.",
    params: { root: "string", maxParticleRate: "number", maxPreciseCollisions: "number" },
    local: async ({ bridge, args, sessionId, signal }) =>
      bridge.dispatch("Playtest", "audit_place_performance", {
        root: args.root || "game",
        maxParticleRate: clampNum(args.maxParticleRate, 500, 50, 10000),
        maxPreciseCollisions: clampNum(args.maxPreciseCollisions, 10, 0, 500),
      }, { sessionId, signal }),
  },
};
