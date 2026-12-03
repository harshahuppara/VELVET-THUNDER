"""
Trains a PyTorch CNN + BiLSTM + CTC (RxCRNN) handwritten prescription word recognizer
on RxHandBD-ML (4,463 Train / 1,115 Held-Out Test) and benchmarks raw CTC vs. clinical lexicon matching.
"""
import difflib
import json
import pathlib
import random
import time
import cv2
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, Dataset

ROOT = pathlib.Path(__file__).resolve().parent.parent
RX_DIR = ROOT / 'datasets' / 'RxHandBD-ML'
ARTIFACTS = ROOT / 'ml' / 'artifacts'
ARTIFACTS.mkdir(parents=True, exist_ok=True)

IMG_H = 32
IMG_W = 128
EPOCHS = 14
BATCH_SIZE = 64
SEED = 42

random.seed(SEED)
np.random.seed(SEED)
torch.manual_seed(SEED)


def levenshtein(a: str, b: str) -> int:
    m, n = len(a), len(b)
    dp = list(range(n + 1))
    for i in range(1, m + 1):
        prev = dp[0]
        dp[0] = i
        for j in range(1, n + 1):
            cur = dp[j]
            cost = 0 if a[i - 1] == b[j - 1] else 1
            dp[j] = min(dp[j] + 1, dp[j - 1] + 1, prev + cost)
            prev = cur
    return dp[n]


def preprocess_word_image(img_path: pathlib.Path, augment: bool = False) -> np.ndarray:
    data = np.frombuffer(img_path.read_bytes(), dtype=np.uint8)
    img = cv2.imdecode(data, cv2.IMREAD_GRAYSCALE)
    if img is None:
        return np.ones((IMG_H, IMG_W), dtype=np.float32)

    # Trim light borders and normalize contrast
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(4, 4))
    img = clahe.apply(img)

    if augment:
        alpha = random.uniform(0.85, 1.15)
        beta = random.uniform(-12, 12)
        img = np.clip(img.astype(np.float32) * alpha + beta, 0, 255).astype(np.uint8)
        if random.random() < 0.35:
            angle = random.uniform(-3.0, 3.0)
            h, w = img.shape
            M = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
            img = cv2.warpAffine(img, M, (w, h), borderValue=255)

    h, w = img.shape
    new_w = max(8, min(IMG_W, int(round(w * (IMG_H / max(1, h))))))
    resized = cv2.resize(img, (new_w, IMG_H), interpolation=cv2.INTER_AREA)
    canvas = np.full((IMG_H, IMG_W), 255, dtype=np.uint8)
    canvas[:, :new_w] = resized
    # Invert so ink is positive signal in [0, 1]
    norm = (255.0 - canvas.astype(np.float32)) / 255.0
    return norm


class RxWordDataset(Dataset):
    def __init__(self, df: pd.DataFrame, img_dir: pathlib.Path, char_to_idx: dict, augment: bool = False):
        self.samples = []
        self.img_dir = img_dir
        self.char_to_idx = char_to_idx
        self.augment = augment
        for _, row in df.iterrows():
            fname = str(row['Images']).strip()
            text = str(row['Text']).strip()
            if fname and text and text.lower() != 'nan' and (img_dir / fname).exists():
                encoded = [char_to_idx[c] for c in text if c in char_to_idx]
                if encoded:
                    self.samples.append((fname, text, encoded))

    def __len__(self):
        return len(self.samples)

    def __getitem__(self, idx):
        fname, text, encoded = self.samples[idx]
        arr = preprocess_word_image(self.img_dir / fname, augment=self.augment)
        return torch.from_numpy(arr).unsqueeze(0), torch.tensor(encoded, dtype=torch.long), text


def collate_fn(batch):
    imgs, targets, texts = zip(*batch)
    imgs = torch.stack(imgs, dim=0)
    lengths = torch.tensor([len(t) for t in targets], dtype=torch.long)
    targets_cat = torch.cat(targets, dim=0)
    return imgs, targets_cat, lengths, texts


class RxCRNN(nn.Module):
    def __init__(self, num_classes: int):
        super().__init__()
        self.cnn = nn.Sequential(
            nn.Conv2d(1, 32, 3, padding=1),
            nn.BatchNorm2d(32),
            nn.ReLU(inplace=True),
            nn.MaxPool2d((2, 2)),  # 16 x 64
            nn.Conv2d(32, 64, 3, padding=1),
            nn.BatchNorm2d(64),
            nn.ReLU(inplace=True),
            nn.MaxPool2d((2, 2)),  # 8 x 32
            nn.Conv2d(64, 128, 3, padding=1),
            nn.BatchNorm2d(128),
            nn.ReLU(inplace=True),
            nn.MaxPool2d((2, 1)),  # 4 x 32
            nn.Conv2d(128, 128, 3, padding=1),
            nn.BatchNorm2d(128),
            nn.ReLU(inplace=True),
            nn.MaxPool2d((4, 1)),  # 1 x 32
        )
        self.rnn = nn.LSTM(
            input_size=128,
            hidden_size=128,
            num_layers=2,
            bidirectional=True,
            batch_first=False,
            dropout=0.15,
        )
        self.fc = nn.Linear(256, num_classes)

    def forward(self, x):
        feat = self.cnn(x)  # B, 128, 1, W' (32)
        feat = feat.squeeze(2).permute(2, 0, 1)  # W', B, 128
        seq, _ = self.rnn(feat)
        logits = self.fc(seq)
        return logits.log_softmax(dim=2)


def greedy_ctc_decode(log_probs: torch.Tensor, idx_to_char: list):
    probs = log_probs.exp()
    best_vals, best_idxs = probs.max(dim=2)  # T, B
    T, B = best_idxs.shape
    results = []
    for b in range(B):
        chars = []
        confs = []
        prev = -1
        for t in range(T):
            idx = int(best_idxs[t, b])
            if idx != 0 and idx != prev:
                chars.append(idx_to_char[idx])
                confs.append(float(best_vals[t, b]))
            prev = idx
        word = ''.join(chars)
        conf = float(np.mean(confs)) if confs else 0.0
        results.append((word, conf))
    return results


def lexicon_correct(pred: str, vocab_lower_map: dict, vocab_keys: list) -> str:
    low = pred.lower().strip()
    if not low:
        return pred
    if low in vocab_lower_map:
        return vocab_lower_map[low]
    matches = difflib.get_close_matches(low, vocab_keys, n=1, cutoff=0.62)
    return vocab_lower_map[matches[0]] if matches else pred


def evaluate(model, loader, idx_to_char, vocab_lower_map, vocab_keys):
    model.eval()
    total = 0
    exact_raw = 0
    exact_ci = 0
    exact_lex = 0
    cer_raw_sum = 0.0
    cer_lex_sum = 0.0
    confs = []
    examples = []

    t0 = time.perf_counter()
    with torch.no_grad():
        for imgs, _, _, texts in loader:
            log_probs = model(imgs)
            preds = greedy_ctc_decode(log_probs, idx_to_char)
            for (pred_word, conf), gt in zip(preds, texts):
                total += 1
                confs.append(conf)
                lex_word = lexicon_correct(pred_word, vocab_lower_map, vocab_keys)
                if pred_word == gt:
                    exact_raw += 1
                if pred_word.lower() == gt.lower():
                    exact_ci += 1
                if lex_word.lower() == gt.lower():
                    exact_lex += 1
                cer_raw_sum += levenshtein(pred_word.lower(), gt.lower()) / max(1, len(gt))
                cer_lex_sum += levenshtein(lex_word.lower(), gt.lower()) / max(1, len(gt))
                if len(examples) < 15:
                    examples.append({
                        'ground_truth': gt,
                        'crnn_raw': pred_word,
                        'crnn_lexicon': lex_word,
                        'confidence': round(conf, 3),
                        'match_lexicon': lex_word.lower() == gt.lower(),
                    })
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return {
        'samples': total,
        'exact_raw_acc_pct': round(100.0 * exact_raw / max(1, total), 2),
        'exact_ci_acc_pct': round(100.0 * exact_ci / max(1, total), 2),
        'lexicon_acc_pct': round(100.0 * exact_lex / max(1, total), 2),
        'mean_cer_raw_pct': round(100.0 * cer_raw_sum / max(1, total), 2),
        'mean_cer_lex_pct': round(100.0 * cer_lex_sum / max(1, total), 2),
        'mean_confidence': round(float(np.mean(confs)) if confs else 0.0, 3),
        'avg_inference_ms_per_word': round(elapsed_ms / max(1, total), 2),
        'examples': examples,
    }


def main():
    train_df = pd.read_csv(RX_DIR / 'Train_Label.csv').dropna()
    test_df = pd.read_csv(RX_DIR / 'Test_Label.csv').dropna()

    # Build character vocabulary from training labels
    chars = sorted({c for txt in train_df['Text'].astype(str) for c in txt.strip()})
    idx_to_char = ['<BLANK>'] + chars
    char_to_idx = {c: i for i, c in enumerate(idx_to_char)}

    # Build prescription vocabulary (RxHandBD train words + chronic care drugs)
    vocab_words = list({str(t).strip() for t in train_df['Text'].astype(str) if str(t).strip()})
    chronic_drugs = [
        'Metformin', 'Glimepiride', 'Sitagliptin', 'Vildagliptin', 'Dapagliflozin',
        'Amlodipine', 'Telmisartan', 'Losartan', 'Atorvastatin', 'Rosuvastatin',
        'Aspirin', 'Clopidogrel', 'Insulin', 'Ramipril', 'Olmesartan',
    ]
    vocab_words.extend(chronic_drugs)
    vocab_lower_map = {w.lower(): w for w in vocab_words}
    vocab_keys = list(vocab_lower_map.keys())

    # 90% Train / 10% Validation split inside Train_Label.csv; Test_Label.csv stays 100% held-out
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

    print(f'Train={len(trn_ds)} | Val={len(val_ds)} | Held-out Test={len(tst_ds)} | Classes={len(idx_to_char)}')

    model = RxCRNN(len(idx_to_char))
    criterion = nn.CTCLoss(blank=0, zero_infinity=True)
    optimizer = torch.optim.AdamW(model.parameters(), lr=1.5e-3, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.OneCycleLR(
        optimizer, max_lr=3e-3, epochs=EPOCHS, steps_per_epoch=len(trn_loader)
    )

    history = []
    best_val_cer = 999.0
    t_start = time.time()

    for epoch in range(1, EPOCHS + 1):
        model.train()
        loss_sum = 0.0
        for imgs, targets, target_lens, _ in trn_loader:
            optimizer.zero_grad()
            log_probs = model(imgs)  # T, B, C
            T, B, _ = log_probs.shape
            input_lens = torch.full((B,), T, dtype=torch.long)
            loss = criterion(log_probs, targets, input_lens, target_lens)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 5.0)
            optimizer.step()
            scheduler.step()
            loss_sum += float(loss.item())

        avg_loss = loss_sum / max(1, len(trn_loader))
        val_metrics = evaluate(model, val_loader, idx_to_char, vocab_lower_map, vocab_keys)
        history.append({
            'epoch': epoch,
            'train_ctc_loss': round(avg_loss, 4),
            'val_cer_raw_pct': val_metrics['mean_cer_raw_pct'],
            'val_ci_acc_pct': val_metrics['exact_ci_acc_pct'],
            'val_lex_acc_pct': val_metrics['lexicon_acc_pct'],
        })
        print(
            f'Epoch {epoch:02d}/{EPOCHS} | loss={avg_loss:.4f} | '
            f'val_CER={val_metrics["mean_cer_raw_pct"]}% | '
            f'val_CI={val_metrics["exact_ci_acc_pct"]}% | '
            f'val_Lex={val_metrics["lexicon_acc_pct"]}%'
        )
        if val_metrics['mean_cer_raw_pct'] <= best_val_cer:
            best_val_cer = val_metrics['mean_cer_raw_pct']
            torch.save(model.state_dict(), ARTIFACTS / 'rx_crnn.pt')

    train_seconds = round(time.time() - t_start, 2)
    model.load_state_dict(torch.load(ARTIFACTS / 'rx_crnn.pt', map_location='cpu'))
    test_metrics = evaluate(model, tst_loader, idx_to_char, vocab_lower_map, vocab_keys)

    (ARTIFACTS / 'rx_vocab.json').write_text(
        json.dumps({'idx_to_char': idx_to_char, 'vocab_words': vocab_words}, indent=2)
    )
    summary = {
        'model_name': 'RxCRNN (4-Block CNN + 2-Layer BiLSTM + CTC Loss + Clinical Lexicon)',
        'dataset': 'RxHandBD-ML (Mendeley 10.17632/dsb5r6vskg.3)',
        'splits': {'train': len(trn_ds), 'val': len(val_ds), 'test': len(tst_ds)},
        'epochs': EPOCHS,
        'train_seconds': train_seconds,
        'history': history,
        'test_metrics': test_metrics,
    }
    (ARTIFACTS / 'rx_eval_metrics.json').write_text(json.dumps(summary, indent=2))
    print('FINAL TEST METRICS:', json.dumps({k: v for k, v in test_metrics.items() if k != 'examples'}, indent=2))


if __name__ == '__main__':
    main()
