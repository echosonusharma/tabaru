import { logger } from "../../../utils";

function isPrivateOrLocalUrl(url: string): boolean {
  const { hostname } = new URL(url);
  return (
    hostname === "localhost" ||
    hostname === "[::1]" ||
    /^(10|127|192\.168|172\.(1[6-9]|2\d|3[01]))\.[\d.]+$/.test(hostname)
  );
}

/**
 * Icon as a data URL, or "" when unavailable. Pages cannot load these URLs
 * themselves: the site's CSP applies to the overlay's <img> elements.
 */
export async function fetchFavicon(iconUrl: string): Promise<string> {
  try {
    if (isPrivateOrLocalUrl(iconUrl)) return "";
    const response = await fetch(iconUrl);
    if (!response.ok) return "";

    let binary = "";
    for (const byte of new Uint8Array(await response.arrayBuffer())) {
      binary += String.fromCharCode(byte);
    }
    return `data:${response.headers.get("content-type") || "image/png"};base64,${btoa(binary)}`;
  } catch (error) {
    logger("Favicon fetch failed:", error);
    return "";
  }
}
