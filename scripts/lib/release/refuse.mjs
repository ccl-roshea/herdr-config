// The release refusals that touch nothing (NFR3.3, NFR3.4): pure checks over the version and the facts
// facts.mjs gathered. Each returns the reasons to refuse, one line each; an empty list means go on.

export const VERSION = /^v\d+\.\d+\.\d+$/;

export const versionProblem = (version) =>
  typeof version === "string" && VERSION.test(version) ? null : `version ${JSON.stringify(version ?? "")} is not vX.Y.Z (e.g. v0.1.0)`;

const commits = (n) => `${n} commit${n === 1 ? "" : "s"}`;

function syncProblem({ head, originMain, ahead, behind }) {
  if (head === originMain) return null;
  if (ahead > 0 && behind > 0) return `HEAD and origin/main have diverged (${ahead} ahead, ${behind} behind): release only origin/main`;
  if (ahead > 0) return `HEAD is ${commits(ahead)} ahead of origin/main: release only what origin/main holds`;
  if (behind > 0) return `HEAD is ${commits(behind)} behind origin/main: pull first`;
  return `HEAD ${head} is not origin/main ${originMain}`;
}

export function refusals(version, facts) {
  return [
    facts.branch === "main" ? null : `not on main (on ${facts.branch})`,
    facts.clean ? null : "the working tree is not clean (git status --porcelain lists changes)",
    syncProblem(facts),
    facts.tagLocal ? `tag ${version} exists locally` : null,
    facts.tagRemote ? `tag ${version} exists on origin` : null,
    facts.repo ? null : `origin ${facts.origin} is not a GitHub URL (https://github.com/<owner>/<name> or git@github.com:<owner>/<name>)`,
  ].filter(Boolean);
}

// The suite takes minutes: the checkout read again after it must be the one checked before, or dist/ and the tagged
// commit could differ.
export const driftProblems = (before, now) =>
  [
    now.branch === before.branch ? null : `after the suite: the branch is ${now.branch}, not ${before.branch}`,
    now.clean ? null : "after the suite: the working tree is not clean (git status --porcelain lists changes)",
    now.head === before.head ? null : `after the suite: HEAD moved from ${before.head} to ${now.head}`,
  ].filter(Boolean);
