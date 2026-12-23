import js from '@eslint/js';
import globals from 'globals';
import reactPlugin from 'eslint-plugin-react';

export default [
  // Build-Ausgaben sind minifiziert und nicht lintbar.
  // gas-* sind Apps-Script-Projekte (globale Namen, kein Modul). Wie die
  // übrigen gas-Ordner bleiben sie außerhalb von ESLint.
  { ignores: ['**/dist/**', '**/dist-*/**', '**/.firebase/**', 'gas-*/**'] },
  js.configs.recommended,
  {
    files: ['src/app/src/**/*.{js,jsx,mjs}', 'workspace-ui/src/**/*.{js,jsx,mjs}'],
    plugins: { react: reactPlugin },
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    settings: { react: { version: 'detect' } },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': 'off',
      'no-empty': 'off',             // catch {} ist in React-Code üblich
      'no-unsafe-finally': 'warn',
      'no-dupe-keys': 'error',
      'no-useless-assignment': 'off',
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off',
    },
  },
  {
    files: ['scripts/**/*.mjs', 'src/app/vite.config.js', 'workspace-ui/*.js', 'workspace-ui/tests/**/*.mjs'],
    languageOptions: { globals: { ...globals.node } },
  },
];
