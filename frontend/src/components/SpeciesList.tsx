import { useMemo, useState } from "react";
import type { Collection } from "../domain/collection";
import type { Species } from "../domain/types";
import type { NowPlaying } from "../hooks/useCallPlayer";
import { useInView } from "../hooks/useInView";
import { useKindDef } from "../kinds";
import { ABUNDANCE_LABEL, COLORS, CONFIDENCE_LABEL } from "../options";
import { DoNotTouch } from "./DoNotTouch";
import { Photo } from "./Photo";
import { PlayButton } from "./PlayButton";
import { PlayStatus } from "./PlayStatus";

// 全種の一覧（デバッグ・図鑑用）。各行の頭に鳥の画像を出す。画像は、画面に入った行だけ取得する

const colorLabel = (c: string) => COLORS.find((x) => x.v === c)?.label ?? c;

interface PlayProps {
  now: NowPlaying | null;
  onPlay: (sp: Species) => Promise<void>;
  /** 詳細を閉じたとき、その鳥の再生を止める */
  onStop: (speciesId: string) => void;
  isActive: (speciesId: string) => boolean;
}

interface RowProps extends PlayProps {
  species: Species;
  collection: Collection;
}

// 図鑑から開く詳細には、捕まえるボタンを出さない（#211）。捕まえるのは、検索結果と、クイズの正解から
function Row({ species: s, collection, now, onPlay, onStop, isActive }: RowProps) {
  const { ref, seen } = useInView<HTMLLIElement>();
  const caught = collection[s.species_id];
  const { sizes, words } = useKindDef();
  const size = sizes[s.size_level - 1];
  // 詳細（拡大表示）の開閉。行のタップで開き、鳴き声を再生する。閉じたら止める
  const [open, setOpen] = useState(false);
  return (
    <li ref={ref} className="sp-row">
      <div
        className="row-tap"
        role="presentation"
        onClick={(e) => {
          // 画像の拡大・捕まえる・リンクなどのボタンは、行のタップの対象外
          if ((e.target as HTMLElement).closest("button, a, input, label")) return;
          // iOS対策: 解錠は、タップの同期処理内で行う（onPlayの中で、最初のawaitより前に行う）
          if (!isActive(s.species_id)) void onPlay(s);
          setOpen(true);
        }}
      >
        <div className="sp-photo">
          {seen ? (
            <Photo
              name={s.name_ja}
              scientificName={s.scientific_name}
              showNameWhenEmpty
              zoomed={open}
              onZoomChange={(z) => {
                setOpen(z);
                if (!z) onStop(s.species_id);
              }}
              caption={
                <>
                  <p className="note">{s.note}</p>
                  <DoNotTouch species={s} />
                  <p className="note">鳴き声: {s.onomatopoeia.join(" / ") || "聞こえない"}</p>
                  <PlayButton species={s} onPlay={onPlay} isActive={isActive} />
                  {now?.id === s.species_id && <PlayStatus now={now} />}
                </>
              }
            />
          ) : (
            <div className="photo empty" aria-hidden="true" />
          )}
        </div>
        <div className="sp-info">
          <strong>
            {s.name_ja}
            {caught && (
              <span className="caught" role="img" aria-label={words.mark}>
                ✅
              </span>
            )}
          </strong>
          <span className="sp-sci">{s.scientific_name}</span>
          <span className="sp-meta">
            大きさ {s.size_level}（{size?.ref}くらい）・{s.colors.map(colorLabel).join("・")}
          </span>
          <span className="sp-meta">
            出現: {ABUNDANCE_LABEL[s.abundance]}・データ: {CONFIDENCE_LABEL[s.confidence] ?? s.confidence}
          </span>
        </div>
      </div>
    </li>
  );
}

export function SpeciesList({ collection, now, onPlay, onStop, isActive }: Omit<RowProps, "species">) {
  const { species } = useKindDef();
  const sorted = useMemo(() => [...species].sort((a, b) => a.name_ja.localeCompare(b.name_ja, "ja")), [species]);
  return (
    <ul className="sp-list" aria-label="全種の一覧">
      {sorted.map((s) => (
        <Row key={s.species_id} species={s} collection={collection} now={now} onPlay={onPlay} onStop={onStop} isActive={isActive} />
      ))}
    </ul>
  );
}
