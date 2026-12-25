interface RankableItem {
  title: string;
  url: string;
}

const STOP_WORDS = new Set(
  (
    "a about above after again against all am an and any are as at be because been before being below " +
    "between both but by could did do does doing down during each few for from further had has have " +
    "having he her here hers herself him himself his how i if in into is it its itself me more most my " +
    "myself no nor not of off on once only or other our ours ourselves out over own same she should so " +
    "some such than that the their theirs them themselves then there these they this those through to too " +
    "under until up very was we were what when where which while who whom why will with www you your " +
    "yours yourself yourselves"
  ).split(" ")
);

// Path segments can be huge (tokens, encoded state) and nobody types them.
const MAX_KEYWORD_LENGTH = 64;

export function levenshtein(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
}

export function extractKeywords(title: string, url: string): string[] {
  const words = title.split(/\s+/);
  try {
    const { hostname, pathname } = new URL(url);
    // IP hosts give meaningless keywords.
    if (!/^[\d.]+$|^\[/.test(hostname)) {
      words.push(hostname.replace(/^www\./, "").split(".")[0]);
    }
    words.push(...pathname.split("/"));
  } catch {
    // Not a parseable URL: the title is all there is.
  }

  const keywords = words
    .map((word) => word.toLowerCase())
    .filter((word) => word.length > 1 && word.length <= MAX_KEYWORD_LENGTH && !STOP_WORDS.has(word));
  return [...new Set(keywords)];
}

/**
 * Order items by relevance without dropping any: substring matches in title+url
 * first (earliest match wins), the rest by typo distance to their closest keyword.
 */
export function rankByKeyword<T extends RankableItem>(query: string, items: readonly T[]): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...items];

  return items
    .map((item) => {
      const matchIndex = `${item.title} ${item.url}`.toLowerCase().indexOf(needle);
      const isMatch = matchIndex !== -1;
      const score = isMatch
        ? matchIndex
        : Math.min(
            Number.MAX_SAFE_INTEGER,
            ...extractKeywords(item.title, item.url).map((word) => levenshtein(needle, word))
          );
      return { item, isMatch, score };
    })
    .sort((a, b) => Number(b.isMatch) - Number(a.isMatch) || a.score - b.score)
    .map(({ item }) => item);
}
