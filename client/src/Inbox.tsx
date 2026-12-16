import { useEffect, useState } from "react";
import { api, failure, toast, fields } from "./api";
import { categories, levels } from "../../shared/domain";
import { Picker } from "./ReportFields";
export function Inbox({ revision }: { revision: number }) {
  const [page, go] = useState(1),
    [data, set] = useState<{
      items: {
        _id: string;
        message: string;
        createdAt: string;
        read: boolean;
      }[];
      unread: number;
      hasNext: boolean;
    }>();
  const [version, refresh] = useState(0);
  const [failed, fail] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const result = await api.get("/notifications", {
          params: { page },
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          set(result.data);
          fail(false);
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          fail(true);
          failure(e);
        }
      }
    }
    load();
    const timer = setInterval(load, 60000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [page, revision, version]);
  return (
    <details>
      <summary>Notifications · {data?.unread ?? 0} unread</summary>
      <section>
        {data?.items.map((n) => (
          <p key={n._id}>
            {!n.read && "● "}
            {new Date(n.createdAt).toLocaleString()} · {n.message}
          </p>
        ))}
        {failed ? (
          <p role="alert">
            Could not refresh notifications.{" "}
            <button className="link" onClick={() => refresh((v) => v + 1)}>
              Retry
            </button>
          </p>
        ) : !data ? (
          "Loading notifications…"
        ) : !data.items.length ? (
          "No notifications yet."
        ) : null}
        <div className="row">
          <button
            onClick={() =>
              api
                .post("/notifications/read")
                .then(() => refresh((v) => v + 1))
                .catch(failure)
            }
          >
            Mark all read
          </button>
          <button disabled={page === 1} onClick={() => go(page - 1)}>
            Previous
          </button>
          <button disabled={!data?.hasNext} onClick={() => go(page + 1)}>
            Next
          </button>
        </div>
      </section>
    </details>
  );
}
export function Rules() {
  const [items, set] = useState<
    { category: string; severity: string; hours: number }[]
  >([]);
  function load() {
    api
      .get("/admin/rules")
      .then((r) => set(r.data))
      .catch(failure);
  }
  useEffect(load, []);
  return (
    <details>
      <summary>Resolution deadlines</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const data = fields(e.currentTarget);
          try {
            await api.put("/admin/rules", {
              ...data,
              hours: Number(data.hours),
            });
            load();
            toast("Rule saved for new reports");
          } catch (e) {
            failure(e);
          }
        }}
      >
        <p>
          Default hours by severity · 168 / 96 / 48 / 12. Water and drainage
          uses half these values.
        </p>
        {items.map((r) => (
          <p key={r.category + r.severity}>
            {r.category} · {r.severity} · {r.hours} h
          </p>
        ))}
        <Picker name="category" options={categories} />
        <Picker name="severity" options={levels} />
        <label>
          Hours
          <input required type="number" min="1" max="2160" name="hours" />
        </label>
        <button>Save rule</button>
      </form>
    </details>
  );
}
