import React from "react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

export type PlatformType = "whatsapp" | "telegram" | "wechat" | "line" | "messenger" | "signal" | "discord" | "all";

interface PlatformIconProps {
  platform: PlatformType | string;
  className?: string;
  size?: "sm" | "md" | "lg";
  showBg?: boolean;
}

export function PlatformIcon({ platform, className, size = "md", showBg = true }: PlatformIconProps) {
  const p = (platform || "all").toLowerCase();

  const iconSizes = {
    sm: "h-3.5 w-3.5",
    md: "h-4 w-4",
    lg: "h-5 w-5",
  };

  const bgSizes = {
    sm: "h-5 w-5 rounded-md",
    md: "h-6.5 w-6.5 rounded-lg",
    lg: "h-8 w-8 rounded-xl",
  };

  // 1:1 精准官方品牌矢量 SVG 库
  const renderVectorSvg = (type: string) => {
    switch (type) {
      case "whatsapp":
        return (
          <svg className={cn(iconSizes[size])} viewBox="0 0 24 24" fill="currentColor">
            <path d="M12.012 2c-5.506 0-9.989 4.478-9.99 9.984a9.94 9.94 0 001.332 4.984L2 22l5.228-1.37a9.96 9.96 0 004.782 1.221h.005c5.505 0 9.988-4.478 9.99-9.985A9.957 9.957 0 0012.012 2zm5.835 14.502c-.247.692-1.229 1.328-1.996 1.492-.525.112-1.21.203-3.513-.748-2.946-1.217-4.839-4.218-4.986-4.415-.145-.195-1.196-1.591-1.196-3.034 0-1.444.756-2.155 1.025-2.446.268-.292.585-.365.78-.365.195 0 .39.002.56.01.18.01.423-.068.663.507.247.59.845 2.062.918 2.211.073.149.122.324.025.518-.097.195-.146.316-.293.487-.146.171-.307.382-.439.513-.146.146-.299.305-.129.597.17.292.756 1.248 1.625 2.022 1.117.994 2.059 1.303 2.351 1.449.292.146.463.122.634-.073.17-.195.731-.852.926-1.144.195-.292.39-.244.657-.146.268.098 1.706.804 2.0.95.293.146.487.219.56.341.073.122.073.71-.174 1.402z" />
          </svg>
        );
      case "telegram":
        return (
          <svg className={cn(iconSizes[size])} viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z" />
          </svg>
        );
      case "wechat":
        return (
          <svg className={cn(iconSizes[size])} viewBox="0 0 24 24" fill="currentColor">
            <path d="M8.5 3C4.36 3 1 5.91 1 9.5c0 2.05 1.1 3.87 2.83 5.09L3.08 17.5l3.29-1.65c.67.18 1.38.28 2.13.28.2 0 .4-.01.6-.02C8.42 15.14 8 13.88 8 12.5c0-3.59 3.58-6.5 8-6.5.17 0 .33.01.5.02C15.34 4.19 12.15 3 8.5 3zm-2.25 4c.69 0 1.25.56 1.25 1.25S6.94 9.5 6.25 9.5 5 8.94 5 8.25 5.56 7 6.25 7zm4.5 0c.69 0 1.25.56 1.25 1.25s-.56 1.25-1.25 1.25-1.25-.56-1.25-1.25.56-1.25 1.25-1.25zM16 8c-3.87 0-7 2.69-7 6s3.13 6 7 6c.66 0 1.3-.08 1.91-.23L20.5 21l-.64-2.56C21.6 17.26 23 15.74 23 14c0-3.31-3.13-6-7-6zm-2 4.25c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm4 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1z" />
          </svg>
        );
      case "line":
        return (
          <svg className={cn(iconSizes[size])} viewBox="0 0 24 24" fill="currentColor">
            <path d="M19.34 10.03c.33 0 .6.27.6.6v3.25c0 .33-.27.6-.6.6h-2.1v.6h2.1c.33 0 .6.27.6.6v.6c0 .33-.27.6-.6.6h-3.3c-.33 0-.6-.27-.6-.6V10.63c0-.33.27-.6.6-.6h3.3zm-6.24 0c.33 0 .6.27.6.6v5.6c0 .33-.27.6-.6.6h-.6c-.33 0-.6-.27-.6-.6v-5.6c0-.33.27-.6.6-.6h.6zm-2.4 0c.33 0 .6.27.6.6v5.6c0 .33-.27.6-.6.6h-.6c-.19 0-.35-.09-.46-.23L7.38 12.3v3.93c0 .33-.27.6-.6.6h-.6c-.33 0-.6-.27-.6-.6v-5.6c0-.33.27-.6.6-.6h.6c.19 0 .36.09.47.23l2.25 3.32v-3.95c0-.33.27-.6.6-.6h.6zm-6.3 0c.33 0 .6.27.6.6v5.6c0 .33-.27.6-.6.6h-2.7c-.33 0-.6-.27-.6-.6v-5.6c0-.33.27-.6.6-.6h.6c.33 0 .6.27.6.6v5h1.5v-5.6c0-.33.27-.6.6-.6h.6zM12 2C6.48 2 2 5.92 2 10.75c0 4.31 3.63 7.95 8.53 8.63.33.07.78.22.9.5.1.25.07.64.03.89l-.15.93c-.05.29-.23 1.13.99.62 1.22-.51 6.59-3.88 8.99-6.64C22.84 14.18 24 12.33 24 10.75 24 5.92 19.52 2 12 2z" />
          </svg>
        );
      case "messenger":
        return (
          <svg className={cn(iconSizes[size])} viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2C6.477 2 2 6.145 2 11.258c0 2.91 1.45 5.516 3.716 7.215V22l3.376-1.854c.904.25 1.867.386 2.908.386 5.523 0 10-4.145 10-9.274S17.523 2 12 2zm1.002 12.441l-2.545-2.715-4.967 2.715 5.464-5.8 2.597 2.715 4.915-2.715-5.464 5.8z" />
          </svg>
        );
      case "signal":
        return (
          <svg className={cn(iconSizes[size])} viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm-1-13h2v6h-2zm0 8h2v2h-2z" />
          </svg>
        );
      case "discord":
        return (
          <svg className={cn(iconSizes[size])} viewBox="0 0 24 24" fill="currentColor">
            <path d="M20.317 4.37a19.791 19.791 0 00-4.885-1.515.074.074 0 00-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 00-5.487 0 12.64 12.64 0 00-.617-1.25.077.077 0 00-.079-.037A19.736 19.736 0 003.677 4.37a.07.07 0 00-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 00.031.057 19.9 19.9 0 005.993 3.03.078.078 0 00.084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 01-1.872-.892.077.077 0 01-.008-.128 10.2 10.2 0 00.372-.292.074.074 0 01.077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 01.078.01c.12.098.246.198.373.292a.077.077 0 01-.006.127 12.299 12.299 0 01-1.873.892.077.077 0 00-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 00.084.028 19.839 19.839 0 006.002-3.03.077.077 0 00.032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 00-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
          </svg>
        );
      default:
        return (
          <svg className={cn(iconSizes[size])} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="2" y1="12" x2="22" y2="12" />
            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
          </svg>
        );
    }
  };

  // 高颜值品牌色彩与背景
  const styleMap: Record<string, { bg: string; text: string }> = {
    whatsapp: {
      bg: "bg-[#25D366]/15 border-[#25D366]/40 text-[#25D366]",
      text: "text-[#25D366]",
    },
    telegram: {
      bg: "bg-[#229ED9]/15 border-[#229ED9]/40 text-[#229ED9]",
      text: "text-[#229ED9]",
    },
    wechat: {
      bg: "bg-[#07C160]/15 border-[#07C160]/40 text-[#07C160]",
      text: "text-[#07C160]",
    },
    line: {
      bg: "bg-[#00B900]/15 border-[#00B900]/40 text-[#00B900]",
      text: "text-[#00B900]",
    },
    messenger: {
      bg: "bg-[#0084FF]/15 border-[#0084FF]/40 text-[#0084FF]",
      text: "text-[#0084FF]",
    },
    signal: {
      bg: "bg-[#3A76F0]/15 border-[#3A76F0]/40 text-[#3A76F0]",
      text: "text-[#3A76F0]",
    },
    discord: {
      bg: "bg-[#5865F2]/15 border-[#5865F2]/40 text-[#5865F2]",
      text: "text-[#5865F2]",
    },
    all: {
      bg: "bg-primary/15 border-primary/40 text-primary",
      text: "text-primary",
    },
  };

  const current = styleMap[p] || styleMap.all;

  if (!showBg) {
    return <span className={cn("inline-flex shrink-0 items-center justify-center", current.text, className)}>{renderVectorSvg(p)}</span>;
  }

  return (
    <div className={cn("inline-flex shrink-0 items-center justify-center border font-bold shadow-xs transition-colors", bgSizes[size], current.bg, className)}>
      {renderVectorSvg(p)}
    </div>
  );
}

export function PlatformBadge({ platform, label }: { platform: string; label?: string }) {
  const { t } = useI18n();
  const p = (platform || "all").toLowerCase();
  const names: Record<string, string> = {
    whatsapp: "WhatsApp",
    telegram: "Telegram",
    wechat: "WeChat",
    line: "LINE",
    messenger: "Messenger",
    signal: "Signal",
    discord: "Discord",
    all: t("platform.all_groups"),
  };

  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-border/80 bg-surface/80 px-2 py-0.5 text-[11px] font-bold shadow-2xs">
      <PlatformIcon platform={p} size="sm" />
      <span>{label || names[p] || platform}</span>
    </span>
  );
}
