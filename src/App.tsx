import { useEffect } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { SplashScreen } from "@/components/layout/SplashScreen";
import { CreateProjectWizard } from "@/components/onboarding/CreateProjectWizard";
import { BugGraphPage } from "@/pages/BugGraphPage";
import { CapabilityPage } from "@/pages/CapabilityPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { ExamPage } from "@/pages/ExamPage";
import { ExpertsPage } from "@/pages/ExpertsPage";
import { InventoryPage } from "@/pages/InventoryPage";
import { KnowledgePage } from "@/pages/KnowledgePage";
import { SettingsPage } from "@/pages/SettingsPage";
import { WorkbenchPage } from "@/pages/WorkbenchPage";
import { useAppStore } from "@/store/useAppStore";

import type { PageId } from "@/types/models";

const VALID_PAGES: PageId[] = [
  "dashboard",
  "workbench",
  "exam",
  "experts",
  "bug-graph",
  "capability",
  "knowledge",
  "inventory",
  "settings",
];

export default function App() {
  const activePage = useAppStore((s) => s.activePage);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const dismissSplash = useAppStore((s) => s.dismissSplash);
  const showSplash = useAppStore((s) => s.showSplash);
  const splashEnabled = useAppStore((s) => s.splashEnabled);
  const hydrate = useAppStore((s) => s.hydrate);

  useEffect(() => {
    void hydrate().then(() => {
      const params = new URLSearchParams(window.location.search);
      const p = params.get("page") as PageId | null;
      if (p && VALID_PAGES.includes(p)) {
        setActivePage(p);
      }
      if (params.get("nosplash") === "1") {
        dismissSplash();
      }
    });
  }, [hydrate, setActivePage, dismissSplash]);

  return (
    <>
      {splashEnabled && showSplash && <SplashScreen />}
      <CommandPalette />
      <CreateProjectWizard />
      <AppShell>
        {activePage === "dashboard" && <DashboardPage />}
        {activePage === "workbench" && <WorkbenchPage />}
        {activePage === "exam" && <ExamPage />}
        {activePage === "experts" && <ExpertsPage />}
        {activePage === "bug-graph" && <BugGraphPage />}
        {activePage === "capability" && <CapabilityPage />}
        {activePage === "knowledge" && <KnowledgePage />}
        {activePage === "inventory" && <InventoryPage />}
        {activePage === "settings" && <SettingsPage />}
      </AppShell>
    </>
  );
}
