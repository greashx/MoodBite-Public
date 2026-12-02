import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getTranslations } from "@/lib/i18n";
import type { PantryItem } from "@/lib/moodbite/types";
import { LocalRepository } from "@/services/localRepository";
import {
  fetchPartnerVoteSession,
  flushHouseholdSync,
  subscribeToHouseholdUpdates,
  syncLocalPantryToHousehold,
  canonicalPantryCrdtKey,
  getLocalHouseholdConnection,
  getOrCreateLocalDeviceUid,
  isPartnerVoteExpired,
  type HouseholdActiveCookBanner,
  type PartnerVoteSession,
} from "@/services/householdSyncService";
import { triggerPartnerVoteOsNotification } from "@/lib/native/liveCookNotification";

export interface PartnerVoteModalState {
  session: PartnerVoteSession;
  mode: "share" | "ballot";
  shareUrl?: string | undefined;
  notifiedHousehold?: boolean | undefined;
}

export interface UseHouseholdSyncListenerOptions {
  pantryItems: PantryItem[];
  setPantryItems: React.Dispatch<React.SetStateAction<PantryItem[]>>;
  screen: string;
}

/**
 * Encapsulates real-time household sync, CRDT pantry propagation,
 * and zero-install partner voting ballot session detection.
 */
export function useHouseholdSyncListener({
  pantryItems,
  setPantryItems,
  screen,
}: UseHouseholdSyncListenerOptions) {
  const [partnerActiveCook, setPartnerActiveCook] = useState<HouseholdActiveCookBanner | null>(
    null,
  );
  const [incomingPartnerVote, setIncomingPartnerVote] = useState<PartnerVoteSession | null>(null);
  const [resolvedPartnerVote, setResolvedPartnerVote] = useState<PartnerVoteSession | null>(null);
  const [partnerVoteModalState, setPartnerVoteModalState] = useState<PartnerVoteModalState | null>(
    null,
  );

  const pantryItemsRef = useRef(pantryItems);
  pantryItemsRef.current = pantryItems;

  const screenRef = useRef(screen);
  screenRef.current = screen;

  const skipNextHouseholdEchoRef = useRef(false);
  const skipNextDataEraseWriteRef = useRef(false);
  const lastHandledIncomingVoteIdRef = useRef<string | null>(null);
  const inFlightVoteIdsRef = useRef<Set<string>>(new Set());
  const activeVoteUnsubRef = useRef<(() => void) | null>(null);
  const hasMountedPantrySyncRef = useRef(false);

  // Auto-sync local pantry mutations to LocalRepository and household cloud
  useEffect(() => {
    if (!hasMountedPantrySyncRef.current) {
      hasMountedPantrySyncRef.current = true;
      return;
    }
    if (skipNextDataEraseWriteRef.current) {
      skipNextDataEraseWriteRef.current = false;
      if (pantryItems.length === 0) return;
    }
    void LocalRepository.saveActivePantry(pantryItems);
    if (skipNextHouseholdEchoRef.current) {
      skipNextHouseholdEchoRef.current = false;
      return;
    }
    void syncLocalPantryToHousehold(pantryItems);
  }, [pantryItems]);

  // Zero-Install Partner Ballot URL detection (?vote=<voteId>&b=<token>) + Household Realtime Subscription
  useEffect(() => {
    if (typeof window === "undefined") return;
    let isCancelled = false;

    const params = new URLSearchParams(window.location.search);
    const voteId = params.get("vote");
    const fallbackToken = params.get("b");
    if (voteId) {
      void fetchPartnerVoteSession(voteId, fallbackToken).then((session) => {
        if (!isCancelled && session) {
          setPartnerVoteModalState({ session, mode: "ballot" });
        }
      });
    }

    let unsubHousehold: (() => void) | null = null;
    const attachHouseholdListener = () => {
      if (isCancelled) return;
      unsubHousehold?.();
      unsubHousehold = subscribeToHouseholdUpdates(
        ({ mergedPantry, partnerActiveCook: remoteCook, activeVoteId }) => {
          if (isCancelled) return;
          if (remoteCook !== undefined) {
            setPartnerActiveCook(remoteCook);
          }
          const fingerprint = (list: PantryItem[]) =>
            list
              .map(
                (i) =>
                  `${canonicalPantryCrdtKey(i.name)}:${i.amount || ""}:${i.freshness || "fresh"}:${i.itemState || "raw"}`,
              )
              .sort()
              .join("|");
          if (fingerprint(mergedPantry) !== fingerprint(pantryItemsRef.current)) {
            skipNextHouseholdEchoRef.current = true;
            setPantryItems(mergedPantry);
            void LocalRepository.saveActivePantry(mergedPantry);
          }

          if (
            activeVoteId &&
            activeVoteId !== lastHandledIncomingVoteIdRef.current &&
            !inFlightVoteIdsRef.current.has(activeVoteId)
          ) {
            inFlightVoteIdsRef.current.add(activeVoteId);
            void fetchPartnerVoteSession(activeVoteId)
              .then((voteSession) => {
                inFlightVoteIdsRef.current.delete(activeVoteId);
                if (isCancelled || !voteSession || isPartnerVoteExpired(voteSession)) return;
                const conn = getLocalHouseholdConnection();
                const myUid = conn?.localUid || getOrCreateLocalDeviceUid();
                if (voteSession.creatorUid === myUid) return;

                lastHandledIncomingVoteIdRef.current = activeVoteId;

                if (!voteSession.selectedOptionId) {
                  setIncomingPartnerVote(voteSession);
                  if (screenRef.current !== "cooking") {
                    setPartnerVoteModalState({ session: voteSession, mode: "ballot" });
                  }
                  const t = getTranslations();
                  toast.info(
                    t.wizard.partnerVoteIncomingToast
                      .replace("{name}", voteSession.creatorName)
                      .replace("{optionA}", voteSession.optionA.title)
                      .replace("{optionB}", voteSession.optionB.title),
                  );
                  void triggerPartnerVoteOsNotification({
                    title: t.wizard.partnerVoteIncomingTitle.replace(
                      "{name}",
                      voteSession.creatorName,
                    ),
                    body: t.wizard.partnerVoteIncomingBody
                      .replace("{optionA}", voteSession.optionA.title)
                      .replace("{optionB}", voteSession.optionB.title),
                  });
                }
              })
              .catch(() => {
                inFlightVoteIdsRef.current.delete(activeVoteId);
              });
          }
        },
        () => pantryItemsRef.current,
      );
    };

    const cleanupActiveVote = () => {
      activeVoteUnsubRef.current?.();
      activeVoteUnsubRef.current = null;
    };

    const onHouseholdPantryMerged = (evt: Event) => {
      if (isCancelled) return;
      const merged = (evt as CustomEvent<PantryItem[] | undefined>).detail;
      if (Array.isArray(merged)) {
        skipNextHouseholdEchoRef.current = true;
        setPantryItems(merged);
      }
    };

    const onDataErased = () => {
      if (isCancelled) return;
      skipNextDataEraseWriteRef.current = true;
      unsubHousehold?.();
      unsubHousehold = null;
      cleanupActiveVote();
      lastHandledIncomingVoteIdRef.current = null;
      inFlightVoteIdsRef.current.clear();
      setPartnerActiveCook(null);
      setIncomingPartnerVote(null);
      setResolvedPartnerVote(null);
      setPartnerVoteModalState(null);
    };

    const onOnlineReconnect = () => {
      if (!isCancelled) {
        void flushHouseholdSync();
      }
    };

    attachHouseholdListener();
    window.addEventListener("moodbite-household-updated", attachHouseholdListener);
    window.addEventListener("moodbite-household-pantry-merged", onHouseholdPantryMerged);
    window.addEventListener("moodbite-data-erased", onDataErased);
    window.addEventListener("online", onOnlineReconnect);
    return () => {
      isCancelled = true;
      unsubHousehold?.();
      cleanupActiveVote();
      window.removeEventListener("moodbite-household-updated", attachHouseholdListener);
      window.removeEventListener("moodbite-household-pantry-merged", onHouseholdPantryMerged);
      window.removeEventListener("moodbite-data-erased", onDataErased);
      window.removeEventListener("online", onOnlineReconnect);
    };
  }, [setPantryItems]);

  return {
    partnerActiveCook,
    setPartnerActiveCook,
    incomingPartnerVote,
    setIncomingPartnerVote,
    resolvedPartnerVote,
    setResolvedPartnerVote,
    partnerVoteModalState,
    setPartnerVoteModalState,
    skipNextHouseholdEchoRef,
    activeVoteUnsubRef,
  };
}
