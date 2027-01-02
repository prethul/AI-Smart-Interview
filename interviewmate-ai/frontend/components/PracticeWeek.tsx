import { date, Row } from "../lib/client";

export function PracticeWeek({ rows }: { rows: Row[] }) {
  const today = new Date();
  return (
    <div className="practice-week" aria-label="Activity in the last seven days">
      {Array.from({ length: 7 }, (_, i) => {
        const day = new Date(today.getTime() - (6 - i) * 86400000);
        const stamp = date(day.toISOString());
        const sessions = rows.filter(
          (r) => r.started_at && date(r.started_at) === stamp,
        );
        return (
          <div
            key={stamp}
            data-active={sessions.length > 0}
            title={stamp + " · " + sessions.length + " sessions"}
          >
            <small>
              {day.toLocaleDateString("en", {
                weekday: "short",
                timeZone: "Asia/Dhaka",
              })}
            </small>
            <div className="week-meter" aria-hidden="true">
              <i
                style={{
                  height:
                    (sessions.length
                      ? sessions.reduce((n, r) => n + r.overall_score, 0) /
                        sessions.length
                      : 0) + "%",
                }}
              />
            </div>
            <strong>
              {sessions.length
                ? Math.round(
                    sessions.reduce((n, r) => n + r.overall_score, 0) /
                      sessions.length,
                  )
                : "—"}
            </strong>
          </div>
        );
      })}
    </div>
  );
}
