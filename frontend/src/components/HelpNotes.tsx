import { createPortal } from "react-dom";
import { useModal } from "../hooks/useModal";
import { KINDS, useKindDef, type KindDef } from "../kinds";

// 常時表示すると画面を圧迫する注意文言を、「ⓘ」ボタンで開くモーダルにまとめる。種別（鳥・昆虫）で、言い方と項目を変える
function helpNotes({ kind, noun }: KindDef): string[] {
  const bird = kind === "bird";
  return [
    "候補は点数順の目安です。確率ではありません。",
    `${noun}の画像をタップすると鳴き声を再生し、同時に拡大します。もう一度タップで停止します。`,
    "現在地は、アプリを開いたときと「現在地から判定」を押したときだけ使います。座標は保存せず、地図情報（OpenStreetMap）への問い合わせにのみ送られます。",
    ...(bird ? ["地図の「近くの鳥とバトル」を押したときも、現在地を使います。座標は保存も送信もせず、約5km四方の区画の番号だけを送って、近くの記録を探します。"] : []),
    "位置情報を許可するには、iPhoneは「設定」→「Safari」→「位置情報」を開きます。許可しなくても、環境は手動で選べます。",
    "現在地から判定した周辺の環境は、違う場合はタップで修正できます。",
    "周辺の環境を選ぶと、「どこで見たか」はその環境にある場所だけになります。",
    bird
      ? "「空」を選ぶと「飛ぶ」が自動で選ばれます。「見えない（声だけ）」のときは、行動は「鳴く・歌う」とみなし、行動・大きさ・羽の色は聞きません。"
      : "「見えない（声だけ）」のときは、大きさ・色は聞きません。",
    `${bird ? "鳥を捕まえると" : "虫を「見つけた」で記録すると"}、種・日付・ぼかした位置を、みんなの地図へ共有します（選択はできません）。位置は約1kmにぼかし、自宅の周辺（約2km）は共有しません。位置情報を許可していないときは共有されません（図鑑には記録されます）。あとから取り消せず、記録は期限なく保存されます。`,
    bird
      ? "鳥のデータは一般的な図鑑知識に基づく暫定値で、地域の調査資料での確認は未実施です（試作版）。"
      : "昆虫のデータは、公開資料で一部を確認した暫定値の見本です（試作版）。",
  ];
}
export const HELP_NOTES = helpNotes(KINDS.bird);

/** 使い方と注意のモーダル。開閉は、呼び出し側（ヘッダーのメニュー）が持つ */
export function HelpNotes({ open, onClose }: { open: boolean; onClose: () => void }) {
  const modalRef = useModal(open, onClose);
  const def = useKindDef();
  if (!open) return null;
  return createPortal(
    // 背景のタップで閉じるのは、マウス・タッチの補助。キーボードは、Escで閉じる（useModal）
    <div className="help-modal" ref={modalRef} role="presentation" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="help-box" role="dialog" aria-modal="true" aria-label="使い方と注意">
        <h2>使い方と注意</h2>
        <ul>
          {helpNotes(def).map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        <button className="help-close" onClick={onClose}>
          閉じる
        </button>
      </div>
    </div>,
    document.body,
  );
}
