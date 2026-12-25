import assert from "node:assert/strict";
import { test } from "node:test";
import { clampQuery, parseActiveCommand } from "../../app/scripts/features/search_navigation/commands.ts";
import { getMathResult } from "../../app/scripts/features/search_navigation/math.ts";
import { toNavigationUrl } from "../../app/scripts/features/search_navigation/navigation_url.ts";
import { extractKeywords, levenshtein, rankByKeyword } from "../../app/scripts/features/search_navigation/ranking.ts";

const tab = (title: string, url: string) => ({ title, url });

test("levenshtein", () => {
  assert.equal(levenshtein("kitten", "sitting"), 3);
  assert.equal(levenshtein("", "abc"), 3);
  assert.equal(levenshtein("abc", ""), 3);
});

test("keywords skip stop words in any case, IP hosts and huge segments", () => {
  assert.deepEqual(extractKeywords("The Rust Book", "https://www.example.com/docs/x"), ["rust", "book", "example", "docs"]);
  assert.deepEqual(extractKeywords("Router", `http://192.168.0.1/${"a".repeat(5000)}`), ["router"]);
  assert.deepEqual(extractKeywords("Plain", "not a url"), ["plain"]);
});

test("ranking puts substring matches first, then typos, and never drops or mutates", () => {
  const tabs = [
    tab("", "about:blank"),
    tab("My github notes", "https://notes.dev/"),
    tab("Gitlab", "https://gitlab.com/"),
    tab("GitHub", "https://github.com/"),
  ];
  const original = [...tabs];
  assert.deepEqual(rankByKeyword("github", tabs).map((t) => t.title), ["GitHub", "My github notes", "Gitlab", ""]);
  assert.equal(rankByKeyword("gihtub", tabs)[0].title, "My github notes");
  assert.equal(rankByKeyword("zzz", tabs).length, 4);
  assert.deepEqual(tabs, original);
});

test("navigation URLs", () => {
  assert.equal(toNavigationUrl("example.com"), "https://example.com/");
  assert.equal(toNavigationUrl("httpbin.org/get"), "https://httpbin.org/get");
  assert.equal(toNavigationUrl("http://a.dev"), "http://a.dev/");
  assert.equal(toNavigationUrl("localhost:3000/x"), "http://localhost:3000/x");
  assert.equal(toNavigationUrl("127.0.0.1:80"), "http://127.0.0.1/");
  for (const query of ["42", "3.5", "hello", "what is a.b", "me@example.com", "", "http://"]) {
    assert.equal(toNavigationUrl(query), null, query);
  }
});

test("commands", () => {
  assert.equal(parseActiveCommand("!s"), null);
  assert.equal(parseActiveCommand("!s rust book")?.keyword, "rust book");
  assert.equal(parseActiveCommand("!d")?.command.key, "d");
  assert.equal(parseActiveCommand("!nope x"), null);
  assert.equal(clampQuery("!d extra"), "!d");
  assert.equal(clampQuery("!c extra"), "!c extra");
});

test("calculator", () => {
  assert.equal(getMathResult("1,000 * 2")?.display, "2000");
  assert.equal(getMathResult("2^3^2")?.display, "512");
  assert.equal(getMathResult("22*44-")?.display, "968");
  for (const query of ["1.2.3-4", "2024-01-02", "github", "1/0", "covid-19"]) {
    assert.equal(getMathResult(query), null, query);
  }
});
