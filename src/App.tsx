import { useState } from 'react';
import { AppStatus } from './AppStatus';
import { ConversationForm } from './ConversationForm';
import { ConversationList } from './ConversationList';
import { strings as t } from './strings';
import type { Conversation } from './types';
import { useConversations } from './useConversations';

type Screen = { name: 'list' } | { name: 'form'; original?: Conversation };

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'list' });
  const data = useConversations();

  return (
    <div className="app">
      <p className="demo-warning">{t.demoWarning}</p>
      <header>
        <h1>{t.appName}</h1>
      </header>
      <AppStatus hidden={screen.name === 'form'} />
      <main>
        {screen.name === 'form' ? (
          <ConversationForm
            original={screen.original}
            onDone={() => setScreen({ name: 'list' })}
          />
        ) : (
          <>
            <button type="button" className="add" onClick={() => setScreen({ name: 'form' })}>
              {t.add}
            </button>
            {data?.failed && (
              <p className="error" role="alert">
                {t.loadError}
              </p>
            )}
            {data && !data.failed && (
              <ConversationList
                conversations={data.conversations}
                waitingIds={data.waitingIds}
                onEdit={(original) => setScreen({ name: 'form', original })}
              />
            )}
          </>
        )}
      </main>
      <footer>{t.footer}</footer>
    </div>
  );
}
