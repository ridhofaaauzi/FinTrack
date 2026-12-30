import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  CalendarClock,
  ChevronDown,
  FileSpreadsheet,
  Landmark,
  Lightbulb,
  PiggyBank,
  ScanLine,
  Search,
  Settings,
  Smartphone,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';

type GuideGroup = 'all' | 'basics' | 'transactions' | 'daily-wage' | 'reports';

interface GuideTopic {
  id: string;
  group: Exclude<GuideGroup, 'all'>;
  icon: typeof PiggyBank;
  title: string;
  summary: string;
  bullets: string[];
  tip: string;
  actionTo: string;
  actionLabel: string;
}

function TopicVisualPreview({ id, isEn }: { id: string; isEn: boolean }) {
  switch (id) {
    case 'daily-limit':
      return (
        <div className="grid gap-2.5 rounded-2xl border border-[#DCEBE4] bg-[#F5FBF8]/70 p-3.5 sm:grid-cols-3">
          <div className="rounded-xl border border-[#DCEBE4] bg-white p-3">
            <p className="text-[10px] font-medium text-[#5B736B]">{isEn ? 'Actual Cash' : 'Saldo Kas Aktual'}</p>
            <p className="mt-1 text-sm font-extrabold text-[#132A23]">Rp 3.887.000</p>
            <p className="mt-0.5 text-[10px] text-[#5B736B]">{isEn ? 'Real money on hand' : 'Uang riil saat ini'}</p>
          </div>
          <div className="rounded-xl border border-[#DCEBE4] bg-white p-3">
            <p className="text-[10px] font-medium text-[#5B736B]">{isEn ? 'Variable Budget' : 'Sisa Variable Budget'}</p>
            <p className="mt-1 text-sm font-extrabold text-emerald-700">Rp 2.547.000</p>
            <p className="mt-0.5 text-[10px] text-[#5B736B]">{isEn ? 'After bills & savings' : 'Setelah tagihan & tabungan'}</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-[#E6F7EF]/60 p-3">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[10px] font-semibold text-emerald-800">{isEn ? 'Daily Safe Limit' : 'Limit Aman Harian'}</p>
              <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800">
                {isEn ? 'Safe' : 'Aman'}
              </span>
            </div>
            <p className="mt-1 text-sm font-extrabold text-emerald-900">Rp 165.000<span className="text-[10px] font-normal">/{isEn ? 'day' : 'hari'}</span></p>
            <p className="mt-0.5 text-[10px] text-emerald-700">÷ 15 {isEn ? 'days left' : 'hari tersisa'}</p>
          </div>
        </div>
      );
    case 'payday-cycle':
      return (
        <div className="rounded-2xl border border-[#DCEBE4] bg-[#F5FBF8]/70 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#132A23]">
            <span>25 Nov</span>
            <span className="rounded-full bg-[#E6F7EF] px-2.5 py-0.5 text-[10px] text-emerald-800">
              {isEn ? 'Active Payday Cycle · 12 days left' : 'Siklus Gajian Aktif · 12 hari lagi'}
            </span>
            <span>25 Des</span>
          </div>
          <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
            <div className="h-full w-3/5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500" />
          </div>
        </div>
      );
    case 'scan-and-fee':
      return (
        <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#DCEBE4] bg-[#F5FBF8]/70 p-3.5 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-[#E6F7EF] px-3 py-1.5 font-semibold text-emerald-800">
            <ScanLine className="h-3.5 w-3.5" /> {isEn ? 'Scan Receipt (AI)' : 'Scan Struk (AI)'}
          </span>
          <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg border border-[#DCEBE4] bg-white px-2.5 py-1 text-[11px] font-medium text-[#132A23]">
              {isEn ? 'Amount' : 'Nominal'}: <strong>Rp 50.000</strong>
            </span>
            <span className="rounded-lg border border-[#DCEBE4] bg-white px-2.5 py-1 text-[11px] font-medium text-[#132A23]">
              {isEn ? 'Fee' : 'Admin'}: <strong>Rp 2.500</strong>
            </span>
            <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
              Total: Rp 52.500
            </span>
          </div>
        </div>
      );
    case 'import-export':
      return (
        <div className="overflow-hidden rounded-2xl border border-[#DCEBE4] bg-white text-[11px]">
          <div className="grid grid-cols-4 bg-emerald-600 px-3 py-1.5 font-bold text-white">
            <span>{isEn ? 'Date' : 'Tanggal'}</span>
            <span>{isEn ? 'Type' : 'Tipe'}</span>
            <span>{isEn ? 'Category' : 'Kategori'}</span>
            <span className="text-right">{isEn ? 'Amount' : 'Nominal'}</span>
          </div>
          <div className="grid grid-cols-4 border-b border-slate-100 px-3 py-1.5 text-[#132A23]">
            <span>2026-12-29</span>
            <span className="font-semibold text-emerald-700">{isEn ? 'Income' : 'Masuk'}</span>
            <span>Salary</span>
            <span className="text-right font-bold text-emerald-700">Rp 5.500.000</span>
          </div>
          <div className="grid grid-cols-4 bg-[#F5FBF8]/70 px-3 py-1.5 text-[#132A23]">
            <span>2026-12-30</span>
            <span className="font-semibold text-rose-700">{isEn ? 'Expense' : 'Keluar'}</span>
            <span>Food</span>
            <span className="text-right font-bold text-rose-700">-Rp 52.500</span>
          </div>
        </div>
      );
    case 'daily-wage':
      return (
        <div className="grid gap-2.5 rounded-2xl border border-[#DCEBE4] bg-[#F5FBF8]/70 p-3.5 sm:grid-cols-3 text-xs">
          <div className="rounded-xl border border-[#DCEBE4] bg-white p-2.5">
            <p className="text-[10px] text-[#5B736B]">{isEn ? 'Attendance' : 'Hari Masuk'}</p>
            <p className="mt-0.5 font-extrabold text-[#132A23]">20 / 22 {isEn ? 'days' : 'hari'}</p>
          </div>
          <div className="rounded-xl border border-[#DCEBE4] bg-white p-2.5">
            <p className="text-[10px] text-[#5B736B]">{isEn ? 'Overtime + Bonus' : 'Lembur + Bonus'}</p>
            <p className="mt-0.5 font-extrabold text-amber-700">+Rp 640.000</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-[#E6F7EF]/70 p-2.5">
            <p className="text-[10px] font-semibold text-emerald-800">{isEn ? 'Take-Home Pay' : 'Estimasi Gaji Cair'}</p>
            <p className="mt-0.5 font-extrabold text-emerald-900">Rp 5.040.000</p>
          </div>
        </div>
      );
    case 'savings-recurring':
      return (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#DCEBE4] bg-[#F5FBF8]/70 p-3.5 text-[11px]">
          <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
            {isEn ? 'Mutual Funds · 65%' : 'Reksadana · 65%'}
          </span>
          <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800">
            {isEn ? 'Gold · 35%' : 'Emas · 35%'}
          </span>
          <span className="rounded-lg border border-[#DCEBE4] bg-white px-2.5 py-1 font-semibold text-[#132A23]">
            {isEn ? 'Recurring: 1-click Process Due' : 'Rutin: 1 klik Proses Jatuh Tempo'}
          </span>
        </div>
      );
    default:
      return (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#DCEBE4] bg-[#F5FBF8]/70 p-3.5 text-[11px] font-semibold text-[#132A23]">
          <span className="rounded-xl border border-[#DCEBE4] bg-white px-3 py-1">ID / EN</span>
          <span className="rounded-xl border border-[#DCEBE4] bg-white px-3 py-1">Light / Dark Mode</span>
          <span className="rounded-xl border border-emerald-200 bg-[#E6F7EF] px-3 py-1 text-emerald-800">
            PWA Ready (Android & iOS)
          </span>
        </div>
      );
  }
}

export function GuidePage() {
  const { i18n } = useTranslation();
  const isEn = i18n.language === 'en';
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<GuideGroup>('all');
  const [openId, setOpenId] = useState<string | null>('daily-limit');

  const quickSteps = useMemo(
    () =>
      isEn
        ? [
            { step: '01', title: 'Set Payday & Scheme', desc: 'Configure payday date, opening cash, and Monthly or Daily Wage scheme.', to: '/onboarding', icon: Settings },
            { step: '02', title: 'Build Budget Plan', desc: 'Set planned income and protected allocations (fixed bills & savings).', to: '/budget', icon: PiggyBank },
            { step: '03', title: 'Log or Scan Receipts', desc: 'Record expenses manually (+ admin fee) or snap/paste receipts with AI.', to: '/transactions', icon: ScanLine },
            { step: '04', title: 'Track Limit & Reports', desc: 'Monitor daily safe limit and export colored Excel / PDF reports.', to: '/reports', icon: BarChart3 },
          ]
        : [
            { step: '01', title: 'Atur Profil & Gajian', desc: 'Isi tanggal gajian, saldo kas awal, serta skema Gaji Bulanan atau Harian.', to: '/onboarding', icon: Settings },
            { step: '02', title: 'Susun Rencana Budget', desc: 'Tetapkan rencana pemasukan & alokasi terproteksi (tagihan tetap + tabungan).', to: '/budget', icon: PiggyBank },
            { step: '03', title: 'Catat / Scan Struk', desc: 'Input transaksi manual (+ biaya admin) atau foto/tempel struk pakai AI.', to: '/transactions', icon: ScanLine },
            { step: '04', title: 'Pantau Limit & Laporan', desc: 'Cek limit aman harian di Dashboard & ekspor laporan Excel / PDF berwarna.', to: '/reports', icon: BarChart3 },
          ],
    [isEn],
  );

  const topics: GuideTopic[] = useMemo(
    () =>
      isEn
        ? [
            {
              id: 'daily-limit',
              group: 'basics',
              icon: PiggyBank,
              title: 'Actual Cash vs Variable Budget vs Daily Safe Limit',
              summary: 'Understand the 3 key numbers on your Dashboard so you never overspend before payday.',
              bullets: [
                'Actual Cash Balance = Opening Balance + Actual Income − Actual Expenses. This reflects real cash you hold right now.',
                'Variable Budget = Planned Income (or Actual Funds) − Protected Allocations (Fixed Bills & Savings). This is your spendable pool for daily living.',
                'Daily Safe Limit = Remaining Variable Budget ÷ Remaining Days until Payday. If you spend less today, tomorrow’s limit automatically goes up!',
              ],
              tip: 'Daily Safe Limit is a smart spending guide, not a bank balance lock. Uncheck "Count toward daily Variable Budget" when paying fixed bills you already protected in Budget Plan.',
              actionTo: '/',
              actionLabel: 'Open Dashboard',
            },
            {
              id: 'payday-cycle',
              group: 'basics',
              icon: CalendarClock,
              title: 'Payday Period vs Calendar Month',
              summary: 'Why FinTrack aligns periods to your payday instead of forcing the 1st–31st.',
              bullets: [
                'If your payday is the 25th, your active period runs from the 25th to the next 25th — matching how you actually manage salary.',
                'In Profile & Payday, you can set a regular payday day (1–31) or use "Next Payday Override" if this month’s payday shifts.',
                'On the Reports page, you can switch freely between Payday Period and Calendar Month views.',
              ],
              tip: 'If you choose day 31, shorter months (like February or April) automatically use the last day of that month.',
              actionTo: '/onboarding',
              actionLabel: 'Configure Payday',
            },
            {
              id: 'scan-and-fee',
              group: 'transactions',
              icon: ScanLine,
              title: 'AI Receipt Scanner & Admin / Service Fee',
              summary: 'Log purchases in seconds with camera/screenshots and include bank/service fees in one entry.',
              bullets: [
                'Click "Scan Receipt" on the Transactions card to take a photo with your phone camera, upload an image, drag-and-drop, or press Ctrl+V to paste a QRIS/m-banking screenshot.',
                'AI automatically extracts the main amount, separate admin/service fee, date, payment method, merchant note, and best-matching category — then fills the form for your review.',
                'When entering manually, use the inline "Admin / Service Fee (Optional)" field so total deducted cash (Amount + Fee) stays 100% accurate in a single clean row.',
              ],
              tip: 'Always double-check scanned amounts before clicking Save, especially on blurry thermal receipts.',
              actionTo: '/transactions',
              actionLabel: 'Open Transactions',
            },
            {
              id: 'import-export',
              group: 'transactions',
              icon: FileSpreadsheet,
              title: 'CSV Import Template & Styled Excel / PDF Exports',
              summary: 'Migrate historical records in bulk and download presentation-ready reports.',
              bullets: [
                'Open Transactions → Import CSV → click "Download CSV Template" to get a ready-to-fill file with matching column headers and sample rows.',
                'Click "Export Excel" in Transactions or Reports to download a colored .xlsx workbook with IDR formatting, auto-sized columns, and summary totals.',
                'In Reports, click "Export PDF" to instantly download a clean A4 summary report with daily breakdown and category tables.',
              ],
              tip: 'CSV Import supports up to 200 rows per batch and automatically skips duplicates using idempotency keys.',
              actionTo: '/reports',
              actionLabel: 'Open Reports',
            },
            {
              id: 'daily-wage',
              group: 'daily-wage',
              icon: Briefcase,
              title: 'Daily Wage, Overtime, Batch Check-In & Bonus Settlement',
              summary: 'Designed for workers paid per attendance day plus overtime and occasional bonuses.',
              bullets: [
                'Enable "Daily Wage + Overtime" in Profile & Payday, then set your daily rate, target work days/month, and optional hourly overtime rate.',
                'Use "Check In Today" for 1-click attendance, or "Fill Multiple Dates" with Mon–Fri / Mon–Sat presets to catch up past days in seconds.',
                'When payday arrives, click "Record Paid Salary" to generate 1 Income transaction — you can add Bonuses (+) or subtract Deductions (-) right in the modal.',
              ],
              tip: 'In Budget Plan, you can apply either your Accrued Pay (earned so far) or Full Projection to your planned income with 1 click.',
              actionTo: '/work-logs',
              actionLabel: 'Open Work Days & Overtime',
            },
            {
              id: 'savings-recurring',
              group: 'reports',
              icon: Landmark,
              title: 'Multi-Instrument Savings & Recurring Transactions',
              summary: 'Track assets separately from daily spending and automate monthly bills.',
              bullets: [
                'Savings Goals track Mutual Funds, Gold, Time Deposits, Bank/RDN, and Cash separately so your deposits never distort your daily spending limit.',
                'You can record Deposits/Withdrawals, update estimated market value, and archive completed goals.',
                'Recurring Transactions let you save templates for Salary, Rent, Electricity, or Internet and post due items in 1 click.',
              ],
              tip: 'Set Category Budgets inside Budget Plan if you want extra alerts (warning/exceeded) for specific spending categories like Food or Coffee.',
              actionTo: '/savings',
              actionLabel: 'Open Savings',
            },
            {
              id: 'pwa-theme-lang',
              group: 'basics',
              icon: Smartphone,
              title: 'Dark Mode, Bilingual (ID/EN) & Install as Mobile App (PWA)',
              summary: 'Customize your workspace and access FinTrack like a native app from your home screen.',
              bullets: [
                'Use the ID / EN toggle and Sun / Moon icon in the sidebar (or login screen) anytime — your preference is saved automatically.',
                'On Android Chrome: open browser menu (⋮) → "Install app" or "Add to Home screen".',
                'On iPhone Safari: tap Share (↑) → "Add to Home Screen" for full-screen app mode.',
              ],
              tip: 'Installing FinTrack as a PWA makes opening the camera for Scan Receipt even faster while on the go.',
              actionTo: '/onboarding',
              actionLabel: 'Open Profile & Settings',
            },
          ]
        : [
            {
              id: 'daily-limit',
              group: 'basics',
              icon: PiggyBank,
              title: 'Bedanya Saldo Kas Aktual, Variable Budget & Limit Aman Harian',
              summary: 'Pahami 3 angka utama di Dashboard agar pengeluaran tetap aman sampai gajian berikutnya.',
              bullets: [
                'Saldo Kas Aktual = Saldo Awal + Pemasukan Aktual − Pengeluaran Aktual. Ini mencerminkan uang riil yang Anda miliki saat ini.',
                'Variable Budget = Rencana Pendapatan (atau Dana Aktual) − Alokasi Terproteksi (Tagihan Tetap & Tabungan). Ini adalah jatah belanja harian Anda.',
                'Limit Aman Harian = Sisa Variable Budget ÷ Sisa Hari Menuju Gajian. Kalau hari ini Anda hemat, limit besok otomatis naik!',
              ],
              tip: 'Limit Aman Harian adalah panduan belanja dinamis, bukan pemblokir saldo. Hilangkan centang "Hitung dalam Variable Budget harian" saat membayar tagihan tetap yang sudah Anda amankan di Rencana Budget.',
              actionTo: '/',
              actionLabel: 'Buka Dashboard',
            },
            {
              id: 'payday-cycle',
              group: 'basics',
              icon: CalendarClock,
              title: 'Siklus Gajian (Payday Period) vs Bulan Kalender',
              summary: 'Kenapa periode FinTrack mengikuti tanggal gajian, bukan selalu tanggal 1–31.',
              bullets: [
                'Jika gajian Anda tiap tanggal 25, periode aktif otomatis berjalan dari tgl 25 ke tgl 25 bulan berikutnya — sesuai ritme keuangan nyata.',
                'Di Profil & Gajian, Anda bisa atur tanggal gajian rutin (1–31) atau pakai "Override Gajian Berikutnya" jika bulan ini gajian maju/mundur.',
                'Di halaman Laporan, Anda tetap bisa berpindah bebas antara mode Periode Gajian dan Bulan Kalender.',
              ],
              tip: 'Jika Anda memilih tanggal 31, bulan yang lebih pendek (seperti Februari atau April) otomatis memakai hari terakhir bulan tersebut.',
              actionTo: '/onboarding',
              actionLabel: 'Atur Profil & Gajian',
            },
            {
              id: 'scan-and-fee',
              group: 'transactions',
              icon: ScanLine,
              title: 'AI Scan Struk & Input Biaya Admin / Layanan',
              summary: 'Catat belanja dalam hitungan detik pakai foto/screenshot dan gabungkan biaya admin di 1 baris.',
              bullets: [
                'Klik tombol "Scan Struk" di kartu Catat Transaksi Baru untuk foto langsung lewat kamera HP, pilih gambar, drag-and-drop, atau tekan Ctrl+V untuk tempel screenshot QRIS/m-banking.',
                'AI otomatis membaca nominal utama, memisahkan biaya admin/service/ongkir, tanggal, metode bayar, catatan toko, serta menebak kategori aktif Anda — lalu mengisi form otomatis.',
                'Saat input manual pengeluaran, cukup isi kolom "Biaya Admin / Layanan (Opsional)" di sebelah Nominal agar total terpotong (Nominal + Admin) tercatat rapi dalam 1 transaksi.',
              ],
              tip: 'Selalu cek sekilas nominal & tanggal hasil scan sebelum klik Simpan, terutama untuk struk thermal yang agak buram.',
              actionTo: '/transactions',
              actionLabel: 'Buka Transaksi',
            },
            {
              id: 'import-export',
              group: 'transactions',
              icon: FileSpreadsheet,
              title: 'Import CSV (dengan Template) & Export Excel / PDF Berwarna',
              summary: 'Pindahkan data transaksi lama sekaligus dan unduh laporan siap cetak.',
              bullets: [
                'Buka Transaksi → Import CSV → klik "Unduh Template CSV" untuk mendapatkan file siap isi dengan header kolom & contoh data yang sesuai.',
                'Klik "Export Excel" di halaman Transaksi atau Laporan untuk mengunduh file .xlsx berwarna dengan format Rp, lebar kolom otomatis, dan baris TOTAL.',
                'Di halaman Laporan, klik "Export PDF" untuk langsung mengunduh laporan ringkas A4 berisi arus kas harian & pengeluaran per kategori.',
              ],
              tip: 'Import CSV mendukung hingga 200 baris per batch dan otomatis melewati data duplikat.',
              actionTo: '/reports',
              actionLabel: 'Buka Laporan',
            },
            {
              id: 'daily-wage',
              group: 'daily-wage',
              icon: Briefcase,
              title: 'Gaji Harian, Lembur, Isi Banyak Tanggal & Bonus Gajian',
              summary: 'Dirancang khusus untuk sistem bayaran harian + lembur yang jumlahnya mengikuti hari masuk.',
              bullets: [
                'Aktifkan skema "Gaji Harian + Lembur" di Profil & Gajian, lalu isi tarif per hari masuk, target hari kerja/bulan, dan tarif lembur/jam (opsional).',
                'Gunakan "Catat Masuk Hari Ini" untuk absen 1 klik, atau "Isi Banyak Tanggal" dengan preset Sen–Jum / Sen–Sab untuk mengisi hari-hari sebelumnya sekaligus.',
                'Saat gajian cair, klik "Catat Gaji Cair" untuk mencatat 1 transaksi Pemasukan — Anda bisa menambahkan Bonus (+) atau Potongan BPJS (-) langsung di modal.',
              ],
              tip: 'Di Rencana Budget, tersedia tombol 1 klik "Pakai Terkumpul" atau "Pakai Proyeksi" agar rencana pendapatan langsung sinkron dengan hari kerja Anda.',
              actionTo: '/work-logs',
              actionLabel: 'Buka Hari Kerja & Lembur',
            },
            {
              id: 'savings-recurring',
              group: 'reports',
              icon: Landmark,
              title: 'Target Tabungan Multi-Instrumen & Transaksi Rutin',
              summary: 'Pantau aset terpisah dari belanja harian dan otomasi tagihan bulanan.',
              bullets: [
                'Menu Tabungan melacak Reksadana, Emas, Deposito, Bank/RDN, dan Tunai tanpa mengurangi ulang Limit Aman Harian Anda.',
                'Anda bisa mencatat Setoran/Pencairan, memperbarui estimasi nilai pasar saat ini, dan mengarsipkan target yang sudah tercapai.',
                'Menu Transaksi Rutin menyimpan jadwal Gaji, Kos, Listrik, atau Internet agar cukup 1 klik "Proses Jatuh Tempo" tiap periode.',
              ],
              tip: 'Atur "Anggaran per Kategori" di halaman Rencana Budget jika ingin mendapat notifikasi otomatis saat pengeluaran kategori tertentu mendekati batas.',
              actionTo: '/savings',
              actionLabel: 'Buka Tabungan',
            },
            {
              id: 'pwa-theme-lang',
              group: 'basics',
              icon: Smartphone,
              title: 'Dark Mode, Bahasa (ID/EN) & Install Aplikasi (PWA) di HP',
              summary: 'Sesuaikan tampilan favorit dan pasang FinTrack langsung di layar utama HP.',
              bullets: [
                'Gunakan tombol ID / EN dan ikon Matahari/Bulan di sidebar (atau halaman login) kapan saja — preferensi tersimpan otomatis.',
                'Di Chrome Android: buka menu browser (⋮) → pilih "Install aplikasi" atau "Tambahkan ke layar utama".',
                'Di Safari iPhone: tekan tombol Share (↑) → pilih "Add to Home Screen" untuk tampilan layar penuh.',
              ],
              tip: 'Memasang FinTrack sebagai aplikasi (PWA) membuat akses kamera untuk Scan Struk jauh lebih cepat saat sedang di luar.',
              actionTo: '/onboarding',
              actionLabel: 'Buka Profil & Pengaturan',
            },
          ],
    [isEn],
  );

  const filterTabs: Array<{ id: GuideGroup; label: string }> = isEn
    ? [
        { id: 'all', label: 'All Topics' },
        { id: 'basics', label: 'Basics & Budget' },
        { id: 'transactions', label: 'Transactions & AI' },
        { id: 'daily-wage', label: 'Daily Wage' },
        { id: 'reports', label: 'Savings & Reports' },
      ]
    : [
        { id: 'all', label: 'Semua Topik' },
        { id: 'basics', label: 'Dasar & Budget' },
        { id: 'transactions', label: 'Transaksi & AI' },
        { id: 'daily-wage', label: 'Gaji Harian' },
        { id: 'reports', label: 'Tabungan & Laporan' },
      ];

  const filteredTopics = useMemo(() => {
    const q = query.trim().toLowerCase();
    return topics.filter((topic) => {
      if (group !== 'all' && topic.group !== group) return false;
      if (!q) return true;
      return (
        topic.title.toLowerCase().includes(q) ||
        topic.summary.toLowerCase().includes(q) ||
        topic.bullets.some((b) => b.toLowerCase().includes(q)) ||
        topic.tip.toLowerCase().includes(q)
      );
    });
  }, [topics, group, query]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEn ? 'FinTrack Guidebook' : 'Panduan FinTrack'}
        description={
          isEn
            ? 'Quick interactive guide to payday budgeting, AI receipt scanning, daily wage tracking, and reports.'
            : 'Panduan interaktif penggunaan siklus gajian, scan struk AI, gaji harian & lembur, hingga laporan keuangan.'
        }
      />

      {/* Quick Start 4-Step Cards */}
      <section className="rounded-3xl border border-emerald-200/80 bg-gradient-to-br from-[#E6F7EF]/80 to-white p-5 shadow-xs sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#132A23]">
              {isEn ? 'Quick Start in 4 Steps' : 'Mulai Cepat dalam 4 Langkah'}
            </h2>
            <p className="mt-0.5 text-xs text-[#5B736B]">
              {isEn
                ? 'Follow this order for the cleanest payday budgeting setup.'
                : 'Ikuti urutan singkat ini agar perhitungan limit harian langsung akurat.'}
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {quickSteps.map(({ step, title, desc, to, icon: Icon }) => (
            <Link
              key={step}
              to={to}
              className="group flex flex-col justify-between rounded-2xl border border-[#DCEBE4] bg-white p-4 shadow-2xs transition hover:border-emerald-400"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="rounded-lg bg-[#E6F7EF] px-2 py-0.5 text-[11px] font-extrabold text-emerald-700">
                    {step}
                  </span>
                  <Icon className="h-4 w-4 text-emerald-600" />
                </div>
                <h3 className="mt-3 text-sm font-bold text-[#132A23]">{title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#5B736B]">{desc}</p>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 group-hover:underline">
                {isEn ? 'Go' : 'Buka'} <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Search & Category Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setGroup(tab.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                group === tab.id
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'border border-[#DCEBE4] bg-white text-[#5B736B] hover:bg-[#E6F7EF]/60 hover:text-[#132A23]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isEn ? 'Search guide topics...' : 'Cari topik panduan...'}
            className="w-full rounded-xl border border-[#DCEBE4] bg-white py-2 pr-3 pl-9 text-xs text-[#132A23] placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Accordion Guide Topics */}
      <div className="space-y-3">
        {filteredTopics.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#DCEBE4] bg-white p-10 text-center">
            <p className="text-sm font-medium text-[#5B736B]">
              {isEn ? 'No guide topics match your search.' : 'Tidak ada topik panduan yang cocok.'}
            </p>
          </div>
        ) : (
          filteredTopics.map((topic) => {
            const Icon = topic.icon;
            const isOpen = openId === topic.id;
            return (
              <div
                key={topic.id}
                className="overflow-hidden rounded-3xl border border-[#DCEBE4]/80 bg-white shadow-xs transition"
              >
                <button
                  type="button"
                  onClick={() => setOpenId(isOpen ? null : topic.id)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-4 p-5 text-left transition hover:bg-[#F5FBF8]/70"
                >
                  <div className="flex items-start gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E6F7EF] text-emerald-700">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[#132A23] sm:text-base">{topic.title}</h3>
                      <p className="mt-0.5 text-xs text-[#5B736B]">{topic.summary}</p>
                    </div>
                  </div>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 text-slate-400 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-emerald-600' : ''
                    }`}
                  />
                </button>

                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="space-y-4 border-t border-slate-100 px-5 pt-4 pb-5">
                        <TopicVisualPreview id={topic.id} isEn={isEn} />

                        <ul className="space-y-2 text-xs leading-relaxed text-slate-700 sm:text-sm">
                          {topic.bullets.map((b, idx) => (
                            <li key={idx} className="flex items-start gap-2.5">
                              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>

                        <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200/80 bg-[#E6F7EF]/60 px-4 py-3 text-xs text-[#132A23]">
                          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                          <span>{topic.tip}</span>
                        </div>

                        <div className="flex justify-end">
                          <Link
                            to={topic.actionTo}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                          >
                            {topic.actionLabel}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
