#!/usr/bin/env bash
# Trains one wake phrase end to end: synthesise speech, mix in noise, train, export ONNX.
# usage: train_phrase.sh <model_name> "<phrase>" <n_samples> <steps> ["neg one|neg two"]
set -euo pipefail
cd "$(dirname "$0")"
PY=.venv/bin/python
$PY make_config.py "$1" "$2" "$3" "$4" "${5:-}" > /dev/null
for stage in generate_clips augment_clips train_model; do
  echo "=== $1: $stage $(date +%H:%M:%S)"
  $PY openwakeword/openwakeword/train.py --training_config "$1.yaml" --$stage
done
ls -la "out/$1.onnx"
echo "=== $1: finished $(date +%H:%M:%S)"
