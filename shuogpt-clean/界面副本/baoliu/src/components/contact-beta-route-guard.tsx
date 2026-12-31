import { useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAppStore } from "@/lib/app-store";
import {
  isContactBetaAllowedPath,
  isContactBetaSurfaceOnly,
} from "@/lib/contact-beta-surface";

/** 现网内测：非管理员访问未开放路由 → 重定向 /contact */
export function ContactBetaRouteGuard() {
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user } = useAppStore();

  useEffect(() => {
    if (!isContactBetaSurfaceOnly()) return;
    if (isContactBetaAllowedPath(pathname, { isAdmin: user?.isAdmin })) return;
    router.navigate({
      to: "/contact",
      search: { paused: "1" },
      replace: true,
    });
  }, [pathname, router, user?.isAdmin]);

  return null;
}
