import type { SavingsInstrument } from '@/types/api';

export const INSTRUMENT_META: Record<
  SavingsInstrument,
  { label: string; badgeClass: string; placeholder: string }
> = {
  bank: {
    label: 'Bank / RDN',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    placeholder: 'Contoh: BCA, Jago, SeaBank',
  },
  reksadana: {
    label: 'Reksadana',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    placeholder: 'Contoh: Bibit, Bareksa, Ajaib',
  },
  emas: {
    label: 'Emas',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    placeholder: 'Contoh: Pegadaian, Pluang, Emas Fisik',
  },
  deposito: {
    label: 'Deposito',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    placeholder: 'Contoh: Krom, Superbank, BCA',
  },
  cash: {
    label: 'Tunai',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    placeholder: 'Contoh: Dompet, Brankas Rumah',
  },
  other: {
    label: 'Lainnya',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
    placeholder: 'Contoh: Saham, SBN, Obligasi',
  },
};

export const INSTRUMENT_OPTIONS: SavingsInstrument[] = [
  'bank',
  'reksadana',
  'emas',
  'deposito',
  'cash',
  'other',
];
