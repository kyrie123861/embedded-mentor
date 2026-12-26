import { useEffect, useMemo } from "react";
import { ENGINEERING_QUOTES } from "@/data/seedData";
import { useAppStore } from "@/store/useAppStore";

export function SplashScreen() {
  const dismissSplash = useAppStore((s) => s.dismissSplash);
  const knowledgeNodes = useAppStore((s) => s.knowledgeNodes);

  const quote = useMemo(() => {
    const weakest = [...knowledgeNodes].sort((a, b) => a.masteryScore - b.masteryScore)[0];
    if (weakest) {
      const matched = ENGINEERING_QUOTES.find((q) => q.tag === weakest.category);
      if (matched) return matched;
    }
    const dayIdx = new Date().getDate() % ENGINEERING_QUOTES.length;
    return ENGINEERING_QUOTES[dayIdx];
  }, [knowledgeNodes]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      dismissSplash();
    }, 3000);

    const onKey = () => dismissSplash();
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [dismissSplash]);

  return (
    <div
      onClick={dismissSplash}
      role="button"
      tabIndex={0}
      aria-label="跳过开场仪式进入今日驾驶"
      className="blueprint-grid fixed inset-0 z-50 flex cursor-pointer flex-col justify-between p-12 select-none"
    >
      {/* 左上角极简规格标注 */}
      <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-4">
        <div className="flex items-center gap-3">
          <span className="inline-block h-2.5 w-2.5 bg-[var(--accent)]" />
          <span className="font-mono-data text-[13px] text-[var(--text-secondary)]">
            EMBEDDED MENTOR · REV 1.0
          </span>
        </div>
        <span className="text-[13px] text-[var(--text-muted)]">点击或按任意键跳过</span>
      </div>

      {/* 中部左对齐大字名言 */}
      <div className="my-auto max-w-3xl pl-2 animate-draft-reveal">
        <div className="mb-4 text-[13px] font-medium text-[var(--accent)]">
          今日关注：{quote.tag}
        </div>
        <h1 className="m-0 border-l-[3px] border-[var(--accent)] pl-6 text-[34px] leading-[1.35] font-semibold tracking-tight text-[var(--text-primary)]">
          “{quote.text}”
        </h1>
        <p className="mt-5 pl-7 text-[14px] text-[var(--text-secondary)]">— {quote.author}</p>
      </div>

      {/* 底部栏 */}
      <div className="flex items-center justify-between border-t border-[var(--border-default)] pt-4 text-[13px] text-[var(--text-muted)]">
        <span>本地优先 · 嵌入式项目陪跑导师</span>
        <span className="font-mono-data">3.0s</span>
      </div>
    </div>
  );
}
