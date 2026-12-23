// next/router 的替身：共用元件只用到 asPath 與 push
import { navigate, useLoc } from "../router";

export function useRouter() {
  const loc = useLoc();
  return {
    asPath: loc.path + loc.search,
    pathname: loc.path,
    query: Object.fromEntries(new URLSearchParams(loc.search)) as Record<string, string | undefined>,
    isReady: true,
    push: (to: string) => { navigate(to); return Promise.resolve(true); },
    replace: (to: string) => { navigate(to, { replace: true }); return Promise.resolve(true); },
    back: () => history.back(),
  };
}
