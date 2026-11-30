# Jurnal Rak — Journal Aggregator Prototype

Prototype agregator jurnal dari tujuh sumber — Scopus, Sinta, DOAJ, Google Scholar, Crossref, Europe PMC, dan arXiv — lengkap dengan design system FigCraft, hero Web3D, dan API agregasi.

## Live Demo

- Landing page: https://frontend-prototype-gamma.vercel.app
- Workspace: https://frontend-prototype-gamma.vercel.app/app

## Sumber Desain

- File FigCraft: `jurnal-rak.figcraft` (3 pages: Design System, Landing, Workspace).
- Token, aset fallback, dan preview: `figcraft-assets/` (disalin juga ke `public/figcraft-assets/` untuk runtime).
- Aksen: amber `#F5C542`, deep accent `#A34A07`, ink `#17150F`, cream `#F7F2E7`.
- Prototype FigCraft: smartAnimate + spring `stiffness 300, damping 20`.

## Backend & API

Kontrak dulu, implementasi kemudian. Artefak lokal ada di `postman/`:

- `postman/openapi.yaml` — spesifikasi OpenAPI 3.1.
- `postman/collection.yaml` — collection dengan example dan assertion.
- `postman/mocks/jurnal-rak/` — mock CLI untuk skenario `default`, `upstream-down`, `all-down`.
- `src/server/schemas/paper.ts` — Zod schema yang dipakai server dan cocok dengan OpenAPI.

Endpoint:

- `GET /api/papers?q=&category=&source=&openAccess=&page=&limit=` → `{data, meta}`.
- `GET /api/papers/:id` → `{data: Paper}` atau 404.
- `GET /api/sources` → `{data: SourceMeta[]}`.
- `GET /api/categories` → `{data: CategoryMeta[]}`.

Perilaku agregasi:

- DOAJ v4: live, tanpa API key, `pageSize` maks 50.
- OpenAlex: live, opsional `OPENALEX_API_KEY`; dipetakan ke label UI `Google Scholar`.
- Crossref: live, keyless; `CROSSREF_MAILTO` mengaktifkan polite pool.
- Europe PMC: live, keyless, `resultType=core` agar abstrak tersedia.
- arXiv: live, keyless, Atom XML; throttle 1 permintaan per 3 detik.
- Scopus/Sinta: adapter stub, mengembalikan status `down` sampai kredensial tersedia.
- Satu sumber gagal tetap `200` dengan `meta.warnings`; semua gagal → `502`.
- Dedupe by DOI, cache query 60 detik, dan cache detail via Drizzle/Neon atau in-memory TTL.

`DATABASE_URL` opsional. Tanpa env, cache memakai `Map` TTL 1 jam. Salin `.env.example` ke `.env.local` untuk mengisi kredensial.

## Web3D & Motion

- Hero memakai satu canvas React Three Fiber dengan kartu jurnal 3D interaktif, pointer parallax, dan kamera scroll-linked.
- GSAP ScrollTrigger adalah authority untuk scroll; `useFrame` hanya me-lerp objek Three.
- Fallback statis FigCraft dipakai saat `prefers-reduced-motion`, WebGL gagal, atau canvas belum siap.
- Canvas lazy-loaded, `dpr` dibatasi, tanpa shadow, dijeda saat offscreen, resource di-dispose saat unmount.
- Shortcut: `Ctrl/Cmd + K` fokus search, `Esc` tutup overlay.

## Fitur Prototype

- Pencarian & filter multi-sumber (live + fallback).
- Folder & reading list, citation tools, AI summary mock, TTS mock.
- 3-pane workspace, dark mode, mobile drawer, toast, deep link `?paper=`.

## Menjalankan Lokal

```bash
cd D:\vessel2\frontend-prototype
npm install
npm run dev
```

Buka http://localhost:3000

Mock API lokal:

```bash
postman mock run ./postman/mocks/jurnal-rak
```

Lalu arahkan `baseUrl` ke `http://localhost:4500`.

## Deploy

```bash
npx vercel --prod
```
