// Vendored skills are copied unchanged from upstream (AGENTS.md). skills-lock.json records each
// one's source, revision and content hash; this script fails when a vendored skill differs from
// its locked content, so a local edit cannot slip in.
//
//   npm run skills:check   verify every locked skill (pre-push runs this)
//   npm run skills:lock    after copying a skill from upstream and setting its revision in
//                          skills-lock.json, record its new content hash

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

type LockedSkill = { source: string; revision: string; path: string; hash: string };
type Lock = { version: 1; skills: Record<string, LockedSkill> };

const root = join(import.meta.dirname, "..");
const lockPath = join(root, "skills-lock.json");
const write = process.argv.includes("--write");

/**
 * sha256 over a skill directory's files that git tracks or would track (sorted paths with their
 * working-tree contents): a new file counts before it is committed, while files git ignores, such
 * as macOS .DS_Store, never change the hash.
 */
function hashSkill(name: string): string | undefined {
  const dir = `.agents/skills/${name}/`;
  const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", dir], {
    cwd: root, encoding: "utf8",
  });
  const files = listed.split("\0").filter(Boolean).sort();
  if (files.length === 0) return undefined;
  const hash = createHash("sha256");
  for (const file of files) {
    hash.update(`${file.slice(dir.length)}\0`).update(readFileSync(join(root, file))).update("\0");
  }
  return hash.digest("hex");
}

const lock = JSON.parse(readFileSync(lockPath, "utf8")) as Lock;
const problems: string[] = [];
for (const [name, entry] of Object.entries(lock.skills)) {
  const hash = hashSkill(name);
  if (hash === undefined) problems.push(`${name}: locked, but .agents/skills/${name} is missing`);
  else if (write) entry.hash = hash;
  else if (hash !== entry.hash) {
    problems.push(`${name}: differs from ${entry.source}@${entry.revision.slice(0, 7)} (${entry.path})`);
  }
}

if (write && problems.length === 0) {
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
  console.log(`skills-lock.json: ${Object.keys(lock.skills).length} skills locked`);
} else if (problems.length) {
  console.error(problems.join("\n"));
  console.error(
    "\nVendored skills are updated from upstream, never edited here (AGENTS.md). Copy the skill from" +
    "\nits source, set the new revision in skills-lock.json, then run `npm run skills:lock`.",
  );
  process.exit(1);
} else {
  console.log(`skills-lock.json: ${Object.keys(lock.skills).length} vendored skills match`);
}
