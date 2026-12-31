import { useEffect, useState } from "react";
import { supabase, isCloudTranslationHistoryEnabled } from "@/integrations/supabase/client";
type Session = { user?: { id?: string } | null } | null;

export interface TranslationRow {
  id: string;
  user_id: string;
  source_text: string;
  translated_text: string;
  source_lang: string | null;
  target_lang: string;
  tone: string | null;
  created_at: string;
}

export interface HistoryFilters {
  search?: string;
  sourceLang?: string; // "" or "all" = any
  targetLang?: string;
  from?: string; // ISO date
  to?: string;
}

/** React hook exposing the current Supabase session (null when signed out). */
export function useSupabaseSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      setSession(data.session ?? null);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);
  return { session, ready };
}

/**
 * Best-effort persistence — no-ops when cloud history gate is closed
 * (default: local keep; we are not a translation cloud warehouse).
 */
export async function saveTranslation(input: {
  source_text: string;
  translated_text: string;
  source_lang?: string | null;
  target_lang: string;
  tone?: string | null;
}): Promise<TranslationRow | null> {
  if (!isCloudTranslationHistoryEnabled()) return null;
  const { data: s } = await supabase.auth.getSession();
  const user = s.session?.user;
  if (!user) return null;
  const { data, error } = await supabase
    .from("translations")
    .insert({
      user_id: user.id,
      source_text: input.source_text,
      translated_text: input.translated_text,
      source_lang: input.source_lang ?? null,
      target_lang: input.target_lang,
      tone: input.tone ?? null,
    })
    .select()
    .single();
  if (error) {
    console.warn("[history] save failed", error.message);
    return null;
  }
  return data as TranslationRow;
}

export async function listTranslations(filters: HistoryFilters = {}): Promise<TranslationRow[]> {
  if (!isCloudTranslationHistoryEnabled()) return [];
  let q = supabase
    .from("translations")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  if (filters.sourceLang && filters.sourceLang !== "all") {
    q = q.eq("source_lang", filters.sourceLang);
  }
  if (filters.targetLang && filters.targetLang !== "all") {
    q = q.eq("target_lang", filters.targetLang);
  }
  if (filters.from) q = q.gte("created_at", filters.from);
  if (filters.to) q = q.lte("created_at", filters.to);
  if (filters.search && filters.search.trim()) {
    const term = filters.search.replace(/[%,]/g, " ").trim();
    q = q.or(`source_text.ilike.%${term}%,translated_text.ilike.%${term}%`);
  }
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as TranslationRow[];
}

export async function deleteTranslation(id: string): Promise<void> {
  if (!isCloudTranslationHistoryEnabled()) return;
  const { error } = await supabase.from("translations").delete().eq("id", id);
  if (error) throw error;
}

export async function signInCloud(email: string, password: string) {
  if (!isCloudTranslationHistoryEnabled()) {
    throw new Error("Cloud translation history is locked by product policy.");
  }
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signUpCloud(email: string, password: string) {
  if (!isCloudTranslationHistoryEnabled()) {
    throw new Error("Cloud translation history is locked by product policy.");
  }
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: window.location.origin + "/history" },
  });
  if (error) throw error;
}

export async function signOutCloud() {
  await supabase.auth.signOut();
}
