import { API_BASE } from "./config";
import type { SharedItem } from "./domain/shared";

// 共有バックエンドへの通信。送るのは、種・日付・ぼかした位置だけ

export interface ShareBody {
  speciesId: string;
  date: string;
  lat: number;
  lon: number;
}

export async function postSighting(body: ShareBody): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw new Error("オフラインのため共有できません");
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/sightings`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("共有できませんでした（通信を確認してください）");
  }
  if (res.status === 201) return;
  let message = "共有できませんでした";
  try {
    const j = await res.json();
    if (typeof j?.message === "string") message = j.message; // 例: 1日の投稿上限に達しました
  } catch {
    /* 既定の文言を使う */
  }
  throw new Error(message);
}

export async function fetchSightings(tiles: string[]): Promise<SharedItem[]> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw new Error("オフラインのため、みんなの観察を取得できません");
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/sightings?tiles=${encodeURIComponent(tiles.join(","))}`);
  } catch {
    throw new Error("みんなの観察を取得できませんでした（通信を確認してください）");
  }
  if (!res.ok) throw new Error("みんなの観察を取得できませんでした");
  let j: unknown;
  try {
    j = await res.json();
  } catch {
    throw new Error("みんなの観察を取得できませんでした");
  }
  const items = (j as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return [];
  // 形の違う記録をそのまま地図の集計へ渡すと、緯度経度の整形で例外になり
  // 全件表示できなくなるため、使える記録だけに絞る
  return items.filter(isSharedItem);
}

function isSharedItem(value: unknown): value is SharedItem {
  if (value === null || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.speciesId === "string" &&
    item.speciesId !== "" &&
    typeof item.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(item.date) &&
    typeof item.lat === "number" &&
    Number.isFinite(item.lat) &&
    item.lat >= 24 &&
    item.lat <= 46 &&
    typeof item.lon === "number" &&
    Number.isFinite(item.lon) &&
    item.lon >= 122 &&
    item.lon <= 154
  );
}

/** GoogleのIDトークンを、サーバーで確かめる。トークンは、このリクエストに付けるだけで、保存しない */
export async function verifyLogin(idToken: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/me`, { headers: { Authorization: `Bearer ${idToken}` } });
  } catch {
    throw new Error("ログインできませんでした（通信を確認してください）");
  }
  if (res.status !== 200) throw new Error("ログインできませんでした");
}
