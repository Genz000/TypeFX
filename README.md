# TypeFX — type effect studio

**Live app → https://genz000.github.io/TypeFX/**

Turn text (or any SVG silhouette) into striking vector graphics: halftone dither, stripe lines, glitchy slices, or a full particle explosion — then export as PNG or true-vector SVG.

## Features

- **Two sources** — type multi-line text, or import an SVG file (merged into a single-color silhouette)
- **Real vector type** — fonts are parsed with [opentype.js](https://github.com/opentypejs/opentype.js), so text becomes actual outlines, not pixels
  - Built-in families: Inter (9 weights), Source Serif 4 (6 weights), Anton
  - Or load your own TTF/OTF file — it never leaves the browser
- **Five effects**
  - **Type** — clean solid type
  - **Dither** — halftone dots or squares with cell size, gain, and screen angle
  - **Line** — stripes with thickness, gap, angle, and per-stripe jitter
  - **Slice** — horizontal slices shifted alternately or randomly
  - **Boom** — explode the artwork into circles, squares, triangles, or your own SVG fragment, from any origin point
- **Full layout control** — size, tracking, leading, alignment, rotation, perspective, and drag-to-move directly on the canvas
- **Artboard presets** — social (1:1, 16:9, 4:5, 9:16) and print (A3/A4/A5 @300dpi, Letter, 2:3 poster)
- **Export** — PNG at 1–3× or SVG with text converted to paths (opens anywhere, no fonts needed)

Everything runs client-side; nothing is uploaded.

## Development

```bash
npm install
npm run dev      # http://localhost:5178
npm run build    # production build in dist/
```

Built with React + TypeScript + Vite, [Tailwind CSS](https://tailwindcss.com) and [shadcn/ui](https://ui.shadcn.com). Deployed to GitHub Pages by the workflow in `.github/workflows/deploy.yml` on every push.

## Credits

Inspired by [Typebox](https://todolink.kr/detail/180001), a Korean-language tool by [Todomoon](https://www.youtube.com/@todomoon_) — this is an English reimplementation with a shadcn/ui interface and Latin-focused font set.
