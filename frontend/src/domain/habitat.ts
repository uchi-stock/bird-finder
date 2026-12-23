import type { Habitat } from "./types";

/** Overpass APIのelementのうち、判定に使うtagsだけを持つ最小形 */
export interface OsmElement {
  tags?: Record<string, string>;
}

const HABITAT_LABEL: Record<Habitat, string> = {
  waterside: "川辺・水辺",
  urban: "住宅街・市街地",
  woodland: "森・林・公園",
  open: "草地・農地",
};
export const HABITATS = (Object.keys(HABITAT_LABEL) as Habitat[]).map((v) => ({ v, label: HABITAT_LABEL[v] }));

type Tags = Record<string, string>;

const isWater = (t: Tags): boolean => t.natural === "water" || t.natural === "wetland" || /^(river|riverbank|stream|canal)$/.test(t.waterway ?? "");
const isUrbanLand = (t: Tags): boolean => /^(residential|commercial|retail|industrial)$/.test(t.landuse ?? "");
const isWood = (t: Tags): boolean => t.natural === "wood" || t.landuse === "forest" || /^(park|garden|nature_reserve)$/.test(t.leisure ?? "");
const isOpenLand = (t: Tags): boolean => /^(farmland|meadow|grass|orchard|vineyard)$/.test(t.landuse ?? "") || /^(grassland|scrub|heath)$/.test(t.natural ?? "");

/** 周辺の地物（OpenStreetMap）から環境を判定する。該当する環境をすべて返す（複数可） */
export function classifyHabitats(elements: OsmElement[]): Habitat[] {
  const tags = elements.flatMap((e) => (e.tags ? [e.tags] : []));
  const count = (match: (t: Tags) => boolean) => tags.filter(match).length;
  const buildings = count((t) => Boolean(t.building));
  const out: Habitat[] = [];
  if (count(isWater) > 0) out.push("waterside");
  if (buildings >= 5 || count(isUrbanLand) > 0) out.push("urban");
  if (count(isWood) > 0) out.push("woodland");
  if (count(isOpenLand) > 0) out.push("open");
  return out;
}

export function overpassQuery(lat: number, lon: number, radiusM = 200): string {
  const a = `(around:${radiusM},${lat},${lon})`;
  return `[out:json][timeout:15];(
nwr${a}["natural"~"^(water|wetland|wood|grassland|scrub|heath)$"];
nwr${a}["waterway"~"^(river|riverbank|stream|canal)$"];
nwr${a}["landuse"~"^(residential|commercial|retail|industrial|forest|farmland|meadow|grass|orchard|vineyard)$"];
nwr${a}["leisure"~"^(park|garden|nature_reserve)$"];
way${a}["building"];
);out tags qt 300;`;
}

/** Nominatim（逆ジオコーディング）の結果から環境を推定する簡易版。Overpassが全滅したときの代替 */
export interface NominatimResult {
  category?: string;
  class?: string;
  type?: string;
  address?: Record<string, string>;
}

const isNominatimWater = (cls: string, type: string, addr: Record<string, string>): boolean =>
  cls === "waterway" || (cls === "natural" && /^(water|wetland|bay)$/.test(type)) || /^(river|riverbank|stream|canal)$/.test(addr.water ?? "") || Boolean(addr.river || addr.stream);

const isNominatimUrban = (cls: string, type: string, addr: Record<string, string>): boolean =>
  cls === "building" || cls === "highway" || (cls === "landuse" && /^(residential|commercial|retail|industrial)$/.test(type)) || Boolean(addr.house_number || addr.neighbourhood || addr.quarter);

export function habitatsFromNominatim(r: NominatimResult): Habitat[] {
  const cls = r.category ?? r.class ?? "";
  const type = r.type ?? "";
  const addr = r.address ?? {};
  // 上から順に、当てはまる環境を足す（返す順番は、先に当てはまったものから）
  const rules: [boolean, Habitat][] = [
    [isNominatimWater(cls, type, addr), "waterside"],
    [cls === "natural" && /^(wood|scrub|grassland|heath)$/.test(type), type === "wood" ? "woodland" : "open"],
    [cls === "leisure" && /^(park|garden|nature_reserve)$/.test(type), "woodland"],
    [cls === "landuse" && type === "forest", "woodland"],
    [cls === "landuse" && /^(farmland|meadow|grass|orchard)$/.test(type), "open"],
    [isNominatimUrban(cls, type, addr), "urban"],
  ];
  return Array.from(new Set(rules.filter(([hit]) => hit).map(([, habitat]) => habitat)));
}

/** Wikipediaのサムネイルurlを、許可されている標準サイズ（500px）に差し替える（800px等は400で拒否される） */
export function largeImageUrl(thumbnail: string, width = 500): string {
  return thumbnail.replace(/\/\d+px-/, `/${width}px-`);
}
