// The one publishing step (NFR3.2, NFR3.5, NFR3.9): `gh release create` makes the tag and the Release together at
// the checked commit, so no tag exists without its Release. gh uses the caller's own login; no token is passed.
// The notes start with the tarball's sha256 line; GitHub appends notes generated from the merged pull requests.

// repo: origin's "<owner>/<name>" (facts.mjs githubRepo), so gh never asks which remote to use.
export function publishArgs({ version, file, sha, sha256, previousTag, repo }) {
  return [
    "release",
    "create",
    version,
    file,
    "--target",
    sha,
    "--title",
    version,
    "--notes",
    `sha256: ${sha256}`,
    "--generate-notes",
    ...(previousTag ? ["--notes-start-tag", previousTag] : []),
    "--repo",
    repo,
  ];
}

// A failure after `gh release create` started (NFR3.6): the Release or its tag may exist. The script cleans up
// nothing itself; the supervisor checks and runs these.
export const lateFailureText = (version, failure, repo) =>
  [
    `release ${version}: FAILED after gh release create started: ${failure}`,
    `The tag ${version} or its Release may exist. Check on GitHub, then clean up with:`,
    `  gh release delete ${version} --yes --repo ${repo}`,
    `  git push --delete origin ${version}`,
  ].join("\n");
