const globals = require('globals');

module.exports = {
  extends: ['eslint:recommended'],
  env: {
    node: true,
    es2024: true
  },
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'script'
  },
  rules: {
    'no-empty': 'warn',
    'no-unused-vars': 'warn'
  },
  overrides: [
    {
      files: ['tests/**/*.js', '**/*.test.js'],
      globals: {
        ...globals.node,
        ...globals.nodeBuiltin
      }
    }
  ]
};
