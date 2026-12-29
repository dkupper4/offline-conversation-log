import { formatDate } from './dates';
import { db } from './db';
import { useLanguage, useStrings } from './i18n';
import type { Conflict } from './types';

/** Shows both versions of each field that was edited in two places. */
export function ConflictView({ conflicts }: { conflicts: Conflict[] }) {
  const t = useStrings();
  const unreviewed = conflicts.some((conflict) => !conflict.reviewed);

  async function markReviewed() {
    await db.conflicts.bulkUpdate(
      conflicts.map(({ id }) => ({ key: id, changes: { reviewed: true } })),
    );
  }

  return (
    // The key makes it open for a new conflict and fold away once reviewed.
    <details className="conflicts" open={unreviewed} key={String(unreviewed)}>
      <summary>{t.conflictTitle}</summary>
      {conflicts.map((conflict) => (
        <Versions key={conflict.id} conflict={conflict} />
      ))}
      {unreviewed && (
        <button type="button" className="secondary" onClick={() => void markReviewed()}>
          {t.gotIt}
        </button>
      )}
    </details>
  );
}

function Versions({ conflict }: { conflict: Conflict }) {
  const language = useLanguage();
  const t = useStrings();
  const { field, rule } = conflict;
  const phoneWon = rule === 'phone_wins';
  const show = (value: string | null) => {
    if (!value) return t.blank;
    return field === 'met_on' || field === 'follow_up_on' ? formatDate(value, language) : value;
  };
  const kept = { who: phoneWon ? t.phone : t.office, value: show(conflict.kept_value) };
  const other = { who: phoneWon ? t.office : t.phone, value: show(conflict.other_value) };

  return (
    <section>
      <h2>{t.fields[field]}</h2>
      <dl>
        <div className="kept">
          <dt>
            {kept.who} <span className="tag">{t.kept}</span>
          </dt>
          <dd>{kept.value}</dd>
        </div>
        <div>
          <dt>
            {other.who} <span className="tag">{t.notUsed}</span>
          </dt>
          <dd>{other.value}</dd>
        </div>
      </dl>
      <p>{t.rules[rule]}</p>
    </section>
  );
}
