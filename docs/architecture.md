# 構成（ディレクトリの責務と依存の向き）

「とりのめ」の構成をまとめる。画面と振る舞いは[`specification.md`](specification.md)、技術の選定の経緯は、[README](../README.md)の「技術構成の判断」を参照する。

## 全体

- `frontend/`: Vite・React・TypeScriptで作る、PWA。GitHub Pagesで配信する
- `backend/`: 共有の地図と、任意ログインの確認のためのバックエンド。AWS（API Gateway・Lambda・DynamoDB）
- `dev-standards/`: 開発共通の規約（Gitのsubmodule）。CIの共通部品と、規約のファイルを持つ

## frontend/src のディレクトリ

- `domain/`: 画面に依存しない、純粋な関数と型。判定・採点・位置のぼかし・クイズの出題・物語の組み立てなど。単体テストが、いちばん厚い
- `components/`: 画面の部品（React）。`domain/`と`hooks/`を使う
- `hooks/`: 画面から使う、状態や副作用のまとまり（音声の再生・クイズの鳴き声など）
- `data/`: 鳥種のデータ（`species.json`）と、写真・切り出し範囲・鳴き声のデータ。昆虫のデータ（`insects.json`ほか）は、画面には未接続。コードを含まない
- `shared/`: 画面に依存しない、小さな共通の部品（ビルド時刻の整形など）
- 直下のファイルは、3種類に分かれる
  - アプリの入口: `main.tsx`・`App.tsx`
  - 外部とのやり取り: `api.ts`・`photo.ts`・`callAudio.ts`・`googleMaps.ts`・`googleSignIn.ts`・`location.ts`
  - 端末内の保存: `storage.ts`

## 依存の向き

内側から外側へ、次の順に依存する。逆向きの依存は作らない。

1. `domain/`（いちばん内側。ほかに依存しない）
2. `hooks/`・外部とのやり取りのファイル（`domain/`に依存する）
3. `components/`（`domain/`・`hooks/`・外部とのやり取りに依存する）
4. `App.tsx`・`main.tsx`（いちばん外側）

- 判定ロジック（`domain/scoring.ts`）は、画面にも、ブラウザのAPIにも依存しない。そのため、ブラウザなしで、単体テストと検証ができる
- 位置・時刻・乱数・保存は、`domain/`に直接置かず、引数として渡す。純粋な関数にするため

## frontend と backend の境界

- `frontend/`と`backend/`は、互いにimportしない。dependency-cruiserが検知する
- 両者に共通の約束（投稿の項目・タイルの大きさ0.05度など）は、それぞれが、自分の側に持つ。同じ規則を、両側のコードに、書き写している
- 通信は、HTTPのAPI（`POST /sightings`・`GET /sightings`・`GET /me`）だけで行う

## backend/src のディレクトリ

- `handlers/`: Lambdaの入口。`postSighting.js`（投稿）・`getSightings.js`（取得）・`getMe.js`（ログインの確認）
- `shared/`: 入口で共通して使う部品（HTTPの応答・1日の投稿数の上限・GoogleのIDトークンの検証）
- `validate.js`・`tile.js`: 入力の検証と、位置のタイルへの丸め。純粋な関数（`species.json`は、鳥の識別子の一覧）
- `ops/`: 運用者が、不正な投稿を消すときの計画づくり（純粋な関数）。区画と日付が必須で、全件は消せない

## 検査（CI）

依存の向きと品質は、CIで機械的に守る。

- アーキテクチャ境界: dependency-cruiserが、循環した依存と、frontend・backendの相互のimportを検知する
- 複雑度・ファイルサイズ・sonarjs: ESLintが、規約値（複雑度15・実効300行）で検査する。例外は無い
- コード重複: jscpdが、重複率の上限（2%）で検査する
- セキュリティ: CodeQLが、静的解析をする
- 文書: textlintが、この文書を含む文書の文体を検査する
- カバレッジ: 閾値85（実測は97%台）
