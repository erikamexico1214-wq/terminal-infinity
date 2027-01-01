#!/bin/bash
# Rebuild everything that is baked: prop libraries first, then every room. Usage: PY="blender python" pipeline/bake_all.sh [draft|final] [room …]
# draft: 512 px, few samples, minutes. final: 1024 px, 96 samples. Rooms run one after another and use all cores.
# The rooms checked in were baked at 1024 px with 40 samples (the home with 110) and denoised: a third of the time, and hard to tell apart
# once clean_maps.py has taken out what the denoiser leaves in narrow strips. Needs numpy, scipy and Pillow next to bpy.
set -u; cd "$(dirname "$0")/.." || exit 1; mkdir -p .cache; PY=${PY:-python3}; mode=${1:-draft}; shift || true
rooms=${*:-hub gate_a gate_b transit junction bridge baggage dutyfree lounge security gate_inf jetway home}; bad=""; good=""
[ "$mode" = final ] && opt="--res 1024 --spp 96" || opt="--draft"
for r in $rooms; do
  s=$(date +%s); if STRICT_PROPS=1 $PY pipeline/build_module.py "$r" $opt --threads "${THREADS:-0}" > ".cache/bake_$r.log" 2>&1; then echo "$r ok $(( $(date +%s) - s ))s  $(grep -a -i 'walkable\|unknown prop\|missing' ".cache/bake_$r.log" | tail -2 | tr '\n' ' ')"; good="$good $r"; else echo "$r FAILED"; tail -5 ".cache/bake_$r.log"; bad="$bad $r"; fi
done; [ "$mode" = final ] && [ -n "$good" ] && $PY pipeline/clean_maps.py $good; [ -z "$bad" ] || { echo "failed:$bad"; exit 1; }
