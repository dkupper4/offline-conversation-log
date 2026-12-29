import { useState, type FormEvent } from 'react';
import { useStrings } from './i18n';
import { editFromOffice, requestSync } from './sync';
import { setWorkOffline, useWorkOffline } from './sync/workOffline';
import { FIELD_NAMES, LIMITS, type Conversation, type FieldName } from './types';

/** Lets one person play both the organizer and the office on one device. */
export function DemoTools({ conversations }: { conversations: Conversation[] }) {
  const t = useStrings();
  const workOffline = useWorkOffline();
  // The office can only edit entries that have reached the server.
  const onServer = conversations.filter((entry) => entry.version > 0);

  return (
    <details className="demo-tools">
      <summary>{t.demoTools}</summary>
      <p>{t.demoSteps}</p>
      <label className="switch">
        <input
          type="checkbox"
          checked={workOffline}
          onChange={(e) => {
            setWorkOffline(e.target.checked);
            void requestSync();
          }}
        />
        {t.workOffline}
      </label>
      <h2>{t.officeTitle}</h2>
      {onServer.length === 0 ? <p>{t.officeEmpty}</p> : <OfficeForm entries={onServer} />}
    </details>
  );
}

function OfficeForm({ entries }: { entries: Conversation[] }) {
  const t = useStrings();
  const [chosenId, setChosenId] = useState('');
  const [field, setField] = useState<FieldName>('notes');
  const [value, setValue] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const entry = entries.find(({ id }) => id === chosenId) ?? entries[0]!;
  const isDate = field === 'met_on' || field === 'follow_up_on';
  const required = field === 'person_name' || field === 'met_on';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (required && !value.trim()) return setMessage(t.officeValueRequired);
    setSaving(true);
    setMessage('');
    try {
      await editFromOffice(entry.id, { [field]: isDate ? value || null : value.trim() });
      setMessage(t.officeSaved);
      setValue('');
    } catch (cause) {
      console.error(cause);
      setMessage(t.officeError);
    }
    setSaving(false);
  }

  return (
    <form onSubmit={submit}>
      <label htmlFor="office_entry">{t.officeEntry}</label>
      <select id="office_entry" value={entry.id} onChange={(e) => setChosenId(e.target.value)}>
        {entries.map(({ id, person_name }) => (
          <option key={id} value={id}>
            {person_name}
          </option>
        ))}
      </select>

      <label htmlFor="office_field">{t.officeField}</label>
      <select
        id="office_field"
        value={field}
        onChange={(e) => {
          setField(e.target.value as FieldName);
          setValue('');
        }}
      >
        {FIELD_NAMES.map((name) => (
          <option key={name} value={name}>
            {t.fields[name]}
          </option>
        ))}
      </select>

      <label htmlFor="office_value">{t.officeValue}</label>
      <input
        id="office_value"
        type={isDate ? 'date' : 'text'}
        maxLength={field in LIMITS ? LIMITS[field as keyof typeof LIMITS] : undefined}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="submit" className="secondary" disabled={saving}>
        {t.officeSave}
      </button>
      <p role="status">{message}</p>
    </form>
  );
}
