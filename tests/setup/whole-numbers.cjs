'use strict';
/*
 * Page modules are tested one file at a time, evaluated here or inside a vm /
 * jsdom window. In the app core/whole-numbers.js is always loaded before them,
 * so give every one of those globals the same formatter.
 */
const vm = require('node:vm');
const wholeNumbers = require('../../frontend/static/script/js/core/whole-numbers.js');

globalThis.WholeNumbers = wholeNumbers;
const provide = (target) => {
  if (target && !target.WholeNumbers) {
    try { target.WholeNumbers = wholeNumbers; } catch { /* a frozen sandbox */ }
  }
  return target;
};
const { createContext, runInNewContext } = vm;
vm.createContext = function (sandbox, ...rest) {
  return provide(createContext.call(this, sandbox, ...rest));
};
vm.runInNewContext = function (code, sandbox, ...rest) {
  return runInNewContext.call(this, code, provide(sandbox || {}), ...rest);
};
