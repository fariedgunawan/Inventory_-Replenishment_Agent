# Restock desk: panduan frontend dan API

Dec 19, 2026 · Alma

## Ringkasan

Restock desk adalah web app untuk tim sales dan stok toko grosir (FMCG): apa yang harus dipesan minggu ini, produk mana yang bisa habis sebelum kiriman berikutnya, dan apa dampaknya kalau supplier telat atau anggaran dipotong. Frontend-nya sudah jalan dan terhubung ke API; tugas di dokumen ini adalah mempercantik tampilan dan pengalaman pakai, bukan mengubah logika atau data.

- **Pengguna utama:** rekruter atau HR yang mencoba demo portofolio 2–5 menit, serta orang sales FMCG yang tidak paham istilah statistik.
- **Perangkat:** desktop dan HP sama pentingnya.
- **Boleh diubah:** tata letak, tipografi, warna, ikon, animasi kecil, komponen, empty state, loading state, responsif, aksesibilitas.
- **Jangan diubah tanpa diskusi:** kontrak API, alur bangun-server (cold start), batasan di bagian "Hal yang tidak boleh berubah".
- **Demo live:** API <https://restock-api-412a.onrender.com> (dokumentasi interaktif di `/docs`). Frontend akan di-deploy ke Vercel.

## Tech stack dan framework

Frontend memakai Next.js App Router dengan TypeScript dan CSS biasa, tanpa library UI atau chart, supaya bundle kecil dan mudah dirapikan.

| Bagian | Pilihan sekarang | Catatan untuk FE |
|---|---|---|
| Framework | Next.js 16.5 (App Router), React 19.3 | Semua halaman client component (`"use client"`). Data diambil di browser, bukan di server Vercel. |
| Bahasa | TypeScript 7 (strict) | `npm run typecheck` harus bersih. |
| Styling | CSS global di `app/globals.css` dengan CSS variables | Boleh pindah ke Tailwind atau CSS Modules, asal token warna dan ukuran dipertahankan. |
| Font | Archivo Variable via `@fontsource-variable/archivo` (self-hosted, axis lebar) | Jangan ganti ke Google Fonts CDN. |
| Chart | SVG buatan sendiri di `components/charts.tsx` | Boleh pakai library (Recharts, visx) kalau tetap terbaca di layar 390 px. |
| Ikon | SVG inline di `components/Shell.tsx` | Boleh pakai lucide-react atau sejenisnya. |
| Hosting | Vercel (Root Directory `app/frontend`) | Env `NEXT_PUBLIC_API_URL` wajib diisi. |
| Backend | FastAPI di Render (free, Docker) | Tidur setelah 15 menit idle, bangun sekitar 1 menit. |

Node.js 20 atau lebih baru wajib. Tidak ada state management library; state disimpan di React state, dan pilihan toko di `localStorage`.

## Struktur folder frontend

Semua pemanggilan API lewat satu file, `lib/api.ts`; halaman tidak memanggil `fetch` langsung.

```text
app/frontend/
  app/
    layout.tsx              # font, globals.css, Shell (navigasi + pilihan toko)
    globals.css             # semua token warna, ukuran, komponen
    page.tsx                # This week (dashboard)
    products/page.tsx       # daftar produk + filter + cari
    products/[sku]/page.tsx # detail produk
    what-if/page.tsx        # skenario supplier/permintaan + anggaran/ruang
    ask/page.tsx            # chat dengan agent
  components/
    Shell.tsx               # sidebar desktop, top bar + tab bar HP, pilihan toko, banner bangun-server
    ui.tsx                  # StatusChip, RiskMeter, UseMeter, OrderTag, SkuItem, Loading, ErrorNote, Panel, DataNote
    charts.tsx              # ForecastChart (P50 + pita P90), StockChart (stok per minggu)
  lib/
    api.ts                  # API_URL, api(), useApi(), qs(), semua tipe respons
    format.ts               # format angka/uang/tanggal, teks status, nama faktor forecast, nama tool agent
  public/icon.svg
  .env.example              # NEXT_PUBLIC_API_URL
  run_frontend.bat          # jalankan di Windows dengan sekali klik
```

## Alur pengguna per halaman

Pengunjung mendarat di This week; dari sana empat menu dan tautan di setiap kartu membawa ke halaman lain. Pilihan toko di menu berlaku untuk semua halaman.

```mermaid
flowchart TD
    A["Buka situs<br/>dari HP atau desktop"] --> B["Bangunkan server<br/>GET /health, ~1 menit"]
    B --> C["This week<br/>ringkasan minggu ini"]
    C -->|"menu: sidebar (desktop) / tab bar (HP)"| P["Products<br/>cari, filter, urutkan"]
    C --> W["What if<br/>skenario + anggaran"]
    C --> K["Ask<br/>chat dengan agent"]
    P -->|pilih produk| D["Detail produk<br/>order, forecast, stok"]
    D -->|"What if supplier telat"| W
    D -->|"Tanya produk ini"| K
```

*Semua halaman bercabang dari This week; detail produk mengarah ke What if dan Ask.*

Navigasi Restock desk · 5 halaman

| Halaman | Pertanyaan yang dijawab | Aksi pengguna | Komponen utama |
|---|---|---|---|
| This week `/` | Berapa produk dipesan minggu ini, mana yang bisa habis, mana yang ditahan | Klik angka ringkasan ke Products, klik toko untuk memfilter | Hero kalimat + shelf tag nilai order, 3 angka ringkasan, daftar "May run out", tabel toko (anggaran terpakai), "Biggest orders" |
| Products `/products` | Cari produk tertentu | Filter status (All, Order now, May run out, Held back, Enough stock), kategori, cari nomor item, "Show more" | Chip filter, input, daftar SkuItem |
| Detail `/products/{store_item}` | Kenapa produk ini dipesan sebanyak itu | Baca penjelasan, buka "Numbers behind the plan", lompat ke Ask atau What if | Shelf tag order, tabel stok, RiskMeter, ForecastChart, bar faktor forecast, StockChart |
| What if `/what-if` | Apa dampaknya kalau supplier telat, permintaan naik, atau anggaran dipotong | Dua mode: slider keterlambatan dan perubahan permintaan; slider anggaran dan ruang | Form + slider, 3 kotak perbandingan, tabel produk terdampak |
| Ask `/ask` | Pertanyaan bebas dalam bahasa biasa | Klik contoh pertanyaan atau ketik sendiri | Bubble chat, chip "tool yang dijalankan", chip hijau/kuning hasil cek angka |

## API yang dipakai

Semua data datang dari satu REST API JSON di `NEXT_PUBLIC_API_URL` (produksi: <https://restock-api-412a.onrender.com>, dokumentasi interaktif di `/docs`). Tidak ada login; semua endpoint hanya membaca data, kecuali `/chat` yang memanggil LLM.

### Aturan umum

- ID produk ditulis `toko_item`, misalnya `44_1047679`.
- Peluang (risiko, share) dikirim sebagai angka 0–1; tampilkan sebagai persen. Uang dalam USD dan sintetis.
- Error selalu berbentuk `{"error": "<kode>", "message": "<kalimat untuk pengguna>", "suggestions": [...]}`. Tampilkan `message` apa adanya; `suggestions` berisi pilihan yang bisa diklik (misalnya SKU lain).
- Batas request per IP per menit: 120 untuk GET, 20 untuk `/scenario` dan `/optimize`, 6 untuk `/chat`. Lewat batas = 429 dengan header `Retry-After: 60`.
- Server tidur saat idle. Request pertama bisa butuh sekitar 1 menit; timeout di `lib/api.ts` 120 detik.

### Endpoint per halaman

| Endpoint | Dipakai di | Input | Isi respons yang dipakai UI |
|---|---|---|---|
| `GET /health` | Shell (banner bangun-server) | – | `status`, `as_of_week`, `skus` |
| `GET /overview` | This week, filter, What if | – | `as_of_week`, `stores[]`, `families[]`, `suppliers[]`, `orders_this_week`, `order_value_this_week`, `skus_at_risk`, `skus_deferred`, `data_note` |
| `GET /stores` | This week, What if (anggaran) | – | `stores[]`: `store_nbr`, `orders`, `order_value`, `budget`, `order_units`, `storage_room_units`, `at_risk`, `held_back` |
| `GET /skus` | This week, Products | query: `store_nbr`, `family`, `supplier`, `status`, `at_risk_only`, `sort_by` (`risk` / `order_value` / `stock`), `limit` 1–100, `offset`, `search` | `matches` (total), `skus[]` (lihat contoh) |
| `GET /sku/{id}/status` | Detail | – | `sku` (stok, on order, reorder point, order-up-to, safety stock, rekomendasi order, MOQ, pack, harga), `weeks_ahead[]` (stok dan risiko per minggu) |
| `GET /sku/{id}/forecast` | Detail | – | `model`, `weeks[]`: `target_week`, `p50`, `p90` |
| `GET /sku/{id}/explain` | Detail | – | `drivers_overall[]`: `driver`, `share`, `direction` (`raises` / `lowers`) |
| `POST /scenario` | What if (pengiriman dan permintaan) | body: `supplier?`, `family?`, `store_nbr?`, `lead_time_delta_weeks` −3..4, `demand_shock_pct` −90..300, `service_level?` 0.5..0.995, `top` 1..50 | `summary` (risiko sekarang vs skenario, lost sales, unit tambahan), `top_skus[]` |
| `POST /optimize` | What if (anggaran dan ruang) | body: `store_nbr`, `budget` atau `budget_factor` 0.1..5, `capacity_weeks?` 0.5..12, `top` 1..100 | `limits`, `summary` (`orders_full`, `orders_minimal`, `orders_dropped`, `budget_used`, `storage_used_units`), `orders[]` (yang dibatalkan paling atas) |
| `GET /chat/examples` | Ask | – | `examples[]`, `instant[]` (jawaban sudah tersedia), `llm_configured`, `quota_left_today` |
| `POST /chat` | Ask | body: `messages[]` dengan `role` user / assistant, maks 12 giliran, maks 800 karakter, giliran terakhir harus user | `answer` (markdown sederhana), `tool_calls[]`, `grounded`, `ungrounded_numbers[]`, `cached`, `precomputed` |

Nilai status produk ada tiga: `order now`, `below reorder point, order deferred (budget or storage)`, dan `stock sufficient`. Teks tampilannya (Order now, Held back, Enough stock) ada di `lib/format.ts`.

### Contoh satu baris `GET /skus`

```json
{
  "sid": "47_1463507", "store_nbr": 47, "item_nbr": 1463507,
  "family": "BEVERAGES", "supplier": "BEVE-2",
  "on_hand": 0.0, "on_order": 456.0, "reorder_point": 2671.53,
  "recommended_order": 2496.0, "order_value": 8087.04,
  "max_stockout_probability_before_next_delivery": 1.0,
  "status": "order now"
}
```

### Contoh respons `POST /chat`

```json
{
  "answer": "If that happens, **316 products** may run out before their next delivery, up from 0.\n\n- Hardest hit: 45_554143",
  "grounded": true,
  "ungrounded_numbers": [],
  "tool_calls": [{"tool": "run_scenario", "arguments": {"supplier": "GROC-1", "lead_time_delta_weeks": 2}, "ok": true, "ms": 160}],
  "cached": true,
  "precomputed": true
}
```

### Kode error yang perlu ditangani UI

| HTTP | Error | Tampilan yang disarankan |
|---|---|---|
| 0 (gagal jaringan) | `unreachable` | Banner "Can't reach the data server" + tombol coba lagi |
| 404 | `sku_not_found`, `unknown_store`, `unknown_family`, `unknown_supplier` | Pesan + chip `suggestions` yang bisa diklik |
| 422 | `out_of_range`, `too_long`, `bad_request` | Pesan di dekat input |
| 429 | `rate_limited` | "Too many requests, try again in a minute" |
| 503 | `quota_exhausted`, `llm_unavailable`, `llm_not_configured` | Di Ask saja: pesan + tetap tampilkan contoh pertanyaan yang `instant` |

## Design system saat ini dan aturan copy

Arahnya: tinta navy di atas abu-abu rak yang dingin, dengan satu warna kuning label harga rak (shelf tag) yang hanya dipakai untuk "berapa yang harus dipesan". Warna lain membawa arti, bukan hiasan.

| Token (CSS variable) | Nilai | Dipakai untuk |
|---|---|---|
| `--bg` | `#f1f3f6` | Latar halaman |
| `--surface` | `#ffffff` | Panel, kartu, input |
| `--ink` | `#172033` | Teks utama, sidebar, tombol utama |
| `--muted` | `#5e6779` | Teks sekunder |
| `--line` | `#dde1e8` | Garis dan border |
| `--tag` | `#ffd43b` | Shelf tag jumlah order (signature, jangan dipakai di tempat lain) |
| `--risk` / `--risk-soft` | `#c4372d` / `#fbe8e6` | Bisa kehabisan stok, error |
| `--hold` / `--hold-soft` | `#9a5b00` / `#fff0d4` | Ditahan karena anggaran atau ruang |
| `--ok` / `--ok-soft` | `#1f7a52` / `#e2f2ea` | Stok cukup, angka terverifikasi |
| `--focus` | `#2f5bd3` | Outline fokus keyboard |

- **Tipografi:** satu keluarga, Archivo Variable. Judul memakai axis lebar 112%, angka 88–92% dengan `tabular-nums`. Skala 14 / 16 / 20 / 28–44 px.
- **Layout:** desktop memakai sidebar 232 px; di bawah 860 px berubah jadi top bar dan tab bar bawah 64 px. Konten maksimal 1120 px.
- **Sudut:** 6 px untuk kontrol, 12 px untuk panel.
- **Ambang risiko:** merah kalau peluang kehabisan stok di atas 20% (`RISK_LINE` di `lib/format.ts`).

### Aturan copy (penting untuk orang sales)

| Istilah teknis | Teks di UI |
|---|---|
| Reorder point | Safe level until the next delivery |
| Stockout probability | Chance to run out |
| P50 / P90 | Likely sales / up to this in a busy week |
| Order deferred | Held back |
| SHAP driver | What moves this forecast |

Bahasa UI Inggris, kalimat biasa (sentence case), tanpa huruf kapital semua, tanpa emoji. Setiap halaman diakhiri catatan data: penjualan asli (Favorita, 2017), supplier dan biaya sintetis.

## Hal yang tidak boleh berubah

Tampilan bebas diubah; perilaku di bawah ini menjaga demo tetap jalan di hosting gratis dan tetap jujur soal angka.

1. Data diambil di browser, bukan di server Vercel (jangan pindah ke Server Components atau `getServerSideProps`). Batas request dihitung per IP pengunjung; kalau dipanggil dari Vercel, semua pengunjung berbagi satu IP dan cepat kena 429.
2. Banner bangun-server tetap ada. `ServerStatus` di `Shell.tsx` memanggil `/health` saat situs dibuka, menampilkan banner setelah 2,5 detik, lalu memicu event `restock:api-ready` supaya halaman yang tadi gagal memuat ulang sendiri. Timeout request tetap 120 detik.
3. Semua pemanggilan lewat `lib/api.ts` (`api()` dan `useApi()`), supaya penanganan error dan timeout seragam.
4. Di Ask, chip "tool yang dijalankan" dan chip hasil cek angka tetap tampil. Kalau `grounded` bernilai `false`, tampilkan peringatan berisi `ungrounded_numbers`. Ini bagian utama nilai proyek di mata rekruter.
5. Jawaban chat dirender sebagai teks aman, bukan HTML (jangan `dangerouslySetInnerHTML`). Renderer markdown sederhana di `ask/page.tsx` juga mengubah ID SKU menjadi tautan ke halaman produk.
6. Contoh pertanyaan dengan `instant: true` tetap bisa diklik walaupun LLM mati atau kuota habis.
7. Catatan data sintetis (`DataNote`) tetap tampil di setiap halaman.
8. Pilihan toko tetap global dan disimpan di `localStorage` dengan key `restock.store`.
9. Kontrak API tidak diubah dari sisi frontend. Butuh field atau endpoint baru, diskusikan dulu dengan pemilik backend.

## Menjalankan, deploy, dan serah terima

Frontend bisa dikerjakan tanpa menjalankan backend sendiri: arahkan ke API produksi.

```bash
cd app/frontend
cp .env.example .env.local
# isi: NEXT_PUBLIC_API_URL=https://restock-api-412a.onrender.com
npm install
npm run dev # http://localhost:3000
npm run typecheck
npm run build
```

API produksi hanya menerima panggilan dari origin yang terdaftar. `http://localhost:3000` sudah terdaftar; origin lain (misalnya `127.0.0.1:3000` atau URL preview Vercel) harus ditambahkan pemilik backend ke `ALLOWED_ORIGINS` di Render.

**Deploy:** push ke branch `main`; Vercel membangun ulang otomatis (Root Directory `app/frontend`, env `NEXT_PUBLIC_API_URL`). Workflow GitHub `frontend.yml` menjalankan `npm ci`, typecheck, dan build di setiap push atau pull request ke folder frontend.

**Alur kerja yang disarankan:** buat branch, buka pull request, pastikan check GitHub hijau, cek preview Vercel, lalu merge.

### Checklist sebelum serah terima

- [ ] `npm run typecheck` dan `npm run build` bersih
- [ ] Semua halaman dicek di lebar 390 px dan 1440 px
- [ ] Banner bangun-server terlihat saat API tidur, dan halaman memuat ulang sendiri setelah API bangun
- [ ] Error 404, 429, dan 503 punya tampilan yang jelas
- [ ] Ask: chip tool dan chip cek angka tampil; contoh pertanyaan instan jalan tanpa LLM
- [ ] Navigasi bisa dipakai dengan keyboard, fokus terlihat, kontras teks minimal 4.5:1
- [ ] Tidak ada kunci API atau secret di kode frontend (semua kunci hanya di backend)
- [ ] Screenshot sebelum dan sesudah untuk tiap halaman