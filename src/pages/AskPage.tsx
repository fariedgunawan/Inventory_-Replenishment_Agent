import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
  type ReactNode,
  type SVGProps,
} from "react";
import axios from "axios";
import { AnimatePresence, motion } from "motion/react";
import { Button } from "@heroui/react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  DollarSign,
  Loader2,
  Package,
  RefreshCw,
  RotateCcw,
  Send,
  TrendingUp,
  Truck,
  User,
  Wrench,
  X,
} from "lucide-react";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useApiReady } from "@/hooks/useApiReady";
import {
  askService,
  type AskProductContext,
  type ChatExamplesResponse,
  type ChatMessageTurn,
  type ChatResponse,
  type ChatToolCall,
} from "@/services/askService";

const MAX_TURNS = 12;
const MAX_CHARS = 800;
const SKU_PATTERN = /\b\d{1,3}_\d{5,9}\b/g;

const TOOL_LABELS: Record<string, string> = {
  get_overview: "Checked weekly overview",
  get_stores: "Checked store limits",
  list_skus: "Checked product list",
  get_sku_status: "Checked product stock",
  get_sku_forecast: "Checked sales forecast",
  get_sku_explain: "Checked forecast drivers",
  run_scenario: "Ran what-if scenario",
  optimize_orders: "Optimized budget & space",
};

function formatToolLabel(tool: string) {
  return TOOL_LABELS[tool] ?? tool.replace(/_/g, " ");
}

function formatWeekLabel(iso?: string) {
  if (!iso) return "Grounded inventory copilot";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return `Data as of ${iso}`;
  return `Data week of ${d.toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })}`;
}

interface PromptCategoryMeta {
  category: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  toneBg: string;
  toneColor: string;
}

function inferPromptMeta(question: string): PromptCategoryMeta {
  const q = question.toLowerCase();
  if (q.includes("late") || q.includes("supplier")) {
    return {
      category: "Supplier delay",
      icon: Truck,
      toneBg: "var(--bjork-tone-2-soft)",
      toneColor: "var(--bjork-tone-2)",
    };
  }
  if (q.includes("budget") || q.includes("cut")) {
    return {
      category: "Budget limits",
      icon: DollarSign,
      toneBg: "var(--bjork-tone-2-soft)",
      toneColor: "var(--bjork-tone-2)",
    };
  }
  if (q.includes("risk") || q.includes("run out") || q.includes("running out")) {
    return {
      category: "Stockout risk",
      icon: AlertTriangle,
      toneBg: "var(--bjork-tone-3-soft)",
      toneColor: "var(--bjork-tone-3)",
    };
  }
  if (q.includes("jump") || q.includes("demand")) {
    return {
      category: "Demand surge",
      icon: TrendingUp,
      toneBg: "var(--bjork-tone-1-soft)",
      toneColor: "var(--bjork-tone-1)",
    };
  }
  return {
    category: "Product insight",
    icon: Package,
    toneBg: "var(--bjork-tone-4-soft)",
    toneColor: "var(--bjork-tone-4)",
  };
}

/**
 * Safe inline text renderer (no dangerouslySetInnerHTML).
 * Supports **bold**, *italic*, `code`, and clickable SKU links (e.g. 47_1463507).
 */
function renderTextWithSkus(
  text: string,
  onSelectSku?: (sid: string) => void,
  keyPrefix = "sku",
): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  const regex = new RegExp(SKU_PATTERN.source, "g");
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const sid = match[0];
    if (onSelectSku) {
      nodes.push(
        <button
          key={`${keyPrefix}-${match.index}`}
          type="button"
          onClick={() => onSelectSku(sid)}
          className="mx-0.5 inline-flex items-center gap-0.5 rounded-md border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] px-1.5 py-0.5 font-mono text-[12px] font-semibold text-[color:var(--bjork-accent)] shadow-2xs transition-colors hover:border-[color:var(--bjork-accent)] hover:bg-[var(--bjork-accent)] hover:text-[color:var(--bjork-inverted-text)]"
        >
          <span>{sid}</span>
          <ArrowUpRight className="size-3" />
        </button>,
      );
    } else {
      nodes.push(
        <code
          key={`${keyPrefix}-${match.index}`}
          className="rounded bg-[var(--bjork-bg)] px-1 py-0.5 font-mono text-[12px] font-semibold"
        >
          {sid}
        </code>,
      );
    }
    lastIndex = match.index + sid.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function renderInlineMarkdown(
  line: string,
  onSelectSku?: (sid: string) => void,
  keyPrefix = "in",
): ReactNode[] {
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  const parts: ReactNode[] = [];
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  let partIdx = 0;

  while ((m = tokenRegex.exec(line)) !== null) {
    if (m.index > lastIdx) {
      parts.push(
        ...renderTextWithSkus(
          line.slice(lastIdx, m.index),
          onSelectSku,
          `${keyPrefix}-t-${partIdx++}`,
        ),
      );
    }

    const token = m[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      const inner = token.slice(1, -1);
      parts.push(
        <code
          key={`${keyPrefix}-c-${partIdx++}`}
          className="rounded bg-[var(--bjork-bg)] px-1.5 py-0.5 font-mono text-[12px] text-[color:var(--bjork-text)]"
        >
          {renderTextWithSkus(inner, onSelectSku, `${keyPrefix}-ci-${partIdx}`)}
        </code>,
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      const inner = token.slice(2, -2);
      parts.push(
        <strong
          key={`${keyPrefix}-b-${partIdx++}`}
          className="font-semibold text-[color:var(--bjork-text)]"
        >
          {renderTextWithSkus(inner, onSelectSku, `${keyPrefix}-bi-${partIdx}`)}
        </strong>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      const inner = token.slice(1, -1);
      parts.push(
        <em
          key={`${keyPrefix}-i-${partIdx++}`}
          className="text-[color:var(--bjork-text-muted)]"
        >
          {renderTextWithSkus(inner, onSelectSku, `${keyPrefix}-ii-${partIdx}`)}
        </em>,
      );
    }

    lastIdx = m.index + token.length;
  }

  if (lastIdx < line.length) {
    parts.push(
      ...renderTextWithSkus(
        line.slice(lastIdx),
        onSelectSku,
        `${keyPrefix}-e-${partIdx}`,
      ),
    );
  }

  return parts;
}

function SafeMarkdown({
  content,
  onSelectSku,
}: {
  content: string;
  onSelectSku?: (sid: string) => void;
}) {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listItems: { ordered: boolean; items: string[] } | null = null;
  let blockKey = 0;

  const flushList = () => {
    if (!listItems) return;
    if (listItems.ordered) {
      blocks.push(
        <ol
          key={`list-${blockKey++}`}
          className="my-2.5 list-decimal space-y-2 pl-5 text-[13.5px] leading-relaxed text-[color:var(--bjork-text-strong)]"
        >
          {listItems.items.map((item, idx) => (
            <li key={idx}>
              {renderInlineMarkdown(item, onSelectSku, `ol-${blockKey}-${idx}`)}
            </li>
          ))}
        </ol>,
      );
    } else {
      blocks.push(
        <ul
          key={`list-${blockKey++}`}
          className="my-2.5 list-disc space-y-2 pl-5 text-[13.5px] leading-relaxed text-[color:var(--bjork-text-strong)]"
        >
          {listItems.items.map((item, idx) => (
            <li key={idx}>
              {renderInlineMarkdown(item, onSelectSku, `ul-${blockKey}-${idx}`)}
            </li>
          ))}
        </ul>,
      );
    }
    listItems = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    const bulletMatch = /^[-*]\s+(.*)$/.exec(line);
    const orderedMatch = /^\d+\.\s+(.*)$/.exec(line);

    if (bulletMatch) {
      if (listItems && listItems.ordered) flushList();
      if (!listItems) listItems = { ordered: false, items: [] };
      listItems.items.push(bulletMatch[1]);
    } else if (orderedMatch) {
      if (listItems && !listItems.ordered) flushList();
      if (!listItems) listItems = { ordered: true, items: [] };
      listItems.items.push(orderedMatch[1]);
    } else {
      flushList();
      blocks.push(
        <p
          key={`p-${blockKey++}`}
          className="text-[13.5px] leading-relaxed text-[color:var(--bjork-text-strong)] [&:not(:first-child)]:mt-2.5"
        >
          {renderInlineMarkdown(line, onSelectSku, `p-${blockKey}`)}
        </p>,
      );
    }
  }

  flushList();

  return <div>{blocks}</div>;
}

interface UiChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  meta?: {
    toolCalls: ChatToolCall[];
    grounded: boolean;
    ungroundedNumbers: Array<string | number>;
    cached?: boolean;
    precomputed?: boolean;
    asOfWeek?: string;
    latencyMs?: number;
  };
}

export function AskPage({
  onSelectSku,
  productContext,
  onClearProductContext,
}: {
  onSelectSku?: (sid: string) => void;
  productContext?: AskProductContext | null;
  onClearProductContext?: () => void;
}) {
  const [examplesData, setExamplesData] = useState<ChatExamplesResponse | null>(
    null,
  );
  const [examplesError, setExamplesError] = useState<string | null>(null);

  const [messages, setMessages] = useState<UiChatMessage[]>([]);
  const [input, setInput] = useState(() =>
    productContext
      ? `Why is the forecast for ${productContext.sid} what it is?`
      : "",
  );
  const [sending, setSending] = useState(false);
  const [showPromptDrawer, setShowPromptDrawer] = useState(false);
  const [chatError, setChatError] = useState<{
    message: string;
    isServiceUnavailable?: boolean;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const fetchExamples = useCallback((signal?: AbortSignal) => {
    return askService
      .getExamples(signal)
      .then((res) => {
        setExamplesError(null);
        setExamplesData(res);
      })
      .catch((err: unknown) => {
        if (axios.isCancel(err)) return;
        setExamplesError(
          err instanceof Error ? err.message : "Can't reach the data server",
        );
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchExamples(controller.signal);
    return () => controller.abort();
  }, [fetchExamples]);

  useEffect(() => {
    if (productContext) {
      inputRef.current?.focus();
    }
  }, [productContext]);

  useApiReady(() => {
    if (examplesError || !examplesData) {
      void fetchExamples();
    }
  }, Boolean(examplesError || !examplesData));

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (messages.length > 0 || sending) {
      listEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, sending]);

  const llmAvailable =
    examplesData === null ||
    (examplesData.llm_configured && examplesData.quota_left_today > 0);

  // Merge product-specific questions with API sample questions
  const promptItems = useMemo(() => {
    const items: { question: string; isInstant: boolean }[] = [];
    const apiExamples = examplesData?.examples ?? [];
    const apiInstant = examplesData?.instant ?? [];

    if (productContext) {
      const q1 = `Why is the forecast for ${productContext.sid} what it is?`;
      const q1Idx = apiExamples.indexOf(q1);
      items.push({
        question: q1,
        isInstant: q1Idx >= 0 ? Boolean(apiInstant[q1Idx]) : false,
      });

      const q2 = `What is the current stock, safe level, and recommended order for ${productContext.sid}?`;
      items.push({
        question: q2,
        isInstant: false,
      });

      if (productContext.supplier) {
        const q3 = `What happens if supplier ${productContext.supplier} is 2 weeks late?`;
        const q3Idx = apiExamples.indexOf(q3);
        items.push({
          question: q3,
          isInstant: q3Idx >= 0 ? Boolean(apiInstant[q3Idx]) : false,
        });
      }
    }

    apiExamples.forEach((question, idx) => {
      if (!items.some((existing) => existing.question === question)) {
        items.push({
          question,
          isInstant: Boolean(apiInstant[idx]),
        });
      }
    });

    return items;
  }, [examplesData, productContext]);

  const sendQuestion = useCallback(
    (rawText: string, isInstantExample = false) => {
      const trimmed = rawText.trim();
      if (!trimmed || sending) return;
      if (trimmed.length > MAX_CHARS) {
        setChatError({
          message: `Question is too long (${trimmed.length}/${MAX_CHARS} characters).`,
        });
        return;
      }

      // Check if typed text matches an instant example from /chat/examples
      const matchedIdx = examplesData?.examples.indexOf(trimmed) ?? -1;
      const effectiveInstant =
        isInstantExample ||
        (matchedIdx >= 0 && Boolean(examplesData?.instant[matchedIdx]));

      if (!effectiveInstant && !llmAvailable) {
        setChatError({
          message:
            "Free-form chat is unavailable right now. Pick one of the suggested questions.",
          isServiceUnavailable: true,
        });
        setShowPromptDrawer(true);
        return;
      }

      const userMsg: UiChatMessage = {
        id: `u-${Date.now()}`,
        role: "user",
        content: trimmed,
      };

      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      setShowPromptDrawer(false);
      setInput("");
      setChatError(null);
      setSending(true);

      const payloadTurns: ChatMessageTurn[] = nextHistory
        .slice(-MAX_TURNS)
        .map((m) => ({
          role: m.role,
          content: m.content.slice(0, MAX_CHARS),
        }));

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      askService
        .sendChat(payloadTurns, controller.signal)
        .then((res: ChatResponse) => {
          if (abortRef.current !== controller) return;
          const assistantMsg: UiChatMessage = {
            id: `a-${Date.now()}`,
            role: "assistant",
            content: res.answer,
            meta: {
              toolCalls: res.tool_calls ?? [],
              grounded: res.grounded,
              ungroundedNumbers: res.ungrounded_numbers ?? [],
              cached: res.cached,
              precomputed: res.precomputed,
              asOfWeek: res.as_of_week,
              latencyMs: res.latency_ms,
            },
          };
          setMessages((prev) => [...prev, assistantMsg]);
          setSending(false);
          if (!res.precomputed && !res.cached) {
            void fetchExamples();
          }
        })
        .catch((err: unknown) => {
          if (abortRef.current !== controller) return;
          if (axios.isCancel(err)) {
            setSending(false);
            return;
          }

          if (err instanceof ApiError) {
            if (err.status === 429) {
              setChatError({
                message: "Too many requests, try again in a minute.",
              });
            } else if (err.status === 503) {
              setChatError({
                message:
                  err.message ||
                  "AI chat is temporarily unavailable. Try one of the suggested questions.",
                isServiceUnavailable: true,
              });
              setShowPromptDrawer(true);
            } else {
              setChatError({ message: err.message });
            }
          } else {
            setChatError({
              message:
                err instanceof Error
                  ? err.message
                  : "Can't reach the data server",
            });
          }
          setSending(false);
        });
    },
    [messages, sending, llmAvailable, examplesData, fetchExamples],
  );

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendQuestion(input, false);
    }
  };

  const resetChat = () => {
    abortRef.current?.abort();
    setMessages([]);
    setChatError(null);
    setSending(false);
    setShowPromptDrawer(false);
  };

  const lastWeekIso = messages
    .slice()
    .reverse()
    .find((m) => m.meta?.asOfWeek)?.meta?.asOfWeek;

  const hasConversation = messages.length > 0;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      {/* Connected Product Banner */}
      {productContext && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[color:var(--bjork-border-strong)]/50 bg-[var(--bjork-surface)] px-4 py-3 text-xs shadow-[var(--bjork-shadow-soft)]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[color:var(--bjork-text-muted)]">
              Asking about product:
            </span>
            <button
              type="button"
              onClick={() => onSelectSku?.(productContext.sid)}
              className="inline-flex items-center gap-1 rounded-md border border-[color:var(--bjork-border)] bg-[var(--bjork-bg)] px-2 py-0.5 font-mono font-semibold text-[color:var(--bjork-text)] hover:bg-[var(--bjork-surface-hover)]"
            >
              <span>{productContext.sid}</span>
              <ArrowUpRight className="size-3" />
            </button>
            {productContext.store_nbr && (
              <span className="text-[color:var(--bjork-text-muted)]">
                Store {productContext.store_nbr}
                {productContext.family ? ` · ${productContext.family}` : ""}
                {productContext.supplier ? ` · ${productContext.supplier}` : ""}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {onSelectSku && (
              <Button
                size="sm"
                variant="secondary"
                onPress={() => onSelectSku(productContext.sid)}
              >
                Back to product
              </Button>
            )}
            {onClearProductContext && (
              <button
                type="button"
                aria-label="Clear product context"
                onClick={onClearProductContext}
                className="inline-flex size-7 items-center justify-center rounded-lg text-[color:var(--bjork-text-muted)] hover:bg-[var(--bjork-surface-hover)] hover:text-[color:var(--bjork-text)]"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Examples fetch error */}
      {examplesError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] px-4 py-3 text-sm text-[color:var(--bjork-text-medium)]"
        >
          <span>{examplesError}</span>
          <Button
            size="sm"
            variant="secondary"
            onPress={() => void fetchExamples()}
          >
            <RefreshCw className="size-3.5" />
            Retry
          </Button>
        </div>
      )}

      {/* Main Chatbot Shell */}
      <div className="flex min-h-[calc(100vh-11rem)] flex-col overflow-hidden rounded-3xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] shadow-[var(--bjork-shadow-surface)]">
        {/* Chatbot Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--bjork-border-muted)] bg-[var(--bjork-bg)]/45 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="relative flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--bjork-accent)] text-[color:var(--bjork-inverted-text)] shadow-sm">
              <Bot className="size-5" />
              <span
                aria-hidden="true"
                className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-[color:var(--bjork-surface)] bg-[var(--bjork-tone-4)]"
              />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-[color:var(--bjork-text)]">
                Restock copilot
              </h1>
              <p className="text-xs text-[color:var(--bjork-text-muted)]">
                {formatWeekLabel(lastWeekIso)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {examplesData && examplesData.llm_configured && (
              <span className="rounded-full border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] px-3 py-1 text-[11.5px] font-medium tabular-nums text-[color:var(--bjork-text-muted)]">
                {examplesData.quota_left_today} AI turns left today
              </span>
            )}
            {hasConversation && (
              <Button size="sm" variant="secondary" onPress={resetChat}>
                <RotateCcw className="size-3.5" />
                New chat
              </Button>
            )}
          </div>
        </div>

        {/* Chat Body */}
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-7">
          {!hasConversation ? (
            /* ===============================================================
               WELCOME STATE + BENTO PROMPT CARDS
               =============================================================== */
            <div className="mx-auto flex max-w-3xl flex-col items-center py-4">
              {/* Hero Bot Emblem (clean, without Sparkles) */}
              <motion.div
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.3 }}
                className="relative flex size-16 items-center justify-center rounded-3xl border border-[color:var(--bjork-border)] bg-[var(--bjork-bg)] shadow-[var(--bjork-shadow-soft)]"
              >
                <div
                  className="flex size-12 items-center justify-center rounded-2xl"
                  style={{
                    backgroundColor: "var(--bjork-accent)",
                    color: "var(--bjork-inverted-text)",
                  }}
                >
                  <Bot className="size-6" />
                </div>
              </motion.div>

              <h2 className="mt-4 text-center text-2xl font-bold tracking-tight text-[color:var(--bjork-text)] sm:text-[26px]">
                {productContext
                  ? `Ask about ${productContext.sid}`
                  : "What would you like to check today?"}
              </h2>
              <p className="mt-2 max-w-lg text-center text-sm text-[color:var(--bjork-text-muted)]">
                Ask about stockout risks, supplier delays, forecast drivers, or
                budget cuts. Every number is verified directly against store
                data.
              </p>

              {/* Capability Pills */}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[11.5px] text-[color:var(--bjork-text-muted)]">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--bjork-border-muted)] bg-[var(--bjork-bg)]/70 px-3 py-1">
                  <Wrench className="size-3 text-[color:var(--bjork-tone-1)]" />
                  Live inventory tools
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--bjork-border-muted)] bg-[var(--bjork-bg)]/70 px-3 py-1">
                  <CheckCircle2 className="size-3 text-[color:var(--bjork-tone-4)]" />
                  Automatic number verification
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--bjork-border-muted)] bg-[var(--bjork-bg)]/70 px-3 py-1">
                  <Truck className="size-3 text-[color:var(--bjork-tone-2)]" />
                  Scenario &amp; budget checks
                </span>
              </div>

              {/* Starter Prompt Grid */}
              {promptItems.length > 0 && (
                <div className="mt-8 w-full">
                  <div className="mb-3 flex items-center justify-between px-1">
                    <span className="text-xs font-semibold tracking-wide text-[color:var(--bjork-text-muted)]">
                      Suggested questions
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {promptItems.map(({ question, isInstant }, idx) => {
                      const disabled = sending || (!isInstant && !llmAvailable);
                      const meta = inferPromptMeta(question);
                      const Icon = meta.icon;
                      const isFeatured =
                        idx === promptItems.length - 1 &&
                        promptItems.length % 2 === 1;

                      return (
                        <motion.button
                          key={question}
                          type="button"
                          disabled={disabled}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.22, delay: idx * 0.04 }}
                          onClick={() => sendQuestion(question, isInstant)}
                          className={cn(
                            "group flex flex-col justify-between gap-3 rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-bg)]/55 p-4 text-left transition-all hover:-translate-y-0.5 hover:border-[color:var(--bjork-border-strong)] hover:bg-[var(--bjork-surface-hover)]/75 hover:shadow-sm disabled:pointer-events-none disabled:opacity-50",
                            isFeatured && "sm:col-span-2",
                          )}
                        >
                          <div className="inline-flex items-center gap-2">
                            <span
                              className="flex size-7 items-center justify-center rounded-lg"
                              style={{
                                backgroundColor: meta.toneBg,
                                color: meta.toneColor,
                              }}
                            >
                              <Icon className="size-3.5" />
                            </span>
                            <span className="text-[11.5px] font-semibold text-[color:var(--bjork-text-muted)]">
                              {meta.category}
                            </span>
                          </div>

                          <div className="flex items-end justify-between gap-3">
                            <p className="text-[13.5px] font-medium leading-snug text-[color:var(--bjork-text)]">
                              {question}
                            </p>
                            <ArrowRight className="size-4 shrink-0 text-[color:var(--bjork-text-soft)] transition-transform group-hover:translate-x-0.5 group-hover:text-[color:var(--bjork-accent)]" />
                          </div>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* ===============================================================
               ACTIVE CONVERSATION THREAD
               =============================================================== */
            <div className="mx-auto flex max-w-3xl flex-col gap-6">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                    className={cn(
                      "flex gap-3",
                      isUser ? "flex-row-reverse" : "flex-row",
                    )}
                  >
                    {/* Avatar */}
                    <div
                      className={cn(
                        "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl border",
                        isUser
                          ? "border-[color:var(--bjork-border)] bg-[var(--bjork-bg)] text-[color:var(--bjork-text-medium)]"
                          : "border-transparent bg-[var(--bjork-accent)] text-[color:var(--bjork-inverted-text)] shadow-2xs",
                      )}
                    >
                      {isUser ? (
                        <User className="size-4" />
                      ) : (
                        <Bot className="size-4" />
                      )}
                    </div>

                    {/* Bubble + Verification Tray */}
                    <div
                      className={cn(
                        "flex max-w-[86%] flex-col gap-2 sm:max-w-[80%]",
                        isUser ? "items-end" : "items-start",
                      )}
                    >
                      <div
                        className={cn(
                          "rounded-2xl px-4 py-3.5",
                          isUser
                            ? "rounded-tr-sm bg-[var(--bjork-accent)] text-[13.5px] text-[color:var(--bjork-inverted-text)] shadow-xs"
                            : "rounded-tl-sm border border-[color:var(--bjork-border)] bg-[var(--bjork-bg)]/55 text-[color:var(--bjork-text)] shadow-2xs",
                        )}
                      >
                        {isUser ? (
                          <p className="whitespace-pre-wrap leading-relaxed">
                            {msg.content}
                          </p>
                        ) : (
                          <SafeMarkdown
                            content={msg.content}
                            onSelectSku={onSelectSku}
                          />
                        )}
                      </div>

                      {/* Mandatory Tool Call Chips & Grounding Check Chip */}
                      {!isUser && msg.meta && (
                        <div className="flex flex-wrap items-center gap-1.5 pl-0.5">
                          {msg.meta.grounded ? (
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                              style={{
                                backgroundColor: "var(--bjork-tone-4-soft)",
                                color: "var(--bjork-tone-4)",
                              }}
                            >
                              <CheckCircle2 className="size-3" />
                              Numbers verified
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                              style={{
                                backgroundColor: "var(--bjork-tone-2-soft)",
                                color: "var(--bjork-tone-2)",
                              }}
                            >
                              <AlertTriangle className="size-3" />
                              Unverified numbers:{" "}
                              {msg.meta.ungroundedNumbers.length > 0
                                ? msg.meta.ungroundedNumbers.join(", ")
                                : "check source"}
                            </span>
                          )}

                          {msg.meta.toolCalls.map((tc, i) => (
                            <span
                              key={`${tc.tool}-${i}`}
                              className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] px-2.5 py-0.5 text-[11px] font-medium text-[color:var(--bjork-text-muted)]"
                            >
                              <Wrench className="size-2.5 text-[color:var(--bjork-text-soft)]" />
                              <span>{formatToolLabel(tc.tool)}</span>
                              <span className="tabular-nums text-[color:var(--bjork-text-soft)]">
                                {tc.ms}ms
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}

              {sending && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex items-start gap-3"
                >
                  <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bjork-accent)] text-[color:var(--bjork-inverted-text)]">
                    <Bot className="size-4" />
                  </div>
                  <div className="inline-flex items-center gap-2.5 rounded-2xl rounded-tl-sm border border-[color:var(--bjork-border)] bg-[var(--bjork-bg)]/60 px-4 py-3 text-xs text-[color:var(--bjork-text-muted)]">
                    <Loader2 className="size-3.5 animate-spin text-[color:var(--bjork-accent)]" />
                    <span>Running inventory tools &amp; verifying numbers...</span>
                  </div>
                </motion.div>
              )}

              <div ref={listEndRef} />
            </div>
          )}
        </div>

        {/* Bottom Dock: Suggested Quick-Picker (when in chat) + Error + Composer */}
        <div className="border-t border-[color:var(--bjork-border-muted)] bg-[var(--bjork-bg)]/45 px-4 pb-4 pt-3 sm:px-6">
          <div className="mx-auto flex max-w-3xl flex-col gap-2.5">
            {/* Compact Suggested Questions Switcher during active conversation */}
            {hasConversation && promptItems.length > 0 && (
              <div>
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setShowPromptDrawer((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] px-3 py-1 text-xs font-medium text-[color:var(--bjork-text-medium)] transition-colors hover:bg-[var(--bjork-surface-hover)]"
                  >
                    <span>Suggested questions</span>
                    {showPromptDrawer || !llmAvailable ? (
                      <ChevronDown className="size-3.5 text-[color:var(--bjork-text-soft)]" />
                    ) : (
                      <ChevronUp className="size-3.5 text-[color:var(--bjork-text-soft)]" />
                    )}
                  </button>
                </div>

                <AnimatePresence initial={false}>
                  {(showPromptDrawer || !llmAvailable) && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.18 }}
                      className="overflow-hidden"
                    >
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {promptItems.map(({ question, isInstant }) => {
                          const disabled =
                            sending || (!isInstant && !llmAvailable);
                          const meta = inferPromptMeta(question);
                          const Icon = meta.icon;

                          return (
                            <button
                              key={question}
                              type="button"
                              disabled={disabled}
                              onClick={() => sendQuestion(question, isInstant)}
                              className="flex items-center justify-between gap-2 rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] px-3 py-2 text-left text-xs font-medium text-[color:var(--bjork-text)] transition-colors hover:bg-[var(--bjork-surface-hover)] disabled:pointer-events-none disabled:opacity-50"
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <Icon
                                  className="size-3.5 shrink-0"
                                  style={{ color: meta.toneColor }}
                                />
                                <span className="truncate">{question}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* Error Alert */}
            {chatError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[color:var(--bjork-tone-3)]/30 bg-[var(--bjork-error-bg)] px-3.5 py-2 text-xs text-[color:var(--bjork-text)]"
              >
                <span>{chatError.message}</span>
                {chatError.isServiceUnavailable && (
                  <span className="text-[11px] text-[color:var(--bjork-text-muted)]">
                    Suggested questions remain active.
                  </span>
                )}
              </div>
            )}

            {!llmAvailable && (
              <p className="text-xs text-[color:var(--bjork-tone-2)]">
                Daily AI quota reached or LLM not configured. Select any
                suggested question above to view precomputed answers.
              </p>
            )}

            {/* Modern Pill Composer */}
            <div className="flex items-end gap-2 rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-field)] p-2 shadow-[var(--bjork-shadow-soft)] focus-within:border-[color:var(--bjork-accent)]">
              <textarea
                ref={inputRef}
                rows={1}
                maxLength={MAX_CHARS}
                value={input}
                disabled={sending || !llmAvailable}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  llmAvailable
                    ? "Message Restock copilot..."
                    : "Free-form chat unavailable — pick a suggested question"
                }
                className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-2.5 py-2 text-sm text-[color:var(--bjork-text)] placeholder:text-[color:var(--bjork-text-soft)] outline-none disabled:opacity-50"
              />
              <div className="flex shrink-0 items-center gap-2 pb-0.5 pr-0.5">
                <span className="hidden text-[11px] tabular-nums text-[color:var(--bjork-text-soft)] sm:inline">
                  {input.length}/{MAX_CHARS}
                </span>
                <button
                  type="button"
                  aria-label="Send message"
                  disabled={sending || !input.trim() || !llmAvailable}
                  onClick={() => sendQuestion(input, false)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--bjork-accent)] px-3.5 text-xs font-semibold text-[color:var(--bjork-inverted-text)] shadow-xs transition-all hover:bg-[var(--bjork-accent-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {sending ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Send className="size-3.5" />
                  )}
                  <span>Send</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mandatory DataNote footer per WORKFLOW.md */}
      <p className="px-1 text-xs text-[color:var(--bjork-text-soft)]">
        Sales are real (Favorita, 2017). Suppliers, costs, lead times, budgets
        and storage are synthetic.
      </p>
    </div>
  );
}

export default AskPage;
