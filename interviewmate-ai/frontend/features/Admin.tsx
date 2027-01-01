import { useState } from "react";
import { Row, useData, action, title, error } from "../lib/client";
import { Loading, Stats } from "../components/ui";
function Editor({
  url,
  value,
  method,
  reload,
}: {
  url: string;
  value: unknown;
  method: string;
  reload: () => void;
}) {
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          const data = JSON.parse(
            String(new FormData(e.currentTarget).get("json")),
          );
          if (await action(url, data, method)) {
            reload();
            alert("Changes saved");
          }
        } catch {
          error(Error("Check JSON syntax"));
        }
      }}
    >
      <label>
        JSON editor
        <textarea
          name="json"
          className="font-mono min-h-80"
          defaultValue={JSON.stringify(value, null, 2)}
        />
      </label>
      <button>Save changes</button>
    </form>
  );
}
export default function Admin({ section }: { section: string }) {
  const url = "/admin/" + section,
    q = useData(url),
    [filter, set] = useState(""),
    [limit, more] = useState(30);
  if (!q.data) return <Loading error={q.error} />;
  async function save(url: string, data?: unknown, method = "POST") {
    if (await action("/admin/" + url, data, method)) q.refetch();
  }
  return (
    <div className="stack">
      <h2>Administration · {title(section)}</h2>
      {section === "overview" ? (
        <Stats data={q.data} />
      ) : section === "settings" ? (
        <Editor value={q.data} method="PATCH" url={url} reload={q.refetch} />
      ) : (
        <>
          {section === "question-bank" && (
            <details>
              <summary>Add or import questions</summary>
              <Editor
                value={[
                  {
                    job_role: "",
                    question: "",
                    difficulty: "Medium",
                    category: "Technical",
                    language: "English",
                    expected_concepts: [],
                    rubric: [],
                    active: true,
                  },
                ]}
                url={url}
                method="POST"
                reload={q.refetch}
              />
            </details>
          )}
          <input
            placeholder="Search records…"
            aria-label="Search"
            value={filter}
            onChange={(e) => set(e.target.value)}
          />
          {q.data
            .filter((r: Row) =>
              JSON.stringify(r).toLowerCase().includes(filter.toLowerCase()),
            )
            .slice(0, limit)
            .map((r: Row) => (
              <article key={r.id} className="stack">
                {Object.entries(r).map(([k, v]) => (
                  <div key={k}>
                    <b>{title(k)}</b> · {String(v ?? "—")}
                  </div>
                ))}
                {section === "users" && (
                  <div className="row">
                    {r.role !== "admin" && (
                      <>
                        <button
                          onClick={() =>
                            save(
                              "users/" + r.id,
                              {
                                role: r.role,
                                account_status:
                                  r.account_status === "active"
                                    ? "suspended"
                                    : "active",
                              },
                              "PATCH",
                            )
                          }
                        >
                          {r.account_status === "active"
                            ? "Suspend"
                            : "Reactivate"}
                        </button>
                        <button
                          onClick={() =>
                            save(
                              "users/" + r.id,
                              {
                                role:
                                  r.role === "candidate"
                                    ? "interviewer"
                                    : "candidate",
                                account_status: r.account_status,
                              },
                              "PATCH",
                            )
                          }
                        >
                          Toggle reviewer role
                        </button>
                      </>
                    )}
                    <button
                      onClick={() => {
                        const amount = Number(prompt("Credit amount")),
                          reason = prompt("Reason for grant");
                        if (amount && reason)
                          save("credits/grant", {
                            amount,
                            reason,
                            user_id: r.id,
                            request_id: crypto.randomUUID(),
                          });
                      }}
                    >
                      Grant credits
                    </button>
                  </div>
                )}
                {section === "interviews" &&
                  ["completed", "cancelled", "failed"].includes(r.status) && (
                    <button
                      onClick={() => {
                        const reason = prompt("Refund reason");
                        if (reason)
                          save("credits/refund", {
                            interview_id: r.id,
                            reason,
                          });
                      }}
                    >
                      Refund charge
                    </button>
                  )}
                {section === "question-bank" && (
                  <details>
                    <summary>Edit question or activation</summary>
                    <Editor
                      url={url + "/" + r.id}
                      method="PATCH"
                      value={{ ...r, id: undefined }}
                      reload={q.refetch}
                    />
                  </details>
                )}
                {section === "queue" &&
                  ["queued", "blocked"].includes(r.status) && (
                    <button onClick={() => save("queue/" + r.id + "/retry")}>
                      Schedule retry
                    </button>
                  )}
              </article>
            ))}
          {limit < q.data.length && (
            <button onClick={() => more(limit + 30)}>Load more</button>
          )}
        </>
      )}
    </div>
  );
}
