type PatternProtocol = "*" | "http" | "https";
type PatternHostKind = "any" | "exact" | "subdomain-wildcard";
type PatternPathKind = "any" | "exact" | "prefix";

interface ParsedPattern {
  protocol: PatternProtocol;
  host: string;
  hostKind: PatternHostKind;
  path: string;
  pathKind: PatternPathKind;
}

interface UrlPatternValidationResult {
  isValid: boolean;
  error?: string;
  parsed?: ParsedPattern;
}

function hasInvalidHostLabel(label: string): boolean {
  if (!label) return true;
  for (const char of label) {
    const isLowerAlpha = char >= "a" && char <= "z";
    const isUpperAlpha = char >= "A" && char <= "Z";
    const isDigit = char >= "0" && char <= "9";
    if (!isLowerAlpha && !isUpperAlpha && !isDigit && char !== "-") {
      return true;
    }
  }
  return false;
}

function validateHost(host: string): { isValid: boolean; error?: string; hostKind?: PatternHostKind; normalizedHost?: string } {
  if (!host) {
    return { isValid: false, error: "Host is required." };
  }

  if (host === "*") {
    return { isValid: true, hostKind: "any", normalizedHost: host };
  }

  let normalizedHost = host.toLowerCase();
  let hostKind: PatternHostKind = "exact";

  if (normalizedHost.startsWith("*.")) {
    hostKind = "subdomain-wildcard";
    normalizedHost = normalizedHost.slice(2);

    if (!normalizedHost) {
      return { isValid: false, error: "Wildcard hosts must include a base domain, for example *.springer.com." };
    }
  }

  if (normalizedHost.includes("*")) {
    return { isValid: false, error: "Host wildcards are only supported as a leading *." };
  }

  const labels = normalizedHost.split(".");
  if (labels.some(hasInvalidHostLabel)) {
    return { isValid: false, error: "Host contains an invalid domain label." };
  }

  return { isValid: true, hostKind, normalizedHost };
}

function validatePath(path: string): { isValid: boolean; error?: string; pathKind?: PatternPathKind; normalizedPath?: string } {
  if (!path) {
    return { isValid: false, error: "Path is required. Use /* to match an entire site." };
  }

  if (path[0] !== "/") {
    return { isValid: false, error: "Path must start with /." };
  }

  if (path === "/*") {
    return { isValid: true, pathKind: "any", normalizedPath: path };
  }

  const starIndex = path.indexOf("*");
  if (starIndex === -1) {
    return { isValid: true, pathKind: "exact", normalizedPath: path };
  }

  if (!path.endsWith("/*")) {
    return { isValid: false, error: "Path wildcards are only supported as a trailing /* suffix." };
  }

  if (path.slice(0, -2).includes("*")) {
    return { isValid: false, error: "Only one trailing path wildcard is supported." };
  }

  return { isValid: true, pathKind: "prefix", normalizedPath: path };
}

function parseUrlPattern(pattern: string): UrlPatternValidationResult {
  const trimmedPattern = pattern.trim();
  if (!trimmedPattern) {
    return { isValid: false, error: "Pattern is required." };
  }

  const protoEnd = trimmedPattern.indexOf("://");
  if (protoEnd === -1) {
    return { isValid: false, error: "Pattern must include a protocol such as https:// or *://." };
  }

  const protocolValue = trimmedPattern.slice(0, protoEnd).toLowerCase();
  if (protocolValue !== "*" && protocolValue !== "http" && protocolValue !== "https") {
    return { isValid: false, error: "Protocol must be http, https, or *." };
  }

  const rest = trimmedPattern.slice(protoEnd + 3);
  const pathStart = rest.indexOf("/");
  if (pathStart === -1) {
    return { isValid: false, error: "Pattern must include a path. Use /* to match all paths." };
  }

  const host = rest.slice(0, pathStart);
  const path = rest.slice(pathStart);

  const hostValidation = validateHost(host);
  if (!hostValidation.isValid) {
    return { isValid: false, error: hostValidation.error };
  }

  const pathValidation = validatePath(path);
  if (!pathValidation.isValid) {
    return { isValid: false, error: pathValidation.error };
  }

  return {
    isValid: true,
    parsed: {
      protocol: protocolValue,
      host: hostValidation.normalizedHost!,
      hostKind: hostValidation.hostKind!,
      path: pathValidation.normalizedPath!,
      pathKind: pathValidation.pathKind!,
    },
  };
}

export function getUrlPatternValidationError(pattern: string): string {
  const result = parseUrlPattern(pattern);
  return result.error || "";
}

export function normalizeUrlPattern(pattern: string): string {
  const result = parseUrlPattern(pattern);
  if (!result.isValid || !result.parsed) {
    return pattern.trim();
  }

  const parsed = result.parsed;
  const host = parsed.hostKind === "subdomain-wildcard" ? `*.${parsed.host}` : parsed.host;
  return `${parsed.protocol}://${host}${parsed.path}`;
}

function matchesHost(hostname: string, parsed: ParsedPattern): boolean {
  if (parsed.hostKind === "any") {
    return true;
  }

  if (parsed.hostKind === "exact") {
    return hostname === parsed.host;
  }

  return hostname === parsed.host || hostname.endsWith(`.${parsed.host}`);
}

function matchesPath(pathname: string, parsed: ParsedPattern): boolean {
  if (parsed.pathKind === "any") {
    return true;
  }

  if (parsed.pathKind === "exact") {
    return pathname === parsed.path;
  }

  const prefix = parsed.path.slice(0, -2);
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function matchesUrlPattern(url: string, pattern: string): boolean {
  const parsedResult = parseUrlPattern(pattern);
  if (!parsedResult.isValid || !parsedResult.parsed) {
    return false;
  }

  let urlObj: URL;
  try {
    urlObj = new URL(url);
  } catch {
    return false;
  }

  const urlProtocol = urlObj.protocol.slice(0, -1).toLowerCase();
  const urlHost = urlObj.hostname.toLowerCase();
  const urlPath = urlObj.pathname;

  // "*" means http or https, never chrome://, file:// or extension pages.
  if (urlProtocol !== "http" && urlProtocol !== "https") {
    return false;
  }

  if (parsedResult.parsed.protocol !== "*" && parsedResult.parsed.protocol !== urlProtocol) {
    return false;
  }

  return matchesHost(urlHost, parsedResult.parsed) && matchesPath(urlPath, parsedResult.parsed);
}

const SECOND_LEVEL_SUFFIXES = new Set(["ac", "co", "com", "edu", "gov", "net", "org"]);

export function extractDomainFromPattern(pattern: string): string {
  const parsedResult = parseUrlPattern(pattern);
  if (!parsedResult.isValid || !parsedResult.parsed || parsedResult.parsed.hostKind === "any") {
    return "tabs";
  }

  const host = parsedResult.parsed.host;
  const parts = host.split(".");
  if (parts.every((part) => /^\d+$/.test(part))) {
    return host;
  }

  // example.co.uk and similar: the registrable name sits one label further left.
  const hasTwoPartSuffix =
    parts.length >= 3 && parts[parts.length - 1].length === 2 && SECOND_LEVEL_SUFFIXES.has(parts[parts.length - 2]);
  const nameIndex = parts.length - (hasTwoPartSuffix ? 3 : 2);
  return parts[Math.max(0, nameIndex)];
}

export function describeUrlPattern(pattern: string): string {
  const parsedResult = parseUrlPattern(pattern);
  if (!parsedResult.isValid || !parsedResult.parsed) {
    return "Use protocol://host/path with optional leading *., *://, and trailing /*.";
  }

  const { protocol, host, hostKind, path, pathKind } = parsedResult.parsed;
  const schemeLabel = protocol === "*" ? "http and https" : protocol;
  const hostLabel =
    hostKind === "any"
      ? "any host"
      : hostKind === "subdomain-wildcard"
        ? `${host} and its subdomains`
        : host;
  const pathLabel =
    pathKind === "any"
      ? "every path"
      : pathKind === "prefix"
        ? `${path.slice(0, -2)} and anything below it`
        : `exactly ${path}`;

  return `Matches ${schemeLabel} on ${hostLabel} for ${pathLabel}.`;
}
