import type { Species } from "../domain/types";

interface Props {
  species: Species;
  onPlay: (sp: Species) => Promise<void>;
  isActive: (speciesId: string) => boolean;
}

/**
 * 拡大表示の中の、鳴き声の再生・停止のボタン（#350）。
 * 一覧の行のタップでも再生できるが、キーボード・スクリーンリーダーの操作では、行のタップに当たる操作が無い。
 * このボタンで、タップと同じ再生・停止（onPlay。再生中にもう一度呼ぶと停止）を行う
 */
export function PlayButton({ species, onPlay, isActive }: Props) {
  const active = isActive(species.species_id);
  return (
    <button type="button" className="play-btn" aria-pressed={active} onClick={() => void onPlay(species)}>
      <span aria-hidden="true">{active ? "■ " : "▶ "}</span>
      {active ? "鳴き声を止める" : "鳴き声を再生"}
    </button>
  );
}
