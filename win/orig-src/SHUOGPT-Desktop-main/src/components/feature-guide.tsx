import { cn } from "@/lib/utils";

export function FeatureGuide() {
  return (
    <section className="mt-12 flex flex-col items-center justify-center gap-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">功能指南</h2>
        <p className="max-w-[600px] text-[15px] text-muted-foreground">
          探索 SHUO GPT 的流媒体创作、实时翻译与多语言对话的强大能力
        </p>
      </div>
      
      <div className="relative w-full max-w-5xl overflow-hidden rounded-2xl border border-white/10 bg-black/40 shadow-[0_0_50px_-12px_rgba(0,0,0,0.5)] ring-1 ring-white/5 backdrop-blur-xl">
        {/* 
          This video tag points to /features/capcut-guide.mp4 
          Once you export from CapCut, put the file in public/features/capcut-guide.mp4
        */}
        <video 
          className="aspect-video w-full object-cover"
          autoPlay 
          muted 
          loop 
          playsInline
        >
          <source src="/features/capcut-guide.mp4" type="video/mp4" />
          <div className="flex h-full min-h-[400px] w-full items-center justify-center bg-surface/50 text-muted-foreground">
            等待载入 CapCut 视频... (请将视频放至 public/features/capcut-guide.mp4)
          </div>
        </video>
      </div>
    </section>
  );
}
