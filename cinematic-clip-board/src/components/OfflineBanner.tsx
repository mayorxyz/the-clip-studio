import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { backendStatus, api } from "@/lib/api";

export function OfflineBanner() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const unsub = backendStatus.subscribe(setOnline);
    return () => {
      unsub();
    };
  }, []);

  useEffect(() => {
    if (online) return;
    const i = setInterval(() => {
      api.pipelineStatus().catch(() => {});
    }, 4000);
    return () => clearInterval(i);
  }, [online]);

  if (online) return null;
  return (
    <div className="sticky top-0 z-50 flex items-center justify-center gap-2 border-b border-status-failed/40 bg-status-failed/15 px-4 py-2 text-xs font-medium text-status-failed backdrop-blur">
      <AlertTriangle className="h-3.5 w-3.5" />
      Can't reach local server — is <code className="font-mono">app.py</code> running?
    </div>
  );
}
