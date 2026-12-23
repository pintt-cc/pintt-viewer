// next/link 的替身：App 有的頁面在 App 裡換頁（不重新載入），沒有的開一般網頁版（新分頁）
import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from "react";
import { isInternal, navigate, SITE } from "../router";
import { prefetchHref } from "../store";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href: string; prefetch?: boolean; replace?: boolean; children?: ReactNode };

export default function Link({ href, prefetch: _p, replace, onClick, children, ...rest }: Props) {
  if (!isInternal(href)) {
    return <a href={SITE + href} target="_blank" rel="noopener" onClick={onClick} {...rest}>{children}</a>;
  }
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    // 要開新分頁（Ctrl／⌘／中鍵）就交給瀏覽器
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(href, { replace });
  };
  // 手指或滑鼠一碰到就先去拿資料：等放開、換頁時通常已經到了
  return <a href={href} onClick={click} onPointerDown={() => prefetchHref(href)} {...rest}>{children}</a>;
}
