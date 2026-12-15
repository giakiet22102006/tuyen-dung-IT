const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "commonjs",
      globals: {
        ...globals.node,
        ...globals.jest,
      },
    },
    rules: {
      "no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      "no-console": "warn",
      "no-empty": ["warn", { allowEmptyCatch: false }],
      "no-var": "error",
      eqeqeq: ["warn", "smart"],
      "no-useless-escape": "warn",
      "max-depth": ["warn", 3],
      complexity: ["warn", 15],
      "max-lines-per-function": [
        "warn",
        { max: 80, skipBlankLines: true, skipComments: true },
      ],
      "no-nested-ternary": "warn",
    },
  },
  {
    files: ["src/scripts/**/*.js", "bin/**/*.js", "src/config/env.js"],
    rules: {
      "no-console": "off",
    },
  },
  {
    files: ["public/assets/js/**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: {
        ...globals.browser,
        Chart: "readonly",
      },
    },
    rules: {
      "no-var": "error",
      eqeqeq: ["warn", "smart"],
      "no-empty": ["warn", { allowEmptyCatch: false }],
      "max-depth": ["warn", 3],
      complexity: ["warn", 15],
      "max-lines-per-function": [
        "warn",
        { max: 80, skipBlankLines: true, skipComments: true },
      ],
    },
  },
  {
    files: ["public/sw.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: {
        ...globals.serviceworker,
      },
    },
    rules: {
      "no-var": "error",
      eqeqeq: ["warn", "smart"],
      "no-empty": ["warn", { allowEmptyCatch: false }],
      "max-depth": ["warn", 3],
      complexity: ["warn", 15],
      "max-lines-per-function": [
        "warn",
        { max: 80, skipBlankLines: true, skipComments: true },
      ],
    },
  },
  {
    files: ["public/assets/js/feedback-widget.js"],
    languageOptions: {
      globals: {
        module: "readonly",
      },
    },
  },
  {
    ignores: [
      "**/node_modules/**",
      "**/.agents/**",
      "**/.archify/**",
      "**/.vercel/**",
      "**/coverage/**",
      "**/legacy-html/**",
      "storage/**",
      "**/tests/**",
      "eslint.config.js",
    ],
  },
];
