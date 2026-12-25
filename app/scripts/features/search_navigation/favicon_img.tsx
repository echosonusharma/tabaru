import { h } from "preact";
import { useEffect, useState } from "preact/hooks";
import browser from "webextension-polyfill";
import { broadcastMsgToServiceWorker } from "../../utils";

const cache = new Map<string, Promise<string>>();

/** Icon as a data URL, or "" when there is none. Requested once per page. */
function loadFavicon(iconUrl: string): Promise<string> {
  let icon = cache.get(iconUrl);
  if (!icon) {
    icon = iconUrl.startsWith("data:")
      ? Promise.resolve(iconUrl)
      : broadcastMsgToServiceWorker({ action: "fetchFavicon", data: { iconUrl } }).then((data) => data ?? "");
    cache.set(iconUrl, icon);
  }
  return icon;
}

export function FaviconImg({ favIconUrl }: { favIconUrl?: string }) {
  const [icon, setIcon] = useState("");

  useEffect(() => {
    let cancelled = false;
    setIcon("");
    if (favIconUrl) {
      loadFavicon(favIconUrl).then((loaded) => {
        if (!cancelled) setIcon(loaded);
      });
    }
    return () => { cancelled = true; };
  }, [favIconUrl]);

  return (
    <img
      src={icon || browser.runtime.getURL("images/tabaru-icon.svg")}
      onError={() => setIcon("")}
      alt=""
      className="tab-favicon"
    />
  );
}
