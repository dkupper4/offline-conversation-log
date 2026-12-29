import { useState } from 'react';
import { AppStatus } from './AppStatus';
import { ConversationForm } from './ConversationForm';
import { ConversationList } from './ConversationList';
import { DemoTools } from './DemoTools';
import { strings as t } from './strings';
import { useWorkOffline } from './sync/workOffline';
import type { Conversation } from './types';
import { useConversations } from './useConversations';

type Screen = { name: 'list' } | { name: 'form'; original?: Conversation };

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'list' });
  const data = useConversations();
  const workOffline = useWorkOffline();

  return (
    <div className="app">
      <p className="demo-warning">{t.demoWarning}</p>
      <header>
        <h1>{t.appName}</h1>
      </header>
      <AppStatus hidden={screen.name === 'form'} />
      {workOffline && <p className="notice offline">{t.actingOffline}</p>}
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
