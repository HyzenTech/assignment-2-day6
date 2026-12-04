# Tugas Day 5 dan Day 6 — Manchester United Transfer Agent

CLI agent untuk melihat kandidat transfer Manchester United pada bursa Januari 2027. Data pemain menggunakan snapshot riset 4 Desember 2026. Shortlist ini untuk latihan, bukan daftar resmi klub; laporan ketertarikan belum berarti ada penawaran atau transfer yang disepakati. Sumber dan alasan pemilihan kandidat ada di [RISET.md](RISET.md).

## Setup

```bash
bun install
cp .env.example .env
```

Isi `OPENAI_API_KEY` dan `OPENAI_BASE_URL` dengan kredensial gateway. Untuk trace, isi juga `ANVIA_LENS_BASE_URL`, `ANVIA_LENS_PUBLIC_KEY`, dan `ANVIA_LENS_SECRET_KEY` dari project Lens. `.env` tidak disertakan dalam repo. Lens saya jalankan secara lokal dengan Docker di `http://localhost:4310`; petunjuk setup ada di [repository Anvia Lens](https://github.com/anvia-hq/lens#run-with-docker-compose). Trace lokal hanya tersedia pada instance yang menyimpannya.

## Menjalankan

```bash
bun run typecheck
bun src/index.ts
bun src/tools-demo.ts "Cari semua kandidat dan tampilkan laporan Calvin Bassey"
bun src/tools-demo.ts "Tambahkan Calvin Bassey ke shortlist"
bun src/tools-demo.ts benchmark
```

Perintah kedua menampilkan model dan membandingkan reasoning `low` dan `high`. Shortlist hanya tersimpan selama proses berjalan. Ketika agent meminta approval, ketik `y` untuk menyetujui atau `n` untuk menolak. Tidak ada tawaran atau transfer yang dilakukan.

## Implementasi

- `src/index.ts`: mengambil daftar model dengan `listModels()`, memeriksa model melalui allow-list, dan menjalankan prompt yang sama dengan dua nilai `reasoningEffort`.
- `src/tools-demo.ts`: agent dengan `find_players` untuk mencari berdasarkan posisi, `player_report` untuk membaca laporan pemain, dan `add_shortlist` yang memakai `requiresApproval`.
- `toolConcurrency` dibandingkan dengan tiga laporan pemain. Lookup diberi jeda simulasi 500 ms agar perbedaannya terlihat.
- `LensClient` menggunakan `captureMode: "safe"`, trace context, `lens.score()`, `flush()`, dan `close()`. Score `completed-response` menandakan agent menghasilkan respons, bukan penilaian kebenaran isi respons.

## Hasil

Typecheck lulus pada 4 Desember 2026. Approval diuji dengan menolak dan menyetujui penambahan Calvin Bassey; perubahan hanya terjadi saat disetujui dan hanya dalam memori proses.

Hasil satu percobaan concurrency ada di [benchmark-log.txt](benchmark-log.txt):

| toolConcurrency | Waktu lookup | Total termasuk model | Maksimum handler aktif |
| --- | ---: | ---: | ---: |
| 1 | 1.512 ms | 4.961 ms | 1 |
| 3 | 507 ms | 3.913 ms | 3 |

Kedua run memanggil tiga laporan dalam satu turn. Waktu total dapat berubah karena latency model; jeda lookup pada percobaan ini merupakan simulasi.

Untuk prompt yang sama tentang prioritas bek tengah dan striker, satu run menghasilkan:

| reasoningEffort | Waktu | Input token | Output token | Total token |
| --- | ---: | ---: | ---: | ---: |
| low | 7.902 ms | 35 | 820 | 855 |
| high | 13.433 ms | 35 | 1.649 | 1.684 |

Angka tersebut adalah satu pengukuran, bukan jaminan `high` selalu lebih lambat atau lebih akurat.

Trace Lens: `59deb25590fdebc60f4b4a959cd863c1`. Pada dashboard trace berstatus Success, memiliki 7 spans, 1.231 token, dan score `completed-response: 1`. Trace lokal dapat dibuka saat Lens berjalan: [buka trace](http://localhost:4310/2ec7ef97-9a13-4842-9f8c-12953dc78750/traces/59deb25590fdebc60f4b4a959cd863c1). Screenshot dashboard tersedia di [evidence/lens-trace.png](evidence/lens-trace.png).

Bonus Anthropic prompt cache belum dikerjakan.
