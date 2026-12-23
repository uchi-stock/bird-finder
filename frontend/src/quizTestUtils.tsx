import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { gotoTab, renderApp } from "./testApp";

// クイズの単体テストで共通のヘルパー（テストの基盤。カバレッジの対象外）

export const openQuiz = async () => {
  await renderApp();
  await gotoTab(/クイズ/);
};
export const start = async () => {
  await userEvent.click(screen.getByRole("button", { name: /名前を見て、写真から選ぶ/ }));
  await screen.findByRole("group", { name: "写真の選択肢" });
};
export const choices = () => within(screen.getByRole("group", { name: "写真の選択肢" })).getAllByRole("button");
export const shownName = () => screen.getByRole("heading", { level: 2 }).textContent ?? "";

// 先頭の選択肢を選び、正解だったかを、回答後のラベル（「（正解）」）で知る
export async function answerFirst() {
  await userEvent.click(choices()[0]);
  return choices()[0].getAttribute("aria-label")?.includes("（正解）") ?? false;
}
export const nextLabel = (i: number) => (i < 9 ? "次へ" : "結果を見る");
