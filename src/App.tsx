import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bot } from "lucide-react";
import AppDashboardShell, {
  RESTOCK_NAV,
} from "@/components/ui/app-dashboard-shell";
import { AskPage } from "@/pages/AskPage";
import { ProductDetailPage } from "@/pages/ProductDetailPage";
import { ProductsPage } from "@/pages/ProductsPage";
import { ThisWeekPage } from "@/pages/ThisWeekPage";
import { WhatIfPage } from "@/pages/WhatIfPage";
import type { WhatIfPrefill } from "@/services/whatIfService";
import type { AskProductContext } from "@/services/askService";

export function App() {
  const [activePage, setActivePage] = useState("this-week");
  const [selectedSku, setSelectedSku] = useState<string | null>(null);
  const [returnPage, setReturnPage] = useState<string>("products");
  const [whatIfContext, setWhatIfContext] = useState<WhatIfPrefill | null>(
    null,
  );
  const [askContext, setAskContext] = useState<AskProductContext | null>(null);

  const handleNavigate = (pageId: string) => {
    setSelectedSku(null);
    setActivePage(pageId);
  };

  const handleSelectSku = (sid: string) => {
    setReturnPage(
      activePage === "this-week" ||
        activePage === "what-if" ||
        activePage === "ask"
        ? activePage
        : "products",
    );
    setSelectedSku(sid);
  };

  const handleBackFromDetail = () => {
    setSelectedSku(null);
    setActivePage(returnPage);
  };

  const handleOpenWhatIfFromDetail = (prefill: WhatIfPrefill) => {
    setWhatIfContext(prefill);
    setSelectedSku(null);
    setActivePage("what-if");
  };

  const handleOpenAskFromDetail = (context: AskProductContext) => {
    setAskContext(context);
    setSelectedSku(null);
    setActivePage("ask");
  };

  // Highlight "products" in the sidebar whenever viewing a product detail sub-page
  const sidebarActiveId = selectedSku ? "products" : activePage;

  const renderPage = () => {
    if (selectedSku) {
      return (
        <ProductDetailPage
          key={selectedSku}
          sku={selectedSku}
          onBack={handleBackFromDetail}
          onSelectSku={(nextSid) => setSelectedSku(nextSid)}
          onNavigate={handleNavigate}
          onOpenWhatIf={handleOpenWhatIfFromDetail}
          onOpenAsk={handleOpenAskFromDetail}
        />
      );
    }

    switch (activePage) {
      case "this-week":
        return (
          <ThisWeekPage
            onNavigate={handleNavigate}
            onSelectSku={handleSelectSku}
          />
        );
      case "products":
        return <ProductsPage onSelectSku={handleSelectSku} />;
      case "what-if":
        return (
          <WhatIfPage
            key={whatIfContext?.sid ?? "what-if-default"}
            onSelectSku={handleSelectSku}
            initialContext={whatIfContext}
            onClearContext={() => setWhatIfContext(null)}
          />
        );
      case "ask":
        return (
          <AskPage
            key={askContext?.sid ?? "ask-default"}
            onSelectSku={handleSelectSku}
            productContext={askContext}
            onClearProductContext={() => setAskContext(null)}
          />
        );
      default:
        return (
          <ThisWeekPage
            onNavigate={handleNavigate}
            onSelectSku={handleSelectSku}
          />
        );
    }
  };

  return (
    <div className="h-screen w-full">
      <AppDashboardShell
        workspace={{ name: "Restock desk", plan: "All stores" }}
        user={{ name: "Sales Team", email: "fmcg@restock.local" }}
        nav={RESTOCK_NAV}
        active={sidebarActiveId}
        subPageLabel={selectedSku ?? undefined}
        onSubPageBack={
          selectedSku ? () => handleNavigate("products") : undefined
        }
        onNavigate={handleNavigate}
      >
        {renderPage()}
      </AppDashboardShell>

      {/* Sticky floating chatbot button on Landing (This week) and non-Ask pages */}
      <AnimatePresence>
        {(selectedSku !== null || activePage !== "ask") && (
          <motion.button
            type="button"
            aria-label="Open Restock copilot chat"
            initial={{ opacity: 0, scale: 0.85, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85, y: 12 }}
            whileHover={{ y: -2, scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.22 }}
            onClick={() => handleNavigate("ask")}
            className="group fixed bottom-6 right-6 z-40 inline-flex cursor-pointer items-center gap-2.5 rounded-full border border-[color:var(--bjork-border-strong)]/40 bg-[var(--bjork-accent)] p-3 text-[color:var(--bjork-inverted-text)] shadow-lg transition-colors hover:bg-[var(--bjork-accent-hover)] sm:px-4 sm:py-3"
          >
            <span className="relative flex size-6 items-center justify-center">
              <Bot className="size-5" />
              <span
                aria-hidden="true"
                className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-[color:var(--bjork-accent)] bg-[var(--bjork-tone-4)]"
              />
            </span>
            <span className="hidden text-left sm:flex sm:flex-col">
              <span className="text-xs font-semibold leading-none">
                Ask copilot
              </span>
              <span className="mt-0.5 text-[10px] leading-none opacity-80">
                Stock &amp; order Q&amp;A
              </span>
            </span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;
