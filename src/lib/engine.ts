import opentype from "opentype.js"

/* ── Types ────────────────────────────────────────────── */

export type Cmd = {
  type: "M" | "L" | "C" | "Q" | "Z"
  x?: number
  y?: number
  x1?: number
  y1?: number
  x2?: number
  y2?: number
}

export type BBox = { x1: number; y1: number; x2: number; y2: number }

export type Effect = "type" | "dither" | "line" | "slice" | "boom"
export type SourceKind = "text" | "svg"
export type Align = "left" | "center" | "right"
export type DitherShape = "dot" | "square"
export type SliceMode = "alt" | "rand"
export type BoomShape = "dot" | "square" | "tri" | "custom"
export type BoomOrigin =
  | "glyph" | "center" | "top" | "bottom" | "left" | "right"
  | "tl" | "tr" | "bl" | "br"

export interface EngineState {
  fx: Effect
  src: SourceKind
  svgScale: number
  align: Align
  offX: number
  offY: number
  family: string
  weight: number
  text: string
  size: number
  tracking: number
  leading: number
  fg: string
  bg: string
  bgAlpha: boolean
  shape: DitherShape
  cell: number
  gain: number
  dithA: number
  lineT: number
  lineG: number
  lineA: number
  lineJ: number
  sliceN: number
  sliceO: number
  sliceMode: SliceMode
  seed: number
  boomShape: BoomShape
  boomCell: number
  boomF: number
  boomOrigin: BoomOrigin
  perspX: number
  perspY: number
  rot: number
  W: number
  H: number
}

export interface SvgArt {
  commands: Cmd[]
  bbox: BBox
  fillRule: CanvasFillRule
  name: string
}

export interface BoomFragArt {
  d: string
  path2d: Path2D
  fillRule: CanvasFillRule
  name: string
}

export interface Scene {
  pathData: string
  bbox: BBox
  fillRule: CanvasFillRule
  centers: [number, number][]
}

export const defaultState: EngineState = {
  fx: "type",
  src: "text",
  svgScale: 60,
  align: "center",
  offX: 0,
  offY: 0,
  family: "inter",
  weight: 700,
  text: "Make it loud,\nmake it type.",
  size: 130,
  tracking: -4,
  leading: 1.2,
  fg: "#111113",
  bg: "#f6f6f3",
  bgAlpha: false,
  shape: "dot",
  cell: 12,
  gain: 1.0,
  dithA: 0,
  lineT: 5,
  lineG: 6,
  lineA: 0,
  lineJ: 0,
  sliceN: 14,
  sliceO: 50,
  sliceMode: "alt",
  seed: (Math.random() * 1e6) | 0,
  boomShape: "dot",
  boomCell: 14,
  boomF: 120,
  boomOrigin: "glyph",
  perspX: 0,
  perspY: 0,
  rot: 0,
  W: 1080,
  H: 1080,
}

/* ── Font catalogue ───────────────────────────────────── */

export interface FontDef {
  label: string
  weights: Record<number, string>
  url: (weightName: string) => string
}

export const FONTS: Record<string, FontDef> = {
  inter: {
    label: "Inter",
    weights: {
      100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular",
      500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black",
    },
    url: (n) => `https://cdn.jsdelivr.net/gh/rsms/inter@v3.19/docs/font-files/Inter-${n}.otf`,
  },
  serif: {
    label: "Source Serif",
    weights: {
      200: "ExtraLight", 300: "Light", 400: "Regular",
      600: "Semibold", 700: "Bold", 900: "Black",
    },
    url: (n) => `https://cdn.jsdelivr.net/gh/adobe-fonts/source-serif@release/OTF/SourceSerif4-${n}.otf`,
  },
  anton: {
    label: "Anton",
    weights: { 400: "Regular" },
    url: () => `https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/anton/Anton-Regular.ttf`,
  },
}

const fontCache = new Map<string, opentype.Font>()

export async function fetchFont(family: string, weight: number): Promise<opentype.Font> {
  const def = FONTS[family]
  const key = family + weight
  const cached = fontCache.get(key)
  if (cached) return cached
  const buf = await fetch(def.url(def.weights[weight])).then((r) => {
    if (!r.ok) throw new Error(String(r.status))
    return r.arrayBuffer()
  })
  const font = opentype.parse(buf)
  fontCache.set(key, font)
  return font
}

/* ── Path d string → absolute M/L/C/Q/Z commands ──────── */
/* (H,V→L / S→C / T→Q / A→cubics) */

export function parsePathD(d: string): Cmd[] {
  const out: Cmd[] = []
  let x = 0, y = 0, sx = 0, sy = 0
  let pcx: number | null = null, pcy: number | null = null
  let prev = ""
  const re = /([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(d))) {
    const cmd = m[1]
    const nums = (m[2].match(/-?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || []).map(Number)
    const rel = cmd === cmd.toLowerCase()
    const C = cmd.toUpperCase()
    let i = 0
    const take = (n: number) => nums.slice(i, (i += n))
    const per = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }[C]!
    do {
      if (C === "Z") {
        out.push({ type: "Z" })
        x = sx; y = sy; pcx = pcy = null; prev = "Z"
        break
      }
      const p = take(per)
      if (p.length < per) break
      if (C === "M") {
        x = rel ? x + p[0] : p[0]; y = rel ? y + p[1] : p[1]
        sx = x; sy = y
        out.push({ type: "M", x, y }); pcx = pcy = null; prev = "M"
        // subsequent coordinate pairs are implicit L commands
        while (i < nums.length) {
          const q = take(2)
          if (q.length < 2) break
          x = rel ? x + q[0] : q[0]; y = rel ? y + q[1] : q[1]
          out.push({ type: "L", x, y })
        }
        break
      }
      if (C === "L") {
        x = rel ? x + p[0] : p[0]; y = rel ? y + p[1] : p[1]
        out.push({ type: "L", x, y }); pcx = pcy = null; prev = "L"
      } else if (C === "H") {
        x = rel ? x + p[0] : p[0]
        out.push({ type: "L", x, y }); pcx = pcy = null; prev = "L"
      } else if (C === "V") {
        y = rel ? y + p[0] : p[0]
        out.push({ type: "L", x, y }); pcx = pcy = null; prev = "L"
      } else if (C === "C") {
        const [a1, b1, a2, b2, a3, b3] = p
        const x1 = rel ? x + a1 : a1, y1 = rel ? y + b1 : b1
        const x2 = rel ? x + a2 : a2, y2 = rel ? y + b2 : b2
        x = rel ? x + a3 : a3; y = rel ? y + b3 : b3
        out.push({ type: "C", x1, y1, x2, y2, x, y }); pcx = x2; pcy = y2; prev = "C"
      } else if (C === "S") {
        const [a2, b2, a3, b3] = p
        const x1 = prev === "C" && pcx !== null ? 2 * x - pcx : x
        const y1 = prev === "C" && pcy !== null ? 2 * y - pcy! : y
        const x2 = rel ? x + a2 : a2, y2 = rel ? y + b2 : b2
        x = rel ? x + a3 : a3; y = rel ? y + b3 : b3
        out.push({ type: "C", x1, y1, x2, y2, x, y }); pcx = x2; pcy = y2; prev = "C"
      } else if (C === "Q") {
        const [a1, b1, a2, b2] = p
        const x1 = rel ? x + a1 : a1, y1 = rel ? y + b1 : b1
        x = rel ? x + a2 : a2; y = rel ? y + b2 : b2
        out.push({ type: "Q", x1, y1, x, y }); pcx = x1; pcy = y1; prev = "Q"
      } else if (C === "T") {
        const x1: number = prev === "Q" && pcx !== null ? 2 * x - pcx : x
        const y1: number = prev === "Q" && pcy !== null ? 2 * y - pcy! : y
        x = rel ? x + p[0] : p[0]; y = rel ? y + p[1] : p[1]
        out.push({ type: "Q", x1, y1, x, y }); pcx = x1; pcy = y1; prev = "Q"
      } else if (C === "A") {
        const [rx0, ry0, phi, laf, sf, ex0, ey0] = p
        const ex = rel ? x + ex0 : ex0, ey = rel ? y + ey0 : ey0
        for (const cu of arcToCubics(x, y, rx0, ry0, phi, laf, sf, ex, ey)) out.push(cu)
        x = ex; y = ey; pcx = pcy = null; prev = "L"
      }
    } while (i < nums.length)
  }
  return out
}

/* SVG arc → cubic beziers (standard endpoint→center conversion) */
function arcToCubics(
  x1: number, y1: number, rx: number, ry: number,
  phiDeg: number, laf: number, sf: number, x2: number, y2: number
): Cmd[] {
  if (rx === 0 || ry === 0) return [{ type: "L", x: x2, y: y2 }]
  rx = Math.abs(rx); ry = Math.abs(ry)
  const phi = (phiDeg * Math.PI) / 180
  const cosP = Math.cos(phi), sinP = Math.sin(phi)
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2
  const x1p = cosP * dx + sinP * dy, y1p = -sinP * dx + cosP * dy
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry)
  if (lam > 1) { const s = Math.sqrt(lam); rx *= s; ry *= s }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p
  let co = Math.sqrt(Math.max(0, num / den))
  if (laf === sf) co = -co
  const cxp = (co * rx * y1p) / ry, cyp = (-co * ry * x1p) / rx
  const cx = cosP * cxp - sinP * cyp + (x1 + x2) / 2
  const cy = sinP * cxp + cosP * cyp + (y1 + y2) / 2
  const ang = (ux: number, uy: number, vx: number, vy: number) => {
    const s = ux * vy - uy * vx < 0 ? -1 : 1
    const dot = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy))
    return s * Math.acos(Math.min(1, Math.max(-1, dot)))
  }
  const th1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry)
  let dth = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry)
  if (!sf && dth > 0) dth -= 2 * Math.PI
  if (sf && dth < 0) dth += 2 * Math.PI
  const n = Math.ceil(Math.abs(dth) / (Math.PI / 2))
  const delta = dth / n, k = (4 / 3) * Math.tan(delta / 4)
  const pt = (t: number): [number, number, number, number] => {
    const c = Math.cos(t), s = Math.sin(t)
    return [
      cx + rx * (cosP * c) - ry * (sinP * s),
      cy + rx * (sinP * c) + ry * (cosP * s),
      -rx * cosP * s - ry * sinP * c,
      -rx * sinP * s + ry * cosP * c,
    ]
  }
  const out: Cmd[] = []
  let t = th1
  for (let i2 = 0; i2 < n; i2++) {
    const [px, py, tx, ty] = pt(t)
    const [qx, qy, ux, uy] = pt(t + delta)
    out.push({ type: "C", x1: px + k * tx, y1: py + k * ty, x2: qx - k * ux, y2: qy - k * uy, x: qx, y: qy })
    t += delta
  }
  return out
}

/* Basic shapes → path d */
function shapeToD(el: Element): string {
  const n = (a: string) => parseFloat(el.getAttribute(a) || "") || 0
  switch (el.tagName.toLowerCase()) {
    case "path":
      return el.getAttribute("d") || ""
    case "rect": {
      const x = n("x"), y = n("y"), w = n("width"), h = n("height")
      let rx = n("rx"), ry = n("ry")
      if (rx && !ry) ry = rx
      if (ry && !rx) rx = ry
      rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2)
      if (!rx) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`
      return `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`
    }
    case "circle": {
      const cx = n("cx"), cy = n("cy"), r = n("r")
      return `M${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}Z`
    }
    case "ellipse": {
      const cx = n("cx"), cy = n("cy"), rx = n("rx"), ry = n("ry")
      return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`
    }
    case "polygon":
    case "polyline": {
      const pts = (el.getAttribute("points") || "").trim().split(/[\s,]+/).map(Number)
      if (pts.length < 4) return ""
      let d = `M${pts[0]} ${pts[1]}`
      for (let i = 2; i < pts.length - 1; i += 2) d += `L${pts[i]} ${pts[i + 1]}`
      return d + (el.tagName.toLowerCase() === "polygon" ? "Z" : "")
    }
    case "line":
      return `M${n("x1")} ${n("y1")}L${n("x2")} ${n("y2")}`
  }
  return ""
}

function svgToCommands(text: string): { commands: Cmd[]; fillRule: CanvasFillRule } {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml")
  if (doc.querySelector("parsererror")) throw new Error("Could not parse SVG")
  const root = doc.documentElement
  // insert off-screen so getCTM() resolves transforms
  const holder = document.createElement("div")
  holder.style.cssText = "position:fixed;left:-100000px;top:0;"
  holder.appendChild(root)
  document.body.appendChild(holder)
  try {
    const cmds: Cmd[] = []
    let evenodd = false
    root.querySelectorAll("path,rect,circle,ellipse,polygon,polyline,line").forEach((el) => {
      if (el.closest("defs,clipPath,mask,symbol,pattern,marker")) return
      const d = shapeToD(el)
      if (!d) return
      const c = parsePathD(d)
      const m = (el as SVGGraphicsElement).getCTM()
      if (m)
        for (const k of c) {
          if (k.x !== undefined) {
            const nx = m.a * k.x + m.c * k.y! + m.e, ny = m.b * k.x + m.d * k.y! + m.f
            k.x = nx; k.y = ny
          }
          if (k.x1 !== undefined) {
            const nx = m.a * k.x1 + m.c * k.y1! + m.e, ny = m.b * k.x1 + m.d * k.y1! + m.f
            k.x1 = nx; k.y1 = ny
          }
          if (k.x2 !== undefined) {
            const nx = m.a * k.x2 + m.c * k.y2! + m.e, ny = m.b * k.x2 + m.d * k.y2! + m.f
            k.x2 = nx; k.y2 = ny
          }
        }
      const fr = (el.getAttribute("fill-rule") || getComputedStyle(el).fillRule || "").toLowerCase()
      if (fr === "evenodd") evenodd = true
      cmds.push(...c)
    })
    if (!cmds.length) throw new Error("No shapes found in the SVG")
    return { commands: cmds, fillRule: evenodd ? "evenodd" : "nonzero" }
  } finally {
    holder.remove()
  }
}

export function importSVG(text: string, name: string): SvgArt {
  const r = svgToCommands(text)
  return { commands: r.commands, bbox: bboxOf(r.commands), fillRule: r.fillRule, name }
}

/* Custom boom fragment: normalized to origin-centered, max side = 1 */
export function loadBoomFrag(text: string, name: string): BoomFragArt {
  const r = svgToCommands(text)
  const bb = bboxOf(r.commands)
  const bw = bb.x2 - bb.x1 || 1, bh = bb.y2 - bb.y1 || 1
  const sc = 1 / Math.max(bw, bh)
  const cx = (bb.x1 + bb.x2) / 2, cy = (bb.y1 + bb.y2) / 2
  const unit = r.commands.map((c) => {
    const k: Cmd = { type: c.type }
    if (c.x !== undefined) { k.x = (c.x - cx) * sc; k.y = (c.y! - cy) * sc }
    if (c.x1 !== undefined) { k.x1 = (c.x1 - cx) * sc; k.y1 = (c.y1! - cy) * sc }
    if (c.x2 !== undefined) { k.x2 = (c.x2 - cx) * sc; k.y2 = (c.y2! - cy) * sc }
    return k
  })
  const d = toPathDataPrec(unit, 4)
  return { d, path2d: new Path2D(d), fillRule: r.fillRule, name }
}

/* ── Command utils ────────────────────────────────────── */

export function bboxOf(cmds: Cmd[]): BBox {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity
  const add = (x: number, y: number) => {
    if (x < x1) x1 = x
    if (x > x2) x2 = x
    if (y < y1) y1 = y
    if (y > y2) y2 = y
  }
  for (const c of cmds) {
    if (c.x !== undefined) add(c.x, c.y!)
    if (c.x1 !== undefined) add(c.x1, c.y1!)
    if (c.x2 !== undefined) add(c.x2, c.y2!)
  }
  return { x1, y1, x2, y2 }
}

function toPathData(cmds: Cmd[]) {
  return toPathDataPrec(cmds, 2)
}
function toPathDataPrec(cmds: Cmd[], prec: number) {
  const r = (v: number) => +v.toFixed(prec)
  let d = ""
  for (const c of cmds) {
    if (c.type === "M") d += `M${r(c.x!)} ${r(c.y!)}`
    else if (c.type === "L") d += `L${r(c.x!)} ${r(c.y!)}`
    else if (c.type === "C") d += `C${r(c.x1!)} ${r(c.y1!)} ${r(c.x2!)} ${r(c.y2!)} ${r(c.x!)} ${r(c.y!)}`
    else if (c.type === "Q") d += `Q${r(c.x1!)} ${r(c.y1!)} ${r(c.x!)} ${r(c.y!)}`
    else if (c.type === "Z") d += "Z"
  }
  return d
}

/* ── Source → scene path (shared by text & SVG) ───────── */

export function buildScene(
  S: EngineState,
  font: opentype.Font | null,
  svgArt: SvgArt | null
): Scene | null {
  const { W, H } = S
  let cmds: Cmd[]
  let fillRule: CanvasFillRule = "nonzero"
  const centers: [number, number][] = [] // per-glyph/outline centers for boom origin

  if (S.src === "svg") {
    if (!svgArt) return null
    // fit: content max side = min(W,H) × scale, centered on artboard
    const bb = svgArt.bbox
    const bw = bb.x2 - bb.x1 || 1, bh = bb.y2 - bb.y1 || 1
    const sc = (Math.min(W, H) * (S.svgScale / 100)) / Math.max(bw, bh)
    const tx = W / 2 - (bb.x1 + bw / 2) * sc
    const ty = H / 2 - (bb.y1 + bh / 2) * sc
    cmds = svgArt.commands.map((c) => {
      const k: Cmd = { type: c.type }
      if (c.x !== undefined) { k.x = c.x * sc + tx; k.y = c.y! * sc + ty }
      if (c.x1 !== undefined) { k.x1 = c.x1 * sc + tx; k.y1 = c.y1! * sc + ty }
      if (c.x2 !== undefined) { k.x2 = c.x2 * sc + tx; k.y2 = c.y2! * sc + ty }
      return k
    })
    fillRule = svgArt.fillRule
    // per-outline centers (split on M)
    let cur: Cmd[] = []
    const flush = () => {
      if (cur.length > 1) {
        const cb = bboxOf(cur)
        centers.push([(cb.x1 + cb.x2) / 2, (cb.y1 + cb.y2) / 2])
      }
      cur = []
    }
    for (const k of cmds) {
      if (k.type === "M") flush()
      cur.push(k)
    }
    flush()
  } else {
    if (!font) return null
    const { size, tracking, leading } = S
    const lines = S.text.replace(/\r/g, "").split("\n")
    const scale = size / font.unitsPerEm
    const asc = font.ascender * scale, desc = -font.descender * scale
    const lineH = size * leading
    const blockH = (lines.length - 1) * lineH + asc + desc
    const yTop = (H - blockH) / 2 + asc

    const all: Cmd[] = []
    // some fonts have GSUB lookups opentype.js can't process — fall back to 1:1 mapping
    const toGlyphs = (line: string) => {
      try {
        return font.stringToGlyphs(line)
      } catch {
        return [...line].map((ch) => font.charToGlyph(ch))
      }
    }
    // pass 1: measure glyphs & line widths
    const lineData = lines.map((line) => {
      const glyphs = toGlyphs(line)
      let wsum = 0
      const xs: number[] = []
      for (let i = 0; i < glyphs.length; i++) {
        xs.push(wsum)
        wsum += (glyphs[i].advanceWidth ?? 0) * scale
        if (i < glyphs.length - 1)
          wsum += font.getKerningValue(glyphs[i], glyphs[i + 1]) * scale + tracking
      }
      return { glyphs, xs, wsum }
    })
    const maxW = Math.max(...lineData.map((ld) => ld.wsum), 0)
    const blockX = (W - maxW) / 2
    // pass 2: place lines (block stays centered; lines align within block)
    lineData.forEach((ld, li) => {
      let x0: number
      if (S.align === "left") x0 = blockX
      else if (S.align === "right") x0 = blockX + maxW - ld.wsum
      else x0 = (W - ld.wsum) / 2
      const y = yTop + li * lineH
      ld.glyphs.forEach((g, i) => {
        const gp = g.getPath(x0 + ld.xs[i], y, size)
        const gc = gp.commands as unknown as Cmd[]
        if (gc.length) {
          const gb = bboxOf(gc)
          centers.push([(gb.x1 + gb.x2) / 2, (gb.y1 + gb.y2) / 2])
        }
        all.push(...gc.map((c) => ({ ...c })))
      })
    })
    cmds = all
  }

  // transforms: rotate → perspective, applied to path coords so SVG stays vector
  if (S.rot !== 0 || S.perspX !== 0 || S.perspY !== 0) {
    const th = (S.rot * Math.PI) / 180
    const cosT = Math.cos(th), sinT = Math.sin(th)
    const rx = (S.perspX * Math.PI) / 180, ry = (S.perspY * Math.PI) / 180
    const cx = W / 2, cy = H / 2, f = Math.max(W, H) * 1.2
    const proj = (x: number, y: number): [number, number] => {
      const dx = x - cx, dy = y - cy
      const xr = dx * cosT - dy * sinT
      const yr = dx * sinT + dy * cosT
      const x1 = xr * Math.cos(ry), z1 = xr * Math.sin(ry)
      const y1 = yr * Math.cos(rx), z2 = z1 + yr * Math.sin(rx)
      const s = f / (f + z2)
      return [cx + x1 * s, cy + y1 * s]
    }
    for (const c of cmds) {
      if (c.x !== undefined) [c.x, c.y] = proj(c.x, c.y!)
      if (c.x1 !== undefined) [c.x1, c.y1] = proj(c.x1, c.y1!)
      if (c.x2 !== undefined) [c.x2, c.y2] = proj(c.x2, c.y2!)
    }
    for (const p of centers) [p[0], p[1]] = proj(p[0], p[1])
  }

  // position offset
  if (S.offX !== 0 || S.offY !== 0) {
    for (const c of cmds) {
      if (c.x !== undefined) { c.x += S.offX; c.y! += S.offY }
      if (c.x1 !== undefined) { c.x1 += S.offX; c.y1! += S.offY }
      if (c.x2 !== undefined) { c.x2 += S.offX; c.y2! += S.offY }
    }
    for (const p of centers) { p[0] += S.offX; p[1] += S.offY }
  }

  return { pathData: toPathData(cmds), bbox: bboxOf(cmds), fillRule, centers }
}

/* ── Utils ────────────────────────────────────────────── */

function mulberry(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function sliceOffsets(S: EngineState) {
  const out: number[] = []
  if (S.sliceMode === "rand") {
    const rnd = mulberry(S.seed)
    for (let i = 0; i < S.sliceN; i++) out.push((rnd() * 2 - 1) * S.sliceO)
  } else {
    for (let i = 0; i < S.sliceN; i++) out.push((i % 2 ? -1 : 1) * S.sliceO * 0.5)
  }
  return out
}

/* line jitter: per-stripe horizontal offsets (seeded) */
function lineJitters(S: EngineState, n: number) {
  const rnd = mulberry((S.seed ^ 0x9e3779) >>> 0)
  const out: number[] = []
  for (let i = 0; i < n; i++) out.push((rnd() * 2 - 1) * S.lineJ)
  return out
}

/* dither sampling: render downscaled in rotated grid space → pixel alpha = cell coverage */
function ditherCells(S: EngineState, scene: Scene) {
  const { W, H, cell, dithA } = S
  const D = Math.ceil(Math.hypot(W, H))
  const n = Math.ceil(D / cell)
  const c = document.createElement("canvas")
  c.width = n
  c.height = n
  const g = c.getContext("2d")!
  g.scale(n / D, n / D)
  g.translate(D / 2, D / 2)
  g.rotate((-dithA * Math.PI) / 180)
  g.translate(-W / 2, -H / 2)
  g.fill(new Path2D(scene.pathData), scene.fillRule || "nonzero")
  const data = g.getImageData(0, 0, n, n).data
  const cells: [number, number, number][] = []
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = data[(j * n + i) * 4 + 3] / 255
      if (a > 0.06) cells.push([i, j, a])
    }
  return { cells, D }
}

/* boom fragments: rasterize coverage into cells, scatter outward from origin (seeded) */
function boomFrags(S: EngineState, scene: Scene) {
  const { W, H } = S
  const c = S.boomCell
  const nx = Math.ceil(W / c), ny = Math.ceil(H / c)
  const cv = document.createElement("canvas")
  cv.width = nx
  cv.height = ny
  const g = cv.getContext("2d")!
  g.scale(nx / W, ny / H)
  g.fill(new Path2D(scene.pathData), scene.fillRule || "nonzero")
  const data = g.getImageData(0, 0, nx, ny).data
  const bb = scene.bbox
  const mx = (bb.x1 + bb.x2) / 2, my = (bb.y1 + bb.y2) / 2
  const ANCH: Record<string, [number, number]> = {
    center: [mx, my], top: [mx, bb.y1], bottom: [mx, bb.y2],
    left: [bb.x1, my], right: [bb.x2, my],
    tl: [bb.x1, bb.y1], tr: [bb.x2, bb.y1], bl: [bb.x1, bb.y2], br: [bb.x2, bb.y2],
  }
  const centers = scene.centers && scene.centers.length ? scene.centers : null
  const useGlyph = S.boomOrigin === "glyph" && centers
  const anchor = ANCH[S.boomOrigin] || [mx, my]
  const rnd = mulberry(S.seed)
  const frags: [number, number, number, number][] = []
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const a = data[(j * nx + i) * 4 + 3] / 255
      if (a <= 0.06) continue
      const px = i * c + c / 2, py = j * c + c / 2
      let ox = anchor[0], oy = anchor[1]
      if (useGlyph) {
        let best = Infinity
        for (const [gx, gy] of centers!) {
          const dd = (px - gx) * (px - gx) + (py - gy) * (py - gy)
          if (dd < best) { best = dd; ox = gx; oy = gy }
        }
      }
      const ang = Math.atan2(py - oy, px - ox) + (rnd() * 2 - 1) * 0.45
      const dist = S.boomF * (0.15 + 0.85 * rnd())
      const rot = (rnd() * 2 - 1) * Math.PI * Math.min(S.boomF / 200, 1)
      frags.push([px + Math.cos(ang) * dist, py + Math.sin(ang) * dist, a * c, rot])
    }
  return frags
}

/* ── Canvas render ────────────────────────────────────── */

export function draw(
  g: CanvasRenderingContext2D,
  s: number,
  S: EngineState,
  scene: Scene | null,
  boomFrag: BoomFragArt | null
) {
  const { W, H } = S
  g.save()
  g.clearRect(0, 0, W * s, H * s)
  if (!S.bgAlpha) {
    g.fillStyle = S.bg
    g.fillRect(0, 0, W * s, H * s)
  }
  if (!scene) {
    g.restore()
    return
  }
  g.scale(s, s)
  g.fillStyle = S.fg
  const path = new Path2D(scene.pathData)
  const bb = scene.bbox
  const fr = scene.fillRule || "nonzero"

  switch (S.fx) {
    case "type":
      g.fill(path, fr)
      break

    case "dither": {
      const { cells, D } = ditherCells(S, scene)
      const c = S.cell
      g.save()
      g.translate(W / 2, H / 2)
      g.rotate((S.dithA * Math.PI) / 180)
      g.translate(-D / 2, -D / 2)
      for (const [i, j, a] of cells) {
        if (S.shape === "dot") {
          const r = Math.min(a * S.gain, 1.15) * c * 0.5
          g.beginPath()
          g.arc(i * c + c / 2, j * c + c / 2, r, 0, Math.PI * 2)
          g.fill()
        } else {
          const w = Math.min(a * S.gain, 1) * c
          g.fillRect(i * c + (c - w) / 2, j * c + (c - w) / 2, w, w)
        }
      }
      g.restore()
      break
    }

    case "line": {
      const D = Math.hypot(W, H)
      const step = S.lineT + S.lineG
      const rad = (S.lineA * Math.PI) / 180
      if (S.lineJ === 0) {
        // fast path: no jitter
        g.save()
        g.clip(path, fr)
        g.translate(W / 2, H / 2)
        g.rotate(rad)
        for (let y = -D / 2; y < D / 2; y += step) g.fillRect(-D / 2, y, D, S.lineT)
        g.restore()
      } else {
        // per-stripe: clip each stripe, shift the artwork along the stripe axis
        const n = Math.ceil(D / step)
        const offs = lineJitters(S, n)
        for (let i = 0; i < n; i++) {
          const y = -D / 2 + i * step
          g.save()
          g.translate(W / 2, H / 2)
          g.rotate(rad)
          g.beginPath()
          g.rect(-D / 2 - S.lineJ, y, D + S.lineJ * 2, S.lineT)
          g.clip()
          g.translate(offs[i], 0)
          g.rotate(-rad)
          g.translate(-W / 2, -H / 2)
          g.fill(path, fr)
          g.restore()
        }
      }
      break
    }

    case "slice": {
      const offs = sliceOffsets(S)
      const h = (bb.y2 - bb.y1) / S.sliceN
      offs.forEach((dx, i) => {
        g.save()
        g.beginPath()
        g.rect(-Math.abs(dx) - 2, bb.y1 + i * h, W + Math.abs(dx) * 2 + 4, h)
        g.clip()
        g.translate(dx, 0)
        g.fill(path, fr)
        g.restore()
      })
      break
    }

    case "boom": {
      const custom = S.boomShape === "custom" && boomFrag
      for (const [x, y, sz, rot] of boomFrags(S, scene)) {
        if (custom) {
          g.save()
          g.translate(x, y)
          g.rotate(rot)
          g.scale(sz, sz)
          g.fill(boomFrag!.path2d, boomFrag!.fillRule)
          g.restore()
        } else if (S.boomShape === "dot" || S.boomShape === "custom") {
          g.beginPath()
          g.arc(x, y, sz * 0.5, 0, Math.PI * 2)
          g.fill()
        } else {
          g.save()
          g.translate(x, y)
          g.rotate(rot)
          if (S.boomShape === "square") {
            g.fillRect(-sz / 2, -sz / 2, sz, sz)
          } else {
            // tri
            const r = sz * 0.62
            g.beginPath()
            g.moveTo(0, -r)
            g.lineTo(r * 0.866, r * 0.5)
            g.lineTo(-r * 0.866, r * 0.5)
            g.closePath()
            g.fill()
          }
          g.restore()
        }
      }
      break
    }
  }
  g.restore()
}

/* ── SVG export ───────────────────────────────────────── */

export function buildSVG(S: EngineState, scene: Scene, boomFrag: BoomFragArt | null): string {
  const { W, H, fg } = S
  const d = scene.pathData
  const bb = scene.bbox
  const fra = scene.fillRule === "evenodd" ? ' fill-rule="evenodd"' : ""
  const cra = scene.fillRule === "evenodd" ? ' clip-rule="evenodd"' : ""
  let defs = ""
  let body = ""

  switch (S.fx) {
    case "type":
      body = `<path d="${d}" fill="${fg}"${fra}/>`
      break
    case "dither": {
      const { cells, D } = ditherCells(S, scene)
      const c = S.cell
      const parts: string[] = []
      for (const [i, j, a] of cells) {
        if (S.shape === "dot") {
          const r = Math.min(a * S.gain, 1.15) * c * 0.5
          parts.push(`<circle cx="${(i * c + c / 2).toFixed(1)}" cy="${(j * c + c / 2).toFixed(1)}" r="${r.toFixed(2)}"/>`)
        } else {
          const w = Math.min(a * S.gain, 1) * c
          parts.push(`<rect x="${(i * c + (c - w) / 2).toFixed(1)}" y="${(j * c + (c - w) / 2).toFixed(1)}" width="${w.toFixed(2)}" height="${w.toFixed(2)}"/>`)
        }
      }
      const tf = `translate(${W / 2} ${H / 2}) rotate(${S.dithA}) translate(${-D / 2} ${-D / 2})`
      body = `<g fill="${fg}" transform="${tf}">${parts.join("")}</g>`
      break
    }
    case "line": {
      const D = Math.hypot(W, H)
      const step = S.lineT + S.lineG
      const tf = `translate(${W / 2} ${H / 2}) rotate(${S.lineA})`
      if (S.lineJ === 0) {
        defs = `<clipPath id="t"><path d="${d}"${cra}/></clipPath>`
        const rects: string[] = []
        for (let y = -D / 2; y < D / 2; y += step)
          rects.push(`<rect x="${(-D / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${D.toFixed(1)}" height="${S.lineT}"/>`)
        body = `<g clip-path="url(#t)" fill="${fg}"><g transform="${tf}">${rects.join("")}</g></g>`
      } else {
        const n = Math.ceil(D / step)
        const offs = lineJitters(S, n)
        const back = `rotate(${-S.lineA}) translate(${-W / 2} ${-H / 2})`
        const cps: string[] = [], gs: string[] = []
        for (let i = 0; i < n; i++) {
          const y = -D / 2 + i * step
          cps.push(`<clipPath id="ln${i}"><rect x="${(-D / 2 - S.lineJ).toFixed(1)}" y="${y.toFixed(1)}" width="${(D + S.lineJ * 2).toFixed(1)}" height="${S.lineT}"/></clipPath>`)
          gs.push(`<g clip-path="url(#ln${i})"><path d="${d}" fill="${fg}"${fra} transform="translate(${offs[i].toFixed(2)} 0) ${back}"/></g>`)
        }
        defs = cps.join("")
        body = `<g transform="${tf}">${gs.join("")}</g>`
      }
      break
    }
    case "slice": {
      const offs = sliceOffsets(S)
      const h = (bb.y2 - bb.y1) / S.sliceN
      const cps: string[] = [], gs: string[] = []
      offs.forEach((dx, i) => {
        cps.push(`<clipPath id="s${i}"><rect x="${(-Math.abs(dx) - 2).toFixed(1)}" y="${(bb.y1 + i * h).toFixed(2)}" width="${(W + Math.abs(dx) * 2 + 4).toFixed(1)}" height="${h.toFixed(2)}"/></clipPath>`)
        gs.push(`<g clip-path="url(#s${i})"><path d="${d}" fill="${fg}"${fra} transform="translate(${dx.toFixed(2)} 0)"/></g>`)
      })
      defs = cps.join("")
      body = gs.join("")
      break
    }
    case "boom": {
      const parts: string[] = []
      const custom = S.boomShape === "custom" && boomFrag
      if (custom) {
        const bfr = boomFrag!.fillRule === "evenodd" ? ' fill-rule="evenodd"' : ""
        defs += `<path id="bf" d="${boomFrag!.d}"${bfr}/>`
      }
      for (const [x, y, sz, rot] of boomFrags(S, scene)) {
        if (custom) {
          const deg = ((rot * 180) / Math.PI).toFixed(1)
          parts.push(`<use href="#bf" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg}) scale(${sz.toFixed(2)})"/>`)
        } else if (S.boomShape === "dot" || S.boomShape === "custom") {
          parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(sz * 0.5).toFixed(2)}"/>`)
        } else {
          const deg = ((rot * 180) / Math.PI).toFixed(1)
          if (S.boomShape === "square") {
            parts.push(`<rect x="${(-sz / 2).toFixed(2)}" y="${(-sz / 2).toFixed(2)}" width="${sz.toFixed(2)}" height="${sz.toFixed(2)}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg})"/>`)
          } else {
            const r = sz * 0.62
            const pts = `0,${(-r).toFixed(2)} ${(r * 0.866).toFixed(2)},${(r * 0.5).toFixed(2)} ${(-r * 0.866).toFixed(2)},${(r * 0.5).toFixed(2)}`
            parts.push(`<polygon points="${pts}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg})"/>`)
          }
        }
      }
      body = `<g fill="${fg}">${parts.join("")}</g>`
      break
    }
  }

  const bgRect = S.bgAlpha ? "" : `<rect width="${W}" height="${H}" fill="${S.bg}"/>`
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs ? `<defs>${defs}</defs>` : ""}${bgRect}${body}</svg>`
}

/* ── Download helpers ─────────────────────────────────── */

export function downloadURL(url: string, name: string) {
  const a = document.createElement("a")
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
}

export function timestamp() {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}
