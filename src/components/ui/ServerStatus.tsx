import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { AnimatePresence, motion } from "motion/react";
import { Button } from "@heroui/react";
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import {
  healthService,
  RESTOCK_API_READY_EVENT,
  type HealthResponse,
} from "@/services/healthService";

const WAKE_BANNER_DELAY_MS = 2500;

type StatusPhase = "checking" | "waking" | "ready" | "error";

export function ServerStatus() {
  const [phase, setPhase] = useState<StatusPhase>("checking");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const runCheck = useCallback((showWakingImmediately = false) => {
    abortRef.current?.abort();
    clearTimers();

    const controller = new AbortController();
    abortRef.current = controller;

    if (showWakingImmediately) {
      setPhase("waking");
    }

    timerRef.current = window.setTimeout(() => {
      setPhase((prev) => (prev === "checking" ? "waking" : prev));
    }, WAKE_BANNER_DELAY_MS);

    healthService
      .getHealth(controller.signal)
      .then((res: HealthResponse) => {
        clearTimers();
        setErrorMessage(null);
        setPhase("ready");
        window.dispatchEvent(
          new CustomEvent<HealthResponse>(RESTOCK_API_READY_EVENT, {
            detail: res,
          }),
        );
      })
      .catch((err: unknown) => {
        if (axios.isCancel(err)) return;
        clearTimers();
        setErrorMessage(
          err instanceof Error ? err.message : "Can't reach the data server",
        );
        setPhase("error");
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;

    timerRef.current = window.setTimeout(() => {
      setPhase((prev) => (prev === "checking" ? "waking" : prev));
    }, WAKE_BANNER_DELAY_MS);

    healthService
      .getHealth(controller.signal)
      .then((res: HealthResponse) => {
        clearTimers();
        setErrorMessage(null);
        setPhase("ready");
        window.dispatchEvent(
          new CustomEvent<HealthResponse>(RESTOCK_API_READY_EVENT, {
            detail: res,
          }),
        );
      })
      .catch((err: unknown) => {
        if (axios.isCancel(err)) return;
        clearTimers();
        setErrorMessage(
          err instanceof Error ? err.message : "Can't reach the data server",
        );
        setPhase("error");
      });

    return () => {
      controller.abort();
      clearTimers();
    };
  }, []);

  const visible = phase === "waking" || phase === "error";

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2 }}
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] px-4 py-3 text-sm shadow-[var(--bjork-shadow-soft)]"
        >
          {phase === "waking" ? (
            <div className="flex items-center gap-3">
              <div
                className="flex size-8 shrink-0 items-center justify-center rounded-lg"
                style={{
                  backgroundColor: "var(--bjork-tone-2-soft)",
                  color: "var(--bjork-tone-2)",
                }}
              >
                <Loader2 className="size-4 animate-spin" />
              </div>
              <div>
                <p className="font-medium text-[color:var(--bjork-text)]">
                  Waking up the data server...
                </p>
                <p className="text-xs text-[color:var(--bjork-text-muted)]">
                  First load after idle can take up to a minute. Data will load
                  automatically once ready.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <div
                  className="flex size-8 shrink-0 items-center justify-center rounded-lg"
                  style={{
                    backgroundColor: "var(--bjork-tone-3-soft)",
                    color: "var(--bjork-tone-3)",
                  }}
                >
                  <AlertTriangle className="size-4" />
                </div>
                <div>
                  <p className="font-medium text-[color:var(--bjork-text)]">
                    {errorMessage || "Can't reach the data server"}
                  </p>
                  <p className="text-xs text-[color:var(--bjork-text-muted)]">
                    The backend may still be starting up. Try again in a moment.
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onPress={() => runCheck(true)}
              >
                <RefreshCw className="size-3.5" />
                Retry
              </Button>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default ServerStatus;
