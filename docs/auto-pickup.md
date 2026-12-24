# Claudeによる自動着手（このプロダクトでの使い方）

Issueにラベルを付けるだけで、Claudeが着手し、PRを作る。スマホのブラウザだけで使える。
仕組みの全体は、開発共通の文書にある。

- [イシューの自動着手](https://github.com/bamiyanapp/dev-standards/blob/main/docs/claude-auto-pickup.md)
- [導入手順と運用](https://github.com/bamiyanapp/dev-standards/blob/main/docs/claude-auto-pickup-setup.md)

本書は、このプロダクト固有の設定と使い方だけをまとめる。

## 使い方

1. 完了条件をチェックリストで書いたIssueを、自分で投稿する。種別と重要度のラベルも付ける
2. ラベル`ready-for-auto`を付ける
3. 数秒後に、Issueへ「自動で着手しました」とコメントが付く
4. 数分後にPRができる。CIが通れば、既存の仕組みでマージされる
5. 判断が要る点があれば、Issueへ質問が書かれ、`needs-human`が付く。答えて、ラベルを付け直す

実行の様子は、リポジトリのActionsタブの`Claude Pickup`で見られる。
PRへの追加の依頼は、コメントの先頭に`@claude`と書く。

## 着手の条件

- ラベルを付けるのは、リポジトリの管理者である
- Issueを投稿したのも、同じ人である。他人のIssueには、着手しない
- 同時に動かすのは1件。1日の上限は100件。超えた分は待機し、毎時、1件ずつ拾い直される

## このプロダクトの設定

| 項目 | 値 |
| --- | --- |
| 共通workflowの版 | v2.239.0（`ci.yml`・`cd*.yml`・`codeql.yml`と、そろえている） |
| Node.js | 22（CIと同じ） |
| 準備のコマンド | サブモジュールの取得と、`frontend/`・`backend/`の依存の導入 |
| 許可する検査 | `npm --prefix frontend run lint`・`npm --prefix frontend run build`・`npm --prefix frontend test`・`npm --prefix backend test` |
| 動かさない検査 | E2E。CIで確認する |

- 共通workflowは、サブモジュールを取得しない。そのため、準備のコマンドで取得している。取得しないと、`CLAUDE.md`の共通ルールと`.claude/skills/`が読めない
- 検査は、`cd`を使わず、`npm --prefix frontend run lint`の形で動かす。許可を、この形に絞っているため
- workflowやインフラを変えるIssueには、向かない

## 初回の準備

- ClaudeのGitHubアプリを、このリポジトリへ入れる
- Secretsに`CLAUDE_CODE_OAUTH_TOKEN`と、拾い直し用の`BOT_TOKEN`を登録する（`BOT_TOKEN`は、CIの自動マージで登録済み）
- ラベル`ready-for-auto`・`auto-running`・`needs-human`を作る（作成済み）

## 次のイシューへ進む（連鎖）

待機したイシューは、次の3か所から、拾い直される。

- 着手の後片付け: 1件が終わった直後
- PRのマージ後: `ci.yml`の入力`post_merge_workflows`に、`claude-repick.yml`を書いている
- 毎時17分（日本時間の9時台〜21時台）: 取りこぼしの保険
