import type { Species } from "../domain/types";
import { Emoji } from "./Emoji";

/** 毒などがある種の詳細に出す、一言（注意の文は、増やさない。#63） */
export function DoNotTouch({ species }: { species: Species }) {
  if (!species.do_not_touch) return null;
  return (
    <p className="no-touch">
      <Emoji c="⚠️" />
      触らない
    </p>
  );
}
