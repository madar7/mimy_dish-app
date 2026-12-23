import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'backend/**/*', 'flutter_app/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
