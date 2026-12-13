"""Fetches the room echoes and background sounds that training mixes into the synthetic speech.
Follows openWakeWord's automatic_model_training notebook, with more background audio than its demo."""
import os, sys, tarfile, urllib.request
from pathlib import Path
import numpy as np
import scipy.io.wavfile
import datasets
from tqdm import tqdm

def save(path, audio, rate=16000):
    scipy.io.wavfile.write(path, rate, (np.clip(audio, -1, 1) * 32767).astype(np.int16))

def rirs(out="mit_rirs"):
    if os.path.isdir(out) and len(os.listdir(out)) > 200:
        return print("rirs: already present")
    os.makedirs(out, exist_ok=True)
    data = datasets.load_dataset("davidscripka/MIT_environmental_impulse_responses", split="train", streaming=True)
    for row in tqdm(data, desc="rirs"):
        name = row["audio"]["path"].split("/")[-1]
        save(os.path.join(out, name), row["audio"]["array"], 16000)

def fma(out="fma", hours=6):
    if os.path.isdir(out) and len(os.listdir(out)) >= hours * 120 - 5:
        return print("fma: already present")
    os.makedirs(out, exist_ok=True)
    data = datasets.load_dataset("rudraml/fma", name="small", split="train", streaming=True)
    data = iter(data.cast_column("audio", datasets.Audio(sampling_rate=16000)))
    for _ in tqdm(range(hours * 3600 // 30), desc="fma"):
        row = next(data)
        name = row["audio"]["path"].split("/")[-1].replace(".mp3", ".wav")
        save(os.path.join(out, name), row["audio"]["array"], 16000)

def audioset(out="audioset_16k", parts=("bal_train09", "bal_train08")):
    if os.path.isdir(out) and len(os.listdir(out)) > 1500:
        return print("audioset: already present")
    os.makedirs("audioset", exist_ok=True)
    os.makedirs(out, exist_ok=True)
    for part in parts:
        tar = f"audioset/{part}.tar"
        if not os.path.exists(tar):
            url = f"https://huggingface.co/datasets/agkphysics/AudioSet/resolve/main/data/{part}.tar"
            print("downloading", url)
            urllib.request.urlretrieve(url, tar)
        with tarfile.open(tar) as archive:
            # Only plain files inside the audioset folder are extracted.
            members = [m for m in archive.getmembers() if m.isfile() and not m.name.startswith(("/", "..")) and ".." not in m.name]
            archive.extractall("audioset", members=members)
    files = [str(p) for p in Path("audioset/audio").glob("**/*.flac")]
    data = datasets.Dataset.from_dict({"audio": files}).cast_column("audio", datasets.Audio(sampling_rate=16000))
    for row in tqdm(data, desc="audioset"):
        name = row["audio"]["path"].split("/")[-1].replace(".flac", ".wav")
        save(os.path.join(out, name), row["audio"]["array"], 16000)

if __name__ == "__main__":
    for step in (rirs, fma, audioset):
        try:
            step()
        except Exception as error:  # one missing source should not stop the others
            print(f"FAILED {step.__name__}: {error!r}", file=sys.stderr)
    for folder in ("mit_rirs", "fma", "audioset_16k"):
        print(folder, len(os.listdir(folder)) if os.path.isdir(folder) else 0)
