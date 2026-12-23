/**
 * HTMLのタグ（`<`から次の`>`まで）を取り除く。Commonsの説明文・作者名に含まれるタグを消すために使う。
 * 正規表現（`/<[^>]*>/g`）は、`>`の無い入力で遅くなりうるため、indexOfで線形に走査する。
 * 閉じる`>`が無い`<`は、そのまま残す（正規表現のときと同じ）
 */
export function stripTags(html: string, replacement = ""): string {
  let out = "";
  let from = 0;
  for (;;) {
    const open = html.indexOf("<", from);
    const close = open === -1 ? -1 : html.indexOf(">", open + 1);
    if (close === -1) return out + html.slice(from);
    out += html.slice(from, open) + replacement;
    from = close + 1;
  }
}
