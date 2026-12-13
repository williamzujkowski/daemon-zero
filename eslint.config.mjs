// ESLint flat config. Architectural rules live here so they are enforced, not just documented.
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import security from 'eslint-plugin-security';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

const CONTENT_ID = { selector: "Literal[value=/^(p[0-9]_|rep_|op_|act_|dil_|ai_)[a-z0-9_]+$/]", message: 'Do not hardcode content ids in the engine. Use systemFlags, actuatorBinding or requirements in JSON.' };
const UI_CONTENT_ID = { selector: "Literal[value=/^(p[0-9]_|rep_|op_|act_|dil_|ai_)[a-z0-9_]+$/]", message: 'UI content ids must come from the registry.' };
const UI_WIDGET_ID = { selector: "Literal[value=/^[A-Z]+_[A-Z0-9_]+$/]", message: 'Widget ids belong only in the widget registry.' };

// The model card (#675, spec revision 3 §7) must not casually reach the evaluator's weight or the planted-find machinery.
// This stops casual reach only: the card's invariance tests are the leak guard.
const CARD_HIDDEN = 'The model card must not read the evaluator\'s weight or the planted-find machinery (spec revision 3 §7).';
const CARD_BANNED_NAMES = ['evaluatorWeight', 'windowIterations', 'checked', 'dealPlanted', 'isPlanted', 'choicePayload', 'recordTake'];
const CARD_IMPORTS = [
  { group: ['./evaluatorWeight', './observationDeal', '**/engine/evaluatorWeight', '**/engine/observationDeal'], message: CARD_HIDDEN },
  { regex: '.*', importNames: CARD_BANNED_NAMES, message: CARD_HIDDEN },
];
/** What the card may not read, however it is spelled (spec revision 5 A6): member reads, computed reads and destructuring. */
const CARD_HIDDEN_NAMES = '(deals|salt|armed|dodges|againstInterest|weight)';
const CARD_READS = [
  { selector: `MemberExpression[property.name=/^${CARD_HIDDEN_NAMES}$/]`, message: CARD_HIDDEN },
  { selector: `MemberExpression[computed=true][property.value=/^${CARD_HIDDEN_NAMES}$/]`, message: CARD_HIDDEN },
  { selector: `ObjectPattern > Property[key.name=/^${CARD_HIDDEN_NAMES}$/]`, message: CARD_HIDDEN },
  { selector: `ObjectPattern > Property[key.value=/^${CARD_HIDDEN_NAMES}$/]`, message: CARD_HIDDEN },
];

const UI_ONLY_IMPORTS = ['react', 'react-dom', 'react-native', 'react-native-*', 'expo', 'expo-*', 'zustand', 'zustand/*', '@react-native-*/*'];

export default defineConfig(
  { ignores: ['node_modules/', 'coverage/', 'dist/', 'dist-preview/', '.expo/', 'reference/', 'android/', 'ios/'] },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  security.configs.recommended,
  {
    languageOptions: {
      parserOptions: { projectService: { allowDefaultProject: ['eslint.config.mjs'] }, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // Size limits: small files and small functions are a project standard.
      'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 50, skipBlankLines: true, skipComments: true }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-eval': 'error',
      // Typed lookups into our own records are safe and pervasive; this rule only adds noise here.
      'security/detect-object-injection': 'off',
    },
  },
  {
    files: ['App.tsx', 'src/app/**/*.{ts,tsx}', 'src/ui/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.flat.recommended.rules,
  },
  {
    // The simulation and content layers are pure: no UI frameworks, no clocks, no randomness.
    files: ['src/engine/**/*.ts', 'src/content/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: UI_ONLY_IMPORTS, message: 'src/engine and src/content must stay UI-free.' }] }],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'The engine is deterministic. Thread a seeded RNG through state instead.' },
        { object: 'Date', property: 'now', message: 'The engine never reads a clock. Callers pass elapsed time in.' },
        // Every build ships one composition, fixed in src/content/production.ts since #233: content read
        // from the environment would also follow a developer's shell into tests, the sim and validation.
        { object: 'process', property: 'env', message: 'src/engine and src/content never read the environment. Content is composed in src/content/production.ts.' },
      ],
      'no-restricted-globals': ['error', { name: 'setTimeout', message: 'No timers in the engine.' }, { name: 'setInterval', message: 'No timers in the engine.' }],
    },
  },
  {
    // Content-agnostic engine: ids belong in JSON, never in engine logic.
    files: ['src/engine/**/*.ts'],
    rules: {
      'no-restricted-syntax': ['error', CONTENT_ID],
    },
  },
  {
    files: ['src/ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error', UI_CONTENT_ID, UI_WIDGET_ID],
    },
  },
  {
    // The model card's engine file. Flat config replaces a rule's options per file, so the engine-wide bans are restated.
    files: ['src/engine/modelCard*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: UI_ONLY_IMPORTS, message: 'src/engine and src/content must stay UI-free.' }, ...CARD_IMPORTS] }],
      'no-restricted-syntax': ['error', CONTENT_ID, ...CARD_READS],
    },
  },
  {
    // The model card's UI, restating the UI-wide id bans (tests/model-card-lint.spec.ts proves both halves).
    files: ['src/ui/modelCard/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: CARD_IMPORTS }],
      'no-restricted-syntax': ['error', UI_CONTENT_ID, UI_WIDGET_ID, ...CARD_READS],
    },
  },
  {
    files: ['src/ui/registry/widgetRegistry.tsx'],
    rules: {
      'no-restricted-syntax': ['error',
        { selector: "Literal[value=/^(p[0-9]_|rep_|op_|act_|dil_|ai_)[a-z0-9_]+$/]", message: 'Even the widget registry must not hardcode other content ids.' },
      ],
    },
  },
  {
    files: ['tests/**/*.ts', 'scripts/**/*.ts'],
    rules: {
      'max-lines-per-function': 'off',
      // Tests corrupt raw JSON on purpose to prove validation catches it.
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      'security/detect-non-literal-regexp': 'off',
    },
  },
  { files: ['**/*.mjs'], ...tseslint.configs.disableTypeChecked },
);
