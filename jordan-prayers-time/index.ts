// Copies the official Jordan prayer times (Awqaf ministry) into ./data.
import puppeteer, { type Browser } from "puppeteer-core";

const URL = "https://www.awqaf.gov.jo/ar/Pages/PrayerTime";
const PRAYERS = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"] as const;

// Matched by the visible label: the site changed the option values once already.
export const AREAS: Record<string, string> = {
  amman: "عمان، البلقاء، الزرقاء، مادبا",
  irbid: "اربد",
  karak: "الكرك",
  tafilah: "الطفيلة",
  maan: "معان",
  aqaba: "العقبة",
  jerashAndAjloun: "جرش وعجلون",
  mafraq: "المفرق",
  // Smaller areas the site also lists. The keys are the ones the app reads
  // (lib/Compouents/widgets.dart); without them it uses the parent area above.
  northernGhor: "الأغوار الشمالية",
  middleGhor: "الأغوار الوسطى",
  dhiban: "ذيبان",
  azraq: "الأزرق",
  shobakPetra: "الشوبك والبتراء",
  dhleilHashemiyya: "الظليل والهاشمية",
  ruwaished: "الرويشد",
  // Not "القدس": the site lists it but shows no times for it (checked
  // 2026-12-30, "لا يوجد محتوى لعرضه"), and one empty area saves nothing.
};

type Day = Record<(typeof PRAYERS)[number], string>;
export type Times = Record<string, Record<string, Day>>;

/** Same label despite hamza, comma or spacing changes: "إربد" = "اربد". */
export const normalize = (label: string) =>
  label.replace(/[أإآ]/g, "ا").replace(/[^\p{L}]+/gu, " ").trim();

/** ["27/12/2026", "06:08:00", ...] -> ["2026-12-27", { fajr: "06:08", ... }] */
export function parseRow(cells: string[]): [string, Day] | null {
  const date = cells[0]?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!date) return null; // header, pager or "no content" row
  const bad = () => new Error(`unexpected row: ${cells.join(" | ")}`);
  if (cells.length !== 7) throw bad();
  const minutes = cells.slice(1).map((cell, i) => {
    const time = cell.match(/^(\d{1,2}):([0-5]\d)(:\d{2})?$/);
    if (!time || Number(time[1]) > 23) throw bad();
    const hour = Number(time[1]);
    // Saved times have no AM/PM: fajr and sunrise are AM, the other four are PM.
    return (i > 1 && hour < 12 ? hour + 12 : hour) * 60 + Number(time[2]);
  });
  // Swapped columns or a wrong AM/PM break the order of the day.
  if (minutes.some((m, i) => i > 0 && m <= minutes[i - 1]!)) throw bad();
  const pad = (n: number | string) => String(n).padStart(2, "0");
  const format = (m: number) => `${pad(Math.floor(m / 60) % 12 || 12)}:${pad(m % 60)}`;
  return [
    `${date[3]}-${pad(date[2]!)}-${pad(date[1]!)}`,
    Object.fromEntries(PRAYERS.map((p, i) => [p, format(minutes[i]!)])) as Day,
  ];
}

const todayInAmman = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Amman" });

/** Throws unless every area has the same dates, with no gap, from today to 31 December. */
export function validate(all: Times, today = todayInAmman()): { first: string; last: string; days: number } {
  const dates = Object.keys(all.amman ?? {}).sort();
  const first = dates[0];
  const last = dates.at(-1);
  if (!first || !last) throw new Error("amman: no data");
  for (const area of Object.keys(AREAS)) {
    const own = Object.keys(all[area] ?? {}).sort();
    if (own.join() !== dates.join())
      throw new Error(`${area}: ${own.length} days, amman has ${dates.length}`);
  }
  if (first > today) throw new Error(`data starts at ${first}, today is ${today}`);
  const span = (Date.parse(last) - Date.parse(first)) / 86_400_000 + 1;
  if (span !== dates.length) throw new Error(`${span - dates.length} missing days`);
  if (!last.endsWith("-12-31")) throw new Error(`data stops at ${last}`);
  return { first, last, days: dates.length };
}

async function scrapeArea(browser: Browser, label: string, url: string) {
  // Own context per area: the site keeps the search in the session.
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    const waitForTable = async () => {
      await page.waitForFunction(
        () =>
          document.title === "Error Page" ||
          document.querySelector("#MainContent_gvWebparts:not([data-old])"),
        { timeout: 30_000 },
      );
      if ((await page.title()) === "Error Page")
        throw new Error("the Awqaf site returned its error page");
    };

    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#MainContent_btn_search");
    // Dates stay empty on purpose: that returns today onwards. On 2026-12-27 any
    // typed date range that had data crashed the site.
    const labels = await page.$$eval("#MainContent_DropCompany option", (options) =>
      options.map((o) => (o as HTMLOptionElement).text),
    );
    const index = labels.findIndex((l) => normalize(l) === normalize(label));
    if (index < 0) throw new Error(`area not in the dropdown: ${label}`);
    await page.evaluate((index) => {
      document.querySelector<HTMLSelectElement>("#MainContent_DropCompany")!.selectedIndex = index;
      document.querySelector("#MainContent_gvWebparts")?.setAttribute("data-old", "1");
      document.querySelector<HTMLElement>("#MainContent_btn_search")!.click();
    }, index);

    const days: Record<string, Day> = {};
    for (let pageNo = 1; pageNo <= 400; pageNo++) {
      await waitForTable();
      const shown = await page.$eval(
        "#MainContent_DropCompany",
        (s) => (s as HTMLSelectElement).selectedOptions[0]?.text ?? "",
      );
      if (normalize(shown) !== normalize(label))
        throw new Error(`asked for ${label}, the site shows ${shown}`);
      const before = Object.keys(days).length;
      const rows = await page.$$eval("#MainContent_gvWebparts > tbody > tr", (trs) =>
        trs.map((tr) => [...tr.querySelectorAll("td")].map((td) => td.innerText.trim())),
      );
      for (const row of rows) {
        const parsed = parseRow(row);
        if (parsed) days[parsed[0]] = parsed[1];
      }
      if (pageNo > 1 && Object.keys(days).length === before)
        throw new Error(`page ${pageNo} has no new days`);
      const hasNext = await page.evaluate(() => {
        const next = document.querySelector<HTMLElement>(".pagerGV td:not(:has(a)) + td a");
        if (!next) return false;
        document.querySelector("#MainContent_gvWebparts")!.setAttribute("data-old", "1");
        next.click();
        return true;
      });
      if (!hasNext) return days;
    }
    throw new Error("paging did not end after 400 pages");
  } finally {
    await context.close();
  }
}

export async function scrape(url = URL): Promise<Times> {
  // `bun start --show` opens a visible Chrome window.
  const browser = await puppeteer.launch({
    channel: "chrome",
    headless: !process.argv.includes("--show"),
  });
  try {
    const all: Times = {};
    const queue = Object.entries(AREAS);
    // 4 at a time: quick, and light on a government site.
    const results = await Promise.allSettled(
      Array.from({ length: 4 }, async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
          const [area, label] = next;
          // One retry: covers a one-off network or site failure.
          all[area] = await scrapeArea(browser, label, url)
            .catch(async (e) => {
              console.log(`${area}: ${e.message}. Trying again.`);
              await Bun.sleep(1000);
              return scrapeArea(browser, label, url);
            })
            .catch((e) => {
              queue.length = 0; // start no more areas
              throw new Error(`${area}: ${e.message}`);
            });
          console.log(`${area}: ${Object.keys(all[area]).length} days`);
        }
      }),
    );
    // Every area has ended here: closing Chrome during a scrape can hang puppeteer.
    const failed = results.find((r) => r.status === "rejected");
    if (failed) throw failed.reason;
    return Object.fromEntries(Object.keys(AREAS).map((a) => [a, all[a]!]));
  } finally {
    await browser.close();
  }
}

/** In December we wait for next year, in any other month for the current one. */
export const targetYear = (today: string) =>
  Number(today.slice(0, 4)) + (today.slice(5, 7) === "12" ? 1 : 0);

/** The target year only, or the reason it is not ready yet. */
export function pickYear(all: Times, year: number, today: string): Times | string {
  const picked = Object.fromEntries(
    Object.entries(all).map(([area, days]) => [
      area,
      Object.fromEntries(Object.entries(days).filter(([date]) => date.startsWith(`${year}-`))),
    ]),
  );
  const newYear = `${year}-01-01`;
  try {
    validate(picked, today > newYear ? today : newYear);
    return picked;
  } catch (e) {
    return (e as Error).message;
  }
}

async function save(all: Times, name: string) {
  const file = `${import.meta.dir}/data/jordan_prayers_times_${name}.json`;
  await Bun.write(file, JSON.stringify(all, null, 2));
  console.log(`Saved ${Object.keys(all.amman!).length} days x ${Object.keys(all).length} areas: ${file}`);
}

/** For the daily job: saves the new year once, and fails only when someone must look. */
async function saveNewYear() {
  const today = todayInAmman();
  const year = targetYear(today);
  if (await Bun.file(`${import.meta.dir}/data/jordan_prayers_times_${year}.json`).exists())
    return console.log(`${year} is already saved.`);
  const result = pickYear(await scrape(), year, today);
  if (typeof result !== "string") return save(result, String(year));
  if (today > `${year}-01-10`) throw new Error(`${year} is late (${result}). Check ${URL}`);
  console.log(`${year} is not published yet (${result}).`);
}

if (import.meta.main) {
  try {
    if (process.argv.includes("--new-year")) await saveNewYear();
    else {
      const all = await scrape();
      const { first, last } = validate(all);
      await save(all, `${first}_${last}`);
    }
  } catch (e) {
    console.error(`Nothing saved: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  }
}
