# Wake-phrase training scripts

These are the scripts used to train SmartFlow's wake-phrase models on a Linux machine with an
NVIDIA GPU. They wrap [openWakeWord](https://github.com/dscripka/openWakeWord)'s own training
code. They are kept here so the models can be retrained; they are not part of the extension.

Training needs about 25 GB of disk, mostly one file of pre-computed negative examples, and a
few hours of GPU time per phrase. Run it in a folder outside this repository.

```bash
mkdir ~/smartflow-wake-training && cd ~/smartflow-wake-training
cp /path/to/SmartFlow/tools/wake-training/* .

# An isolated Python 3.10 environment (uv: https://docs.astral.sh/uv/)
uv venv --python 3.10 .venv
uv pip install --python .venv/bin/python "numpy<2" torch==2.1.2 torchaudio==2.1.2 piper-phonemize \
  webrtcvad-wheels mutagen==1.47.0 torchinfo==1.8.0 torchmetrics==1.2.0 speechbrain==0.5.14 \
  audiomentations==0.33.0 torch-audiomentations==0.11.0 acoustics==0.2.6 pronouncing==0.2.0 \
  datasets==2.14.6 deep-phonemizer==0.0.19 onnx onnxruntime pyyaml tqdm scipy scikit-learn requests \
  soundfile librosa "setuptools<81" pyarrow==14.0.2 fsspec==2023.10.0 "huggingface_hub<0.24"

# Training code, the speech generator at the version that code expects, and its voice
git clone --depth 1 https://github.com/dscripka/openWakeWord openwakeword
uv pip install --python .venv/bin/python --no-deps -e ./openwakeword
git clone https://github.com/rhasspy/piper-sample-generator psg && git -C psg checkout v2.0.0
curl -L -o psg/models/en_US-libritts_r-medium.pt \
  https://github.com/rhasspy/piper-sample-generator/releases/download/v2.0.0/en_US-libritts_r-medium.pt

# The two shared feature models, copied from this repository
mkdir -p openwakeword/openwakeword/resources/models
cp /path/to/SmartFlow/public/wake/{melspectrogram,embedding_model}.onnx openwakeword/openwakeword/resources/models/

# Training data
H=https://huggingface.co/datasets/davidscripka/openwakeword_features/resolve/main
curl -L -O $H/validation_set_features.npy
curl -L -O $H/openwakeword_features_ACAV100M_2000_hrs_16bit.npy      # 16.5 GB
.venv/bin/python prepare_data.py                                      # room echoes and music
.venv/bin/python prepare_audioset.py 00 01 02 03 04 05 06 07          # general background sound

# Train: name, phrase as it sounds, number of synthetic clips, training steps, near-miss phrases
./train_phrase.sh hey_smartflow "hey smart flow" 30000 40000 "smart|flow|hey smart|smart phone"
./train_phrase.sh hey_flow "hey flow" 40000 50000 "flow|hey|hey flo|hey floor|workflow|overflow"
```

Each run writes `out/<name>.onnx`. The run ends with an error about `onnx_tf`: that is the
optional conversion to another format, which SmartFlow does not use, and can be ignored.

Things learned the hard way:

- Too few training steps gives a model that never fires. 3,000 steps scored every clip 0.003;
  10,000 steps on the same data scored the phrase 0.85.
- `webrtcvad` needs a C compiler to install; `webrtcvad-wheels` is the same module prebuilt.
- `datasets==2.14.6` needs `pyarrow` 14 or older.
- AudioSet on Hugging Face is now parquet files, not the `.tar` the openWakeWord notebook downloads;
  `prepare_audioset.py` reads the new form.

Install and check the result as described in `docs/train-wake-phrase.md`.
