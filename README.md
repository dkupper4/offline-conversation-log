# Offline conversation log

A phone-sized web app where a community organizer logs one-to-one conversations. It opens and saves with no signal, then syncs by itself when the connection returns.

**Live demo:** https://offline-conversation-log.vercel.app

### Try it in a minute

Works in any browser, on a phone or computer, with nothing to install. Please use made-up names.

1. Log a conversation and wait for "Synced".
2. Open **Demo tools** and turn on **Work offline**. Tap your entry, change its notes and save. It now says it's waiting to sync.
3. In **Demo tools**, under **Edit from the office**, choose your entry and **Notes**, type something different and tap **Save as the office**.
4. Turn **Work offline** off. The entry shows both versions and which one was kept.

To try it with no connection at all, add it to your home screen, open it once from the icon, then turn on airplane mode.

## Why I built it

I'm applying for a developer role on an app for community organizers who often have weak signal. This is my own independent test of what I think is the hardest part: saving work on a phone offline and syncing it safely later. It isn't affiliated with Faith in Action, and it uses made-up people only.

## How sync works

```mermaid
flowchart LR
  Form -->|one transaction| Phone[(Entry + outbox<br/>on the phone)]
  Phone --> Screen
  Phone -->|send in order,<br/>retry until confirmed| Save[save_change<br/>function]
  Save --> Server[(Supabase<br/>Postgres)]
  Server -->|newer entries| Phone
```

- **Saving never waits for the network.** The entry and a pending change are written to the phone together. The screen reads only from the phone.
- **Nothing is lost or doubled.** A change leaves the outbox only after the server confirms it. Each change has its own ID, so if a reply is lost, the server recognizes the retry.
- **The server decides conflicts.** One Postgres function checks versions, applies the edit, and records any conflict. It all succeeds or fails together.
- **Entries are private.** Row-level security limits each user to their own rows, even if someone skips the app and calls the API directly.

## Which edit wins

| What happened | Result |
| --- | --- |
| Different fields were edited | Both edits are kept |
| Notes or follow-up edited in both places | The phone wins, because the organizer was in the conversation |
| Name or either date edited in both places | The office wins, because staff correct records |

The losing value is always saved and shown on the entry. Phone clocks are never used to decide, because they can be wrong.

**These rules are my guess.** The real ones should come from the organizers and whoever manages the office database. To try them, open **Demo tools** at the bottom of the app.

## How I'd approach Airtable

I haven't built this part. My plan, based on Airtable's current API docs:

- **Run on a schedule, on a server.** The Airtable key never reaches a phone.
- **Match records by ID.** Store each Airtable record ID next to its Postgres row, and the Postgres ID in an Airtable field. Names and dates can change, so they can't be used to match.
- **Track changes on both sides.** Keep the last synced copy of each record. Comparing each side with it shows which fields changed, and the same "which edit wins" rules apply.
- **Respect the limits.** Airtable allows 5 requests a second per base and asks for a 30-second wait after going over. Updates can be sent 10 records at a time. Monthly limits depend on the plan: 1,000 calls on Free and 100,000 on Team.
- **Expect to fail halfway.** Record progress after each batch, so the next run continues from there. Use Airtable's update-or-create option, matched on the Postgres ID, so a repeated batch doesn't create duplicates.

## What's missing before real use

- **Real sign-in.** The demo uses anonymous accounts, which are lost if browser data is cleared. The real app would use phone number codes.
- **Protection for a lost or shared phone.** Entries aren't encrypted by this app. Options include a PIN, a short offline login, keeping fewer entries on the phone, and clearing data remotely at the next connection.
- **Trusted roles.** The demo tells the server whether an edit came from the phone or the office. A real app must work that out from the person's account.
- **Reviewed translations.** Spanish and Haitian Creole are AI-written drafts that no speaker has checked.
- **Testing on Android**, especially low-cost phones on weak networks. So far I've tested on one iPhone: installed to the home screen, reopened in airplane mode, saved an entry, and synced after reconnecting.
- **Abuse protection and cleanup.** There are limits per user, but no CAPTCHA and no removal of old demo accounts.

## How I used Claude Code

I wrote the plan and made the decisions, and Claude Code wrote most of the code in small milestones. [docs/AI_WORKFLOW.md](docs/AI_WORKFLOW.md) covers how that worked and what went wrong.

## Run it

```bash
npm install
npm run dev        # the app, saving on this device only until Supabase is set up
npm test           # sync logic and database rules, on an in-memory Postgres
```

To turn on sync, create a Supabase project, enable anonymous sign-ins, run the SQL in `supabase/migrations`, and copy `.env.example` to `.env.local`. Then `npm run test:live` checks privacy between two real users, and `npm run test:e2e` runs the browser tests in Chrome.

**Built with** React, TypeScript, Vite, Dexie (IndexedDB), Supabase, Vitest and Playwright.
