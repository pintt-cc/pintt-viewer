import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { metaOf, metaSnapshot, subscribeMeta, type Meta } from "./store";

/** 每個畫面自己的捲動區 */
export type Scroller = {
  el: () => HTMLDivElement | null;
  /** 內容畫出來了：捲回上次的位置（y 沒給就用這個畫面記住的） */
  restore: (y?: number) => void;
  /** 這個畫面現在看得到嗎 */
  visible: boolean;
};
export const ScrollerContext = createContext<Scroller>({ el: () => null, restore: () => {}, visible: true });
export const useScroller = () => useContext(ScrollerContext);

/** 目前是不是 BBS 風格（深色） */
export const ThemeContext = createContext(false);
export const useTheme = () => useContext(ThemeContext);

export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const f = () => setOn(m.matches);
    m.addEventListener("change", f);
    f();
    return () => m.removeEventListener("change", f);
  }, [query]);
  return on;
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    (f) => { addEventListener("online", f); addEventListener("offline", f); return () => { removeEventListener("online", f); removeEventListener("offline", f); }; },
    () => navigator.onLine,
  );
}

/** 裝置上有沒有這篇、看過沒 */
export function useMeta(key: string): Meta | undefined {
  useSyncExternalStore(subscribeMeta, metaSnapshot);
  return metaOf(key);
}
export const useMetaVersion = () => useSyncExternalStore(subscribeMeta, metaSnapshot);
