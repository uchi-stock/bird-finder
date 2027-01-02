import { fetchCallAudio, type CallAudio } from "./callAudio";
import type { Species } from "./domain/types";

/** 種の鳴き声の音源。鳴かない昆虫は、探さない（学名の検索で、無関係な音が選ばれないようにする） */
export function fetchSpeciesAudio(sp: Species | undefined): Promise<CallAudio | null> {
  if (!sp || (sp.kind === "insect" && sp.silent)) return Promise.resolve(null);
  return fetchCallAudio(sp.scientific_name);
}
