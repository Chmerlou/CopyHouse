"use client";

import { useEffect, useEffectEvent, useState } from "react";

export function useOrderEvents(url: string | null, refresh: () => void, notifyReady?: (revision: number) => void) {
  const onRefresh = useEffectEvent(refresh);
  const onReady = useEffectEvent((revision: number) => notifyReady?.(revision));
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!url) return;
    const stream = new EventSource(url);
    const disconnect = () => setConnected(false);
    stream.addEventListener("message", () => {
      setConnected(true);
      onRefresh();
    });
    stream.addEventListener("notification.ready", (event: MessageEvent<string>) => {
      const revision = Number(event.data);
      if (Number.isSafeInteger(revision) && revision > 0) onReady(revision);
    });
    stream.addEventListener("error", disconnect);
    stream.addEventListener("disconnected", disconnect);
    stream.addEventListener("unavailable", () => {
      disconnect();
      stream.close();
    });
    return () => stream.close();
  }, [url]);

  return Boolean(url) && connected;
}
