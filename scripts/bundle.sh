#!/bin/sh
# Changed by herdr-config from CAO v2.6.0 examples/herdr-app-cao-window: bundle_one and bundle_mod taken out of install.sh into their own script; bundle_mod takes an explicit file list.
# Usage: bundle.sh FILE... : prints the bundle of the given .js files, in the order given, on stdout.
# The caller (scripts/build.mjs) passes lib/*.js, then the mod's other .js files, then its main.js, each
# group sorted by byte order, so the result does not depend on the shell's glob order or the locale.
set -eu

# bundle_mod FILE...: bundle mode (all of a mod's code in one file). The shared modules first, then the mod folder's other .js
# files, then main.js. Relative imports (also multi-line ones, also `import "x"`) are dropped, the
# "export " keyword of a declaration is removed and `export { ... };` lists are removed. Imports of the
# host (herdr, gpui-kit) stay, and an ES import may sit anywhere at the top level. A line that starts
# with `import ` inside a template string would be dropped too, so the templates use `from x import y`.
bundle_one() {
    awk -v q="'" '
        function complete(s,   re) {
            re = "(from|import)[ ]*[\"" q "][^\"" q "]*[\"" q "][ ]*;?[ ]*$"
            return s ~ re
        }
        function relative(s,   re) {
            re = "[\"" q "]\\.\\.?/[^\"" q "]*[\"" q "][ ]*;?[ ]*$"
            return s ~ re
        }
        BEGIN { re_import = "^import[ {\"" q "]" }
        $0 ~ re_import {
            stmt = $0
            while (!complete(stmt) && (getline more) > 0) stmt = stmt "\n" more
            if (!relative(stmt)) print stmt
            next
        }
        /^export[ ]*\{[^}]*\}[ ]*;?[ ]*$/ { next }
        { line = $0; if (line ~ /^export (async function|function|const|let|class) /) sub(/^export /, "", line); print line }
    ' "$1"
}
bundle_mod() {
    for f in "$@"; do bundle_one "$f"; done
    return 0
}

[ "$#" -gt 0 ] || { echo "bundle.sh: no files given" >&2; exit 2; }
for f in "$@"; do [ -f "$f" ] || { echo "bundle.sh: not a file: $f" >&2; exit 2; }; done
bundle_mod "$@"
