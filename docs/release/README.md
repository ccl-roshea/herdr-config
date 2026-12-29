# Releasing herdr-config

A release is a semver tag on `main` with a GitHub Release that carries one tarball,
`herdr-config-<version>.tar.gz` (the install layout is the table in the main `README.md`). `v0.1.0` is
stage 1; `v0.2.0` follows the move.

## The rule

- `main` may run ahead of the last release tag. Merging changes no host.
- A host changes only when `cfg`'s pin does: `cfg`'s `herdr` component pins a tag and the tarball's sha256.

## Order

1. The operator runs the form checklist: copy `docs/release/checklist.md` to
   `docs/release/checklists/<version>.md` on a branch, run `npm run window`, and tick each box as its line holds.
2. That branch merges into `main` by pull request.
3. The supervisor, on `main`, with a clean tree that equals `origin/main`, first runs the dry run, then the release:

   ```
   npm run release -- vX.Y.Z
   npm run release -- vX.Y.Z --release
   ```

The script refuses, with nothing made (no tag, no Release, no tarball), when the version is not `vX.Y.Z`, the
checkout is not on `main`, the tree is not clean, `main` differs from `origin/main`, the tag exists here or on
`origin`, `origin` is not a GitHub URL, the checklist record is missing, has an unticked box or fewer boxes than
the template, when any check in `npm test` fails or is skipped (the window smoke test included), or when the
branch, the clean tree or `HEAD` changed while the suite ran. On green it builds the tarball from
`git archive` of `HEAD` plus `dist/`, prints its sha256, and runs one `gh release create --repo <origin's owner/name>` that makes the tag and
the Release together, with the sha256 line first in the notes and notes generated from the merged pull requests.
It uses your own `gh` login; it never runs `git tag` or `git push`.

## Cleanup after a late failure

When `gh release create` fails after it started, the script prints the tag and the failure. Check GitHub, then:

```
gh release delete vX.Y.Z --yes --repo ccl-roshea/herdr-config
git push --delete origin vX.Y.Z
```

## Raising the pin in `cfg`

In `cfg`, set the `herdr` component's pin to the new tag and the sha256 the script printed (also the first line
of the Release notes). Then, on each host, follow "Upgrade" in `cfg`'s `components/herdr/README.md` (build the
package, `sudo pacman -S herdr-config`, `cfg sync`). `cfg sync` alone does not upgrade an installed `herdr-config`.

## Rollback

Put the previous tag and sha256 back in `cfg`'s pin. Known limit: `cfg sync` installs an Authored package only
when it is missing, so a raised or lowered pin alone changes nothing yet (osheari1/cfg#168).

## From v0.2.0: the Claude plugin version

From `v0.2.0` this repository ships the `herdr-recover` Claude plugin, in the marketplace `herdr-config`. Before the
release, check by hand that the plugin's version here and `cfg`'s declaration of it agree; the two change together
(FR11.7):

- [ ] `version` in `claude-marketplace/plugins/herdr-recover/.claude-plugin/plugin.json` (`1.0.0` at `v0.2.0`)
  equals the version on the `plugin` row of `cfg`'s `components/herdr/root/usr/share/cfg-claude/plugins.d/herdr.tsv`
  in the `cfg` change that raises the pin, and that row names `herdr-recover@herdr-config`.
- [ ] The `marketplace` row of that file is renamed to `herdr-config`, at the path where `cfg` links
  `claude-marketplace/` from the release.
