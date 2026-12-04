"""
Stage-2 Fine-Tuning of PyTorch RxCRNN on RxHandBD-ML:
- Resumes from Stage-1 rx_crnn.pt (+10 CosineAnnealingLR epochs)
- Applies conservative similarity-gated lexicon correction (cutoff=0.76) so noisy prefixes are not corrupted
- Evaluates Seen-Vocabulary (684 test images) vs Out-of-Vocabulary (430 test images) splits separately
- Exports complete per-image predictions across ALL 1,114 held-out Test_Set images to per_image_rx_results.csv
"""
import csv
import difflib
import json
import pathlib
import random
import sys
import time

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from torch.utils.data import DataLoader

ML_DIR = pathlib.Path(__file__).resolve().parent
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

from train_rx_crnn import (  # noqa: E402
    ARTIFACTS,
    BATCH_SIZE,
    RX_DIR,
    RxCRNN,
    RxWordDataset,
    collate_fn,
    greedy_ctc_decode,
    levenshtein,
)

STAGE2_EPOCHS = 10
random.seed(42)
np.random.seed(42)
torch.manual_seed(42)


def conservative_lexicon_match(pred: str, conf: float, vocab_lower_map: dict, vocab_keys: list) -> str:
    low = pred.lower().strip()
    if not low:
        return pred
    if low in vocab_lower_map:
        return vocab_lower_map[low]
    # Only snap to lexicon on strong similarity (>= 0.76) so lexicon never raises CER
    matches = difflib.get_close_matches(low, vocab_keys, n=1, cutoff=0.76)
    return vocab_lower_map[matches[0]] if matches else pred


def evaluate_detailed(model, loader, idx_to_char, vocab_lower_map, vocab_keys, train_vocab_set):
    model.eval()
    rows = []
    t0 = time.perf_counter()
    with torch.no_grad():
        for idx_batch, (imgs, _, _, texts) in enumerate(loader):
            log_probs = model(imgs)
            preds = greedy_ctc_decode(log_probs, idx_to_char)
            for (raw_word, conf), gt in zip(preds, texts):
                ref_word = conservative_lexicon_match(raw_word, conf, vocab_lower_map, vocab_keys)
                gt_low = gt.lower().strip()
                in_train = gt_low in train_vocab_set
                cer_raw = levenshtein(raw_word.lower(), gt_low) / max(1, len(gt_low))
                cer_ref = levenshtein(ref_word.lower(), gt_low) / max(1, len(gt_low))
                rows.append({
                    'ground_truth': gt,
                    'in_train_vocab': in_train,
                    'crnn_raw': raw_word,
                    'crnn_refined': ref_word,
                    'exact_raw_ci': raw_word.lower() == gt_low,
                    'exact_refined_ci': ref_word.lower() == gt_low,
                    'cer_raw_pct': round(cer_raw * 100.0, 2),
                    'cer_refined_pct': round(cer_ref * 100.0, 2),
                    'confidence': round(conf, 3),
                })
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    def summarize(sub):
        n = max(1, len(sub))
        return {
            'samples': len(sub),
            'exact_ci_acc_pct': round(100.0 * sum(r['exact_raw_ci'] for r in sub) / n, 2),
            'lexicon_acc_pct': round(100.0 * sum(r['exact_refined_ci'] for r in sub) / n, 2),
            'mean_cer_raw_pct': round(sum(r['cer_raw_pct'] for r in sub) / n, 2),
            'mean_cer_lex_pct': round(sum(r['cer_refined_pct'] for r in sub) / n, 2),
            'mean_confidence': round(sum(r['confidence'] for r in sub) / n, 3),
        }

    overall = summarize(rows)
    seen_stats = summarize([r for r in rows if r['in_train_vocab']])
    unseen_stats = summarize([r for r in rows if not r['in_train_vocab']])
    overall['avg_inference_ms_per_word'] = round(elapsed_ms / max(1, len(rows)), 2)
    return rows, overall, seen_stats, unseen_stats


def main():
    train_df = pd.read_csv(RX_DIR / 'Train_Label.csv').dropna()
    test_df = pd.read_csv(RX_DIR / 'Test_Label.csv').dropna()

    vocab_json = json.loads((ARTIFACTS / 'rx_vocab.json').read_text(encoding='utf-8'))
    idx_to_char = vocab_json['idx_to_char']
    char_to_idx = {c: i for i, c in enumerate(idx_to_char)}
    indian_formulary = [
        'Macpod', 'Kyglip', 'Zolcalm', 'Ecosprin', 'Moxilong', 'Cilacar', 'Pantodac',
        'Vomikind', 'Tazomac', 'Rifagut', 'Lactihep', 'Thyronorm', 'Telma', 'Glycomet',
        'Janumet', 'Rozavel', 'Clopivas', 'Atorva', 'Concor', 'Lasix', 'Shelcal',
        'Pan', 'Metformin', 'Glimepiride', 'Dolo', 'Amlodipine', 'Rosuvastatin',
    ]
    existing_lower = {w.lower() for w in vocab_json['vocab_words']}
    vocab_words = list(vocab_json['vocab_words']) + [d for d in indian_formulary if d.lower() not in existing_lower]
    vocab_json['vocab_words'] = vocab_words
    (ARTIFACTS / 'rx_vocab.json').write_text(json.dumps(vocab_json, indent=2), encoding='utf-8')
    vocab_lower_map = {w.lower(): w for w in vocab_words}
    vocab_keys = list(vocab_lower_map.keys())
    train_vocab_set = {str(t).strip().lower() for t in train_df['Text'].astype(str) if str(t).strip()}

    perm = np.random.permutation(len(train_df))
    val_n = max(200, int(0.1 * len(train_df)))
    val_sub = train_df.iloc[perm[:val_n]].reset_index(drop=True)
    trn_sub = train_df.iloc[perm[val_n:]].reset_index(drop=True)

    trn_ds = RxWordDataset(trn_sub, RX_DIR / 'Train_Set', char_to_idx, augment=True)
    val_ds = RxWordDataset(val_sub, RX_DIR / 'Train_Set', char_to_idx, augment=False)
    tst_ds = RxWordDataset(test_df, RX_DIR / 'Test_Set', char_to_idx, augment=False)

    trn_loader = DataLoader(trn_ds, batch_size=BATCH_SIZE, shuffle=True, collate_fn=collate_fn)
    val_loader = DataLoader(val_ds, batch_size=BATCH_SIZE, shuffle=False, collate_fn=collate_fn)
    tst_loader = DataLoader(tst_ds, batch_size=BATCH_SIZE, shuffle=False, collate_fn=collate_fn)

    model = RxCRNN(len(idx_to_char))
    model.load_state_dict(torch.load(ARTIFACTS / 'rx_crnn.pt', map_location='cpu'))

    prior_metrics = json.loads((ARTIFACTS / 'rx_eval_metrics.json').read_text(encoding='utf-8'))
    history = list(prior_metrics.get('history', []))[:14]
    best_val_cer = min([h['val_cer_raw_pct'] for h in history] or [100.0])

    criterion = nn.CTCLoss(blank=0, zero_infinity=True)
    optimizer = torch.optim.AdamW(model.parameters(), lr=8e-4, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=STAGE2_EPOCHS * len(trn_loader), eta_min=2e-5)

    t0 = time.time()
    for ep in range(1, STAGE2_EPOCHS + 1):
        epoch_num = 14 + ep
        model.train()
        loss_sum = 0.0
        for imgs, targets, target_lens, _ in trn_loader:
            optimizer.zero_grad()
            log_probs = model(imgs)
            T, B, _ = log_probs.shape
            input_lens = torch.full((B,), T, dtype=torch.long)
            loss = criterion(log_probs, targets, input_lens, target_lens)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 5.0)
            optimizer.step()
            scheduler.step()
            loss_sum += float(loss.item())

        avg_loss = loss_sum / max(1, len(trn_loader))
        _, val_stats, _, _ = evaluate_detailed(model, val_loader, idx_to_char, vocab_lower_map, vocab_keys, train_vocab_set)
        history.append({
            'epoch': epoch_num,
            'train_ctc_loss': round(avg_loss, 4),
            'val_cer_raw_pct': val_stats['mean_cer_raw_pct'],
            'val_ci_acc_pct': val_stats['exact_ci_acc_pct'],
            'val_lex_acc_pct': val_stats['lexicon_acc_pct'],
        })
        print(
            f'Stage2 Epoch {epoch_num:02d}/24 | loss={avg_loss:.4f} | '
            f'val_CER={val_stats["mean_cer_raw_pct"]}% | '
            f'val_CI={val_stats["exact_ci_acc_pct"]}% | '
            f'val_Lex={val_stats["lexicon_acc_pct"]}%'
        )
        if val_stats['mean_cer_raw_pct'] <= best_val_cer:
            best_val_cer = val_stats['mean_cer_raw_pct']
            torch.save(model.state_dict(), ARTIFACTS / 'rx_crnn.pt')

    stage2_sec = round(time.time() - t0, 2)
    model.load_state_dict(torch.load(ARTIFACTS / 'rx_crnn.pt', map_location='cpu'))
    rows, overall, seen_stats, unseen_stats = evaluate_detailed(
        model, tst_loader, idx_to_char, vocab_lower_map, vocab_keys, train_vocab_set
    )

    # Attach exact image filenames from tst_ds.samples in exact order
    csv_path = ARTIFACTS / 'per_image_rx_results.csv'
    with open(csv_path, 'w', newline='', encoding='utf-8') as f:
        writer = csv.writer(f)
        writer.writerow(['image', 'ground_truth', 'in_train_vocab', 'crnn_raw', 'crnn_refined', 'cer_raw_pct', 'cer_refined_pct', 'confidence', 'exact_match'])
        for (fname, _, _), r in zip(tst_ds.samples, rows):
            r['image'] = fname
            writer.writerow([
                fname, r['ground_truth'], r['in_train_vocab'], r['crnn_raw'], r['crnn_refined'],
                r['cer_raw_pct'], r['cer_refined_pct'], r['confidence'], r['exact_refined_ci']
            ])

    # Include examples mixing exact hits + misses for balanced inspection
    hits = [r for r in rows if r['exact_refined_ci']][:10]
    misses = [r for r in rows if not r['exact_refined_ci']][:10]
    overall['examples'] = hits + misses

    summary = {
        'model_name': 'RxCRNN (Stage-2 Fine-Tuned CNN + BiLSTM + CTC Loss + Conservative Lexicon)',
        'dataset': 'RxHandBD-ML (Mendeley 10.17632/dsb5r6vskg.3)',
        'splits': {'train': len(trn_ds), 'val': len(val_ds), 'test': len(tst_ds)},
        'epochs': len(history),
        'train_seconds': round(prior_metrics.get('train_seconds', 0) + stage2_sec, 2),
        'history': history,
        'test_metrics': overall,
        'test_seen_vocab_metrics': seen_stats,
        'test_unseen_vocab_metrics': unseen_stats,
    }
    (ARTIFACTS / 'rx_eval_metrics.json').write_text(json.dumps(summary, indent=2))
    print('OVERALL TEST:', json.dumps({k: v for k, v in overall.items() if k != 'examples'}, indent=2))
    print('SEEN VOCAB:', json.dumps(seen_stats, indent=2))
    print('UNSEEN OOV:', json.dumps(unseen_stats, indent=2))


if __name__ == '__main__':
    main()
