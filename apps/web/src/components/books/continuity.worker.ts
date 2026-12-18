import { sectionReview } from "@/lib/editor/section-review";
import { analyzeManuscript } from "@/lib/story/engine";
import type { AnalysisSection } from "@/lib/story/engine/types";
self.onmessage = (event: MessageEvent<AnalysisSection>) => {
  const report = analyzeManuscript([event.data], { maxCharacters: 100 });
  self.postMessage(sectionReview(event.data.content, report));
};
