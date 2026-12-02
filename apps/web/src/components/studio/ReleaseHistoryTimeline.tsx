type ReleaseEvent = {
  id: string;
  game_version_id: string;
  event_type: string;
  details: unknown;
  created_at: string;
};

const eventLabels: Record<string, string> = {
  submitted_for_review: "Submitted for review",
  review_approved: "Review approved",
  review_rejected: "Review rejected",
  review_changes_requested: "Changes requested",
  published: "Published to players",
  rolled_back: "Rolled back to this version"
};

function describeEvent(event: ReleaseEvent, versionNumbers: Record<string, number>) {
  const versionNumber = versionNumbers[event.game_version_id];
  const versionLabel = versionNumber ? "Version " + versionNumber : "Version";
  const details = event.details && typeof event.details === "object" && !Array.isArray(event.details)
    ? event.details as Record<string, unknown>
    : {};
  if (event.event_type === "review_approved" || event.event_type === "review_rejected" || event.event_type === "review_changes_requested") {
    const gate = typeof details.gate === "string" ? details.gate.replaceAll("_", " ") : "review";
    return versionLabel + " · " + gate;
  }
  if (event.event_type === "published" && typeof details.previous_version_id === "string") {
    const previous = versionNumbers[details.previous_version_id];
    return versionLabel + (previous ? " replaced Version " + previous : " became the live version");
  }
  if (event.event_type === "rolled_back" && typeof details.replaced_version_id === "string") {
    const replaced = versionNumbers[details.replaced_version_id];
    return versionLabel + (replaced ? " restored over Version " + replaced : " restored as the live version");
  }
  return versionLabel;
}

export function ReleaseHistoryTimeline({
  events,
  versionNumbers
}: {
  events: ReleaseEvent[];
  versionNumbers: Record<string, number>;
}) {
  return (
    <section className="version-placeholder release-history">
      <p className="eyebrow">RELEASE AUDIT</p>
      <h2>Release history</h2>
      <p className="muted-copy">A record of submissions, review decisions, publishing and rollbacks.</p>
      {!events.length ? (
        <p className="muted-copy">No release activity yet.</p>
      ) : (
        <ol className="release-history-list">
          {events.map((event) => (
            <li className="release-history-item" key={event.id}>
              <span className="release-history-marker" aria-hidden="true" />
              <div className="release-history-content">
                <strong>{eventLabels[event.event_type] || "Release activity"}</strong>
                <p className="muted-copy">{describeEvent(event, versionNumbers)}</p>
                <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString("vi-VN")}</time>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
