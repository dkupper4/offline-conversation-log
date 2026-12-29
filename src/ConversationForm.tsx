import { useState, type FormEvent } from 'react';
import { localDate } from './dates';
import { protectStorage } from './protectStorage';
import { createConversation, editConversation } from './saveConversation';
import { requestSync } from './sync';
import { strings as t } from './strings';
import { LIMITS, type Conversation, type ConversationFields } from './types';

interface Props {
  /** The entry being edited, or undefined for a new one. */
  original?: Conversation;
  onDone: () => void;
}

export function ConversationForm({ original, onDone }: Props) {
  const [values, setValues] = useState<ConversationFields>(
    () =>
      original ?? {
        person_name: '',
        met_on: localDate(),
        notes: '',
        follow_up: '',
        follow_up_on: null,
      },
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const set = (change: Partial<ConversationFields>) => setValues({ ...values, ...change });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!values.person_name.trim()) return setError(t.nameRequired);
    if (!values.met_on) return setError(t.dateRequired);

    setSaving(true);
    setError('');
    try {
      if (original) await editConversation(original, values);
      else await createConversation(values);
      void requestSync();
      void protectStorage();
      onDone();
    } catch (cause) {
      console.error(cause);
      setError(t.saveError);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <h2>{original ? t.editTitle : t.newTitle}</h2>

      <label htmlFor="person_name">{t.personName}</label>
      <input
        id="person_name"
        autoComplete="off"
        required
        maxLength={LIMITS.person_name}
        value={values.person_name}
        onChange={(e) => set({ person_name: e.target.value })}
      />

      <label htmlFor="met_on">{t.metOn}</label>
      <input
        id="met_on"
        type="date"
        required
        value={values.met_on}
        onChange={(e) => set({ met_on: e.target.value })}
      />

      <label htmlFor="notes">
        {t.notes} <span className="optional">{t.optional}</span>
      </label>
      <textarea
        id="notes"
        rows={5}
        maxLength={LIMITS.notes}
        value={values.notes}
        onChange={(e) => set({ notes: e.target.value })}
      />

      <label htmlFor="follow_up">
        {t.followUp} <span className="optional">{t.optional}</span>
      </label>
      <input
        id="follow_up"
        maxLength={LIMITS.follow_up}
        value={values.follow_up}
        onChange={(e) => set({ follow_up: e.target.value })}
      />

      <label htmlFor="follow_up_on">
        {t.followUpOn} <span className="optional">{t.optional}</span>
      </label>
      <input
        id="follow_up_on"
        type="date"
        value={values.follow_up_on ?? ''}
        onChange={(e) => set({ follow_up_on: e.target.value || null })}
      />

      <p className="error" role="alert">
        {error}
      </p>
      <div className="actions">
        <button type="button" className="secondary" onClick={onDone} disabled={saving}>
          {t.cancel}
        </button>
        <button type="submit" disabled={saving}>
          {t.save}
        </button>
      </div>
    </form>
  );
}
