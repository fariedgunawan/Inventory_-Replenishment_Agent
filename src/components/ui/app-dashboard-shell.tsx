import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ComponentType,
  type ReactNode,
  type SVGProps,
} from "react";
import { Switch } from "@heroui/react";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  ChevronsUpDown,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Moon,
  Package,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ServerStatus } from "@/components/ui/ServerStatus";

/* ----------------------------------------------------------------------------------------------------------
 * Types
 * -------------------------------------------------------------------------------------------------------- */

export interface DashboardNavItem {
  id: string;
  label: string;
  href: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  badge?: string;
}

export interface DashboardNavGroup {
  label?: string;
  items: DashboardNavItem[];
}

export interface AppDashboardShellProps {
  /** Workspace / store context shown at the top of the sidebar. */
  workspace?: { name: string; plan?: string };
  user?: { name: string; email?: string };
  nav?: DashboardNavGroup[];
  /** Controlled active nav item id. */
  active?: string;
  /** Uncontrolled initial active nav item id. */
  defaultActive?: string;
  onNavigate?: (id: string) => void;
  defaultCollapsed?: boolean;
  /** Optional sub-page breadcrumb segment (e.g. SKU ID when viewing product detail). */
  subPageLabel?: string;
  /** Called when clicking the parent page in the breadcrumb while on a sub-page. */
  onSubPageBack?: () => void;
  /** Optional slot on the right side of the main top bar. */
  headerActions?: ReactNode;
  /** Page content rendered inside <main>. */
  children?: ReactNode;
  className?: string;
}

/* ----------------------------------------------------------------------------------------------------------
 * Default Navigation from WORKFLOW.md
 * -------------------------------------------------------------------------------------------------------- */

export const RESTOCK_NAV: DashboardNavGroup[] = [
  {
    label: "Pages",
    items: [
      {
        id: "this-week",
        label: "This week",
        href: "/",
        icon: LayoutDashboard,
      },
      {
        id: "products",
        label: "Products",
        href: "/products",
        icon: Package,
      },
      {
        id: "what-if",
        label: "What if",
        href: "/what-if",
        icon: SlidersHorizontal,
      },
      {
        id: "ask",
        label: "Ask",
        href: "/ask",
        icon: MessageSquare,
      },
    ],
  },
];

/* ----------------------------------------------------------------------------------------------------------
 * Local UI Primitives
 * -------------------------------------------------------------------------------------------------------- */

const focusRing =
  "outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--bjork-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--bjork-ring-offset)]";

function useElementWidth(ref: React.RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return width;
}

function IconButton({
  label,
  size = "md",
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  size?: "sm" | "md";
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-[9px] text-[color:var(--bjork-text-muted)] transition-colors duration-150 hover:bg-[var(--bjork-surface-hover)] hover:text-[color:var(--bjork-text)] disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4",
        size === "sm" ? "size-7" : "size-8",
        focusRing,
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

function InitialsAvatar({ name, size = 28 }: { name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className="inline-flex shrink-0 items-center justify-center rounded-full border border-[color:var(--bjork-border)] bg-[var(--bjork-surface-active)] font-mono text-[11px] font-semibold text-[color:var(--bjork-text)]"
    >
      {initials || "RD"}
    </span>
  );
}

function MobileDrawer({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <div
        className="fixed inset-0 bg-black/35 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-[260px] max-w-[85vw] flex-col border-r border-[color:var(--bjork-border)] bg-[var(--bjork-panel)] shadow-xl">
        {children}
      </aside>
    </div>
  );
}

/* ----------------------------------------------------------------------------------------------------------
 * Shell
 * -------------------------------------------------------------------------------------------------------- */

const DRAWER_BELOW = 768;

export type ThemeTone =
  | "forest"
  | "midnight"
  | "terracotta"
  | "nordic"
  | "espresso";

const TONE_OPTIONS: {
  id: ThemeTone;
  label: string;
  swatches: [string, string, string];
}[] = [
  {
    id: "forest",
    label: "Botanical Forest",
    swatches: ["#1E3B2F", "#C8B48A", "#B84A39"],
  },
  {
    id: "midnight",
    label: "Midnight Rose",
    swatches: ["#1A1D46", "#D5B0B0", "#267365"],
  },
  {
    id: "terracotta",
    label: "Terracotta Sand",
    swatches: ["#D96B34", "#2F7359", "#9E7224"],
  },
  {
    id: "nordic",
    label: "Nordic Shelf",
    swatches: ["#2F5BD3", "#FFD43B", "#1F7A52"],
  },
  {
    id: "espresso",
    label: "Plum Espresso",
    swatches: ["#7E3F58", "#3D7068", "#A66A38"],
  },
];

/**
 * Application shell skeleton: collapsible sidebar (drawer on narrow viewports) + main bar (top header + main
 * content container).
 */
export function AppDashboardShell({
  workspace = { name: "Restock desk", plan: "All stores" },
  user = { name: "Sales Team", email: "fmcg@restock.local" },
  nav = RESTOCK_NAV,
  active: controlledActive,
  defaultActive = "this-week",
  onNavigate,
  defaultCollapsed = false,
  subPageLabel,
  onSubPageBack,
  headerActions,
  children,
  className,
}: AppDashboardShellProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(rootRef);
  const narrow = width > 0 && width < DRAWER_BELOW;

  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [internalActive, setInternalActive] = useState(defaultActive);
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const saved = window.localStorage.getItem("restock.theme");
    if (saved === "dark" || saved === "light") return saved === "dark";
    return document.documentElement.classList.contains("dark");
  });
  const [tone, setTone] = useState<ThemeTone>(() => {
    if (typeof window === "undefined") return "forest";
    const saved = window.localStorage.getItem("restock.tone") as ThemeTone | null;
    if (saved && TONE_OPTIONS.some((t) => t.id === saved)) return saved;
    return "forest";
  });
  const [toneMenuOpen, setToneMenuOpen] = useState(false);
  const toneMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", isDark);
    root.setAttribute("data-theme", isDark ? "dark" : "light");
    window.localStorage.setItem("restock.theme", isDark ? "dark" : "light");
  }, [isDark]);

  useEffect(() => {
    document.documentElement.setAttribute("data-tone", tone);
    window.localStorage.setItem("restock.tone", tone);
  }, [tone]);

  useEffect(() => {
    if (!toneMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!toneMenuRef.current?.contains(e.target as Node)) {
        setToneMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setToneMenuOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [toneMenuOpen]);

  const currentTone =
    TONE_OPTIONS.find((t) => t.id === tone) ?? TONE_OPTIONS[0];

  const active = controlledActive ?? internalActive;
  const activeItem = nav.flatMap((g) => g.items).find((i) => i.id === active);
  const activeLabel = activeItem?.label ?? "This week";

  const navigate = (id: string) => {
    if (controlledActive === undefined) {
      setInternalActive(id);
    }
    onNavigate?.(id);
    setDrawerOpen(false);
  };

  const sidebar = (mode: "rail" | "drawer") => (
    <SidebarContent
      mode={mode}
      collapsed={mode === "rail" && collapsed}
      workspace={workspace}
      user={user}
      nav={nav}
      active={active}
      onNavigate={navigate}
      onToggleCollapsed={() => setCollapsed((v) => !v)}
      onClose={() => setDrawerOpen(false)}
    />
  );

  return (
    <div
      ref={rootRef}
      className={cn(
        "@container flex h-full w-full overflow-hidden bg-[var(--bjork-bg)] text-[color:var(--bjork-text)] antialiased",
        className,
      )}
    >
      {!narrow && (
        <aside
          aria-label="Primary"
          className={cn(
            "relative z-20 flex h-full shrink-0 flex-col border-r border-[color:var(--bjork-border)] bg-[var(--bjork-panel)] transition-[width] duration-[260ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
            collapsed ? "w-[72px]" : "w-[272px]",
          )}
        >
          {sidebar("rail")}
        </aside>
      )}

      <div
        className="flex min-w-0 flex-1 flex-col"
        inert={narrow && drawerOpen}
      >
        {/* Main bar: top header */}
        <header className="h-16 shrink-0 border-b border-[color:var(--bjork-border)] bg-[var(--bjork-bg)]">
          <div className="mx-auto flex h-full w-full max-w-[1440px] items-center gap-2.5 px-4 @3xl:px-8">
            {narrow && (
              <IconButton
                label="Open navigation"
                onClick={() => setDrawerOpen(true)}
                aria-expanded={drawerOpen}
              >
                <Menu />
              </IconButton>
            )}
            <nav aria-label="Breadcrumb" className="min-w-0">
              <ol className="flex min-w-0 items-center gap-2 text-[14px]">
                <li className="hidden truncate text-[color:var(--bjork-text-muted)] @md:block">
                  {workspace.name}
                </li>
                <li
                  aria-hidden="true"
                  className="hidden text-[color:var(--bjork-text-faint)] @md:block"
                >
                  /
                </li>
                <li
                  aria-current={subPageLabel ? undefined : "page"}
                  className={cn(
                    "truncate",
                    subPageLabel
                      ? "text-[color:var(--bjork-text-muted)]"
                      : "font-medium text-[color:var(--bjork-text)]",
                  )}
                >
                  {subPageLabel && onSubPageBack ? (
                    <button
                      type="button"
                      onClick={onSubPageBack}
                      className="cursor-pointer transition-colors hover:text-[color:var(--bjork-text)] hover:underline"
                    >
                      {activeLabel}
                    </button>
                  ) : (
                    activeLabel
                  )}
                </li>
                {subPageLabel && (
                  <>
                    <li
                      aria-hidden="true"
                      className="text-[color:var(--bjork-text-faint)]"
                    >
                      /
                    </li>
                    <li
                      aria-current="page"
                      className="truncate font-semibold tabular-nums text-[color:var(--bjork-text)]"
                    >
                      {subPageLabel}
                    </li>
                  </>
                )}
              </ol>
            </nav>

            <div className="ml-auto flex items-center gap-3">
              {headerActions}

              {/* 5-Tone Color Switcher */}
              <div ref={toneMenuRef} className="relative">
                <button
                  type="button"
                  aria-expanded={toneMenuOpen}
                  aria-label="Change color tone"
                  onClick={() => setToneMenuOpen((v) => !v)}
                  className={cn(
                    "inline-flex h-9 cursor-pointer items-center gap-2 rounded-[10px] border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] px-2.5 text-xs font-medium text-[color:var(--bjork-text)] shadow-[var(--bjork-shadow-soft)] transition-colors hover:bg-[var(--bjork-surface-hover)]",
                    focusRing,
                  )}
                >
                  <Palette
                    aria-hidden="true"
                    className="size-3.5 text-[color:var(--bjork-accent)]"
                  />
                  <span className="hidden sm:inline">{currentTone.label}</span>
                  <span className="flex items-center -space-x-1">
                    {currentTone.swatches.map((hex) => (
                      <span
                        key={hex}
                        aria-hidden="true"
                        className="size-3 rounded-full ring-1 ring-[color:var(--bjork-surface)]"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </span>
                </button>

                <AnimatePresence>
                  {toneMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.97 }}
                      transition={{ duration: 0.15, ease: "easeOut" }}
                      role="menu"
                      aria-label="Color tones"
                      className="absolute right-0 top-11 z-40 w-56 rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-menu)] p-2 shadow-[var(--bjork-shadow-menu)]"
                    >
                      <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[color:var(--bjork-text-soft)]">
                        Color tone (5 palettes)
                      </p>
                      <div className="flex flex-col gap-0.5">
                        {TONE_OPTIONS.map((opt) => {
                          const selected = opt.id === tone;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={selected}
                              onClick={() => {
                                setTone(opt.id);
                                setToneMenuOpen(false);
                              }}
                              className={cn(
                                "flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition-colors",
                                selected
                                  ? "bg-[var(--bjork-accent-soft)] text-[color:var(--bjork-text)]"
                                  : "text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)] hover:text-[color:var(--bjork-text)]",
                              )}
                            >
                              <span className="flex items-center gap-2">
                                <span className="flex items-center -space-x-1">
                                  {opt.swatches.map((hex) => (
                                    <span
                                      key={hex}
                                      aria-hidden="true"
                                      className="size-3.5 rounded-full ring-1 ring-[color:var(--bjork-surface)]"
                                      style={{ backgroundColor: hex }}
                                    />
                                  ))}
                                </span>
                                <span>{opt.label}</span>
                              </span>
                              {selected && (
                                <Check
                                  aria-hidden="true"
                                  className="size-3.5 text-[color:var(--bjork-accent)]"
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* HeroUI Dark / Light Icon-Only Switch */}
              <Switch
                aria-label={
                  isDark ? "Switch to light mode" : "Switch to dark mode"
                }
                isSelected={isDark}
                onChange={setIsDark}
              >
                <Switch.Content
                  className={cn(
                    "relative inline-flex size-9 cursor-pointer items-center justify-center overflow-hidden rounded-[10px] border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] shadow-[var(--bjork-shadow-soft)] transition-colors hover:bg-[var(--bjork-surface-hover)]",
                    focusRing,
                  )}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {isDark ? (
                      <motion.span
                        key="moon"
                        initial={{ opacity: 0, rotate: -90, scale: 0.5 }}
                        animate={{ opacity: 1, rotate: 0, scale: 1 }}
                        exit={{ opacity: 0, rotate: 90, scale: 0.5 }}
                        transition={{
                          type: "spring",
                          stiffness: 380,
                          damping: 22,
                        }}
                        className="inline-flex items-center justify-center"
                        style={{ color: "var(--bjork-tone-2)" }}
                      >
                        <Moon aria-hidden="true" className="size-4" />
                      </motion.span>
                    ) : (
                      <motion.span
                        key="sun"
                        initial={{ opacity: 0, rotate: 90, scale: 0.5 }}
                        animate={{ opacity: 1, rotate: 0, scale: 1 }}
                        exit={{ opacity: 0, rotate: -90, scale: 0.5 }}
                        transition={{
                          type: "spring",
                          stiffness: 380,
                          damping: 22,
                        }}
                        className="inline-flex items-center justify-center"
                        style={{ color: "var(--bjork-tone-2)" }}
                      >
                        <Sun aria-hidden="true" className="size-4" />
                      </motion.span>
                    )}
                  </AnimatePresence>
                </Switch.Content>
              </Switch>
            </div>
          </div>
        </header>

        {/* Main bar: scrollable page body */}
        <main className="@container/main min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-4 pb-12 pt-6 @3xl:gap-7 @3xl:px-8 @3xl:pt-8">
            <ServerStatus />
            {children}
          </div>
        </main>
      </div>

      {narrow && (
        <MobileDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          label="Navigation"
        >
          {sidebar("drawer")}
        </MobileDrawer>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------------------------------------------------
 * Sidebar
 * -------------------------------------------------------------------------------------------------------- */

function SidebarContent({
  mode,
  collapsed,
  workspace,
  user,
  nav,
  active,
  onNavigate,
  onToggleCollapsed,
  onClose,
}: {
  mode: "rail" | "drawer";
  collapsed: boolean;
  workspace: { name: string; plan?: string };
  user: { name: string; email?: string };
  nav: DashboardNavGroup[];
  active: string;
  onNavigate: (id: string) => void;
  onToggleCollapsed: () => void;
  onClose: () => void;
}) {
  return (
    <>
      <div
        className={cn(
          "flex h-16 shrink-0 items-center gap-2.5 border-b border-[color:var(--bjork-border)]",
          collapsed ? "justify-center px-2" : "px-4",
        )}
      >
        <button
          type="button"
          className={cn(
            "flex min-w-0 flex-1 items-center gap-3 rounded-[10px] p-1.5 text-left transition-colors duration-150 hover:bg-[var(--bjork-surface-hover)]",
            collapsed && "flex-none",
            focusRing,
          )}
          aria-label={
            collapsed ? `Switch store, current ${workspace.name}` : undefined
          }
          title={collapsed ? workspace.name : undefined}
        >
          <WorkspaceMark />
          {!collapsed && (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold leading-tight">
                  {workspace.name}
                </span>
                {workspace.plan && (
                  <span className="block truncate text-[12.5px] leading-tight text-[color:var(--bjork-text-muted)]">
                    {workspace.plan}
                  </span>
                )}
              </span>
              <ChevronsUpDown
                aria-hidden="true"
                className="size-4 shrink-0 text-[color:var(--bjork-text-soft)]"
              />
            </>
          )}
        </button>
        {mode === "drawer" && (
          <IconButton label="Close navigation" size="sm" onClick={onClose}>
            <X />
          </IconButton>
        )}
      </div>

      <nav
        aria-label="Main"
        className={cn(
          "hide-scrollbar flex-1 overflow-y-auto py-4",
          collapsed ? "px-2" : "px-3",
        )}
      >
        {nav.map((group, gi) => (
          <div key={group.label ?? gi} className={cn(gi > 0 && "mt-6")}>
            {group.label &&
              (collapsed ? (
                <div
                  aria-hidden="true"
                  className="mx-auto mb-2 h-px w-6 bg-[var(--bjork-border)]"
                />
              ) : (
                <h2 className="mb-2 px-3 font-mono text-[11.5px] uppercase tracking-[0.1em] text-[color:var(--bjork-text-soft)]">
                  {group.label}
                </h2>
              ))}
            <ul className="flex flex-col gap-1">
              {group.items.map((item) => {
                const isActive = item.id === active;
                const Icon = item.icon;
                return (
                  <li key={item.id}>
                    <a
                      href={item.href}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(item.id);
                      }}
                      aria-current={isActive ? "page" : undefined}
                      title={collapsed ? item.label : undefined}
                      className={cn(
                        "group relative flex h-11 items-center gap-3 rounded-[10px] text-[14.5px] transition-colors duration-150",
                        collapsed ? "justify-center px-0" : "px-3",
                        isActive
                          ? "bg-[var(--bjork-surface)] font-medium text-[color:var(--bjork-text)] shadow-[var(--bjork-shadow-soft),0_0_0_1px_var(--bjork-border)]"
                          : "text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)] hover:text-[color:var(--bjork-text)]",
                        focusRing,
                      )}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute -left-3 top-2.5 h-6 w-[3px] rounded-r-full bg-[var(--bjork-accent)]"
                        />
                      )}
                      <Icon
                        aria-hidden="true"
                        className={cn(
                          "size-[19px] shrink-0",
                          isActive
                            ? "text-[color:var(--bjork-accent)]"
                            : "text-[color:var(--bjork-text-muted)] group-hover:text-[color:var(--bjork-text-medium)]",
                        )}
                      />
                      {collapsed ? (
                        <span className="sr-only">{item.label}</span>
                      ) : (
                        <>
                          <span className="min-w-0 flex-1 truncate">
                            {item.label}
                          </span>
                          {item.badge && (
                            <span className="rounded-[6px] bg-[var(--bjork-surface-active)] px-1.5 py-px font-mono text-[11px] tabular-nums text-[color:var(--bjork-text-muted)]">
                              {item.badge}
                            </span>
                          )}
                        </>
                      )}
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div
        className={cn(
          "shrink-0 border-t border-[color:var(--bjork-border)] p-3",
          collapsed && "px-2",
        )}
      >
        <div
          className={cn(
            "flex items-center gap-1.5",
            collapsed ? "flex-col" : "",
          )}
        >
          <button
            type="button"
            className={cn(
              "flex min-w-0 items-center gap-3 rounded-[10px] p-1.5 text-left transition-colors duration-150 hover:bg-[var(--bjork-surface-hover)]",
              collapsed ? "flex-none" : "flex-1",
              focusRing,
            )}
            aria-label={`Account: ${user.name}`}
          >
            <InitialsAvatar name={user.name} size={34} />
            {!collapsed && (
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium leading-tight">
                  {user.name}
                </span>
                {user.email && (
                  <span className="block truncate text-[12px] leading-tight text-[color:var(--bjork-text-muted)]">
                    {user.email}
                  </span>
                )}
              </span>
            )}
          </button>
          {mode === "rail" && (
            <IconButton
              label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              size="sm"
              onClick={onToggleCollapsed}
              aria-expanded={!collapsed}
            >
              {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </IconButton>
          )}
        </div>
      </div>
    </>
  );
}

function WorkspaceMark() {
  return (
    <span
      aria-hidden="true"
      className="relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-[var(--bjork-accent)] text-[color:var(--bjork-inverted-text)] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_1px_2px_rgba(0,0,0,0.2)]"
    >
      <span className="font-mono text-[14px] font-bold tracking-tight">R</span>
    </span>
  );
}

export default AppDashboardShell;
