// 網站的 lib/api（伺服器端向 public-api 取資料）在 App 裡的替身。
// App 不在瀏覽器裡執行頁面的 getServerSideProps，資料改由 /api/viewer/page 取（見 src/store.ts），
// 這裡只是讓頁面檔案編得過。
export type ApiResult<T> =
  | { kind: "ok"; data: T }
  | { kind: "maintenance"; message: string; ends_at: string | null }
  | { kind: "notfound" }
  | { kind: "expired" }
  | { kind: "error"; status: number };

export async function api<T>(_req: unknown, _path: string): Promise<ApiResult<T>> {
  throw new Error("App 裡不會呼叫伺服器端的 api()");
}

export function bbsFromCookie(_req: unknown): boolean {
  return false;
}
