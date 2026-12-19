import { useEffect, useRef, useState } from "react";
import { deleteDraft, writeDraft, type DraftSnapshot } from "./draftStore";

const DELAY_MS = 400;

export const useDraftAutosave = ({
  user,
  id,
  dirty,
  snapshot,
}: {
  user: string;
  id: string;
  dirty: boolean;
  snapshot: () => DraftSnapshot;
}) => {
  const [failed, setFailed] = useState(false);
  const closed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const run = useRef<() => Promise<void>>(async () => undefined);
  run.current = async () => {
    try {
      await (dirty ? writeDraft(user, id, snapshot()) : deleteDraft(user, id));
      setFailed(false);
    } catch (e) {
      console.warn("[LEERSTAND] draft could not be stored", e);
      setFailed(true);
    }
  };

  const flush = () => {
    if (timer.current === undefined || closed.current) return;
    clearTimeout(timer.current);
    timer.current = undefined;
    void run.current();
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;

  const { draft, adresse, missingCount } = snapshot();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (closed.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      if (!closed.current) void run.current();
    }, DELAY_MS);
  }, [draft, adresse, missingCount]);

  useEffect(() => {
    const onPageHide = () => flushRef.current();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flushRef.current();
    };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
      flushRef.current();
    };
  }, []);

  return {
    failed,
    saveNow: async () => {
      if (closed.current) return;
      clearTimeout(timer.current);
      timer.current = undefined;
      await run.current();
    },
    keep: async () => {
      clearTimeout(timer.current);
      timer.current = undefined;
      await run.current();
      closed.current = true;
    },
    discard: async () => {
      closed.current = true;
      clearTimeout(timer.current);
      timer.current = undefined;
      await deleteDraft(user, id).catch((e) =>
        console.warn("[LEERSTAND] draft could not be deleted", e)
      );
    },
  };
};

export type DraftAutosave = ReturnType<typeof useDraftAutosave>;
