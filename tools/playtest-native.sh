#!/usr/bin/env bash
# tools/playtest-native.sh NAME — plays tests/playtest/NAME.play (the real UI, offscreen, in the game's
# native runtime) on the cluster and fetches the `save` screenshots to out/playtest/NAME (path printed).
set -euo pipefail
n="$1"; cd "$(dirname "$0")/.."
export K3S_CPU=${K3S_CPU:-2} K3S_MEM=${K3S_MEM:-6Gi}
exec ~/games/tools/k3s-game.sh skybound-spring --host ${K3S_HOST:-hd-2} \
  --cmd "mkdir -p out/playtest/$n; STARHERMIT_RENDER_CHECK_PNG=out/playtest/$n \$STARHERMIT . --render-check --no-motion-blur --guest --script tests/playtest/$n.play" \
  --fetch "out/playtest/$n"
