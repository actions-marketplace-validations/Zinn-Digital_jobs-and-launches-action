// Zinn Hub Jobs and Launches: writes a list between two marker lines of a file. No dependencies, no key, nothing is sent but
// the search words. It never commits: the workflow does that, so this action needs no write permission.
import { appendFileSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const SITE = "https://zinnhub.com";
const TAG = "utm_source=github-action&utm_medium=extension"; // tells our own website where a visit came from

/** Names and titles are written by members: one plain line, nothing in it can become a link, a picture, HTML or a mention. */
export function plain(value, max = 120) {
  const line = String(value ?? "").replace(/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]+/gu, " ").replace(/\s+/g, " ").trim();
  const short = [...line].length > max ? `${[...line].slice(0, max - 3).join("").trimEnd()}...` : line;
  return short.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/[\\`*_{}[\]()#+!|~$]/g, "\\$&").replace(/@/g, "@\u200b").replace(/:\/\//g, ":\u200b//").replace(/www\./gi, "www\u200b.");
}

/** A path from our server -> a full address on our own site, or null. */
export function link(path) {
  if (typeof path !== "string" || !path.startsWith("/")) return null;
  let u;
  try {
    u = new URL(path, SITE);
  } catch {
    return null;
  }
  return u.origin === SITE ? `${SITE}${u.pathname.replace(/\(/g, "%28").replace(/\)/g, "%29")}?${TAG}` : null;
}

export function lines(show, answer, count) {
  const rows = Array.isArray(answer?.results) ? answer.results : [];
  const out = [];
  for (const r of rows) {
    if (out.length >= count) break;
    const url = link(show === "jobs" ? r?.path : r?.url);
    const name = plain(show === "jobs" ? r?.title : r?.name);
    if (!url || !name) continue;
    const about = plain(show === "jobs" ? r.company?.name : r.tagline);
    out.push(`- [${name}](${url})${about ? ` - ${about}` : ""}`);
  }
  return out;
}

/** The text with the part between the markers replaced. Throws when the markers are missing, doubled or the wrong way round. */
export function place(text, show, list) {
  const start = `<!-- zinn-hub-${show}:start -->`;
  const end = `<!-- zinn-hub-${show}:end -->`;
  const a = text.indexOf(start);
  const b = text.indexOf(end);
  if (a < 0 || b < a || text.indexOf(start, a + 1) >= 0 || text.indexOf(end, b + 1) >= 0) {
    throw new Error(`The file needs these two lines once, in this order: ${start} and ${end}`);
  }
  const nl = text.includes("\r\n") ? "\r\n" : "\n";
  return text.slice(0, a + start.length) + nl + list.join(nl) + nl + text.slice(b);
}

/** The file must lie inside the repository, also after following links. */
export function inside(root, file) {
  const base = realpathSync(root);
  const full = realpathSync(resolve(base, file));
  const rel = relative(base, full);
  if (!rel || rel.startsWith("..") || isAbsolute(rel) || rel.split(/[\\/]/)[0] === ".git") throw new Error("The file must be inside the repository.");
  return full;
}

export async function read(show, search) {
  const q = search.trim().slice(0, 80);
  const query = show === "jobs" ? (q ? { q } : { sort: "newest" })
    : { ...(q ? { q } : { period: "today", sort: "votes" }), size: "50", gambling: "0" }; // no gambling in anybody's README
  const url = `${SITE}/api/${show}/?${new URLSearchParams(query)}`;
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
      if (r.ok) return await r.json();
      if (r.status < 500 && r.status !== 429) throw Object.assign(new Error(`zinnhub.com answered ${r.status}`), { final: true });
      throw new Error(`zinnhub.com answered ${r.status}`);
    } catch (error) {
      if (error.final || attempt === 3) throw new Error(`The list could not be loaded: ${error.message}`);
      await new Promise((ok) => setTimeout(ok, attempt * Number(process.env.ZH_RETRY_MS ?? 5000)));
    }
  }
}

export async function main(env = process.env) {
  const input = (name, dflt) => (env[`INPUT_${name.toUpperCase()}`] ?? "").trim() || dflt;
  const show = input("show", "jobs");
  if (show !== "jobs" && show !== "launches") throw new Error("show must be jobs or launches");
  const count = Number(input("count", "5"));
  if (!Number.isInteger(count) || count < 1 || count > 20) throw new Error("count must be a whole number from 1 to 20");
  const file = inside(env.GITHUB_WORKSPACE || ".", input("file", "README.md"));
  const before = readFileSync(file, "utf8");
  place(before, show, []); // wrong markers are told before anything is loaded
  const list = lines(show, await read(show, input("search", "")), count);
  // Nothing found keeps the old list: an empty list in a README helps nobody.
  const after = list.length ? place(before, show, list) : before;
  if (after !== before) writeFileSync(file, after);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `changed=${after !== before}\n`);
  console.log(list.length ? `${list.length} ${show} listed, ${after === before ? "nothing changed" : "file updated"}.` : `No ${show} found, the file was left as it is.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main().catch((error) => {
    console.log(`::error::${String(error.message).replace(/[\r\n]+/g, " ")}`);
    process.exitCode = 1;
  });
}
