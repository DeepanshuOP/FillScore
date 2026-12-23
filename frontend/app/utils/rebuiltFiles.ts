/** The screens rebuilt in M8 phase 2b part 1 (2026-11-20). The copy tests scan exactly these files; part 2 adds its screens here. */
export const REBUILT_FILES = [
  // design v2 core: landing, shell, marketing, tape, charts, primitives (Headline, CostPanels and OrdersPanel were replaced by Overview)
  'app/page.tsx', 'app/providers.tsx', 'app/components/appshell/AppFrame.tsx', 'app/components/appshell/SettingsShell.tsx', 'app/components/shell/CommandMenu.tsx', 'app/components/shell/Logo.tsx',
  'app/components/shell/ThemeToggle.tsx', 'app/components/marketing/MarketingNav.tsx', 'app/components/marketing/HowItReads.tsx', 'app/components/marketing/PlayOut.tsx',
  // design v9 (2026-12-23): the home, the docs pieces and the report check
  'app/components/home/Headline.tsx', 'app/components/home/Sections.tsx', 'app/components/home/AskDemo.tsx', 'app/components/home/DayChart.tsx', 'app/components/home/HashPanel.tsx', 'app/components/home/OrderPlot.tsx',
  'app/docs/CodeCard.tsx', 'app/docs/CopyButton.tsx', 'app/docs/OnThisPage.tsx', 'app/docs/quickstart/page.tsx', 'app/verify/steps.ts',
  'app/components/marketing/DemoChoice.tsx', 'app/components/marketing/MarketingMenu.tsx', 'app/demo/page.tsx', 'app/how-it-works/page.tsx',
  'app/docs/layout.tsx', 'app/docs/page.tsx', 'app/docs/markdown.tsx',
  'app/ui/charts/RankPlot.tsx', 'app/ui/GradeChip.tsx', 'app/ui/GradeBadge.tsx',
  'app/ui/ValueState.tsx', 'app/ui/Panel.tsx', 'app/ui/Banner.tsx', 'app/ui/EmptyState.tsx', 'app/ui/Disclosure.tsx', 'app/ui/ProvenanceChip.tsx',
  'app/design-lab/page.tsx',
  // design v3 (2026-11-20): the new production pieces
  'app/ui/GradeStamp.tsx',
  'app/dashboard/DashboardContent.tsx', 'app/dashboard/ScoreRecord.tsx',
  'app/dashboard/OrdersView.tsx', 'app/dashboard/OrderReplay.tsx', 'app/dashboard/RulesView.tsx', 'app/dashboard/RankingsView.tsx',
  'app/dashboard/ordersTable.ts', 'app/dashboard/rankingsView.ts', 'app/dashboard/AskHome.tsx', 'app/dashboard/CsvCheckPanel.tsx', 'app/dashboard/SyncFreshness.tsx',
  'app/dashboard/headline.ts', 'app/dashboard/explainView.ts', 'app/dashboard/askView.ts', 'app/dashboard/csvCheckView.ts',
  'app/components/AgentCouncil.tsx', 'app/components/EvidencePanel.tsx', 'app/components/ConnectPrompt.tsx',
  'app/components/SiteFooter.tsx', 'app/components/NotComputed.tsx', 'app/share/[userId]/served.ts', 'app/share/[userId]/shareCard.ts', 'app/components/AuthLayout.tsx', 'app/components/OAuthLinks.tsx',
  'app/settings/SettingsPage.tsx', 'app/login/page.tsx', 'app/signup/page.tsx', 'app/forgot-password/page.tsx', 'app/reset-password/page.tsx', 'app/verify-email/page.tsx',
  'app/lib/evidencePack.ts',
  // design v5 (2026-11-24): the new shell, blocks, charts and pages
  'app/components/appshell/ProvenanceBanner.tsx', 'app/components/appshell/PeriodLabel.tsx', 'app/ui/blocks.tsx', 'app/ui/charts/AppCharts.tsx', 'app/ui/charts/CompareBars.tsx',
  'app/dashboard/CostsView.tsx', 'app/dashboard/CostliestOrders.tsx', 'app/dashboard/CostLead.tsx', 'app/dashboard/GradesCard.tsx', 'app/dashboard/CostByDay.tsx', 'app/ui/charts/CostDays.tsx', 'app/ui/charts/TypeBars.tsx', 'app/lib/voice.ts','app/dashboard/tiles.ts', 'app/dashboard/costsView.ts',
  'app/trades/TradesLedger.tsx',
  // design v5 step 3 and 6 (2026-11-25): the pages and pieces built or moved in this run
  'app/ui/Fold.tsx', 'app/ui/ConfirmDialog.tsx', 'app/docs/DocsNav.tsx', 'app/settings/usageView.ts', 'app/utils/rankConstants.ts',
  'app/methodology/page.tsx', 'app/docs/DocsShell.tsx', 'app/components/home/DayPoster.tsx', 'app/ui/charts/dayLabels.ts', 'app/verify/page.tsx', 'app/check/CheckFile.tsx', 'app/share/[userId]/page.tsx',
  'app/share/[userId]/ShareButtons.tsx', 'app/components/LegalDocument.tsx', 'app/not-found.tsx', 'app/error.tsx', 'app/onboarding/ConnectExchange.tsx', 'app/app/layout.tsx', 'app/ui/Field.tsx',
] as const;
