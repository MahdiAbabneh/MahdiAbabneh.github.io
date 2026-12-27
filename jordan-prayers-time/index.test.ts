import { afterAll, expect, test } from "bun:test";
import { AREAS, normalize, parseRow, pickYear, scrape, targetYear, validate, type Times } from "./index";

const TIMES = ["06:08:00", "07:31:00", "12:38:00", "03:21:00", "05:44:00", "07:06:00"];
const SAVED = { fajr: "06:08", sunrise: "07:31", dhuhr: "12:38", asr: "03:21", maghrib: "05:44", isha: "07:06" };
const all = (dates: string[]): Times =>
  Object.fromEntries(Object.keys(AREAS).map((a) => [a, Object.fromEntries(dates.map((d) => [d, SAVED]))]));

test("parseRow accepts every known date and time format", () => {
  const expected: any = ["2027-01-02", SAVED];
  expect(parseRow(["02/01/2027", ...TIMES])).toEqual(expected);
  expect(parseRow(["2/1/2027", "6:08", "7:31", "12:38", "3:21", "5:44", "7:06"])).toEqual(expected);
  expect(parseRow(["02/01/2027", "06:08", "07:31", "12:38", "15:21", "17:44", "19:06"])).toEqual(expected);
});

test("parseRow skips non-data rows and rejects bad ones", () => {
  expect(parseRow(["لا يوجد محتوى لعرضه"])).toBeNull();
  expect(parseRow([])).toBeNull();
  const bad = [
    TIMES.slice(1), // missing column
    ["", ...TIMES.slice(1)], // empty time
    ["06:75", ...TIMES.slice(1)], // impossible time
    [TIMES[1]!, TIMES[0]!, ...TIMES.slice(2)], // swapped columns
  ];
  for (const times of bad) expect(() => parseRow(["02/01/2027", ...times])).toThrow("unexpected row");
});

test("normalize ignores hamza, comma and spacing", () => {
  expect(normalize(" إربد ")).toBe(normalize("اربد"));
  expect(normalize("عمان,البلقاء , الزرقاء، مادبا")).toBe(normalize(AREAS.amman!));
  expect(normalize("معان")).not.toBe(normalize("عمان"));
});

test("validate accepts complete data, including across new year", () => {
  expect(validate(all(["2026-12-30", "2026-12-31"]), "2026-12-30").days).toBe(2);
  const dates = Array.from({ length: 369 }, (_, i) =>
    new Date(Date.UTC(2026, 11, 28 + i)).toISOString().slice(0, 10),
  );
  expect(validate(all(dates), "2026-12-28")).toEqual({ first: "2026-12-28", last: "2027-12-31", days: 369 });
});

test("validate rejects incomplete data", () => {
  const today = "2026-12-29";
  expect(() => validate(all([]), today)).toThrow("no data");
  expect(() => validate(all(["2026-12-29", "2026-12-31"]), today)).toThrow("missing");
  expect(() => validate(all(["2026-12-29", "2026-12-30"]), today)).toThrow("stops at");
  expect(() => validate(all(["2026-12-30", "2026-12-31"]), today)).toThrow("starts at");
  const uneven = all(["2026-12-29", "2026-12-30", "2026-12-31"]);
  uneven.aqaba = {};
  expect(() => validate(uneven, today)).toThrow("aqaba");
});

test("the daily job waits for the right year", () => {
  expect(targetYear("2026-12-15")).toBe(2027);
  expect(targetYear("2027-01-05")).toBe(2027);
  const range = (from: string, days: number) =>
    all(Array.from({ length: days }, (_, i) => new Date(Date.parse(from) + i * 86_400_000).toISOString().slice(0, 10)));
  // Not published: December shows the old year only, January shows nothing.
  expect(pickYear(range("2026-12-27", 5), 2027, "2026-12-27")).toBe("amman: no data");
  expect(pickYear(all([]), 2027, "2027-01-03")).toBe("amman: no data");
  // Half published.
  expect(pickYear(range("2026-12-28", 100), 2027, "2026-12-28")).toContain("stops at");
  // Published: old-year days are dropped.
  const early = pickYear(range("2026-12-28", 369), 2027, "2026-12-28") as Times;
  expect(Object.keys(early.aqaba!).length).toBe(365);
  const late = pickYear(range("2027-01-05", 361), 2027, "2027-01-05") as Times;
  expect(Object.keys(late.aqaba!).length).toBe(361);
});

// Local copy of the site: 10 page links at a time, then "...", like an ASP.NET grid.
type Mode = "links" | "ajax" | "failsOnce" | "alwaysFails" | "wrongArea" | "stuck" | "noArea";
const servers: { stop(force?: boolean): unknown }[] = [];
afterAll(() => servers.forEach((s) => s.stop(true)));

function fakeSite(mode: Mode, days: number, size: number) {
  const dates = Array.from({ length: days }, (_, i) =>
    new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10).split("-").reverse().join("/"),
  );
  const last = Math.ceil(days / size);
  let failed = false;
  const server = Bun.serve({
    port: 0,
    fetch(req) {
      const q = new URL(req.url).searchParams;
      const area = q.get("area");
      const n = Number(q.get("p") ?? 1);
      const reply = (html: string) =>
        new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
      if (area && (mode === "alwaysFails" || (mode === "failsOnce" && !failed))) {
        failed = true;
        return reply("<title>Error Page</title>");
      }
      const from = mode === "stuck" ? 0 : (n - 1) * size;
      const rows = area
        ? dates.slice(from, from + size).map((d) => `<tr>${[d, ...TIMES].map((c) => `<td>${c}</td>`).join("")}</tr>`)
        : [];
      const block = Math.floor((n - 1) / 10) * 10;
      const link = (p: number, text: string | number) => {
        const url = `?area=${area}&p=${p}`;
        return mode === "ajax"
          ? `<td><a href="#" onclick="fetch('${url}').then(r=>r.text()).then(h=>{const t=new DOMParser().parseFromString(h,'text/html').querySelector('#MainContent_gvWebparts');document.querySelector('#MainContent_gvWebparts').replaceWith(t)});return false">${text}</a></td>`
          : `<td><a href="${url}">${text}</a></td>`;
      };
      let pager = block > 0 ? link(block, "...") : "";
      for (let p = block + 1; p <= Math.min(block + 10, last); p++)
        pager += p === n ? `<td><span>${p}</span></td>` : link(p, p);
      if (block + 10 < last) pager += link(block + 11, "...");
      const selected = mode === "wrongArea" ? "1" : area;
      const options = Object.values(AREAS)
        .filter((l) => mode !== "noArea" || l !== AREAS.aqaba)
        .map((l, i) => `<option value="${i + 1}" ${String(i + 1) === selected ? "selected" : ""}>${l}</option>`);
      return reply(`<title>x</title><form><select name="area" id="MainContent_DropCompany">${options.join("")}</select>
        <input type="submit" id="MainContent_btn_search"></form>
        <table id="MainContent_gvWebparts"><tbody>${rows.join("")}<tr class="pagerGV"><td colspan="7"><table><tr>${pager}</tr></table></td></tr></tbody></table>`);
    },
  });
  servers.push(server);
  return `http://localhost:${server.port}/`;
}

const fullYear = { first: "2027-01-01", last: "2027-12-31", days: 365 };
test("full year, 37 pages with '...' links", async () => {
  expect(validate(await scrape(fakeSite("links", 365, 10)), "2027-01-01")).toEqual(fullYear);
}, 60_000);
test("full year when paging does not reload the page", async () => {
  expect(validate(await scrape(fakeSite("ajax", 365, 10)), "2027-01-01")).toEqual(fullYear);
}, 60_000);
test("one site failure is retried", async () => {
  expect(Object.keys((await scrape(fakeSite("failsOnce", 5, 10))).amman!).length).toBe(5);
}, 60_000);
for (const [mode, message] of [
  ["alwaysFails", "error page"],
  ["wrongArea", "the site shows"],
  ["stuck", "no new days"],
  ["noArea", "not in the dropdown"],
] as const)
  test(`${mode} stops the run`, async () => {
    const error = await scrape(fakeSite(mode, 25, 10)).then(() => "no error", (e) => e.message);
    expect(error).toContain(message);
  }, 60_000);
