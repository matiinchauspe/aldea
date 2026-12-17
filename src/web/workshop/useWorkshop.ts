import { useCallback, useEffect, useState } from "react";
import type { WorkshopPayload } from "../../server/workshop";

/** `project` undefined is the Outskirts. */
export interface Selection {
  project?: string;
}

export type WorkshopState = { status: "loading" } | { status: "error" } | { status: "ready"; payload: WorkshopPayload };

const POLL_MS = 60_000;

/**
 * Refetches when `labels` changes: the payload marks which tickets a live agent holds, and the streamed
 * village learns of one starting or ending before the poll does.
 */
export function useWorkshop(selection: Selection | undefined, labels = "") {
  const [state, setState] = useState<WorkshopState>({ status: "loading" });
  const [tick, setTick] = useState(0);
  const [forced, setForced] = useState(false);
  const project = selection?.project;
  const open = selection !== undefined;

  useEffect(() => {
    if (!open) return;
    setState({ status: "loading" });
  }, [open, project]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const params = new URLSearchParams();
    if (project !== undefined) params.set("project", project);
    if (forced) params.set("refresh", "1");
    fetch(`/api/workshop?${params}`)
      .then((response) =>
        response.ok
          ? (response.json() as Promise<WorkshopPayload>)
          : Promise.reject(new Error(String(response.status))),
      )
      .then((payload) => !cancelled && setState({ status: "ready", payload }))
      .catch(
        () => !cancelled && setState((previous) => (previous.status === "ready" ? previous : { status: "error" })),
      );
    setForced(false);
    return () => {
      cancelled = true;
    };
  }, [open, project, tick, labels]);

  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => setTick((n) => n + 1), POLL_MS);
    return () => clearInterval(timer);
  }, [open, project]);

  const refresh = useCallback(() => {
    setForced(true);
    setTick((n) => n + 1);
  }, []);
  return { state, refresh };
}
