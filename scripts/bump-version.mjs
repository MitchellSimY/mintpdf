// Sets MintPDF's version everywhere it's recorded, commits, and tags the release.
//
//   npm run version:bump 2.0.1
//
// Then `git push && git push --tags` starts the release build (see RELEASING.md).
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const version = process.argv[2];

// Windows MSI installers only accept numeric pre-release labels, e.g. 2.1.0-1.
if (!/^\d+\.\d+\.\d+(-\d+)?$/.test(version ?? "")) {
  console.error("Usage: npm run version:bump <major.minor.patch>   (e.g. 2.0.1, or 2.1.0-1 for a pre-release)");
  process.exit(1);
}

const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
if (git("status", "--porcelain")) {
  console.error("Commit or stash your changes first, so the release commit only contains the version bump.");
  process.exit(1);
}

const edit = (file, change) => {
  const path = join(root, file);
  const before = readFileSync(path, "utf8");
  const after = change(before);
  if (after === before) throw new Error(`Version not found in ${file}`);
  writeFileSync(path, after);
};

const setJsonVersion = (text) => text.replace(/("version":\s*")[^"]+(")/, `$1${version}$2`);
edit("package.json", setJsonVersion);
edit("src-tauri/tauri.conf.json", setJsonVersion);
// package-lock.json records it twice: the top level and packages[""].
edit("package-lock.json", (t) =>
  t.replace(/("name": "mintpdf",\s*"version":\s*")[^"]+(")/g, `$1${version}$2`),
);
edit("src-tauri/Cargo.toml", (t) => t.replace(/^(version\s*=\s*")[^"]+(")/m, `$1${version}$2`));
edit("src-tauri/Cargo.lock", (t) => t.replace(/(name = "mintpdf"\r?\nversion = ")[^"]+(")/, `$1${version}$2`));

// Start a changelog section if there isn't one yet.
const changelog = join(root, "CHANGELOG.md");
const notes = readFileSync(changelog, "utf8");
if (!notes.includes(`## [${version}]`)) {
  const date = new Date().toISOString().slice(0, 10);
  writeFileSync(changelog, notes.replace("## [Unreleased]", `## [Unreleased]\n\n## [${version}] - ${date}`));
}

git("add", "-A");
git("commit", "-m", `Release v${version}`);
git("tag", `v${version}`);
console.log(`Version set to ${version}, committed and tagged v${version}.`);
console.log("Check CHANGELOG.md, then run: git push && git push --tags");
