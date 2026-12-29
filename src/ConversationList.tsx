import { ConflictView } from './ConflictView';
import { formatDate } from './dates';
import { strings as t } from './strings';
import type { Conversation } from './types';
import type { Loaded } from './useConversations';

interface Props {
  data: Loaded;
  onEdit: (conversation: Conversation) => void;
}

export function ConversationList({ data, onEdit }: Props) {
  if (data.conversations.length === 0) return <p className="empty">{t.empty}</p>;

  return (
    <ul className="entries">
      {data.conversations.map((entry) => {
        const status = data.statuses.get(entry.id) ?? 'synced';
        const conflicts = data.conflicts.get(entry.id);
        return (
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
              <span className={`status ${status}`}>{t.status[status]}</span>
              {data.refused.has(entry.id) && <span className="entry-follow">{t.rejected}</span>}
            </button>
            {conflicts && <ConflictView conflicts={conflicts} />}
          </li>
        );
      })}
    </ul>
  );
}
