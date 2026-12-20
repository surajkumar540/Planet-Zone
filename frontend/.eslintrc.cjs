module.exports = {
  env: { browser: true, es2020: true },
  extends: [
    'eslint:recommended',
    'plugin:react/recommended',
    'plugin:react/jsx-runtime',
    'plugin:react-hooks/recommended',
  ],
  parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
  settings: { react: { version: '18.2' } },
  plugins: ['react-refresh'],
  rules: {
    // The project does not use PropTypes.
    'react/prop-types': 'off',
    // Only affects hot reload in dev; providers and their hooks live together here.
    'react-refresh/only-export-components': 'off',
  },
}
