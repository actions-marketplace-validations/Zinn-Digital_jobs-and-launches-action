// node --test test/*.test.mjs   (ZH_LIVE=1 also reads the live website)
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { inside, lines, link, main, place, plain, read } from "../index.mjs";

process.env.ZH_RETRY_MS = "1";
const START = "<!-- zinn-hub-jobs:start -->";
const END = "<!-- zinn-hub-jobs:end -->";
const job = (title, path = "/jobs/dev-1/") => ({ title, path, company: { name: "Acme" } });
const real = globalThis.fetch;

function repo(t, text) {
  const dir = mkdtempSync(join(tmpdir(), "zh-action-"));
  t.after(() => { rmSync(dir, { recursive: true }); globalThis.fetch = real; });
  writeFileSync(join(dir, "README.md"), text);
  return { dir, file: join(dir, "README.md"), env: { GITHUB_WORKSPACE: dir, GITHUB_OUTPUT: join(dir, "out") } };
}

test("member text cannot become a link, a picture, HTML, a mention or a second line", () => {
  assert.equal(plain("a](https://evil.example)\n![x](y) <img> @team"),
    "a\\]\\(https:\u200b//evil.example\\) \\!\\[x\\]\\(y\\) &lt;img&gt; @\u200bteam");
  assert.equal(plain("--> x"), "--&gt; x");
  assert.equal(plain("x".repeat(200)).length, 120);
  assert.equal(plain(null), "");
});

test("links go to our own pages only", () => {
  assert.equal(link("/launch/a/"), "https://zinnhub.com/launch/a/?utm_source=github-action&utm_medium=extension");
  assert.match(link("/launch/a)(b/"), /\/a%29%28b\/\?/);
  for (const bad of ["//evil.example/", "https://evil.example/", "javascript:x", "", null]) assert.equal(link(bad), null);
});

test("rows without a page are left out, the count holds", () => {
  const got = lines("jobs", { results: [job("A", "https://evil.example/"), job("B"), job("C"), job("D")] }, 2);
  assert.equal(got.length, 2);
  assert.match(got[0], /^- \[B\]\(https:\/\/zinnhub\.com\/jobs\/dev-1\/\?[^)]+\) - Acme$/);
  for (const bad of [null, {}, { results: "x" }, { results: [null, 1] }]) assert.deepEqual(lines("jobs", bad, 5), []);
});

test("only the text between the markers changes; line ends are kept", () => {
  assert.equal(place(`a\n${START}\nold\n${END}\nb`, "jobs", ["- n"]), `a\n${START}\n- n\n${END}\nb`);
  assert.equal(place(`a\r\n${START}${END}\r\n`, "jobs", ["- n"]), `a\r\n${START}\r\n- n\r\n${END}\r\n`);
  for (const bad of ["", START, `${END}${START}`, `${START}${START}${END}`, `${START}${END}${END}`])
    assert.throws(() => place(bad, "jobs", []), /two lines/);
});

test("the file must be inside the repository", (t) => {
  const { dir } = repo(t, "x");
  symlinkSync("/etc/hostname", join(dir, "out-link"));
  for (const bad of ["../x", "/etc/hostname", "out-link", "."]) assert.throws(() => inside(dir, bad), undefined, bad);
  assert.ok(inside(dir, "README.md").endsWith("README.md"));
});

test("a whole run: update, no change, nothing found, wrong settings", async (t) => {
  const r = repo(t, `# T\n${START}\n${END}\n`);
  globalThis.fetch = async () => Response.json({ results: [job("Dev")] });
  await main(r.env);
  assert.match(readFileSync(r.file, "utf8"), /^# T\n<!-- zinn-hub-jobs:start -->\n- \[Dev\]\(.+\) - Acme\n<!-- zinn-hub-jobs:end -->\n$/);
  await main(r.env);
  globalThis.fetch = async () => Response.json({ results: [] });
  await main(r.env);
  assert.match(readFileSync(r.file, "utf8"), /\[Dev\]/);
  assert.equal(readFileSync(r.env.GITHUB_OUTPUT, "utf8"), "changed=true\nchanged=false\nchanged=false\n");
  await assert.rejects(main({ ...r.env, INPUT_SHOW: "orders" }), /jobs or launches/);
  await assert.rejects(main({ ...r.env, INPUT_COUNT: "99" }), /1 to 20/);
});

test("a server fault is tried three times, a refusal once", async (t) => {
  const r = repo(t, `${START}${END}`);
  let n = 0;
  globalThis.fetch = async () => { n++; return new Response("", { status: 502 }); };
  await assert.rejects(main(r.env), /answered 502/);
  assert.equal(n, 3);
  n = 0;
  globalThis.fetch = async () => { n++; return new Response("", { status: 403 }); };
  await assert.rejects(main(r.env), /answered 403/);
  assert.equal(n, 1);
});

test("launches: gambling is never asked for, with and without words", async (t) => {
  t.after(() => { globalThis.fetch = real; });
  const asked = [];
  globalThis.fetch = async (url) => { asked.push(new URL(url).searchParams.get("gambling")); return Response.json({}); };
  await read("launches", "");
  await read("launches", "casino");
  assert.deepEqual(asked, ["0", "0"]);
});

test("live website", { skip: !process.env.ZH_LIVE }, async (t) => {
  const r = repo(t, `${START}\n${END}\n<!-- zinn-hub-launches:start -->\n<!-- zinn-hub-launches:end -->\n`);
  await main({ ...r.env, INPUT_SEARCH: "react" });
  await main({ ...r.env, INPUT_SHOW: "launches", INPUT_COUNT: "3" });
  const text = readFileSync(r.file, "utf8");
  console.log(text);
  assert.equal(text.match(/^- \[/gm).length, 8);
});
