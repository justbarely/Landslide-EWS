// Risk model — the same formula as the report (Chapter 3).
// risk = susceptibility × trigger ; multiply, never add.

export const THRESHOLDS = { MODERATE: 0.10, HIGH: 0.20, SEVERE: 0.32 };

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export function triggerIndex(rain7d, soil) {
  const rainTerm = Math.min(rain7d / 150, 1);             // 150 mm / 7 days reference
  const soilTerm = clamp((soil - 0.30) / 0.15, 0, 1);     // field capacity 0.30 → saturation 0.45
  return { rainTerm, soilTerm, trigger: 0.6 * rainTerm + 0.4 * soilTerm };
}

export function riskLevel(risk) {
  if (risk >= THRESHOLDS.SEVERE) return "SEVERE";
  if (risk >= THRESHOLDS.HIGH) return "HIGH";
  if (risk >= THRESHOLDS.MODERATE) return "MODERATE";
  return "LOW";
}

export function scoreCell(c) {
  const t = triggerIndex(c.rain7d, c.soil);
  const risk = c.susceptibility * t.trigger;
  return { ...c, ...t, risk, level: riskLevel(risk) };
}

// ---------------------------------------------------------------------------
// SAMPLE DATA. The trained model and feature tables were lost and are being
// rebuilt (see README). Until then this grid uses a deterministic synthetic
// susceptibility surface so the interface can be shown. It is labelled as
// sample data on screen and must not be presented as model output.
// ---------------------------------------------------------------------------
export const COLS = 46, ROWS = 32;
export const FEATURE_IMPORTANCE = [
  ["NDVI", 0.30], ["Slope", 0.18], ["Relief", 0.17],
  ["Elevation", 0.17], ["Aspect", 0.09], ["Land cover", 0.08],
];

function field(x, y) {
  return 0.5 + 0.22 * Math.sin(x * 0.31 + 1.3) * Math.cos(y * 0.27)
             + 0.18 * Math.sin((x + y) * 0.17) + 0.08 * Math.cos(x * 0.9 - y * 0.6);
}

export function buildGrid() {
  const storm = { x: 28, y: 13, peak: 160, radius: 7 };   // scripted storm, mm / 7 days
  const cells = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const s = clamp(field(c, r), 0.02, 0.97);
    const d = Math.hypot(c - storm.x, r - storm.y);
    const rain = 6 + storm.peak * Math.max(0, 1 - d / storm.radius);
    const soil = 0.29 + 0.15 * Math.max(0, 1 - d / (storm.radius * 1.3));
    cells.push(scoreCell({
      id: "C-" + String(r * COLS + c + 1).padStart(4, "0"),
      col: c, row: r, susceptibility: s, rain7d: rain, soil,
      features: {
        NDVI: (0.85 - s * 0.5).toFixed(2), Slope: (8 + s * 30).toFixed(1) + "°",
        Relief: Math.round(60 + s * 260) + " m", Elevation: Math.round(300 + field(r, c) * 900) + " m",
        Aspect: Math.round((c * 37 + r * 11) % 360) + "°", "Land cover": ["Forest", "Shrub", "Cropland"][(c + r) % 3],
      },
      population: Math.round(200 + 900 * Math.abs(Math.sin(c * r + 1))),
    }));
  }
  return cells;
}

export const COLORS = { LOW: "#2E8B3E", MODERATE: "#D99A12", HIGH: "#E0713F", SEVERE: "#C62E2E" };
