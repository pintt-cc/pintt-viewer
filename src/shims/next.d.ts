// 網站的頁面檔只用到 Next.js 的幾個型別；App 不裝 Next.js，這裡給最小的宣告讓型別檢查能過
/* eslint-disable @typescript-eslint/no-explicit-any */
declare module "next" {
  export type GetServerSideProps<P = any> = (ctx: any) => Promise<{ props: P } | { redirect: any } | { notFound: true }>;
  export type NextApiRequest = any;
  export type NextApiResponse = any;
}
