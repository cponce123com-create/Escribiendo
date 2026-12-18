import { analyzeManuscript } from "@/lib/story/engine";
import type { AnalysisSection } from "@/lib/story/engine/types";
self.onmessage = (event: MessageEvent<AnalysisSection>) => {
  const report = analyzeManuscript([event.data], { maxCharacters: 100 });
  self.postMessage(report.alerts.slice(0, 24));
};
