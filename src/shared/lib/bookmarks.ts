// App 沒有收藏：收藏清單與會員頁面都開一般網頁版，那裡是另一個網域，存在這裡的收藏帶不過去。
// 所以收藏按鈕一律不顯示（網站版的實作見 pintt-website 的 web/public/lib/bookmarks.ts）。
export type Kind = "articles" | "memes" | "links";
export const LOCAL_LIMIT = 0;
type Hook = { show: boolean; on: boolean; toggle: () => Promise<void> };
const off = (_id: number): Hook => ({ show: false, on: false, toggle: async () => {} });
export const useBookmark = off;
export const useMemeBookmark = off;
export const useLinkBookmark = off;
export const localBookmarks = (_kind: Kind): { id: number; saved_at: string }[] => [];
export const bookmarkMode = async (): Promise<"member" | "local"> => "local";
export const removeBookmark = async (_kind: Kind, _id: number) => {};
