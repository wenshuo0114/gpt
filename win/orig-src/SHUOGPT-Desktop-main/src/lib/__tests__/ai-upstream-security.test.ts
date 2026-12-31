import { describe, expect, it } from "vitest";
import { validateByokBaseUrl } from "@/lib/ai-upstream";

describe("BYOK upstream security", () => {
  it.each([
    "https://api.openai.com/v1",
    "https://api.deepseek.com/v1",
    "https://api.anthropic.com/v1",
    "https://example-project.supabase.co/functions/v1/chat",
    "https://example.openai.azure.com/openai/deployments/demo",
  ])("allows approved HTTPS providers: %s", (url) => {
    expect(validateByokBaseUrl(url)).toMatch(/^https:/);
  });

  it.each([
    "http://api.openai.com/v1",
    "https://127.0.0.1:8080/v1",
    "https://localhost/v1",
    "https://169.254.169.254/latest/meta-data",
    "https://user:pass@api.openai.com/v1",
    "https://api.openai.com:8443/v1",
    "https://attacker.example/v1",
    "https://api.nghimmo.com/v1",
    "https://api.codexhub.click/v1",
    "not-a-url",
  ])("rejects unsafe or unknown provider: %s", (url) => {
    expect(() => validateByokBaseUrl(url)).toThrow();
  });
});
