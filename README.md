# Snap Trader AI Lite

A lightweight browser app inspired by Snap Trader AI.

Upload a screenshot of a stock chart and the app will:
- extract an approximate price path from the image,
- estimate trend direction,
- suggest a **bias** (long/short),
- generate normalized **entry**, **stop loss**, and **take profit** levels using a 1:2 risk/reward model.

> ⚠️ Educational tool only. Not financial advice.

## Run locally

```bash
python -m http.server 8000
```

Then open `http://localhost:8000`.

## Notes

- Best results come from clean chart screenshots with minimal UI clutter.
- Output levels are normalized (0-100 scale), intended for setup structure and risk logic.
- Always validate with your own strategy and market context.
