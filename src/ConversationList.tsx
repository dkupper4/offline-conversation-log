import { formatDate } from './dates';
import { strings as t } from './strings';
import type { Conversation, SyncStatus } from './types';

interface Props {
  conversations: Conversation[];
  /** Status of entries with a change still in the outbox. The rest are synced. */
  unsent: Map<string, SyncStatus>;
  onEdit: (conversation: Conversation) => void;
}

export function ConversationList({ conversations, unsent, onEdit }: Props) {
  if (conversations.length === 0) return <p className="empty">{t.empty}</p>;

  return (
    <ul className="entries">
      {conversations.map((entry) => (
        <li key={entry.id}>
          <button type="button" className="entry" onClick={() => onEdit(entry)}>
            <span className="entry-head">
              <strong>{entry.person_name}</strong>
              <span>{formatDate(entry.met_on, t.locale)}</span>
            </span>
            {entry.notes && <span className="entry-notes">{entry.notes}</span>}
            {(entry.follow_up || entry.follow_up_on) && (
              <span className="entry-follow">
                {t.followUp}: {entry.follow_up}
                {entry.follow_up && entry.follow_up_on && ', '}
                {entry.follow_up_on && formatDate(entry.follow_up_on, t.locale)}
              </span>
            )}
            <Status status={unsent.get(entry.id) ?? 'synced'} />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Status({ status }: { status: SyncStatus }) {
  return (
    <>
      <span className={`status ${status}`}>{t.status[status]}</span>
      {status === 'needsLook' && <span className="entry-follow">{t.rejected}</span>}
    </>
  );
}
