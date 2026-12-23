import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import sonarjs from "eslint-plugin-sonarjs";
import tseslint from "typescript-eslint";

// 推奨ルール＋フックの依存配列＋複雑度・sonarjs・ファイルサイズ（#329。dev-standardsの規約値）
export default tseslint.config(
  { ignores: ["dist", "coverage", "src/shared/**", "src/components/ServiceWorkerRegistration.jsx", "public/sw.js", "getAppVersionDefine.js"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  sonarjs.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // dev-standardsの規約値（docs/code-quality-conventions.md「lint」）。循環的複雑度15・実効300行
      complexity: ["error", 15],
      "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }],
      "@typescript-eslint/no-unused-vars": ["error", { varsIgnorePattern: "^[A-Z_]", argsIgnorePattern: "^_" }],
    },
  },
  // 段階導入（#329）。まだ直していない大きな関数・ファイルだけ、一時的に外す。直したファイルは、ここから消す（最終的に空にする）。
  // 新しく足すコードは、上の規約値で検査される
  {
    files: [
      "src/components/Quiz.tsx",
      "src/components/MapView.tsx",
      "src/components/Photo.tsx",
      "src/domain/scoring.ts",
      "src/domain/habitat.ts",
      "src/App.quiz.test.tsx",
      "src/App.search.test.tsx",
    ],
    rules: { complexity: "off", "max-lines": "off", "sonarjs/cognitive-complexity": "off", "sonarjs/no-nested-conditional": "off" },
  },
);
