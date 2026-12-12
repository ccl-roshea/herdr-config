// The facts the release refusals read (NFR3.3, NFR3.4), gathered through an injected run(cmd, args) that
// returns {status, stdout, stderr, error}: argument arrays only, never a shell. `git fetch origin` comes first so
// origin/main and the remote tags are current; nothing here writes to the remote.

// Runs one command and returns its stdout; a command that cannot start or exits non-zero throws with its words.
export function must(run, cmd, args) {
  const r = run(cmd, args);
  const what = [cmd, ...args].join(" ");
  if (r.error) throw new Error(`${what} could not run: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${what} exited ${r.status}: ${String(r.stderr || r.stdout || "").trim()}`);
  return String(r.stdout ?? "");
}

const line = (s) => s.trim();

// origin's "<owner>/<name>" for a GitHub URL (https://github.com/o/n, git@github.com:o/n, ssh://git@github.com/o/n,
// each with or without .git); null for anything else, so gh is never left to pick a repository itself.
export function githubRepo(url) {
  const m = String(url ?? "").match(
    /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/,
  );
  return m ? `${m[1]}/${m[2]}` : null;
}

// The checkout's state, read before the suite and again after it: the branch, whether the tree is clean (git status
// leaves out git-ignored output such as dist/), and HEAD.
export function gatherState(run) {
  const git = (...args) => line(must(run, "git", args));
  return { branch: git("rev-parse", "--abbrev-ref", "HEAD"), clean: git("status", "--porcelain") === "", head: git("rev-parse", "HEAD") };
}

export function gatherFacts(version, run) {
  const git = (...args) => must(run, "git", args);
  git("fetch", "origin");
  const { branch, clean, head } = gatherState(run);
  const originMain = line(git("rev-parse", "origin/main"));
  const [ahead, behind] = line(git("rev-list", "--left-right", "--count", "HEAD...origin/main"))
    .split(/\s+/)
    .map(Number);
  const tagLocal = line(git("tag", "-l", version)) === version;
  const tagRemote = line(git("ls-remote", "--tags", "origin", `refs/tags/${version}`)) !== "";
  // no earlier tag is a non-zero exit, not an error: the first release
  const described = run("git", ["describe", "--tags", "--abbrev=0"]);
  const previousTag = described.status === 0 && line(String(described.stdout)) !== "" ? line(String(described.stdout)) : null;
  const origin = line(git("remote", "get-url", "origin"));
  return { branch, clean, head, originMain, ahead, behind, tagLocal, tagRemote, previousTag, origin, repo: githubRepo(origin) };
}
