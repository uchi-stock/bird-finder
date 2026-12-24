@dev-standards/CLAUDE.md

# bird-finder 固有のメモ

- 目的: 鳥について詳しくなること。声から特定する機能は、その手段の1つ（目的ではない）。鳴き声のオノマトペ・外見・行動・場所・季節から探せる野鳥図鑑の試作（フェーズ2）。機能を足すときは、「鳥に詳しくなれるか」を基準にする
- 構成: `frontend/`（Vite + React + TypeScript）と、共有地図のためだけのバックエンド`backend/`（AWS）。ログインなし。配信はGitHub Pages
- 判定ロジック: `frontend/src/domain/scoring.ts`（UI非依存の純粋関数）。鳥種データ: `frontend/src/data/species.json`
- 未入力は加点も減点もしない。スコアは確率として表示しない
- lintは、ESLint推奨ルール＋フックの依存配列＋複雑度（15）・sonarjs・ファイルサイズ（実効300行）、`--max-warnings 0`。例外は無い（#329で、一時的な除外をすべて解消した）。新しく足すコードも、この規約値で検査される。カバレッジ閾値は85
- 自動着手（GitHub Actions）の実行環境では、検査を`npm --prefix frontend run lint`の形で動かす。`cd`は使わない。許可が、この形に絞られているため。E2Eは動かさず、CIで確認する。許可する検査の一覧は、[`docs/auto-pickup.md`](docs/auto-pickup.md)を参照する
