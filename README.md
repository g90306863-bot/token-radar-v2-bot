# token-radar-v2-bot

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/g90306863-bot/token-radar-v2-bot/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/g90306863-bot/token-radar-v2-bot/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar ranks pre-token DeFi protocols by a transparent implied-value estimate built from the supplied snapshot. It includes watchlist coverage and separates protocols with a live token into a comparison summary.

The estimate starts with protocol TVL and a median market-cap-to-TVL multiple from live-token comparables. A dampened 7-day growth factor, operating-age factor, chain factor, and category risk factor adjust that baseline. Category medians require at least three comparables; otherwise the global median applies. This is a relative research signal, not a forecast or promise of an airdrop.

Run with Node 22 or newer:

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json
```

Open the dashboard at `out/dashboard/index.html`; its data is written to `out/data.js`. The builder also writes `out/board.json`. A dossier is written when at least three valid screenshots are present in `screenshots/`.

Snapshot fields record whether a token symbol or Gecko ID is present. “Records no token” is not proof that a protocol has no token. Research every protocol independently; no participation or reward is guaranteed.

<sub>Explore make.fun: https://make.fun/?ref=5jpa7t59</sub>
