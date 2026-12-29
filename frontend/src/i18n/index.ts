import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { en } from './locales/en';
import { id } from './locales/id';

export type AppLanguage = 'id' | 'en';

const STORAGE_KEY = 'fintrack-lang';

function readStoredLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'id';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'id' || raw === 'en') return raw;
  } catch {
    // ignore storage errors
  }
  return 'id';
}

const initialLng = readStoredLanguage();

void i18n.use(initReactI18next).init({
  resources: {
    id: { translation: id },
    en: { translation: en },
  },
  lng: initialLng,
  fallbackLng: 'id',
  interpolation: {
    escapeValue: false,
  },
});

if (typeof document !== 'undefined') {
  document.documentElement.lang = initialLng;
}

export function setAppLanguage(lng: AppLanguage) {
  void i18n.changeLanguage(lng);
  try {
    window.localStorage.setItem(STORAGE_KEY, lng);
  } catch {
    // ignore storage errors
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lng;
  }
}

export default i18n;
