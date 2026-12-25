/**
 * AAA VFX DOMAIN: Layered VFX Stacks & Object-Pooled Distance-Culled Particle Systems.
 */
import { validateHumanLuau } from "../roblox-core/luau-human-validator.mjs";

const FLIPBOOK_LAYOUTS = new Set(["None", "Grid2x2", "Grid4x4", "Grid8x8", "Custom"]);
const VFX_PRESETS = {
  impact: { coreRate: 0, burstCount: 16, sparksRate: 0, sparksBurst: 28, smokeRate: 14, lightBrightness: 2.4, lightRange: 14 },
  aura: { coreRate: 24, burstCount: 0, sparksRate: 18, sparksBurst: 0, smokeRate: 10, lightBrightness: 1.5, lightRange: 12 },
  portal: { coreRate: 30, burstCount: 0, sparksRate: 24, sparksBurst: 0, smokeRate: 12, lightBrightness: 2.0, lightRange: 18 },
  explosion: { coreRate: 0, burstCount: 24, sparksRate: 0, sparksBurst: 48, smokeRate: 20, lightBrightness: 4.0, lightRange: 26 },
  slash: { coreRate: 0, burstCount: 12, sparksRate: 0, sparksBurst: 20, smokeRate: 8, lightBrightness: 1.8, lightRange: 10 },
};

function clampNum(val, fallback, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

export function buildVfxPoolModuleSource(options = {}) {
  const maxSize = clampNum(options.maxPoolSize, 32, 4, 256);
  const cullDist = clampNum(options.cullDistance, 180, 20, 2000);
  return `--!strict
local TweenService = game:GetService("TweenService")

export type VfxPool = {
	Acquire: (self: VfxPool, cframe: CFrame) -> Instance?,
	Release: (self: VfxPool, instance: Instance) -> (),
	EmitBurst: (self: VfxPool, cframe: CFrame, burstCount: number?, lifetime: number?) -> Instance?,
	Destroy: (self: VfxPool) -> (),
}

type InternalPool = VfxPool & {
	_template: Instance,
	_maxSize: number,
	_cullDistance: number,
	_available: { Instance },
	_active: { [Instance]: boolean },
	_connections: { RBXScriptConnection },
	_destroyed: boolean,
}

local VfxPool = {}
VfxPool.__index = VfxPool

local function setEffectsEnabled(root: Instance, enabled: boolean)
	for _, desc in ipairs(root:GetDescendants()) do
		if desc:IsA("ParticleEmitter") or desc:IsA("Trail") or desc:IsA("Beam") or desc:IsA("PointLight") then
			desc.Enabled = enabled
		end
	end
end

local function moveInstance(inst: Instance, cframe: CFrame)
	if inst:IsA("PVInstance") then
		inst:PivotTo(cframe)
	elseif inst:IsA("Attachment") then
		inst.WorldCFrame = cframe
	end
end

function VfxPool.new(template: Instance, maxSize: number?, cullDistance: number?): VfxPool
	local self: InternalPool = setmetatable({
		_template = template,
		_maxSize = maxSize or ${maxSize},
		_cullDistance = cullDistance or ${cullDist},
		_available = {},
		_active = {},
		_connections = {},
		_destroyed = false,
	}, VfxPool) :: any

	table.insert(self._connections, template.Destroying:Connect(function()
		self:Destroy()
	end))

	return self
end

function VfxPool:Acquire(cframe: CFrame): Instance?
	local pool = self :: InternalPool
	if pool._destroyed then
		return nil
	end

	local camera = workspace.CurrentCamera
	if camera and (camera.CFrame.Position - cframe.Position).Magnitude > pool._cullDistance then
		return nil
	end

	local item = table.remove(pool._available)
	if not item then
		local activeCount = 0
		for _ in pairs(pool._active) do
			activeCount += 1
		end
		if activeCount >= pool._maxSize then
			return nil
		end
		item = pool._template:Clone()
	end

	pool._active[item] = true
	moveInstance(item, cframe)
	item.Parent = workspace
	setEffectsEnabled(item, true)
	return item
end

function VfxPool:Release(instance: Instance)
	local pool = self :: InternalPool
	if not pool._active[instance] then
		return
	end
	pool._active[instance] = nil
	setEffectsEnabled(instance, false)

	if pool._destroyed or #pool._available >= pool._maxSize then
		instance:Destroy()
		return
	end
	instance.Parent = nil
	table.insert(pool._available, instance)
end

function VfxPool:EmitBurst(cframe: CFrame, burstCount: number?, lifetime: number?): Instance?
	local pool = self :: InternalPool
	local item = pool:Acquire(cframe)
	if not item then
		return nil
	end

	local count = burstCount or 12
	for _, desc in ipairs(item:GetDescendants()) do
		if desc:IsA("ParticleEmitter") then
			desc.Enabled = false
			desc:Emit(count)
		elseif desc:IsA("PointLight") then
			local startBrightness = desc.Brightness
			TweenService:Create(desc, TweenInfo.new(lifetime or 0.45, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
				Brightness = 0,
			}):Play()
			task.delay(lifetime or 0.45, function()
				desc.Brightness = startBrightness
			end)
		end
	end

	task.delay(lifetime or 0.75, function()
		if not pool._destroyed then
			pool:Release(item)
		end
	end)
	return item
end

function VfxPool:Destroy()
	local pool = self :: InternalPool
	if pool._destroyed then
		return
	end
	pool._destroyed = true

	for _, conn in ipairs(pool._connections) do
		conn:Disconnect()
	end
	table.clear(pool._connections)

	for item in pairs(pool._active) do
		item:Destroy()
	end
	table.clear(pool._active)

	for _, item in ipairs(pool._available) do
		item:Destroy()
	end
	table.clear(pool._available)
end

return VfxPool
`;
}

export const VFX_DOMAIN_OPS = {
  create_vfx_layer_stack: {
    description:
      "Crea un stack VFX multicapa (Core, Sparks, Flipbook Smoke, Trail/Beam, Highlight y PointLight) con presupuesto de Rate.",
    params: {
      parent: "string",
      name: "string",
      preset: "impact | aura | portal | explosion | slash",
      color: "string|[r,g,b]",
      scale: "number (default 1)",
      rateBudget: "number (default 120)",
      flipbookLayout: "None | Grid2x2 | Grid4x4 | Grid8x8 | Custom",
      flipbookSizeX: "number",
      flipbookSizeY: "number",
      includeLight: "boolean (default true)",
      includeHighlight: "boolean (default false)",
      dryRun: "boolean",
    },
    local: async ({ bridge, args, sessionId, signal }) => {
      const presetKey = VFX_PRESETS[args.preset] ? args.preset : "impact";
      const preset = VFX_PRESETS[presetKey];
      const rateBudget = clampNum(args.rateBudget, 120, 10, 600);
      const scale = clampNum(args.scale, 1, 0.1, 20);
      const flipbookLayout = FLIPBOOK_LAYOUTS.has(args.flipbookLayout) ? args.flipbookLayout : "Grid4x4";

      const rawTotalRate = preset.coreRate + preset.sparksRate + preset.smokeRate;
      const rateFactor = rawTotalRate > rateBudget && rawTotalRate > 0 ? rateBudget / rawTotalRate : 1;

      const payload = {
        parent: args.parent || "workspace",
        name: args.name || `Vfx_${presetKey}`,
        preset: presetKey,
        color: args.color || "#38BDF8",
        scale,
        rateBudget,
        flipbookLayout,
        flipbookSizeX: flipbookLayout === "Custom" ? clampNum(args.flipbookSizeX, 4, 1, 16) : undefined,
        flipbookSizeY: flipbookLayout === "Custom" ? clampNum(args.flipbookSizeY, 4, 1, 16) : undefined,
        includeLight: args.includeLight !== false,
        includeHighlight: Boolean(args.includeHighlight),
        layers: {
          coreRate: Math.round(preset.coreRate * rateFactor),
          sparksRate: Math.round(preset.sparksRate * rateFactor),
          smokeRate: Math.round(preset.smokeRate * rateFactor),
          burstCount: preset.burstCount,
          sparksBurst: preset.sparksBurst,
          lightBrightness: preset.lightBrightness,
          lightRange: preset.lightRange * scale,
        },
      };

      if (args.dryRun) {
        return { ok: true, dryRun: true, spec: payload };
      }
      return bridge.dispatch("Effects", "create_vfx_layer_stack", payload, { sessionId, signal });
    },
  },
  scaffold_vfx_pool_module: {
    description:
      "Genera un ModuleScript Luau (--!strict) de object-pooling y distance-culling para VFX con limpieza de conexiones.",
    params: {
      parent: "string (default game.ReplicatedStorage)",
      moduleName: "string (default VfxPool)",
      maxPoolSize: "number (default 32)",
      cullDistance: "number (default 180)",
      writeToStudio: "boolean (default true)",
    },
    local: async ({ bridge, args, sessionId, signal }) => {
      const moduleName = String(args.moduleName || "VfxPool").replace(/[^a-zA-Z0-9_]/g, "_") || "VfxPool";
      const parent = args.parent || "game.ReplicatedStorage";
      const source = buildVfxPoolModuleSource(args);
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
