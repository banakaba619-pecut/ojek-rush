# Ojek Rush — Balapan Menembus Macet Jakarta

[![make.fun · best-arcade-game-20261201-2000](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![rank](https://make.fun/badge/best-arcade-game-20261201-2000/banakaba619-pecut/ojek-rush/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![reward](https://make.fun/badge/best-arcade-game-20261201-2000/banakaba619-pecut/ojek-rush/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)

Naik ojek menembus macet Jakarta! Game arcade vertical-scrolling: hindari mobil,
bus, bajaj, truk dan angkot, kumpulkan koin Rp, jaga bensin, kejar kombo near-miss,
dan bertahan melewati wave "Jam Sibuk" — dari siang yang terik, senja yang oranye,
sampai malam dengan lampu jalan dan sorot lampu kendaraan. Tiap wave ke-4 datang
"KONVOI MACET": konvoi rush-hour bernama dengan banner dan bar-nya sendiri.

## Cara main

Buka `game/index.html` di browser desktop — gamenya file statis, tanpa build step,
tanpa koneksi jaringan.

- **Gerak:** `← → ↑ ↓` / `WASD` / mouse
- **Mulai / main lagi:** `Spasi` / `Enter` / klik
- **Jeda:** `P` / `Esc`
- **Suara:** `M`

## Fitur

- **Lalu lintas Jakarta:** mobil, bajaj (oleng!), bus Transjakarta, truk, angkot,
  dan kopaja — dengan pola spawn yang selalu menyisakan jalan lolos
- **KONVOI MACET (boss wave):** tiap wave ke-4 (4, 8, 12), lalu lintas memadat
  dua jalur selama 10 detik, dengan banner besar dan bar konvoi di layar
- **Power-up:** helm (perisai sekali tabrak), nitro (terobos + skor ganda),
  magnet koin, jerigen bensin, dan KOIN GANDA (koin bernilai 2×)
- **Bensin:** tangki yang terus berkurang — kehabisan bensin berarti game over
- **Near-miss & kombo:** selip tipis di samping kendaraan untuk bonus + pengali
  skor sampai x8.0
- **Wave "Jam Sibuk" 1–12:** kecepatan dan kepadatan naik tiap 25 detik,
  suasana berubah siang → senja → malam; bar progres + hitung mundur ke wave
  berikutnya, dan peringatan "KONVOI BERIKUTNYA" sebelum boss wave
- **Suara WebAudio yang digenerate sendiri:** dengung mesin, musik bass loop,
  koin, tabrakan, near-miss, fanfare wave — tanpa file audio
- **Partikel & screen shake:** knalpot, serpihan tabrakan, garis kecepatan nitro
- **Skor terbaik** tersimpan di browser (localStorage)

## Struktur

- `game/index.html` — halaman game (canvas + status line)
- `game/src/main.js` — boot, loop fixed-step 60 Hz, layar title/play/pause/game over
- `game/src/world.js` — aturan: ojek, lalu lintas, koin, power-up, bensin, wave, skor
- `game/src/render.js` — semua gambar: jalan, gedung, kendaraan, HUD, banner wave, bar konvoi, panel
- `game/src/audio.js` — sintesis suara WebAudio (SFX + musik)
- `game/src/input.js` — keyboard + mouse/pointer
- `game/src/shots.js` — adegan screenshot (autopilot memainkan aturan aslinya)
- `game/src/config.js` — semua angka tuning dan palet warna
- `game/src/random.js` — RNG seeded (mulberry32)
- `main.ts` — program yang menyerahkan game (menyalin `game/` + `screenshots/`,
  menulis `dossier.json`)
- `screenshots/` — 4 screenshot render asli dari kode game sendiri

## Screenshot

1. Aksi konvoi "KONVOI MACET" (wave 4) — 2. Wave malam (wave 5) — 3. Layar judul —
4. Game over dengan skor akhir.

## Lisensi

MIT — lihat `LICENSE`.
