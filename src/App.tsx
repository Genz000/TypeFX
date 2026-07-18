import { useCallback, useEffect, useRef, useState } from "react"
import opentype from "opentype.js"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  AlignCenter, AlignLeft, AlignRight, Dices, Download, RotateCcw, Upload,
} from "lucide-react"
import {
  FONTS, buildScene, buildSVG, defaultState, draw, downloadURL, fetchFont,
  importSVG, loadBoomFrag, timestamp,
  type BoomFragArt, type EngineState, type Scene, type SvgArt,
} from "@/lib/engine"

/* ── Small building blocks ────────────────────────────── */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-2.5">
      <legend className="mb-2.5 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
        {title}
      </legend>
      {children}
    </fieldset>
  )
}

function SliderRow({
  label, value, min, max, step = 1, decimals = 0, onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  decimals?: number
  onChange: (v: number) => void
}) {
  const [text, setText] = useState<string | null>(null)
  const commit = () => {
    if (text === null) return
    const v = parseFloat(text)
    setText(null)
    if (!Number.isNaN(v)) onChange(Math.min(max, Math.max(min, v)))
  }
  return (
    <div className="flex items-center gap-2.5">
      <Label className="w-16 shrink-0 text-xs font-normal text-muted-foreground">{label}</Label>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={([v]) => onChange(v)}
        className="flex-1"
      />
      <Input
        className="h-7 w-16 shrink-0 px-2 text-right text-xs tabular-nums"
        value={text ?? value.toFixed(decimals)}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        inputMode="decimal"
      />
    </div>
  )
}

function ColorRow({
  label, value, onChange,
}: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState<string | null>(null)
  const commit = () => {
    if (text === null) return
    let v = text.trim()
    setText(null)
    if (v && v[0] !== "#") v = "#" + v
    if (/^#[0-9a-f]{3}$/i.test(v)) v = "#" + v[1] + v[1] + v[2] + v[2] + v[3] + v[3]
    if (/^#[0-9a-f]{6}$/i.test(v)) onChange(v.toLowerCase())
  }
  return (
    <div className="flex items-center gap-2.5">
      <Label className="w-16 shrink-0 text-xs font-normal text-muted-foreground">{label}</Label>
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-10 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-0.5"
      />
      <Input
        className="h-8 flex-1 font-mono text-xs uppercase"
        value={text ?? value.toUpperCase()}
        maxLength={7}
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
    </div>
  )
}

function PresetChips({
  presets, W, H, onPick,
}: {
  presets: [string, number, number, string?][]
  W: number
  H: number
  onPick: (w: number, h: number) => void
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {presets.map(([label, w, h, title]) => (
        <Button
          key={label}
          size="sm"
          variant={w === W && h === H ? "default" : "outline"}
          className="h-7 rounded-full px-3 text-xs"
          title={title}
          onClick={() => onPick(w, h)}
        >
          {label}
        </Button>
      ))}
    </div>
  )
}

/* ── App ──────────────────────────────────────────────── */

export default function App() {
  const [S, setS] = useState<EngineState>(defaultState)
  const patch = useCallback((p: Partial<EngineState>) => setS((s) => ({ ...s, ...p })), [])

  const [font, setFont] = useState<opentype.Font | null>(null)
  const [customFont, setCustomFont] = useState<opentype.Font | null>(null)
  const [customName, setCustomName] = useState("")
  const [svgArt, setSvgArt] = useState<SvgArt | null>(null)
  const [boomFrag, setBoomFrag] = useState<BoomFragArt | null>(null)
  const [status, setStatus] = useState("")
  const [busy, setBusy] = useState(false)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sceneRef = useRef<Scene | null>(null)
  const fontFileRef = useRef<HTMLInputElement>(null)
  const svgFileRef = useRef<HTMLInputElement>(null)
  const fragFileRef = useRef<HTMLInputElement>(null)

  /* font loading */
  useEffect(() => {
    if (S.family === "custom") {
      setFont(customFont)
      setStatus(customFont ? `Custom font · ${customName}` : "Load a TTF/OTF font file")
      return
    }
    const def = FONTS[S.family]
    const name = def.weights[S.weight]
    let cancelled = false
    setBusy(true)
    setStatus(`Loading ${def.label} ${name}…`)
    fetchFont(S.family, S.weight)
      .then((f) => {
        if (cancelled) return
        setFont(f)
        setStatus(`${def.label} ${name}`)
      })
      .catch(() => {
        if (cancelled) return
        setFont(null)
        setStatus("Font failed to load — check your connection")
      })
      .finally(() => { if (!cancelled) setBusy(false) })
    return () => { cancelled = true }
  }, [S.family, S.weight, customFont, customName])

  /* render */
  useEffect(() => {
    const scene = buildScene(S, font, svgArt)
    sceneRef.current = scene
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.width = S.W
    canvas.height = S.H
    draw(canvas.getContext("2d")!, 1, S, scene, boomFrag)
  }, [S, font, svgArt, boomFrag])

  /* family switch (normalizes weight) */
  const setFamily = (family: string) => {
    if (!family) return
    if (family === "custom") {
      patch({ family })
      if (!customFont) fontFileRef.current?.click()
      return
    }
    const weights = Object.keys(FONTS[family].weights).map(Number)
    const weight = weights.includes(S.weight)
      ? S.weight
      : weights.includes(700) ? 700 : weights.includes(400) ? 400 : weights[0]
    patch({ family, weight })
  }

  /* uploads */
  const onFontFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const f = opentype.parse(reader.result as ArrayBuffer)
        setCustomFont(f)
        setCustomName(file.name.replace(/\.(ttf|otf)$/i, ""))
        patch({ family: "custom" })
      } catch {
        setStatus("Could not parse font (TTF/OTF only)")
      }
    }
    reader.readAsArrayBuffer(file)
  }
  const onSvgFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      try {
        setSvgArt(importSVG(reader.result as string, file.name))
        setStatus(file.name)
      } catch (err) {
        setStatus("Import failed: " + (err as Error).message)
      }
    }
    reader.readAsText(file)
  }
  const onFragFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      try {
        setBoomFrag(loadBoomFrag(reader.result as string, file.name))
        setStatus("Fragment: " + file.name)
      } catch (err) {
        setStatus("Fragment import failed: " + (err as Error).message)
      }
    }
    reader.readAsText(file)
  }

  /* export */
  const [pngScale, setPngScale] = useState("2")
  const savePng = () => {
    const scene = sceneRef.current
    if (!scene) return
    const s = +pngScale
    const c = document.createElement("canvas")
    c.width = S.W * s
    c.height = S.H * s
    draw(c.getContext("2d")!, s, S, scene, boomFrag)
    c.toBlob((b) => {
      if (!b) return
      const u = URL.createObjectURL(b)
      downloadURL(u, `typefx-${timestamp()}.png`)
      setTimeout(() => URL.revokeObjectURL(u), 5000)
    }, "image/png")
  }
  const saveSvg = () => {
    const scene = sceneRef.current
    if (!scene) return
    const b = new Blob([buildSVG(S, scene, boomFrag)], { type: "image/svg+xml" })
    const u = URL.createObjectURL(b)
    downloadURL(u, `typefx-${timestamp()}.svg`)
    setTimeout(() => URL.revokeObjectURL(u), 5000)
  }

  /* canvas drag to move */
  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number; scale: number } | null>(null)
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    drag.current = { sx: e.clientX, sy: e.clientY, ox: S.offX, oy: S.offY, scale: S.W / rect.width }
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* synthetic events */ }
  }
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current
    if (!d) return
    patch({
      offX: Math.round(d.ox + (e.clientX - d.sx) * d.scale),
      offY: Math.round(d.oy + (e.clientY - d.sy) * d.scale),
    })
  }
  const onPointerUp = () => { drag.current = null }

  const reroll = () => patch({ seed: (Math.random() * 1e6) | 0 })
  const offRange = Math.max(S.W, S.H)
  const weightEntries = S.family === "custom" ? [] : Object.entries(FONTS[S.family].weights)

  /* resizable sidebar (desktop) */
  const [sidebarW, setSidebarW] = useState(() => {
    const v = +(localStorage.getItem("typefx-sidebar-w") || 0)
    return v >= 300 && v <= 640 ? v : 400
  })
  useEffect(() => {
    localStorage.setItem("typefx-sidebar-w", String(sidebarW))
  }, [sidebarW])
  const sideDrag = useRef<{ sx: number; w: number } | null>(null)
  const onHandleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    sideDrag.current = { sx: e.clientX, w: sidebarW }
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* synthetic events */ }
  }
  const onHandleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = sideDrag.current
    if (!d) return
    setSidebarW(Math.min(640, Math.max(300, d.w + (e.clientX - d.sx))))
  }
  const onHandleUp = () => { sideDrag.current = null }

  return (
    <div className="dark flex h-dvh flex-col bg-background text-foreground">
      {/* hidden file inputs */}
      <input ref={fontFileRef} type="file" accept=".ttf,.otf,font/ttf,font/otf" hidden
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFontFile(f); e.target.value = "" }} />
      <input ref={svgFileRef} type="file" accept=".svg,image/svg+xml" hidden
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onSvgFile(f); e.target.value = "" }} />
      <input ref={fragFileRef} type="file" accept=".svg,image/svg+xml" hidden
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFragFile(f); e.target.value = "" }} />

      {/* header */}
      <header className="flex shrink-0 items-center gap-4 border-b bg-card px-5 py-3">
        <div className="flex items-baseline gap-2">
          <span className="rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
            studio
          </span>
          <span className="text-[15px] font-extrabold tracking-tight">
            Type<em className="not-italic text-red-500">FX</em>
          </span>
        </div>
        <div className={`ml-auto max-w-[40%] truncate text-xs tabular-nums ${busy ? "text-red-500" : "text-muted-foreground"}`}>
          {status}
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col-reverse md:flex-row">
        {/* sidebar */}
        <aside
          className="min-h-0 flex-1 border-t bg-card md:w-[var(--sidebar-w)] md:flex-none md:border-t-0 md:border-r"
          style={{ "--sidebar-w": `${sidebarW}px` } as React.CSSProperties}
        >
          <ScrollArea className="h-full">
            <div className="space-y-6 p-5 pb-10">
              <Section title="Source">
                <Tabs value={S.src} onValueChange={(v) => {
                  patch({ src: v as EngineState["src"] })
                  if (v === "svg" && !svgArt) setStatus("Load an SVG file")
                }}>
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="text">Text</TabsTrigger>
                    <TabsTrigger value="svg">SVG file</TabsTrigger>
                  </TabsList>
                </Tabs>
              </Section>

              {S.src === "text" && (
                <>
                  <Section title="Text">
                    <Textarea
                      value={S.text}
                      rows={3}
                      spellCheck={false}
                      className="min-h-16 resize-y text-sm"
                      onChange={(e) => patch({ text: e.target.value })}
                    />
                    <ToggleGroup
                      type="single"
                      variant="outline"
                      value={S.align}
                      onValueChange={(v) => { if (v) patch({ align: v as EngineState["align"] }) }}
                      className="w-full"
                    >
                      <ToggleGroupItem value="left" className="flex-1" aria-label="Align left"><AlignLeft /></ToggleGroupItem>
                      <ToggleGroupItem value="center" className="flex-1" aria-label="Align center"><AlignCenter /></ToggleGroupItem>
                      <ToggleGroupItem value="right" className="flex-1" aria-label="Align right"><AlignRight /></ToggleGroupItem>
                    </ToggleGroup>
                  </Section>

                  <Section title="Font">
                    <ToggleGroup
                      type="single"
                      variant="outline"
                      value={S.family}
                      onValueChange={setFamily}
                      className="w-full"
                    >
                      <ToggleGroupItem value="inter" className="flex-1 text-xs">Inter</ToggleGroupItem>
                      <ToggleGroupItem value="serif" className="flex-1 text-xs">Serif</ToggleGroupItem>
                      <ToggleGroupItem value="anton" className="flex-1 text-xs">Anton</ToggleGroupItem>
                      <ToggleGroupItem value="custom" className="flex-1 text-xs">My font</ToggleGroupItem>
                    </ToggleGroup>
                    {S.family === "custom" && (
                      <div className="flex items-center gap-2.5">
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => fontFileRef.current?.click()}>
                          <Upload /> Load file
                        </Button>
                        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                          {customName || "None"}
                        </span>
                      </div>
                    )}
                    {S.family !== "custom" && (
                      <div className="flex items-center gap-2.5">
                        <Label className="w-16 shrink-0 text-xs font-normal text-muted-foreground">Weight</Label>
                        <Select
                          value={String(S.weight)}
                          onValueChange={(v) => patch({ weight: +v })}
                          disabled={weightEntries.length < 2}
                        >
                          <SelectTrigger className="h-8 flex-1 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {weightEntries.map(([w, n]) => (
                              <SelectItem key={w} value={w} className="text-xs">{n} {w}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                    <SliderRow label="Size" value={S.size} min={30} max={2000} onChange={(v) => patch({ size: v })} />
                    <SliderRow label="Tracking" value={S.tracking} min={-40} max={120} onChange={(v) => patch({ tracking: v })} />
                    <SliderRow label="Leading" value={S.leading} min={0.8} max={2.2} step={0.01} decimals={2} onChange={(v) => patch({ leading: v })} />
                  </Section>
                </>
              )}

              {S.src === "svg" && (
                <Section title="SVG file">
                  <Button variant="outline" className="w-full" onClick={() => svgFileRef.current?.click()}>
                    <Upload /> Load SVG
                  </Button>
                  <div className="flex items-center gap-2.5">
                    <Label className="w-16 shrink-0 text-xs font-normal text-muted-foreground">File</Label>
                    <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{svgArt?.name || "None"}</span>
                  </div>
                  <SliderRow label="Scale" value={S.svgScale} min={10} max={200} onChange={(v) => patch({ svgScale: v })} />
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    Illustrator (.ai) files can't be read directly — use "Save As → SVG" first.
                    Shapes are merged into a single-color silhouette before effects are applied.
                  </p>
                </Section>
              )}

              <Separator />

              <Section title="Position · Transform">
                <SliderRow label="X" value={S.offX} min={-offRange} max={offRange} onChange={(v) => patch({ offX: v })} />
                <SliderRow label="Y" value={S.offY} min={-offRange} max={offRange} onChange={(v) => patch({ offY: v })} />
                <SliderRow label="Rotate" value={S.rot} min={-180} max={180} onChange={(v) => patch({ rot: v })} />
                <SliderRow label="Persp ↕" value={S.perspX} min={-45} max={45} onChange={(v) => patch({ perspX: v })} />
                <SliderRow label="Persp ↔" value={S.perspY} min={-45} max={45} onChange={(v) => patch({ perspY: v })} />
                <div className="flex justify-end">
                  <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground"
                    onClick={() => patch({ rot: 0, perspX: 0, perspY: 0, offX: 0, offY: 0 })}>
                    <RotateCcw /> Reset
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">Tip: drag directly on the canvas to move the artwork.</p>
              </Section>

              <Separator />

              <Section title="Colors">
                <ColorRow label="Ink" value={S.fg} onChange={(v) => patch({ fg: v })} />
                <ColorRow label="Paper" value={S.bg} onChange={(v) => patch({ bg: v })} />
                <div className="flex items-center gap-2.5">
                  <Label className="w-16 shrink-0 text-xs font-normal text-muted-foreground">Alpha</Label>
                  <Switch checked={S.bgAlpha} onCheckedChange={(v) => patch({ bgAlpha: v })} />
                  <span className="text-xs text-muted-foreground">Transparent background</span>
                </div>
              </Section>

              <Separator />

              <Section title="Effect">
                <Tabs value={S.fx} onValueChange={(v) => patch({ fx: v as EngineState["fx"] })}>
                  <TabsList className="grid h-auto w-full grid-cols-5">
                    <TabsTrigger value="type" className="px-1 text-xs">Type</TabsTrigger>
                    <TabsTrigger value="dither" className="px-1 text-xs">Dither</TabsTrigger>
                    <TabsTrigger value="line" className="px-1 text-xs">Line</TabsTrigger>
                    <TabsTrigger value="slice" className="px-1 text-xs">Slice</TabsTrigger>
                    <TabsTrigger value="boom" className="px-1 text-xs">Boom</TabsTrigger>
                  </TabsList>
                </Tabs>

                {S.fx === "dither" && (
                  <div className="space-y-2.5 rounded-lg border border-dashed p-3">
                    <div className="flex items-center gap-2.5">
                      <Label className="w-16 shrink-0 text-xs font-normal text-muted-foreground">Shape</Label>
                      <ToggleGroup type="single" variant="outline" value={S.shape}
                        onValueChange={(v) => { if (v) patch({ shape: v as EngineState["shape"] }) }} className="flex-1">
                        <ToggleGroupItem value="dot" className="flex-1 text-xs">Dots</ToggleGroupItem>
                        <ToggleGroupItem value="square" className="flex-1 text-xs">Squares</ToggleGroupItem>
                      </ToggleGroup>
                    </div>
                    <SliderRow label="Cell size" value={S.cell} min={4} max={40} onChange={(v) => patch({ cell: v })} />
                    <SliderRow label="Dot gain" value={S.gain} min={0.4} max={1.6} step={0.01} decimals={2} onChange={(v) => patch({ gain: v })} />
                    <SliderRow label="Angle" value={S.dithA} min={-90} max={90} onChange={(v) => patch({ dithA: v })} />
                  </div>
                )}

                {S.fx === "line" && (
                  <div className="space-y-2.5 rounded-lg border border-dashed p-3">
                    <SliderRow label="Thickness" value={S.lineT} min={1} max={30} onChange={(v) => patch({ lineT: v })} />
                    <SliderRow label="Gap" value={S.lineG} min={1} max={40} onChange={(v) => patch({ lineG: v })} />
                    <SliderRow label="Angle" value={S.lineA} min={-90} max={90} onChange={(v) => patch({ lineA: v })} />
                    <SliderRow label="Jitter" value={S.lineJ} min={0} max={120} onChange={(v) => patch({ lineJ: v })} />
                    <div className="flex justify-end">
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={reroll}>
                        <Dices /> Shuffle
                      </Button>
                    </div>
                  </div>
                )}

                {S.fx === "slice" && (
                  <div className="space-y-2.5 rounded-lg border border-dashed p-3">
                    <SliderRow label="Slices" value={S.sliceN} min={2} max={60} onChange={(v) => patch({ sliceN: v })} />
                    <SliderRow label="Offset" value={S.sliceO} min={0} max={200} onChange={(v) => patch({ sliceO: v })} />
                    <div className="flex items-center gap-2.5">
                      <Label className="w-16 shrink-0 text-xs font-normal text-muted-foreground">Mode</Label>
                      <ToggleGroup type="single" variant="outline" value={S.sliceMode}
                        onValueChange={(v) => { if (v) patch({ sliceMode: v as EngineState["sliceMode"] }) }} className="flex-1">
                        <ToggleGroupItem value="alt" className="flex-1 text-xs">Alternate</ToggleGroupItem>
                        <ToggleGroupItem value="rand" className="flex-1 text-xs">Random</ToggleGroupItem>
                      </ToggleGroup>
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={reroll}>
                        <Dices /> Shuffle
                      </Button>
                    </div>
                  </div>
                )}

                {S.fx === "boom" && (
                  <div className="space-y-2.5 rounded-lg border border-dashed p-3">
                    <div className="flex items-center gap-2.5">
                      <Label className="w-16 shrink-0 text-xs font-normal text-muted-foreground">Origin</Label>
                      <Select value={S.boomOrigin} onValueChange={(v) => patch({ boomOrigin: v as EngineState["boomOrigin"] })}>
                        <SelectTrigger className="h-8 flex-1 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="glyph" className="text-xs">Each glyph</SelectItem>
                          <SelectItem value="center" className="text-xs">Center</SelectItem>
                          <SelectItem value="top" className="text-xs">Top</SelectItem>
                          <SelectItem value="bottom" className="text-xs">Bottom</SelectItem>
                          <SelectItem value="left" className="text-xs">Left</SelectItem>
                          <SelectItem value="right" className="text-xs">Right</SelectItem>
                          <SelectItem value="tl" className="text-xs">Top left</SelectItem>
                          <SelectItem value="tr" className="text-xs">Top right</SelectItem>
                          <SelectItem value="bl" className="text-xs">Bottom left</SelectItem>
                          <SelectItem value="br" className="text-xs">Bottom right</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Label className="w-16 shrink-0 text-xs font-normal text-muted-foreground">Pieces</Label>
                      <ToggleGroup type="single" variant="outline" value={S.boomShape}
                        onValueChange={(v) => {
                          if (!v) return
                          patch({ boomShape: v as EngineState["boomShape"] })
                          if (v === "custom" && !boomFrag) setStatus("Load an SVG to use as fragments (falls back to dots)")
                        }} className="flex-1">
                        <ToggleGroupItem value="dot" className="flex-1 text-xs">●</ToggleGroupItem>
                        <ToggleGroupItem value="square" className="flex-1 text-xs">■</ToggleGroupItem>
                        <ToggleGroupItem value="tri" className="flex-1 text-xs">▲</ToggleGroupItem>
                        <ToggleGroupItem value="custom" className="flex-1 text-xs">SVG</ToggleGroupItem>
                      </ToggleGroup>
                    </div>
                    {S.boomShape === "custom" && (
                      <div className="flex items-center gap-2.5">
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => fragFileRef.current?.click()}>
                          <Upload /> Load
                        </Button>
                        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{boomFrag?.name || "None"}</span>
                      </div>
                    )}
                    <SliderRow label="Piece size" value={S.boomCell} min={6} max={400} onChange={(v) => patch({ boomCell: v })} />
                    <SliderRow label="Force" value={S.boomF} min={0} max={4000} onChange={(v) => patch({ boomF: v })} />
                    <div className="flex justify-end">
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={reroll}>
                        <Dices /> Shuffle
                      </Button>
                    </div>
                  </div>
                )}
              </Section>

              <Separator />

              <Section title="Artboard">
                <div className="flex items-center gap-2">
                  <Input type="number" className="h-8 text-xs tabular-nums" value={S.W} min={100} max={4000} step={10}
                    onChange={(e) => patch({ W: Math.max(100, +e.target.value || 1080) })} />
                  <span className="text-xs text-muted-foreground">×</span>
                  <Input type="number" className="h-8 text-xs tabular-nums" value={S.H} min={100} max={4000} step={10}
                    onChange={(e) => patch({ H: Math.max(100, +e.target.value || 1080) })} />
                </div>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Social</p>
                <PresetChips
                  W={S.W} H={S.H} onPick={(w, h) => patch({ W: w, H: h })}
                  presets={[["1:1", 1080, 1080], ["16:9", 1920, 1080], ["4:5", 1080, 1350], ["9:16", 1080, 1920]]}
                />
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Poster · Print</p>
                <PresetChips
                  W={S.W} H={S.H} onPick={(w, h) => patch({ W: w, H: h })}
                  presets={[
                    ["A4", 2480, 3508, "A4 portrait · 210×297mm @300dpi"],
                    ["A4 wide", 3508, 2480, "A4 landscape · 297×210mm @300dpi"],
                    ["A3", 3508, 4961, "A3 portrait · 297×420mm @300dpi"],
                    ["A5", 1748, 2480, "A5 portrait · 148×210mm @300dpi"],
                    ["2:3", 1500, 2100, "Poster 2:3"],
                    ["Letter", 1240, 1748, "US Letter approx."],
                  ]}
                />
              </Section>

              <Separator />

              <Section title="Export">
                <div className="flex items-center gap-2.5">
                  <Label className="w-16 shrink-0 text-xs font-normal text-muted-foreground">PNG scale</Label>
                  <Select value={pngScale} onValueChange={setPngScale}>
                    <SelectTrigger className="h-8 flex-1 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1" className="text-xs">1×</SelectItem>
                      <SelectItem value="2" className="text-xs">2×</SelectItem>
                      <SelectItem value="3" className="text-xs">3×</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex gap-2">
                  <Button className="flex-1" onClick={savePng} disabled={busy}>
                    <Download /> Save PNG
                  </Button>
                  <Button variant="outline" className="flex-1" onClick={saveSvg} disabled={busy}>
                    <Download /> Save SVG
                  </Button>
                </div>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  SVG export converts text to paths, so it opens anywhere as pure vectors — no fonts required.
                </p>
              </Section>
            </div>
          </ScrollArea>
        </aside>

        {/* sidebar resize handle */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize control panel"
          className="hidden w-1.5 shrink-0 cursor-col-resize touch-none transition-colors hover:bg-red-500/50 active:bg-red-500/70 md:block"
          style={{ marginLeft: "-3px" }}
          onPointerDown={onHandleDown}
          onPointerMove={onHandleMove}
          onPointerUp={onHandleUp}
          onPointerCancel={onHandleUp}
        />

        {/* stage */}
        <div className="flex h-[44dvh] min-w-0 items-center justify-center overflow-hidden p-4 md:h-auto md:flex-1 md:p-7">
          <canvas
            ref={canvasRef}
            width={S.W}
            height={S.H}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            className={`max-h-full max-w-full cursor-grab touch-none rounded-sm shadow-[0_0_0_1px_rgba(255,255,255,.07),0_24px_70px_rgba(0,0,0,.55)] active:cursor-grabbing ${
              S.bgAlpha ? "bg-[conic-gradient(#26262a_0_25%,#333338_0_50%,#26262a_0_75%,#333338_0)] bg-[size:20px_20px]" : "bg-white"
            }`}
          />
        </div>
      </main>
    </div>
  )
}
