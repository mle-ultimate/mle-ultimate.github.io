export default {
  extends: 'stylelint-config-recommended',
  // Rules follow the order of the page, so a later simple selector is intended. A theme comes after the structure and names the same parts again.
  rules: { 'no-descending-specificity': null, 'no-duplicate-selectors': null, 'selector-pseudo-class-no-unknown': [true, { ignorePseudoClasses: ['target-current'] }] },
};
