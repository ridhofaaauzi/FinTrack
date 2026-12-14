export const queryKeys = {
  financialProfile: ['financial-profile'] as const,
  dashboard: ['dashboard'] as const,
  budgetCurrent: ['budget-current'] as const,
  categories: ['categories'] as const,
  transactionsRoot: ['transactions'] as const,
  transactionsList: (filterType: string, page: number) => ['transactions', filterType, page] as const,
  reportsRoot: ['reports'] as const,
  reportOverview: (mode: string, month: string) => ['reports', 'overview', mode, month] as const,
  reportSummary: (mode: string, month: string) => ['reports', 'summary', mode, month] as const,
  reportByCategory: (mode: string, month: string) => ['reports', 'by-category', mode, month] as const,
  reportTrends: (mode: string, month: string) => ['reports', 'trends', mode, month] as const,
};
