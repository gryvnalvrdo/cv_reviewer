"use client";

import * as React from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

interface PresenceContextValue {
  onlineUserIds: Set<string>;
  leavePresence: () => Promise<void>;
}

const PresenceContext = React.createContext<PresenceContextValue>({
  onlineUserIds: new Set<string>(),
  leavePresence: async () => {},
});

export function PresenceProvider({
  userId,
  children,
}: {
  userId: string;
  children: React.ReactNode;
}) {
  const [onlineUserIds, setOnlineUserIds] = React.useState<Set<string>>(
    () => new Set([userId])
  );
  const channelRef = React.useRef<RealtimeChannel | null>(null);

  React.useEffect(() => {
    setOnlineUserIds(new Set([userId]));
    const supabase = createClient();
    const channel = supabase.channel("hr-workspace-presence", {
      config: { presence: { key: userId } },
    });
    channelRef.current = channel;

    const syncOnlineUsers = () => {
      const state = channel.presenceState<Record<string, unknown>>();
      const next = new Set<string>([userId]);
      for (const [key, entries] of Object.entries(state)) {
        if (key) next.add(key);
        if (Array.isArray(entries)) {
          for (const item of entries) {
            if (item && typeof item.user_id === "string" && item.user_id) {
              next.add(item.user_id);
            }
          }
        }
      }
      setOnlineUserIds(next);
    };

    channel
      .on("presence", { event: "sync" }, syncOnlineUsers)
      .on("presence", { event: "join" }, syncOnlineUsers)
      .on("presence", { event: "leave" }, syncOnlineUsers)
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({
            user_id: userId,
            online_at: new Date().toISOString(),
          });
        }
      });

    const handlePageHide = () => {
      void channel.untrack();
    };
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handlePageHide);

    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handlePageHide);
      void channel.untrack();
      void supabase.removeChannel(channel);
      if (channelRef.current === channel) {
        channelRef.current = null;
      }
    };
  }, [userId]);

  const leavePresence = React.useCallback(async () => {
    const channel = channelRef.current;
    if (!channel) return;
    channelRef.current = null;
    try {
      await channel.untrack();
      const supabase = createClient();
      await supabase.removeChannel(channel);
    } catch {
    }
  }, []);

  const value = React.useMemo(
    () => ({ onlineUserIds, leavePresence }),
    [onlineUserIds, leavePresence]
  );

  return (
    <PresenceContext.Provider value={value}>
      {children}
    </PresenceContext.Provider>
  );
}

export function useOnlineUserIds(): Set<string> {
  return React.useContext(PresenceContext).onlineUserIds;
}

export function useLeavePresence(): () => Promise<void> {
  return React.useContext(PresenceContext).leavePresence;
}
