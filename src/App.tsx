import { useEffect, useRef, useState } from 'react';
import { AppStatus } from './AppStatus';
import { ConversationForm } from './ConversationForm';
import { ConversationList } from './ConversationList';
import { DemoTools } from './DemoTools';
import { LanguagePicker } from './LanguagePicker';
import { useStrings } from './i18n';
import { useWorkOffline } from './sync/workOffline';
import type { Conversation } from './types';
import { useConversations } from './useConversations';

type Screen = { name: 'list' } | { name: 'form'; original?: Conversation };

export function App() {
  const t = useStrings();
  const [screen, setScreen] = useState<Screen>({ name: 'list' });
  const data = useConversations();
  const workOffline = useWorkOffline();
  const addButton = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);

  // Coming back from the form, put keyboard and screen reader users somewhere useful.
  useEffect(() => {
    if (screen.name === 'list' && returning.current) addButton.current?.focus();
    returning.current = screen.name === 'form';
  }, [screen]);

  return (
    <div className="app">
      <header>
        <p className="demo-warning">{t.demoWarning}</p>
        <div className="title">
          <h1>{t.appName}</h1>
          <LanguagePicker />
        </div>
        {t.draftNotice && <p className="draft">{t.draftNotice}</p>}
        <AppStatus hidden={screen.name === 'form'} />
        {workOffline && <p className="notice offline">{t.actingOffline}</p>}
      </header>
      <main>
        {screen.name === 'form' ? (
          <ConversationForm
            original={screen.original}
            onDone={() => setScreen({ name: 'list' })}
          />
        ) : (
          <>
            <button
              type="button"
              className="add"
              ref={addButton}
              onClick={() => setScreen({ name: 'form' })}
            >
              {t.add}
            </button>
            {data?.failed && (
              <p className="error" role="alert">
                {t.loadError}
              </p>
            )}
            {data && !data.failed && (
              <>
                <ConversationList
                  data={data}
                  onEdit={(original) => setScreen({ name: 'form', original })}
                />
                <DemoTools conversations={data.conversations} />
              </>
            )}
          </>
        )}
      </main>
      <footer>{t.footer}</footer>
    </div>
  );
}
