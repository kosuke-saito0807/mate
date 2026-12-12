import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

function build(service, file, rawInputs) {
  const script = readFileSync(file, 'utf8');
  const fields = Object.fromEntries(Object.entries(rawInputs).map(([key, value]) => [
    key, { value: value == null ? '' : String(value) }
  ]));
  const result = { textContent: '' };
  const reset = { listeners: {}, addEventListener(event, fn) { this.listeners[event] = fn; } };
  const comparison = {hidden: true};
  const comparisonOutput = {textContent:''};
  const save = {disabled:true,listeners:{},addEventListener(event,fn){this.listeners[event]=fn;}};
  const clear = {disabled:true,listeners:{},addEventListener(event,fn){this.listeners[event]=fn;}};
  const root = {
    listeners: {},
    getAttribute(key) { return key === 'data-mate-cost-estimator' ? service : null; },
    querySelector(selector) {
      if (selector === '[data-cost-result]') return result;
      if (selector === '[data-cost-reset]') return reset;
      if (selector === '[data-cost-compare]') return comparison;
      if (selector === '[data-cost-save]') return save;
      if (selector === '[data-cost-clear]') return clear;
      if (selector === '[data-cost-comparison]') return comparisonOutput;
      const match = selector.match(/^input\[data-cost-key="([A-Za-z]+)"\]$/);
      return match ? (fields[match[1]] || null) : null;
    },
    querySelectorAll(selector) {
      return selector === 'input[data-cost-key]' ? Object.values(fields) : [];
    },
    addEventListener(event, fn) { this.listeners[event] = fn; }
  };
  const metrics = [];
  const sandbox = {
    document: { querySelector(selector) { return selector === '[data-mate-cost-estimator]' ? root : null; } },
    window: { gtag(...args) { metrics.push(JSON.parse(JSON.stringify(args))); } },
    Intl
  };
  vm.runInNewContext(script, sandbox, { filename: file, timeout: 1200 });
  return {
    result, metrics, fields, comparison, comparisonOutput, save, clear,
    input(key, value) {
      fields[key].value = String(value);
      root.listeners.input();
    },
    reset() { reset.listeners.click(); },
    keep() { save.listeners.click(); },
    forget() { clear.listeners.click(); }
  };
}

test('CARE calculator uses only given hourly/visit inputs and sends no financial values', () => {
  const x = build('CARE', 'assets/mate-cost-estimator.js', {
    hourly: '2500', hours: '3', visits: '2', transport: '500', surcharge: '0'
  });
  assert.equal(x.result.textContent, '');
  x.input('hours', '3');
  assert.match(x.result.textContent, /16,000円/);
  assert.equal(x.metrics.length, 1);
  assert.deepEqual(x.metrics[0], [
    'event', 'mate_cost_estimator_used', { service: 'CARE', estimator_type: 'sitter_total' }
  ]);
  x.input('transport', '1000');
  assert.match(x.result.textContent, /17,000円/);
  assert.equal(x.metrics.length, 1, 'only one anonymous usage event per page load');
  x.reset();
  assert.match(x.result.textContent, /時給・利用時間・利用回数/);
  assert.equal(x.fields.hourly.value, '');
});

test('SPARK calculator uses user-entered monthly and enrollment/other costs', () => {
  const x = build('SPARK', 'spark/assets/mate-cost-estimator.js', {
    monthly: '9000', months: '12', enrollment: '10000', materials: '3000', other: '2000'
  });
  x.input('monthly', '9000');
  assert.match(x.result.textContent, /123,000円/);
  assert.equal(x.metrics[0][2].service, 'SPARK');
  assert.equal(x.metrics[0][2].estimator_type, 'lesson_total');
});

test('Invalid, missing or out-of-range inputs do not report a successful estimate', () => {
  const x = build('CARE', 'assets/mate-cost-estimator.js', {
    hourly: '', hours: '', visits: '', transport: '', surcharge: ''
  });
  x.input('hourly', '2000');
  assert.equal(x.metrics.length, 0);
  x.input('hours', '-1');
  x.input('visits', '2');
  assert.equal(x.metrics.length, 0);
  x.input('hours', '4');
  assert.match(x.result.textContent, /16,000円/);
  assert.equal(x.metrics.length, 1);
});

test('No input names, amounts, URLs or personal identifiers are sent to analytics', () => {
  const contents = readFileSync('assets/mate-cost-estimator.js', 'utf8');
  assert.equal(contents, readFileSync('spark/assets/mate-cost-estimator.js', 'utf8'));
  assert.ok(!/fetch\(|sendBeacon|localStorage|sessionStorage|XMLHttpRequest/.test(contents));
  assert.ok(!/gtag\(.*(?:hourly|monthly|amount\()/.test(contents));
});

test('CARE comparison keeps A in memory and compares only matching hours and visits',()=>{
  const x=build('CARE','assets/mate-cost-estimator.js',{hourly:'2500',hours:'3',visits:'2',transport:'500',surcharge:'0'});
  assert.equal(x.comparison.hidden,false);
  assert.equal(x.save.disabled,true);
  x.input('hours','3'); x.keep();
  assert.match(x.comparisonOutput.textContent,/16,000円/);
  x.input('hourly','2000');
  assert.match(x.comparisonOutput.textContent,/3,000円安い/);
  x.input('visits','3');
  assert.match(x.comparisonOutput.textContent,/揃えてください/);
  x.reset();
  assert.match(x.comparisonOutput.textContent,/候補Bの条件を入力/);
  assert.equal(x.save.disabled,true);
  x.forget();
  assert.equal(x.clear.disabled,true);
  assert.match(x.comparisonOutput.textContent,/候補Aを保持/);
  assert.equal(x.metrics.length,1);
});
test('SPARK comparison matches months and does not record entered amounts',()=>{
  const x=build('SPARK','spark/assets/mate-cost-estimator.js',{monthly:'6000',months:'12',enrollment:'15000',materials:'12000',other:'6000'});
  x.input('months','12'); x.keep();
  x.input('monthly','7000'); x.input('enrollment','0'); x.input('materials','4000');
  assert.match(x.comparisonOutput.textContent,/11,000円安い/);
  x.input('months','10');
  assert.match(x.comparisonOutput.textContent,/揃えてください/);
  assert.equal(x.metrics.length,1);
  assert.deepEqual(x.metrics[0][2],{service:'SPARK',estimator_type:'lesson_total'});
});
