"""Fetches general background sounds (AudioSet, balanced set) from its current parquet files
and writes them as 16 kHz mono WAV, the form the training code expects."""
import io, os, sys
import numpy as np, pyarrow.parquet as pq, soundfile as sf, scipy.io.wavfile, librosa
from huggingface_hub import hf_hub_download

out = "audioset_16k"
os.makedirs(out, exist_ok=True)
written = len(os.listdir(out))
for shard in sys.argv[1:]:
    path = hf_hub_download("agkphysics/AudioSet", f"data/bal_train/{shard}.parquet", repo_type="dataset", local_dir="audioset")
    table = pq.ParquetFile(path)
    for batch in table.iter_batches(batch_size=64, columns=["audio"]):
        for item in batch.column("audio").to_pylist():
            try:
                audio, rate = sf.read(io.BytesIO(item["bytes"]), dtype="float32", always_2d=True)
                mono = audio.mean(axis=1)
                if rate != 16000:
                    mono = librosa.resample(mono, orig_sr=rate, target_sr=16000)
                name = os.path.splitext(os.path.basename(item.get("path") or f"clip{written}"))[0]
                scipy.io.wavfile.write(os.path.join(out, f"{name}.wav"), 16000, (np.clip(mono, -1, 1) * 32767).astype(np.int16))
                written += 1
            except Exception as error:
                print("skipped one clip:", repr(error)[:120], file=sys.stderr)
    print(f"shard {shard}: {written} clips so far", flush=True)
    os.remove(path)
print("AUDIOSET-DONE", written)
