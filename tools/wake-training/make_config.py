"""Writes the training configuration for one wake phrase, starting from openWakeWord's example."""
import sys, yaml
name, phrase, n_samples, steps = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
negatives = sys.argv[5].split("|") if len(sys.argv) > 5 and sys.argv[5] else []
config = yaml.safe_load(open("openwakeword/examples/custom_model.yml"))
config.update({
    "model_name": name,
    "target_phrase": [phrase],
    "custom_negative_phrases": negatives,
    "n_samples": n_samples,
    "n_samples_val": max(1000, n_samples // 10),
    "steps": steps,
    "tts_batch_size": 25,  # the laptop GPU has 4 GB
    "piper_sample_generator_path": "./psg",
    "output_dir": "./out",
    "rir_paths": ["./mit_rirs"],
    "background_paths": ["./audioset_16k", "./fma"],
    "background_paths_duplication_rate": [1, 1],
    "false_positive_validation_data_path": "./validation_set_features.npy",
    "feature_data_files": {"ACAV100M_sample": "./openwakeword_features_ACAV100M_2000_hrs_16bit.npy"},
})
yaml.safe_dump(config, open(f"{name}.yaml", "w"))
print(open(f"{name}.yaml").read())
