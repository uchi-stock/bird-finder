/** 音源の出典の名前。検索で見つかる音源はWikimedia Commons、固定した音源（calls.json）にはiNaturalistのものもある（#230） */
export function audioSourceName(pageUrl: string): "iNaturalist" | "Wikimedia Commons" {
  return pageUrl.startsWith("https://www.inaturalist.org/") ? "iNaturalist" : "Wikimedia Commons";
}
