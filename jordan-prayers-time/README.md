# Jordan prayer times

This script saves Jordan's official prayer times as JSON. The source is the [Ministry of Awqaf page](https://www.awqaf.gov.jo/ar/Pages/PrayerTime). GitHub Actions runs it daily from 15 December to 31 January and opens a pull request when the new year is complete.

## Add it to your repository

To let Claude Code do the setup, paste the prompt from `CLAUDE_PROMPT.md`. To do it yourself, follow these steps:

1. Copy the `jordan-prayers-time` folder to the root of your repository.
2. Copy `jordan-prayers-time/workflow.yml` to `.github/workflows/jordan-prayer-times.yml`.
3. In GitHub, open Settings, then Actions, then General. Turn on "Allow GitHub Actions to create and approve pull requests".
4. Commit both to your default branch. GitHub runs schedules only from that branch.

## Test the workflow in GitHub

Open the Actions tab, choose "Jordan prayer times", and click "Run workflow". The "bun run new-year" step ends with one of these messages:

| Message | Meaning |
|---|---|
| `2027 is not published yet` | The site works. The job tries again the next day. |
| `Saved 365 days x 8 areas` | The new year is ready. Review the pull request. |
| `2027 is already saved.` | The file is in your repository. |
| `Nothing saved: ...` | The run failed. The message gives the reason. |

From 11 January, the job fails each day until the new year is complete. GitHub can email you about failed runs, so check your notification settings.

## Review the pull request before you merge

Compare three or four days with the Awqaf page. Leave both date boxes empty there, because typed dates returned an error page on 27 December 2026.

## Keep the schedule active

GitHub turns off schedules in a public repository after 60 days without activity. Open the Actions tab each December and enable the workflow if GitHub turned it off.

## Run it on your computer

Install [Bun](https://bun.sh) and Google Chrome first.

```
bun install
bun start            # today until the last published day
bun start --show     # the same, with Chrome visible
bun run new-year     # the command GitHub Actions runs
bun test
```

## Read the JSON file

The new-year file is `data/jordan_prayers_times_2027.json`:

```json
{ "amman": { "2027-01-01": { "fajr": "06:09", "sunrise": "07:30", "dhuhr": "12:40", "asr": "03:25", "maghrib": "05:50", "isha": "07:10" } } }
```

- The times above are sample values.
- Times use a 12-hour clock. Fajr and sunrise are AM. The other four are PM.
- The `amman` key also covers Balqa, Zarqa and Madaba.
- A file saved after 1 January starts on the day it was saved.
