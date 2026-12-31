import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Languages,
  Moon,
  Plus,
  ReceiptText,
  ScanLine,
  Search,
  Sun,
  X,
  type LucideIcon,
} from 'lucide-react';

export interface QuickNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

interface QuickActionsProps {
  navItems: QuickNavItem[];
  paletteOpen: boolean;
  onPaletteOpenChange: (open: boolean) => void;
  resolvedTheme: 'light' | 'dark';
  onToggleTheme: () => void;
  onToggleLanguage: () => void;
}

interface CommandItem {
  id: string;
  group: 'action' | 'nav';
  label: string;
  icon: LucideIcon;
  keywords?: string;
  run: () => void;
}

export function QuickActions({
  navItems,
  paletteOpen,
  onPaletteOpenChange,
  resolvedTheme,
  onToggleTheme,
  onToggleLanguage,
}: QuickActionsProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [fabOpen, setFabOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Close mobile FAB on route change
  useEffect(() => {
    setFabOpen(false);
  }, [location.pathname, location.search]);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onPaletteOpenChange(!paletteOpen);
      } else if (e.key === 'Escape' && paletteOpen) {
        onPaletteOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paletteOpen, onPaletteOpenChange]);

  // Reset search & focus input when palette opens
  useEffect(() => {
    if (paletteOpen) {
      setQuery('');
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [paletteOpen]);

  const commands = useMemo<CommandItem[]>(() => {
    const actions: CommandItem[] = [
      {
        id: 'act-record',
        group: 'action',
        label: t('ux.quickAddRecord'),
        icon: ReceiptText,
        keywords: 'transaksi transaction add expense income catat',
        run: () => navigate('/transactions'),
      },
      {
        id: 'act-scan',
        group: 'action',
        label: t('ux.quickAddScan'),
        icon: ScanLine,
        keywords: 'scan struk receipt ai camera foto',
        run: () => navigate('/transactions?scan=1'),
      },
      {
        id: 'act-theme',
        group: 'action',
        label: t('ux.quickToggleTheme'),
        icon: resolvedTheme === 'dark' ? Sun : Moon,
        keywords: 'theme dark light gelap terang mode',
        run: () => onToggleTheme(),
      },
      {
        id: 'act-lang',
        group: 'action',
        label: t('ux.quickToggleLang'),
        icon: Languages,
        keywords: 'language bahasa indonesia english id en',
        run: () => onToggleLanguage(),
      },
    ];

    const navCommands: CommandItem[] = navItems.map((item) => ({
      id: `nav-${item.to}`,
      group: 'nav',
      label: item.label,
      icon: item.icon,
      keywords: item.to,
      run: () => navigate(item.to),
    }));

    return [...actions, ...navCommands];
  }, [navItems, navigate, onToggleLanguage, onToggleTheme, resolvedTheme, t]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        (cmd.keywords && cmd.keywords.toLowerCase().includes(q)),
    );
  }, [commands, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const executeCommand = (cmd: CommandItem) => {
    onPaletteOpenChange(false);
    cmd.run();
  };

  const handlePaletteKeyDown = (e: React.KeyboardEvent) => {
    if (filtered.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[activeIndex];
      if (target) executeCommand(target);
    }
  };

  const actionItems = filtered.filter((c) => c.group === 'action');
  const pageItems = filtered.filter((c) => c.group === 'nav');
  const hideFab = location.pathname === '/transactions';

  return (
    <>
      {/* Mobile Quick-Add Floating Action Button */}
      {!hideFab && (
        <div className="fixed bottom-20 right-4 z-30 flex flex-col items-end gap-2 lg:hidden">
          <AnimatePresence>
            {fabOpen && (
              <>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setFabOpen(false)}
                  className="fixed inset-0 -z-10 bg-[#132A23]/25 backdrop-blur-[1px]"
                />
                <motion.button
                  type="button"
                  initial={{ opacity: 0, y: 12, scale: 0.92 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.92 }}
                  transition={{ duration: 0.16 }}
                  onClick={() => {
                    setFabOpen(false);
                    navigate('/transactions?scan=1');
                  }}
                  className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white px-4 py-2.5 text-xs font-semibold text-emerald-800 shadow-lg"
                >
                  <ScanLine className="h-4 w-4 text-emerald-600" />
                  {t('ux.quickAddScan')}
                </motion.button>
                <motion.button
                  type="button"
                  initial={{ opacity: 0, y: 12, scale: 0.92 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.92 }}
                  transition={{ duration: 0.16, delay: 0.03 }}
                  onClick={() => {
                    setFabOpen(false);
                    navigate('/transactions');
                  }}
                  className="inline-flex items-center gap-2 rounded-full border border-[#DCEBE4] bg-white px-4 py-2.5 text-xs font-semibold text-[#132A23] shadow-lg"
                >
                  <ReceiptText className="h-4 w-4 text-emerald-600" />
                  {t('ux.quickAddRecord')}
                </motion.button>
              </>
            )}
          </AnimatePresence>

          <button
            type="button"
            aria-label={t('ux.quickFabAria')}
            aria-expanded={fabOpen}
            onClick={() => setFabOpen((v) => !v)}
            className="flex h-13 w-13 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-600/30 transition hover:brightness-105"
          >
            <motion.span
              animate={{ rotate: fabOpen ? 45 : 0 }}
              transition={{ duration: 0.18 }}
              className="flex items-center justify-center"
            >
              <Plus className="h-6 w-6" />
            </motion.span>
          </button>
        </div>
      )}

      {/* Command Palette Modal (Ctrl+K / Cmd+K) */}
      <AnimatePresence>
        {paletteOpen && (
          <div
            className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]"
            role="dialog"
            aria-modal="true"
            aria-label={t('ux.quickSearchTrigger')}
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => onPaletteOpenChange(false)}
              className="fixed inset-0 bg-[#132A23]/40 backdrop-blur-[2px]"
            />

            <motion.div
              initial={{ opacity: 0, y: -10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              onKeyDown={handlePaletteKeyDown}
              className="relative z-10 w-full max-w-lg overflow-hidden rounded-3xl border border-[#DCEBE4] bg-white shadow-2xl"
            >
              <div className="flex items-center gap-2.5 border-b border-[#DCEBE4]/80 px-4 py-3.5">
                <Search className="h-4 w-4 shrink-0 text-[#5B736B]" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('ux.commandPlaceholder')}
                  className="w-full bg-transparent text-sm text-[#132A23] placeholder:text-[#5B736B]/70 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => onPaletteOpenChange(false)}
                  aria-label={t('common.close')}
                  className="rounded-lg p-1 text-[#5B736B] hover:bg-[#F5FBF8]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="max-h-[55vh] overflow-y-auto p-2">
                {filtered.length === 0 ? (
                  <p className="py-8 text-center text-sm text-[#5B736B]">{t('ux.commandEmpty')}</p>
                ) : (
                  <>
                    {actionItems.length > 0 && (
                      <div className="mb-2">
                        <p className="px-3 py-1.5 text-[11px] font-semibold text-[#5B736B]">
                          {t('ux.commandActionsGroup')}
                        </p>
                        {actionItems.map((cmd) => {
                          const globalIdx = filtered.indexOf(cmd);
                          const Icon = cmd.icon;
                          const isSelected = globalIdx === activeIndex;
                          return (
                            <button
                              key={cmd.id}
                              type="button"
                              onMouseEnter={() => setActiveIndex(globalIdx)}
                              onClick={() => executeCommand(cmd)}
                              className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm transition ${
                                isSelected
                                  ? 'bg-[#E6F7EF] font-semibold text-emerald-800'
                                  : 'font-medium text-[#132A23] hover:bg-[#F5FBF8]'
                              }`}
                            >
                              <Icon className="h-4 w-4 shrink-0 text-emerald-600" />
                              <span>{cmd.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {pageItems.length > 0 && (
                      <div>
                        <p className="px-3 py-1.5 text-[11px] font-semibold text-[#5B736B]">
                          {t('ux.commandNavGroup')}
                        </p>
                        {pageItems.map((cmd) => {
                          const globalIdx = filtered.indexOf(cmd);
                          const Icon = cmd.icon;
                          const isSelected = globalIdx === activeIndex;
                          return (
                            <button
                              key={cmd.id}
                              type="button"
                              onMouseEnter={() => setActiveIndex(globalIdx)}
                              onClick={() => executeCommand(cmd)}
                              className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm transition ${
                                isSelected
                                  ? 'bg-[#E6F7EF] font-semibold text-emerald-800'
                                  : 'font-medium text-[#132A23] hover:bg-[#F5FBF8]'
                              }`}
                            >
                              <Icon className="h-4 w-4 shrink-0 text-[#5B736B]" />
                              <span>{cmd.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="border-t border-[#DCEBE4]/80 bg-[#F5FBF8]/70 px-4 py-2 text-[11px] text-[#5B736B]">
                {t('ux.commandHint')}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
