import { StoreType } from "../../types";
import { Store } from "../../utils";

const searchTabStore: Store<boolean> = new Store("searchTab", StoreType.LOCAL);

/** The overlay is on unless the user turned it off. */
export async function isOverlayEnabled(): Promise<boolean> {
  return (await searchTabStore.get()) !== false;
}

export function setOverlayEnabled(enabled: boolean): Promise<boolean> {
  return searchTabStore.set(enabled);
}
