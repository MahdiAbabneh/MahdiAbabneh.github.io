# Prompt for Claude Code

Unzip `jordan-prayers-time` into the root of your repository. Open Claude Code there and paste this text:

```
Add the Jordan prayer times job to this GitHub repository. The code is in the
jordan-prayers-time folder. Read its README.md, index.ts and workflow.yml first.

Set it up:
1. Check that jordan-prayers-time is at the repository root. If it is elsewhere,
   update working-directory in the workflow.
2. Copy jordan-prayers-time/workflow.yml to
   .github/workflows/jordan-prayer-times.yml. Keep the schedule and permissions.
3. In jordan-prayers-time, run: bun install, bun test, bun run new-year.
   They need Bun and Google Chrome. If one is missing, tell me how to install it.
4. Show me the changes. Ask me before you commit or push. The workflow must reach
   the default branch, because GitHub runs schedules only from there.
5. Tell me to turn on this setting myself: Settings > Actions > General >
   "Allow GitHub Actions to create and approve pull requests".
6. After the push, ask me before you start the workflow. Then run
   "gh workflow run jordan-prayer-times.yml", wait for it, and read the log.

Explain the result from the log:
- "is not published yet": GitHub can reach the site. Setup is complete.
- "Saved ... days": a pull request should be open. Give me its link.
- "Nothing saved": show me the full line and find the cause. The Awqaf site may
  block GitHub's servers. If it does, tell me and stop.

Rules:
- Keep the date boxes empty in the script. Typed dates returned an error page on
  27 December 2026.
- Keep every check in index.ts. They stop wrong prayer times from being saved.
- Never write or guess a prayer time. Every time must come from the Awqaf site.
- Leave the pull request for me to review and merge.

When setup is complete, ask me if my app should read the JSON file. If I say yes,
find where the app gets prayer times and show me a plan before you edit. Saved
times have no AM or PM: fajr and sunrise are AM, the other four are PM. The time
zone is Asia/Amman.
```
