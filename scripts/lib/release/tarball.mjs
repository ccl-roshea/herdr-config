// The release asset (contract C1, NFR3.5): herdr-config-<version>.tar.gz, one top folder herdr-config-<version>/,
// holding `git archive` of the target commit plus the built dist/. dist/ goes in by name order with owner 0 and the
// commit's time, and gzip -n stores no name or time, so the same tree gives the same file list (and bytes). The
// sha256 is computed here, in node. GNU tar is assumed (--sort, --transform).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { must } from "./facts.mjs";

export const tarballName = (version) => `herdr-config-${version}.tar.gz`;

// The type files `herdr-app check` writes into each dist/mods/<mod>/ (the mod check runs there): not build output,
// not in C1, left out of the tarball.
export const HERDR_TYPE_FILES = ["gpui-kit.d.ts", "jsconfig.json"];

// root: the repository; sha: the commit to archive; dir: an empty temp folder the tarball is written in.
export function buildTarball({ root, version, sha, dir, run }) {
  if (!fs.existsSync(path.join(root, "dist"))) throw new Error(`${path.join(root, "dist")}/ is missing: the check suite builds it`);
  const prefix = `herdr-config-${version}/`;
  const tar = path.join(dir, `herdr-config-${version}.tar`);
  const time = must(run, "git", ["-C", root, "show", "-s", "--format=%ct", sha]).trim();
  must(run, "git", ["-C", root, "archive", "--format=tar", `--prefix=${prefix}`, "-o", tar, sha]);
  must(run, "tar", [
    "--append",
    "-f",
    tar,
    "-C",
    root,
    "--sort=name",
    "--owner=0",
    "--group=0",
    "--numeric-owner",
    `--mtime=@${time}`,
    `--transform=s,^,${prefix},`,
    ...HERDR_TYPE_FILES.map((f) => `--exclude=${f}`),
    "dist",
  ]);
  must(run, "gzip", ["-n", tar]);
  const file = path.join(dir, tarballName(version));
  return { file, sha256: crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex") };
}
