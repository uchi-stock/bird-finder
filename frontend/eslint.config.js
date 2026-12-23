import js from "@eslint/js";
import globals from "globals";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import sonarjs from "eslint-plugin-sonarjs";
import tseslint from "typescript-eslint";

// 推奨ルール＋フックの依存配列＋複雑度・sonarjs・ファイルサイズ（#329。dev-standardsの規約値）
export default tseslint.config(
  { ignores: ["dist", "coverage", "src/shared/**", "src/components/ServiceWorkerRegistration.jsx", "public/sw.js", "getAppVersionDefine.js"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  sonarjs.configs.recommended,
  jsxA11y.flatConfigs.recommended,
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
);
