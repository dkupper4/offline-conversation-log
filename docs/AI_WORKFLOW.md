# How I used Claude Code

This only lists things that happened.

## The process

- I wrote a plan first: what to build, what to leave out, the sync design, the conflict rules, and the tests that had to pass.
- Claude Code built it one milestone at a time. It stopped after each one, showed what it had tested, and waited for my go-ahead.
- I created the Supabase project, ran the SQL and entered the keys myself.
- For Supabase, the offline plugin and Airtable, Claude checked the current docs instead of relying on memory.

## What went wrong, and how it was caught

- **A flawed conflict design.** Claude first proposed updating queued changes to the newest version after each sync. While writing the SQL, it realized this could hide a real conflict. The server now records which side last changed each field, and a test covers the case.
- **Security tests that passed too easily.** The database tests all passed the first time. To check that they could fail, Claude broke the privacy rules on purpose in throwaway copies. The tests caught all three breaks.
- **Three accessibility problems.** An automated checker found text outside any page section and a skipped heading level. A layout test found the title running off a narrow screen.
- **Wrong assumptions in a browser test.** The app update test failed at first because the test reloaded before a save had finished. Fixing it led to a stricter setting, so "saved" now means written to disk.

## What I questioned

- Claude recommended hiding my email address in the commits. I pointed out that my other public repos already show it, so we left it alone.
