import { useEffect, useRef } from "react";
import { RESTOCK_API_READY_EVENT } from "@/services/healthService";

export function useApiReady(onReady: () => void, active = true) {
  const callbackRef = useRef(onReady);

  useEffect(() => {
    callbackRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    if (!active) return;
    const handler = () => {
      callbackRef.current();
    };
    window.addEventListener(RESTOCK_API_READY_EVENT, handler);
    return () => {
      window.removeEventListener(RESTOCK_API_READY_EVENT, handler);
    };
  }, [active]);
}
