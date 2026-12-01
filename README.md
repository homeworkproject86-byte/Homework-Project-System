# HWP System — Academic Workspace
Aplikasi web statis responsif, Bubble UI, dua role (Admin/Client), Supabase Auth + PostgreSQL + Storage. Tidak memerlukan build tool. Layanan konsultasi, pendampingan akademik, editing dan publikasi yang sah; keputusan publikasi tetap bergantung jurnal, karya dan data penelitian tetap tanggung jawab penulis.

## 1. Demo lokal
Ekstrak ZIP. Jalankan `python -m http.server 8080` dari folder proyek, buka http://localhost:8080. Pilih Demo Admin atau Client. Data contoh lokal tersimpan di browser; isi berkas tidak disimpan. Jangan gunakan demo untuk data pribadi nyata.

## 2. Setup Supabase
1. Buat project Supabase baru. Jalankan seluruh `supabase/schema.sql` satu kali di SQL Editor. Jangan menjalankannya di database produksi yang sudah memiliki tabel serupa.
2. Authentication > Users: buat dua akun (admin dan client), konfirmasi akun sesuai pengaturan Auth. Trigger SQL membuat profil client otomatis.
3. Promosikan akun admin melalui SQL Editor (ganti email dengan email admin yang benar):
   ```sql
   update public.profiles set role = 'admin' where email = 'EMAIL_ADMIN_ANDA';
   ```
4. Nonaktifkan pendaftaran publik jika akun hanya diundang oleh admin. Untuk saat ini penambahan akun dilakukan melalui Supabase Dashboard, bukan aplikasi.
5. Di Project Settings / API, salin Project URL dan public anon/publishable key. Edit config.js:
   ```js
   window.CONFIG = {
     url: "https://PROJECT_REF.supabase.co",
     key: "PUBLIC_ANON_KEY",
     paymentInfo: "Bank ... | No. rekening ... | a.n. ..."
   };
   ```
   Jangan menggunakan service_role, secret key, password database, atau token pribadi di frontend.
6. Periksa bucket academic-private tetap private. Sesuaikan batas ukuran storage di Supabase jika diperlukan (aplikasi membatasi file 25 MB).
7. Uji akun admin dan client terpisah sebelum data nyata dimasukkan. Jika sesi kedaluwarsa, keluar dan login ulang.

## 3. GitHub Pages
Buat repository baru, upload semua isi folder (termasuk .github/workflows/pages.yml) ke branch main. Pada Settings > Pages, pilih Source: GitHub Actions. Workflow otomatis hanya menerbitkan index.html, app.js, style.css, config.js. URL akan diberikan GitHub Pages. Alternatif: publish root branch main (SQL/README akan menjadi publik juga, jadi disarankan workflow). Tambahkan URL Pages ke Auth URL Configuration jika nanti memakai redirect Auth.

## 4. Alur pembayaran dan file
- Publikasi 100% di muka; pendampingan dan revisi DP 60%, pelunasan 40%.
- Admin membuat proyek dengan nilai layanan; invoice dibuat otomatis oleh trigger database.
- Client membuka proyek > Payments > Upload bukti. Admin memeriksa transfer aktual sebelum menekan Verifikasi.
- Setelah awal terverifikasi, Admin dapat mengubah progres dan tahapan, mengelola QA/tugas dan mengunggah hasil.
- Admin mengunggah hasil utuh sebagai jenis **final**, bukan shared. Setelah benar-benar siap, ubah status menjadi Ready for Delivery. Invoice akhir aktif. Setelah pelunasan verified, dokumen final terlihat oleh client.
- Dokumen source dan shared tidak ditahan. Internal tidak terlihat oleh client. Client tidak dapat mengubah status pembayaran sendiri.
- Complete membutuhkan 100% progress, pembayaran verified penuh, dan satu dokumen final.
- Status LOA, accepted, dan published harus berdasarkan bukti aktual.
- Nominal dibulatkan ke atas untuk DP rupiah utuh; nilai kontrak terkunci.
- File disimpan dalam bucket private; URL unduhan berlaku 60 detik. Jangan membagikan tautan unduhan.
- Revisi yang ditagih terpisah dibuat sebagai proyek kategori revisi dengan invoice mandiri.

## 5. Checklist pengujian live
- Login kedua akun. Buat proyek publikasi dan revisi, pastikan invoice 100% / 60-40 benar.
- Coba update proyek sebelum pembayaran awal dan pastikan ditolak.
- Upload bukti dari client, verifikasi dari admin, update status.
- Upload dokumen final, ubah status Ready for Delivery; pastikan final tidak muncul pada client sebelum pelunasan.
- Verifikasi pelunasan, pastikan dokumen final dapat diunduh.
- Buat client kedua: pastikan proyek, file, invoice dan pesan client lain tidak terlihat.
- Uji file source, shared, internal dan final.
- Uji penolakan bukti transfer dan unggah ulang.
- Uji tampilan mobile dan desktop.
- Pastikan pengguna client tidak memiliki hak update proyek dan verifikasi pembayaran.
- Periksa audit log setelah perubahan proyek, pembayaran dan penambahan dokumen.
- Lakukan pengujian dengan data non-sensitif terlebih dahulu. Skema belum diuji ke instance Supabase aktual.

## 6. Cakupan versi awal
Dashboard, proyek, tahapan kategori, revisi, dokumen versi, QA/checklist, daftar deadline, client, tagihan, pesan, laporan ringkas, log dan tema. Belum mencakup notifikasi otomatis, akun dari dalam admin, invoice PDF khusus (tersedia cetak halaman), pemulihan file, backup otomatis, export Excel, integrasi payment gateway, dan fitur analitik lanjutan. Aplikasi ini merupakan starter MVP, bukan layanan yang telah dideploy atau diaudit secara independen.

## 7. Pembaruan menu dan Kelola Proyek
- Jika database sudah berjalan, jalankan hanya `supabase/migration_project_management.sql` di SQL Editor sebelum memperbarui GitHub Pages. Untuk database baru, gunakan `supabase/schema.sql` lengkap.
- Pertahankan config.js produksi ketika mengganti file aplikasi.
- Admin: Proyek > Kelola Proyek > Edit untuk mengganti nama, deskripsi, PIC admin, prioritas dan deadline tanpa mengubah kontrak/invoice. Arsipkan dari daftar, pulihkan melalui Proyek > Arsip Proyek. Arsip merupakan pengelompokan, bukan penghapusan atau penguncian pembayaran.
- Client: Proyek Saya > My Projects / Progress Tracking / Arsip Saya. Klien hanya melihat proyek sendiri; tidak dapat mengedit atau mengarsip.
- PIC tampil sebagai nama bagi admin; pada client, kebijakan profil lama dapat menyembunyikan nama PIC (ditampilkan sebagai —).
- Uji demo: buat proyek, ubah nama sebelum pembayaran, arsipkan, pulihkan, refresh, lalu masuk sebagai client dan cek visibilitas.

## 8. Tambah Client dari aplikasi
1. Database lama: jalankan `supabase/migration_client_accounts.sql` setelah migrasi proyek. Database baru: sudah termasuk di schema.sql.
2. Deploy Edge Function dari root repository dengan Supabase CLI:
   ```bash
   supabase login
   supabase link --project-ref PROJECT_REF
   supabase functions deploy manage-clients --no-verify-jwt
   ```
   Alternatif: Dashboard > Edge Functions > Deploy new function > Editor, nama `manage-clients`, salin isi `supabase/functions/manage-clients/index.ts`, nonaktifkan pemeriksaan JWT gateway. Fungsi sendiri memvalidasi token dan role Admin sebelum pembuatan akun. Login username memang memerlukan endpoint publik. Secrets bawaan Supabase URL, ANON KEY, SERVICE ROLE KEY digunakan hanya di server.
3. Deploy frontend terbaru ke GitHub Pages (jangan menimpa config.js produksi).
4. Admin > Bisnis > Clients > + Tambah Client. Isi nama, username unik, email valid, password awal dan konfirmasi. Akun langsung dibuat dengan role Client. Email dikonfirmasi oleh Admin saat pembuatan; pastikan alamat benar dan milik client. Serahkan password awal secara privat. Client dapat login dengan username atau email; akun lama tetap login dengan email.
5. Demo dapat menambahkan profil untuk penugasan proyek; password tidak disimpan dan tidak digunakan untuk autentikasi demo.
6. Uji akun baru, duplikasi username, login email/username, dan penolakan pembuatan akun oleh client. Jangan menyimpan service role key di frontend. Jika banyak percobaan login, Supabase Auth dapat membatasi permintaan melalui fungsi; gunakan email login bila perlu.

## Revisi pembayaran & multi-device
Untuk database yang sudah berjalan, jalankan `supabase/migration_payment_workflow.sql` melalui SQL Editor Supabase sebelum mengunggah revisi. Jangan menjalankan ulang schema.sql pada database eksisting. Pertahankan config.js produksi (URL dan anon key). Admin maupun client dapat mengunggah bukti JPG/PNG/WEBP/PDF maksimal 25 MB untuk tagihan aktif. Admin kemudian memilih Centang lunas, mencentang konfirmasi setelah mengecek transaksi, dan menyimpan. Client tidak dapat memverifikasi. Bukti tersimpan di bucket privat. Pembayaran terverifikasi tidak dapat diubah; pelunasan aktif saat proyek siap diserahkan. Untuk pengguna baru gunakan schema.sql terbaru. Aplikasi tidak mengubah data lama secara otomatis.

## Workflow terstruktur
Database aktif: jalankan migration_project_management.sql dan migration_client_accounts.sql bila belum diterapkan, lalu migration_payment_workflow.sql dan migration_structured_workflow.sql. Jangan jalankan schema.sql pada database aktif.
1. Admin membuat proyek; tagihan awal otomatis (publikasi 100%, layanan lain 60%).
2. Admin/client upload bukti; admin verifikasi. Setelah verifikasi admin pilih In Progress.
3. Update progres, tahapan, dokumen; lanjut Internal Review. Buat checklist QA pada tab Tasks & QA, selesaikan semua checklist QA dan upload dokumen final.
4. Setelah progres 100% pilih Ready for Delivery. Tagihan pelunasan 40% aktif bila ada.
5. Verifikasi pelunasan. Client dapat mengakses dokumen final; admin pilih Completed.
6. On Hold untuk penundaan, Cancelled untuk pembatalan. Status Completed dan Cancelled terkunci untuk progres. Arsip tidak menghapus riwayat. Pulihkan sebelum melanjutkan.
Proyek lama tidak dimigrasikan statusnya secara otomatis; untuk proyek lama Ready for Delivery yang belum memiliki QA, lengkapi QA sebelum menyelesaikan.

## Checklist tahapan proyek
Untuk database yang sudah memakai structured workflow, jalankan supabase/migration_project_checklist.sql. Untuk versi lama jalankan migrasi sebelumnya dahulu. Checklist berurutan dihitung otomatis berdasarkan jumlah tahapan kategori; hanya Admin setelah pembayaran awal terverifikasi serta status In Progress/Internal Review yang dapat mengubah. Client melihat progress saja. Koreksi dengan menghapus centang dari tahapan terakhir. Status Ready for Delivery dan Completed mengharuskan checklist 100%, QA dan dokumen final. Proyek lama tidak otomatis dianggap sudah menyelesaikan tahapan: progres lama tetap tercatat sampai admin mulai checklist aktual. Jika proyek lama berstatus Ready for Delivery, kembalikan ke Internal Review untuk mengisi checklist. Proyek Completed lama tetap terkunci.

## Client management & invoice
Database yang sudah memakai checklist: jalankan supabase/migration_client_invoice.sql. Jika belum, jalankan semua migrasi sebelumnya sesuai urutan README. Untuk database baru gunakan schema.sql. Deploy ulang Edge Function manage-clients dari source baru (konfigurasi verify_jwt mengikuti versi sebelumnya; otorisasi admin diperiksa di fungsi). Admin dapat edit nama, username (opsional), email dan reset password client; proyek lama tetap terkait ID yang sama. Jangan membagikan password lewat kanal publik.
Saat membuat proyek pilih DP 60% + 40% atau bayar penuh 100%, berlaku pada semua kategori. Pada invoice lama yang belum memiliki bukti dan belum dibayar, admin dapat mengubah skema; nomor invoice lama diganti. Setelah bukti masuk, skema terkunci. Setelah admin memverifikasi pembayaran awal, proyek otomatis In Progress apabila sebelumnya Awaiting Payment. Pembayaran yang sudah tercatat tidak dimodifikasi oleh migrasi. Nota dapat dicetak atau disimpan PDF melalui dialog browser.

## Portal Client dan validasi bank
Jalankan migration_client_portal.sql setelah migration_client_invoice.sql. Jangan menjalankan schema.sql pada database aktif. Portal Client terpisah dari Admin, menampilkan kartu proyek miliknya, progres dan tahapan, saldo invoice, shortcut pembayaran serta tombol pembaruan data. Client mengisi nominal transfer dan mengunggah bukti. Admin membandingkan bukti dengan mutasi rekening sungguhan secara manual. Nominal yang diterima harus sama dengan nominal invoice untuk Verified; jika berbeda atau tidak ditemukan, pilih penolakan beserta alasan. Database menyimpan nominal dilaporkan, nominal aktual, reviewer dan waktu review untuk transaksi baru; riwayat lama dipertahankan. Bukti yang diganti setelah admin membuka dialog tidak dapat disetujui menggunakan data lama. Tidak ada integrasi bank otomatis; admin wajib memastikan transaksi tidak dipakai untuk invoice lain.

## Dokumen untuk ditinjau Client
Jalankan migration_document_review.sql pada database yang sudah menggunakan versi Client Portal. Admin membuka Kelola Proyek, lalu Kirim dokumen / link (tersedia setelah pembayaran awal valid, selama proyek belum diarsipkan/selesai/dibatalkan). Isi judul, catatan, dan tepat satu sumber file privat (maks. 25 MB) atau URL HTTPS. Client membuka detail proyek > Overview > Dokumen untuk ditinjau, atau Documents. Link eksternal harus diberikan izin akses kepada client secara terpisah di penyedia link. Dokumen review menggunakan jenis shared; dokumen final tetap terkunci hingga pelunasan. Dokumen lama tidak dihapus.

## Kuitansi pembayaran
Invoice belum terverifikasi menampilkan nominal tagihan dan instruksi pembayaran. Invoice terverifikasi menjadi kuitansi; jika seluruh biaya proyek sudah terbayar, label LUNAS ditampilkan, tanpa instruksi transfer. DP terverifikasi tetapi masih memiliki saldo menggunakan label TER­VERIFIKASI — DP. Tidak ada migrasi database tambahan.

## DP 50% / 60% dan file akhir terkunci
Database yang sudah memakai versi Document Review: jalankan migration_payment_plans.sql. Tidak mengubah invoice atau status pembayaran lama. Pilihan baru DP 50% + 50%, DP 60% + 40% dan penuh 100%. Pembulatan rupiah ke atas pada DP, sisa = total - DP. Skema hanya bisa diubah sebelum bukti masuk. Setelah DP valid, admin dapat mengirim dokumen review berulang kali. Untuk file akhir gunakan Upload file final (bukan Kirim dokumen/link), selesaikan checklist dan QA, lalu set Ready for Delivery. Client melihat panel terkunci dan dapat upload bukti pelunasan. File akhir terbuka setelah admin memvalidasi bukti pelunasan, bukan saat bukti diunggah. Penyimpanan tetap privat, akses final dilindungi kebijakan database dan storage. Jangan membagikan tautan final lewat dokumen review.
