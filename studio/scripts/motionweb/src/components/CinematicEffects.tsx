import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

const clampOpts = { extrapolateLeft: "clamp" as const, extrapolateRight: "clamp" as const };

export const FlutedGlassBackdrop: React.FC<{
  primaryColor?: string;
  secondaryColor?: string;
  baseColor?: string;
  ribs?: number;
  speed?: number;
}> = ({
  primaryColor = "#FF5A1F",
  secondaryColor = "#FFF2E6",
  baseColor = "#0B0605",
  ribs = 22,
  speed = 1,
}) => {
  const frame = useCurrentFrame();
  const shiftX = Math.sin(frame * 0.018 * speed) * 14;
  const shiftY = Math.cos(frame * 0.012 * speed) * 10;

  return (
    <AbsoluteFill style={{ backgroundColor: baseColor, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: "-18%",
          background: `radial-gradient(ellipse 68% 58% at ${52 + shiftX}% ${48 + shiftY}%, ${secondaryColor} 0%, ${primaryColor} 38%, transparent 72%)`,
          filter: "blur(36px)",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "grid",
          gridTemplateColumns: `repeat(${ribs}, 1fr)`,
        }}
      >
        {Array.from({ length: ribs }).map((_, i) => {
          const wave = Math.sin(i * 0.45 + frame * 0.025 * speed);
          return (
            <div
              key={i}
              style={{
                height: "100%",
                background:
                  "linear-gradient(90deg, rgba(255,255,255,0.02) 0%, rgba(255,255,255,0.16) 46%, rgba(0,0,0,0.28) 100%)",
                transform: `translateX(${wave * 5}px)`,
                backdropFilter: `blur(${10 + Math.abs(wave) * 10}px)`,
              }}
            />
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

export const IrisApertureMask: React.FC<{
  children: React.ReactNode;
  fromRadiusPct?: number;
  toRadiusPct?: number;
  durationFrames?: number;
  ringColor?: string;
  ringWidth?: number;
}> = ({
  children,
  fromRadiusPct = 28,
  toRadiusPct = 76,
  durationFrames = 36,
  ringColor = "rgba(255,255,255,0.45)",
  ringWidth = 2,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const prog = spring({
    frame,
    fps,
    config: { damping: 20, stiffness: 110, mass: 1 },
  });
  const radius = interpolate(
    frame,
    [0, durationFrames],
    [fromRadiusPct, toRadiusPct],
    clampOpts,
  );
  const blended = interpolate(prog, [0, 1], [fromRadiusPct, radius], clampOpts);

  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ clipPath: `circle(${blended}% at 50% 50%)` }}>
        {children}
      </AbsoluteFill>
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: `${blended * 1.12}%`,
          aspectRatio: "1 / 1",
          transform: "translate(-50%, -50%)",
          borderRadius: "50%",
          border: `${ringWidth}px solid ${ringColor}`,
          pointerEvents: "none",
          opacity: blended >= 72 ? 0 : 0.9,
        }}
      />
    </AbsoluteFill>
  );
};

export const ViewfinderBrackets: React.FC<{
  children: React.ReactNode;
  color?: string;
  size?: number;
  thickness?: number;
  paddingX?: number;
  paddingY?: number;
}> = ({
  children,
  color = "rgba(255,255,255,0.92)",
  size = 14,
  thickness = 3,
  paddingX = 28,
  paddingY = 16,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 18, stiffness: 210 } });
  const spread = interpolate(s, [0, 1], [18, 0], clampOpts);
  const opacity = interpolate(frame, [0, 10], [0, 1], clampOpts);

  const corner: React.CSSProperties = {
    position: "absolute",
    width: size,
    height: size,
    borderColor: color,
    borderStyle: "solid",
  };

  return (
    <div
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        padding: `${paddingY}px ${paddingX}px`,
        opacity,
      }}
    >
      <div style={{ ...corner, top: -spread, left: -spread, borderWidth: `${thickness}px 0 0 ${thickness}px` }} />
      <div style={{ ...corner, top: -spread, right: -spread, borderWidth: `${thickness}px ${thickness}px 0 0` }} />
      <div style={{ ...corner, bottom: -spread, left: -spread, borderWidth: `0 0 ${thickness}px ${thickness}px` }} />
      <div style={{ ...corner, bottom: -spread, right: -spread, borderWidth: `0 ${thickness}px ${thickness}px 0` }} />
      {children}
    </div>
  );
};

export const FilmAtmosphere: React.FC<{
  grainOpacity?: number;
  vignetteOpacity?: number;
  anamorphicBars?: boolean;
}> = ({ grainOpacity = 0.045, vignetteOpacity = 0.42, anamorphicBars = false }) => {
  const frame = useCurrentFrame();
  const seed = frame % 6;

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {vignetteOpacity > 0 && (
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at 50% 50%, transparent 52%, rgba(0,0,0,${vignetteOpacity}) 100%)`,
          }}
        />
      )}
      {grainOpacity > 0 && (
        <AbsoluteFill
          style={{
            opacity: grainOpacity,
            backgroundImage: `radial-gradient(rgba(255,255,255,0.6) 1px, transparent 0)`,
            backgroundSize: "4px 4px",
            transform: `translate(${(seed * 3) % 4}px, ${(seed * 2) % 4}px)`,
          }}
        />
      )}
      {anamorphicBars && (
        <>
          <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: "9%", backgroundColor: "#000000" }} />
          <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: "9%", backgroundColor: "#000000" }} />
        </>
      )}
    </AbsoluteFill>
  );
};

export const DirectionalBlurTransition: React.FC<{
  children: React.ReactNode;
  direction?: "left" | "right" | "up" | "down";
  distancePx?: number;
}> = ({ children, direction = "left", distancePx = 110 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const prog = spring({ frame, fps, config: { damping: 16, stiffness: 220, mass: 0.7 } });
  const offset = interpolate(prog, [0, 1], [distancePx, 0], clampOpts);
  const blur = interpolate(prog, [0, 1], [16, 0], clampOpts);
  const opacity = interpolate(frame, [0, 6], [0, 1], clampOpts);

  const transform =
    direction === "left"
      ? `translateX(${offset}px)`
      : direction === "right"
        ? `translateX(${-offset}px)`
        : direction === "up"
          ? `translateY(${offset}px)`
          : `translateY(${-offset}px)`;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        transform,
        filter: blur > 0.2 ? `blur(${blur}px)` : undefined,
        opacity,
      }}
    >
      {children}
    </div>
  );
};

export const FloatingObjectPill: React.FC<{
  hero: React.ReactNode;
  caption: string;
  pillColor?: string;
  textColor?: string;
}> = ({
  hero,
  caption,
  pillColor = "rgba(255,255,255,0.08)",
  textColor = "rgba(248,250,252,0.94)",
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 15, stiffness: 160 } });
  const scale = interpolate(s, [0, 1], [0.76, 1], clampOpts);
  const y = interpolate(s, [0, 1], [24, 0], clampOpts);
  const opacity = interpolate(frame, [0, 10], [0, 1], clampOpts);

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 34,
        opacity,
        transform: `translateY(${y}px) scale(${scale})`,
      }}
    >
      <div>{hero}</div>
      <div
        style={{
          padding: "16px 34px",
          borderRadius: 999,
          background: pillColor,
          border: "1px solid rgba(255,255,255,0.16)",
          backdropFilter: "blur(20px)",
          color: textColor,
          fontFamily: "'Segoe UI', Inter, system-ui, sans-serif",
          fontSize: 30,
          fontWeight: 500,
          letterSpacing: "-0.015em",
        }}
      >
        {caption}
      </div>
    </div>
  );
};

export const ZLayeredTitle: React.FC<{
  title: string;
  eyebrow?: string;
  hudTag?: string;
  accentColor?: string;
  cyanTint?: string;
  mediaNode?: React.ReactNode;
}> = ({
  title,
  eyebrow,
  hudTag,
  accentColor = "#FF5A1F",
  cyanTint = "#38BDF8",
  mediaNode,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 18, stiffness: 150, mass: 0.85 } });
  const tracking = interpolate(s, [0, 1], [0.42, 0.22], clampOpts);
  const scale = interpolate(s, [0, 1], [1.08, 1], clampOpts);
  const opacity = interpolate(frame, [0, 12], [0, 1], clampOpts);

  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at 75% 50%, ${accentColor}33 0%, transparent 48%), radial-gradient(circle at 22% 58%, ${cyanTint}28 0%, transparent 50%)`,
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "relative",
          zIndex: 1,
          textAlign: "center",
          transform: `scale(${scale})`,
          opacity,
          padding: "0 64px",
        }}
      >
        {eyebrow && (
          <div
            style={{
              fontFamily: "'Cascadia Code', Consolas, monospace",
              fontSize: 18,
              letterSpacing: "0.28em",
              textTransform: "uppercase",
              color: cyanTint,
              marginBottom: 18,
            }}
          >
            {eyebrow}
          </div>
        )}
        <div
          style={{
            fontFamily: "'Segoe UI', Inter, system-ui, sans-serif",
            fontSize: 108,
            fontWeight: 300,
            letterSpacing: `${tracking}em`,
            textTransform: "uppercase",
            color: "#F8FAFC",
            lineHeight: 1.05,
            textShadow: "0 14px 48px rgba(0,0,0,0.65)",
          }}
        >
          {title}
        </div>
      </div>
      {mediaNode && (
        <AbsoluteFill style={{ zIndex: 2, alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
          {mediaNode}
        </AbsoluteFill>
      )}
      {hudTag && (
        <div
          style={{
            position: "absolute",
            left: 56,
            bottom: 92,
            zIndex: 3,
            padding: "10px 18px",
            borderRadius: 6,
            border: `1px solid ${cyanTint}55`,
            background: "rgba(5, 16, 28, 0.72)",
            backdropFilter: "blur(10px)",
            fontFamily: "'Cascadia Code', Consolas, monospace",
            fontSize: 16,
            letterSpacing: "0.14em",
            color: cyanTint,
          }}
        >
          {hudTag}
        </div>
      )}
    </AbsoluteFill>
  );
};

export const GlassCardOrbit: React.FC<{
  title?: string;
  cards?: Array<{ title: string; subtitle?: string; badge?: string }>;
  accentColor?: string;
  textColor?: string;
}> = ({
  title = "SHOWREEL",
  cards = [],
  accentColor = "#E14D2A",
  textColor = "#16161A",
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const items = cards.length > 0 ? cards : [
    { title: "Design", subtitle: "Precision Grid", badge: "01" },
    { title: "Motion", subtitle: "Tuned Springs", badge: "02" },
    { title: "Sound", subtitle: "-14 LUFS Mix", badge: "03" },
  ];
  const enter = spring({ frame, fps, config: { damping: 18, stiffness: 160 } });
  const drift = Math.sin(frame * 0.03) * 14;

  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", perspective: 1200 }}>
      <svg
        width="1200"
        height="520"
        viewBox="0 0 1200 520"
        style={{ position: "absolute", opacity: 0.35 * enter, pointerEvents: "none" }}
      >
        <ellipse
          cx="600"
          cy="260"
          rx="510"
          ry="170"
          fill="none"
          stroke={accentColor}
          strokeWidth="1.5"
          strokeDasharray="8 10"
        />
      </svg>
      {title && (
        <div
          style={{
            position: "absolute",
            top: 84,
            fontFamily: "'Segoe UI', Inter, system-ui, sans-serif",
            fontSize: 54,
            fontWeight: 600,
            letterSpacing: "-0.03em",
            color: textColor,
            opacity: enter,
          }}
        >
          {title}
        </div>
      )}
      <div style={{ display: "flex", gap: 34, alignItems: "center", transform: `translateY(${(1 - enter) * 32}px)` }}>
        {items.slice(0, 4).map((c, idx) => {
          const mid = (Math.min(items.length, 4) - 1) / 2;
          const rel = idx - mid;
          const rotY = rel * -14 + drift * 0.25;
          const zShift = -Math.abs(rel) * 55;
          return (
            <div
              key={idx}
              style={{
                width: 280,
                height: 340,
                borderRadius: 24,
                padding: 28,
                background: "rgba(255,255,255,0.68)",
                border: "1px solid rgba(255,255,255,0.75)",
                boxShadow: "0 24px 60px rgba(0,0,0,0.12)",
                backdropFilter: "blur(18px)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                transform: `rotateY(${rotY}deg) translateZ(${zShift}px)`,
                color: textColor,
              }}
            >
              <div
                style={{
                  fontFamily: "'Cascadia Code', Consolas, monospace",
                  fontSize: 15,
                  color: accentColor,
                  fontWeight: 600,
                }}
              >
                {c.badge || `0${idx + 1}`}
              </div>
              <div>
                <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: "-0.02em", marginBottom: 8 }}>{c.title}</div>
                {c.subtitle && <div style={{ fontSize: 18, opacity: 0.72 }}>{c.subtitle}</div>}
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

export const PipCutaway: React.FC<{
  mainContent: React.ReactNode;
  pipContent?: React.ReactNode;
  caption?: string;
  accentColor?: string;
}> = ({ mainContent, pipContent, caption, accentColor = "#FF5A1F" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 18, stiffness: 180 } });
  const scale = interpolate(s, [0, 1], [0.92, 1], clampOpts);

  return (
    <AbsoluteFill style={{ padding: 64, alignItems: "center", justifyContent: "center" }}>
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          borderRadius: 28,
          overflow: "hidden",
          border: "1px solid rgba(255,255,255,0.14)",
          boxShadow: "0 28px 80px rgba(0,0,0,0.35)",
          transform: `scale(${scale})`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "rgba(15,23,42,0.72)",
        }}
      >
        {mainContent}
        {caption && (
          <div
            style={{
              position: "absolute",
              left: 36,
              bottom: 36,
              padding: "12px 22px",
              borderRadius: 12,
              background: "rgba(0,0,0,0.68)",
              borderLeft: `4px solid ${accentColor}`,
              color: "#F8FAFC",
              fontFamily: "'Segoe UI', Inter, system-ui, sans-serif",
              fontSize: 24,
              fontWeight: 600,
            }}
          >
            {caption}
          </div>
        )}
        {pipContent && (
          <div
            style={{
              position: "absolute",
              right: 36,
              bottom: 36,
              width: 300,
              height: 300,
              borderRadius: 28,
              overflow: "hidden",
              border: `2px solid ${accentColor}`,
              boxShadow: "0 18px 44px rgba(0,0,0,0.45)",
            }}
          >
            {pipContent}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
