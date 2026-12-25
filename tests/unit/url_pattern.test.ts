import assert from "node:assert/strict";
import { test } from "node:test";
import {
  extractDomainFromPattern,
  getUrlPatternValidationError,
  matchesUrlPattern,
  normalizeUrlPattern,
} from "../../app/scripts/features/auto_tab_group/url_pattern.ts";

test("matching", () => {
  const cases: [url: string, pattern: string, expected: boolean][] = [
    ["https://example.com/a", "https://example.com/*", true],
    ["https://www.example.com/a", "https://example.com/*", false],
    ["https://www.example.com/a", "https://*.example.com/*", true],
    ["https://example.com/", "https://*.example.com/*", true],
    ["https://notexample.com/", "https://*.example.com/*", false],
    ["http://example.com/", "https://example.com/*", false],
    ["http://example.com/", "*://example.com/*", true],
    ["https://example.com/docs/a", "https://example.com/docs/*", true],
    ["https://example.com/docsish", "https://example.com/docs/*", false],
    ["https://example.com/docs/a", "https://example.com/docs", false],
    ["chrome://settings/", "*://*/*", false],
    ["not a url", "*://*/*", false],
  ];
  for (const [url, pattern, expected] of cases) {
    assert.equal(matchesUrlPattern(url, pattern), expected, `${url} vs ${pattern}`);
  }
});

test("validation and normalisation", () => {
  assert.equal(getUrlPatternValidationError("https://*.example.com/*"), "");
  for (const pattern of ["", "example.com", "ftp://a.com/*", "https://a.com", "https://a.*.com/*", "https://a.com/*x"]) {
    assert.notEqual(getUrlPatternValidationError(pattern), "", pattern);
  }
  assert.equal(normalizeUrlPattern(" HTTPS://*.Example.COM/Path/* "), "https://*.example.com/Path/*");
});

test("automatic group titles", () => {
  assert.equal(extractDomainFromPattern("https://*.example.com/*"), "example");
  assert.equal(extractDomainFromPattern("https://shop.example.co.uk/*"), "example");
  assert.equal(extractDomainFromPattern("http://192.168.0.1/*"), "192.168.0.1");
  assert.equal(extractDomainFromPattern("*://*/*"), "tabs");
});
