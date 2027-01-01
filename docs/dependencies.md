# Dependencies, pinned versions and vendored skills

## Dependency updates

Dependabot updates npm packages and the workflows' actions. Each exception states its reason beside it:

| Exception | Where | What tells you that it can go |
| --- | --- | --- |
| A major we ignore | `.github/dependabot.yml` | `pnpm ignores:check` |
| A peer range we accept | `peerDependencyRules` in `pnpm-workspace.yaml` | `pnpm ignores:check` |
| A version forced past a declared range | `overrides` in `pnpm-workspace.yaml` | Nothing. The range is in the consumer's own `package.json`, not in the lockfile, so check it whenever Dependabot moves the consumer |

Write a new `uses:` line in a workflow as the others are: a commit, and its version in a comment.
Without the comment, Dependabot cannot tell which release the line holds.

## Node and pnpm

Dependabot moves neither version. `pnpm versions:check` compares both with upstream, and
`versions-freshness.yml` runs it weekly.

| To move | Change |
| --- | --- |
| Node | `.node-version`, and `engines.node` in both `package.json` files. Vercel reads the one in `apps/web`, because it reads no version file |
| pnpm | `packageManager` in the root `package.json`, and then the lockfile, because pnpm writes its own version and checksums into it. On a machine with no cache, the first install checks every locked package against npm's registry, about 1,000 requests in a few seconds |

## Vendored skills

`.claude/skills/` holds copies of skills from the upstreams in `SOURCES`, in `scripts/sync-skills.mjs`.

| Command | Does |
| --- | --- |
| `pnpm skills:check` | Report drift from the upstreams. Writes nothing, and exits 1 on any |
| `pnpm skills:sync` | Write the upstreams over ours |

`skills-freshness.yml` runs the sync weekly and opens a PR. We keep copies instead of installing
Vercel's Next.js plugin, because the plugin clones a repo of over 2GB for a few markdown files and pins
nothing.

| Trap | Detail |
| --- | --- |
| The fondue skill and the SDK can disagree | The skill names the `@frontify/fondue` version it was written for, and the SDK is whichever version `apps/web` has installed. Trust the SDK |
| The workflow may run only our own script | Its token can write. An installer from npm in the same job could use that token |
| The `check` it starts does not count | GitHub counts a job toward a required check only if certain events start the run: `push`, `pull_request`, `pull_request_review`, `pull_request_target`, `deployment` and `deployment_status`. A dispatch is not one of them |
