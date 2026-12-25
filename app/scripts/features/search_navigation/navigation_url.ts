/** URL to open when `!s` input is an address; null when it should be a web search. */
export function toNavigationUrl(input: string): string | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;

  const hasScheme = /^https?:\/\//i.test(text);
  try {
    if (hasScheme) return new URL(text).href;

    const host = text.split(/[/?#]/)[0].replace(/:\d+$/, "").toLowerCase();
    const isLocal = host === "localhost" || /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
    // The last label must start with a letter, so "3.5" stays a search.
    const isDomain = !host.includes("@") && /^[^.].*\.\p{L}[^.]+$/u.test(host);
    if (!isLocal && !isDomain) return null;

    return new URL(`${isLocal ? "http" : "https"}://${text}`).href;
  } catch {
    return null;
  }
}
