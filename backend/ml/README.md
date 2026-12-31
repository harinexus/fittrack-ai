# Food Classification ML Pipeline (Optional MobileNetV3 Training Reference)

FitTrack AI uses **Gemini Vision (`google-genai`)** cross-matched against the verified PostgreSQL `food_items` database for out-of-the-box food photo assistance, because no local labeled Indian food image dataset is bundled in this repository.

If you collect or download a labeled dataset (for example, Indian Food Images / Food-101 subset with folders for `idli`, `dosa`, `pongal`, `sambar`, `chapati`, `parotta`, `upma`, etc.) and want to train and evaluate a custom **MobileNetV3** classifier for your final-year CSE thesis experiments, use [`train_food_mobilenetv3.py`](train_food_mobilenetv3.py).

## 1. Dataset Folder Structure
```text
dataset/
├── train/
│   ├── idli/
│   ├── plain_dosa/
│   ├── pongal/
│   └── ...
├── val/
│   └── ...
└── test/
    └── ...
```

## 2. Training & Evaluation Pipeline
1. **Preprocessing:** Resize images to `224x224`, random horizontal flip + color jitter on `train/`, ImageNet channel normalization (`mean=[0.485, 0.456, 0.406]`, `std=[0.229, 0.224, 0.225]`).
2. **Architecture:** `torchvision.models.mobilenet_v3_small` pretrained on ImageNet with a replaced classifier head matching `num_classes`.
3. **Validation & Testing:** Track validation cross-entropy loss and accuracy each epoch, save best checkpoint (`mobilenetv3_food.pt`), and evaluate **Top-1 Accuracy**, **Precision**, **Recall**, and **Macro F1-Score** on the held-out `test/` split.

## 3. Running Training (When PyTorch & Dataset Are Supplied)
```powershell
pip install torch torchvision scikit-learn
python ml/train_food_mobilenetv3.py --data-dir path/to/dataset --epochs 10 --output ml/mobilenetv3_food.pt
```
