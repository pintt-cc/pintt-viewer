// 很長的清單（幾千則推文）分段畫：只有畫面附近的幾段真的畫出來，其餘用同樣高度的空白佔位。
// 這樣開一篇五千推的文章和開一篇五十推的一樣快，捲動也不會卡。
// 畫過的段落記住實際高度，離開畫面後換回空白時高度不變，所以捲軸長度與位置不會跳。
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useScroller } from "../hooks";

const SIZE = 40;

function Chunk({ first, estimate, children }: { first: boolean; estimate: number; children: () => ReactNode }) {
  const scroller = useScroller();
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(first);
  const height = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // 上下各多畫 1500px，快速捲動時不會看到空白
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { root: scroller.el(), rootMargin: "1500px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [scroller]);
  useLayoutEffect(() => {
    if (on && ref.current) height.current = ref.current.offsetHeight;
  });
  return (
    <div ref={ref} className="pv-chunk" style={on ? undefined : { height: height.current || estimate }}>
      {on ? children() : null}
    </div>
  );
}

export default function Chunks<T>({ rows, rowHeight, render }: { rows: T[]; rowHeight: number; render: (row: T) => ReactNode }) {
  const parts: T[][] = [];
  for (let i = 0; i < rows.length; i += SIZE) parts.push(rows.slice(i, i + SIZE));
  return <>{parts.map((part, i) => <Chunk key={i} first={i < 2} estimate={part.length * rowHeight}>{() => part.map(render)}</Chunk>)}</>;
}
