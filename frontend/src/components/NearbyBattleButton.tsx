import { useNearbyBattle } from "../hooks/useNearbyBattle";

/** 地図タブの「近くの鳥とバトル」ボタン（#366）。押すだけで、相手が決まり、バトルが始まる */
export function NearbyBattleButton(props: Parameters<typeof useNearbyBattle>[0]) {
  const { busy, start } = useNearbyBattle(props);
  return (
    <button type="button" className="chip nearby-battle" onClick={start} disabled={busy}>
      <span className="emoji" aria-hidden="true">
        🐦
      </span>
      {busy ? "近くの鳥を探しています…" : "近くの鳥とバトル"}
    </button>
  );
}
