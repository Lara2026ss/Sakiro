/**
 * AAA UI PRO DOMAIN:
 * UIFlexItem/UIListLayout responsive containers, CanvasGroup cards, and TweenService UiMotion module.
 */
import { validateHumanLuau } from "../roblox-core/luau-human-validator.mjs";

const FLEX_MODES = new Set(["None", "Grow", "Shrink", "Fill", "Custom"]);

function clampNum(val, fallback, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

export function buildUiMotionModuleSource(options = {}) {
  const hoverScale = clampNum(options.hoverScale, 1.04, 0.5, 2.0);
  const pressScale = clampNum(options.pressScale, 0.96, 0.5, 2.0);
  const duration = clampNum(options.duration, 0.16, 0.02, 2.0);
  return `--!strict
local TweenService = game:GetService("TweenService")

export type UiMotionHandle = {
	Open: (self: UiMotionHandle) -> (),
	Close: (self: UiMotionHandle) -> (),
	Destroy: (self: UiMotionHandle) -> (),
}

type InternalHandle = UiMotionHandle & {
	_target: GuiObject,
	_scale: UIScale,
	_connections: { RBXScriptConnection },
	_activeTween: Tween?,
	_destroyed: boolean,
}

local HOVER_SCALE = ${hoverScale}
local PRESS_SCALE = ${pressScale}
local TWEEN_TIME = ${duration}

local UiMotion = {}
UiMotion.__index = UiMotion

local function ensureUiScale(target: GuiObject): UIScale
	local existing = target:FindFirstChildOfClass("UIScale")
	if existing then
		return existing
	end
	local created = Instance.new("UIScale")
	created.Scale = 1
	created.Parent = target
	return created
end

local function playScaleTween(handle: InternalHandle, targetScale: number, style: Enum.EasingStyle)
	if handle._activeTween then
		handle._activeTween:Cancel()
	end
	local info = TweenInfo.new(TWEEN_TIME, style, Enum.EasingDirection.Out)
	local tween = TweenService:Create(handle._scale, info, { Scale = targetScale })
	handle._activeTween = tween
	tween:Play()
end

function UiMotion.bind(target: GuiObject): UiMotionHandle
	local scale = ensureUiScale(target)
	local handle: InternalHandle = setmetatable({
		_target = target,
		_scale = scale,
		_connections = {},
		_activeTween = nil,
		_destroyed = false,
	}, UiMotion) :: any

	table.insert(handle._connections, target.MouseEnter:Connect(function()
		playScaleTween(handle, HOVER_SCALE, Enum.EasingStyle.Quad)
	end))

	table.insert(handle._connections, target.MouseLeave:Connect(function()
		playScaleTween(handle, 1, Enum.EasingStyle.Quad)
	end))

	if target:IsA("GuiButton") then
		table.insert(handle._connections, target.MouseButton1Down:Connect(function()
			playScaleTween(handle, PRESS_SCALE, Enum.EasingStyle.Quad)
		end))
		table.insert(handle._connections, target.MouseButton1Up:Connect(function()
			playScaleTween(handle, HOVER_SCALE, Enum.EasingStyle.Back)
		end))
	end

	table.insert(handle._connections, target.Destroying:Connect(function()
		handle:Destroy()
	end))

	return handle
end

function UiMotion:Open()
	local handle = self :: InternalHandle
	if handle._destroyed then
		return
	end
	handle._target.Visible = true
	handle._scale.Scale = 0.88
	playScaleTween(handle, 1, Enum.EasingStyle.Back)
end

function UiMotion:Close()
	local handle = self :: InternalHandle
	if handle._destroyed then
		return
	end
	playScaleTween(handle, 0.88, Enum.EasingStyle.Quad)
	task.delay(TWEEN_TIME, function()
		if not handle._destroyed then
			handle._target.Visible = false
		end
	end)
end

function UiMotion:Destroy()
	local handle = self :: InternalHandle
	if handle._destroyed then
		return
	end
	handle._destroyed = true
	if handle._activeTween then
		handle._activeTween:Cancel()
		handle._activeTween = nil
	end
	for _, conn in ipairs(handle._connections) do
		conn:Disconnect()
	end
	table.clear(handle._connections)
end

return UiMotion
`;
}

export const UI_PRO_OPS = {
  create_flex_container: {
    description:
      "Crea un contenedor responsivo con UIListLayout, UIFlexItem, UIPadding, UIAspectRatioConstraint y UISizeConstraint.",
    params: {
      parent: "string",
      name: "string",
      fillDirection: "Horizontal | Vertical (default Horizontal)",
      wraps: "boolean (default true)",
      padding: "number (default 12)",
      gap: "number (default 10)",
      aspectRatio: "number",
      minSize: "[w, h]",
      maxSize: "[w, h]",
      items: "Array<{name, flexMode?, growRatio?, shrinkRatio?}>",
      dryRun: "boolean",
    },
    local: async ({ bridge, args, sessionId, signal }) => {
      const items = Array.isArray(args.items)
        ? args.items.map((it, idx) => ({
            name: String(it?.name || `FlexItem_${idx + 1}`),
            flexMode: FLEX_MODES.has(it?.flexMode) ? it.flexMode : "Grow",
            growRatio: clampNum(it?.growRatio, 1, 0, 10),
            shrinkRatio: clampNum(it?.shrinkRatio, 1, 0, 10),
          }))
        : [];
      const payload = {
        parent: args.parent || "game.StarterGui",
        name: args.name || "FlexContainer",
        fillDirection: args.fillDirection === "Vertical" ? "Vertical" : "Horizontal",
        wraps: args.wraps !== false,
        padding: clampNum(args.padding, 12, 0, 128),
        gap: clampNum(args.gap, 10, 0, 128),
        aspectRatio: args.aspectRatio != null ? clampNum(args.aspectRatio, 1.77, 0.1, 10) : undefined,
        minSize: Array.isArray(args.minSize) ? args.minSize : undefined,
        maxSize: Array.isArray(args.maxSize) ? args.maxSize : undefined,
        items,
      };
      if (args.dryRun) return { ok: true, dryRun: true, spec: payload };
      return bridge.dispatch("UI", "create_flex_container", payload, { sessionId, signal });
    },
  },
  create_canvas_group_card: {
    description:
      "Crea una tarjeta CanvasGroup con UICorner, UIStroke, UIGradient y GroupTransparency para transiciones limpias.",
    params: {
      parent: "string",
      name: "string",
      size: "[xs,xo,ys,yo]",
      position: "[xs,xo,ys,yo]",
      cornerRadius: "number (default 14)",
      strokeThickness: "number (default 1.5)",
      strokeColor: "string|[r,g,b]",
      gradientColors: "Array<[r,g,b]|string>",
      groupTransparency: "number (default 0)",
      dryRun: "boolean",
    },
    local: async ({ bridge, args, sessionId, signal }) => {
      const payload = {
        parent: args.parent || "game.StarterGui",
        name: args.name || "CanvasCard",
        size: args.size || [0, 320, 0, 200],
        position: args.position || [0.5, -160, 0.5, -100],
        cornerRadius: clampNum(args.cornerRadius, 14, 0, 64),
        strokeThickness: clampNum(args.strokeThickness, 1.5, 0, 12),
        strokeColor: args.strokeColor || "#38BDF8",
        gradientColors: Array.isArray(args.gradientColors) && args.gradientColors.length >= 2
          ? args.gradientColors
          : ["#0F172A", "#1E293B"],
        groupTransparency: clampNum(args.groupTransparency, 0, 0, 1),
      };
      if (args.dryRun) return { ok: true, dryRun: true, spec: payload };
      return bridge.dispatch("UI", "create_canvas_group_card", payload, { sessionId, signal });
    },
  },
  scaffold_ui_motion_module: {
    description:
      "Genera un ModuleScript Luau (--!strict) con TweenService para hover, press, open y close de UI con desconexión limpia.",
    params: {
      parent: "string (default game.ReplicatedStorage)",
      moduleName: "string (default UiMotion)",
      hoverScale: "number (default 1.04)",
      pressScale: "number (default 0.96)",
      duration: "number (default 0.16)",
      writeToStudio: "boolean (default true)",
    },
    local: async ({ bridge, args, sessionId, signal }) => {
      const moduleName = String(args.moduleName || "UiMotion").replace(/[^a-zA-Z0-9_]/g, "_") || "UiMotion";
      const parent = args.parent || "game.ReplicatedStorage";
      const source = buildUiMotionModuleSource(args);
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
