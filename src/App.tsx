import { useState } from "react";
import AppDashboardShell, {
  RESTOCK_NAV,
} from "@/components/ui/app-dashboard-shell";
import { AskPage } from "@/pages/AskPage";
import { ProductDetailPage } from "@/pages/ProductDetailPage";
import { ProductsPage } from "@/pages/ProductsPage";
import { ThisWeekPage } from "@/pages/ThisWeekPage";
import { WhatIfPage } from "@/pages/WhatIfPage";

export function App() {
  const [activePage, setActivePage] = useState("this-week");
  const [selectedSku, setSelectedSku] = useState<string | null>(null);
  const [returnPage, setReturnPage] = useState<string>("products");

  const handleNavigate = (pageId: string) => {
    setSelectedSku(null);
    setActivePage(pageId);
  };

  const handleSelectSku = (sid: string) => {
    setReturnPage(activePage === "this-week" ? "this-week" : "products");
    setSelectedSku(sid);
  };

  const handleBackFromDetail = () => {
    setSelectedSku(null);
    setActivePage(returnPage);
  };

  // Highlight "products" in the sidebar whenever viewing a product detail sub-page
  const sidebarActiveId = selectedSku ? "products" : activePage;

  const renderPage = () => {
    if (selectedSku) {
      return (
        <ProductDetailPage
          sku={selectedSku}
          onBack={handleBackFromDetail}
          onSelectSku={(nextSid) => setSelectedSku(nextSid)}
          onNavigate={handleNavigate}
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
        return <WhatIfPage />;
      case "ask":
        return <AskPage />;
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
        onSubPageBack={selectedSku ? () => handleNavigate("products") : undefined}
        onNavigate={handleNavigate}
      >
        {renderPage()}
      </AppDashboardShell>
    </div>
  );
}

export default App;
