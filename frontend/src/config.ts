// 共有バックエンド（みんなが見つけた鳥のAPI）のURL。デプロイのたびに変わらない（スタックを作り直した場合のみ変わる）。
// 別のURLを使うときは、ビルド時にVITE_API_BASEで上書きする
export const API_BASE: string = (import.meta.env.VITE_API_BASE as string | undefined) ?? "https://bz07bcgea8.execute-api.ap-northeast-1.amazonaws.com";

// GoogleログインのOAuthクライアントID（公開してよい値）。空のあいだは、ログインの表示を出さない。
// 有効にするときは、backend/serverless.yml の GOOGLE_CLIENT_ID にも、同じ値を入れる
export const GOOGLE_CLIENT_ID: string = "";
