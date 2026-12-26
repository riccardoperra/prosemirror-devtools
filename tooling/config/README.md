# Shared presets

These archives come from [riccardoperra/config at 230651cdf4283f24aacd034fe47094eda73a60eb](https://source.tanstack.com/@riccardoperra/config/commit/230651cdf4283f24aacd034fe47094eda73a60eb).
The packages have no npm releases yet. The lockfile records their integrity so contributors and CI can install them without a Source login.

## What runs

- [Oxlint](../../oxlint.config.ts) checks JavaScript, TypeScript, browser code and tests. The Solid and React rules follow the framework that owns each file. Two Preact components write to refs returned by `preact/hooks`. The React compiler’s immutability rule treats those refs as immutable, so the exception names only those two files.
- [ESLint](../../eslint.config.mjs) checks CSS and Angular templates. The examples declare literal palette values in their token files. The class name exceptions belong to ProseMirror and collaboration plugins.
- [Oxfmt](../../oxfmt.config.ts) formats the workspace with LF endings and preserves the order of side-effect imports.

All three tools use [the same generated and third-party paths](../ignored-paths.json). Run `pnpm test:tooling` to check accepted and rejected examples and formatting stability. Run `pnpm verify` for the whole workspace.

## Reproduce the packages

To reproduce them, run these commands at the repository root with Node 26 and pnpm 12.18.0.

```sh
out="$PWD/tooling/config"
scratch="$(mktemp -d)"
src repo clone riccardoperra/config "$scratch/config"
(
  cd "$scratch/config" || exit 1
  git switch --detach 230651cdf4283f24aacd034fe47094eda73a60eb
  pnpm install --frozen-lockfile
  for tool in oxlint oxfmt eslint; do
    pnpm --dir "packages/$tool-config" pack --out "$out/$tool-config.tgz"
  done
)
pnpm install --frozen-lockfile
```

For an upgrade, review the upstream changes and update both revision references.
Refresh the lockfile with `pnpm install --force` and run `pnpm verify`.
