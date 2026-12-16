import { useEffect, useState } from "react";
import { api, failure, toast } from "./api";
import type { Issue } from "./Reports";

export function DeleteReport({
  item,
  reload,
}: {
  item: Issue;
  reload: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <details>
      <summary>Delete report</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const reason = String(
            new FormData(e.currentTarget).get("reason"),
          ).trim();
          if (reason.length < 3) {
            toast("Enter a reason of at least three characters");
            return;
          }
          if (
            !window.confirm(
              "Delete report " +
                item.tracking +
                "? Only an administrator can restore it.",
            )
          )
            return;
          setBusy(true);
          try {
            await api.delete("/complaints/" + item.tracking, {
              data: { reason },
            });
            toast("Report moved to deleted reports");
            reload();
          } catch (err) {
            failure(err);
          } finally {
            setBusy(false);
          }
        }}
      >
        <p>
          This removes the report from active lists and statistics. Its history
          and photos are retained for admin recovery.
        </p>
        <label>
          Reason for deletion
          <textarea name="reason" minLength={3} maxLength={300} required />
        </label>
        <button disabled={busy}>Confirm deletion</button>
      </form>
    </details>
  );
}

type Removed = Pick<Issue, "tracking" | "status" | "category" | "ward"> & {
  removedAt: string;
};
export function DeletedReports({
  revision,
  reload,
}: {
  revision: number;
  reload: () => void;
}) {
  const [open, toggle] = useState(false),
    [page, go] = useState(1),
    [data, set] = useState<{ items: Removed[]; hasNext: boolean }>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(false);
  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    set(undefined);
    fail(false);
    api
      .get("/complaints/deleted", { params: { page }, signal: abort.signal })
      .then((r) => {
        if (!r.data.items.length && page > 1) go(page - 1);
        else set(r.data);
      })
      .catch((e) => {
        if (!abort.signal.aborted) {
          failure(e);
          fail(true);
        }
      });
    return () => abort.abort();
  }, [open, page, revision]);
  return (
    <details onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>Deleted reports</summary>
      {error ? (
        <button onClick={reload}>Retry</button>
      ) : !data ? (
        "Loading…"
      ) : !data.items.length ? (
        <p>No deleted reports.</p>
      ) : (
        data.items.map((row) => (
          <section key={row.tracking}>
            <b>
              {row.tracking} · {row.category} · Ward {row.ward}
            </b>
            <p>
              {row.status} · Deleted {new Date(row.removedAt).toLocaleString()}
            </p>
            <button
              disabled={busy}
              onClick={async () => {
                if (
                  !window.confirm(
                    "Restore " + row.tracking + " with its original deadline?",
                  )
                )
                  return;
                wait(true);
                try {
                  await api.post("/complaints/" + row.tracking + "/restore");
                  toast("Report restored");
                  reload();
                } catch (e) {
                  failure(e);
                } finally {
                  wait(false);
                }
              }}
            >
              Restore report
            </button>
          </section>
        ))
      )}
      {page > 1 && <button onClick={() => go(page - 1)}>Previous</button>}
      {data?.hasNext && <button onClick={() => go(page + 1)}>Next</button>}
    </details>
  );
}
