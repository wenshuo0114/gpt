import { afterEach, describe, expect, it } from "vitest";
import {
  isMessiahGatewayUrl,
  listUpstreamCandidates,
  resolveBuiltinChatModel,
} from "@/lib/ai-upstream";

const PREV = {
  url: process.env.SHUOGPT_CHAT_URL,
  key: process.env.SHUOGPT_CHAT_API_KEY,
  model: process.env.SHUOGPT_CHAT_MODEL,
  xai: process.env.XAI_API_KEY,
  deepseek: process.env.DEEPSEEK_API_KEY,
};

afterEach(() => {
  for (const [k, v] of Object.entries({
    SHUOGPT_CHAT_URL: PREV.url,
    SHUOGPT_CHAT_API_KEY: PREV.key,
    SHUOGPT_CHAT_MODEL: PREV.model,
    XAI_API_KEY: PREV.xai,
    DEEPSEEK_API_KEY: PREV.deepseek,
  })) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("isMessiahGatewayUrl", () => {
  it("detects retired supabase api-v1-chat", () => {
    expect(
      isMessiahGatewayUrl(
        "https://gfqwqlrmtlkcgyzzhvio.supabase.co/functions/v1/api-v1-chat",
      ),
    ).toBe(true);
    expect(isMessiahGatewayUrl("https://api.openai.com/v1")).toBe(false);
  });
});

describe("resolveBuiltinChatModel", () => {
  it("never keeps messiah-v1 / god-c4 even on retired Edge URL", () => {
    process.env.SHUOGPT_CHAT_MODEL = "gpt-4o-mini";
    expect(
      resolveBuiltinChatModel(
        "https://gfqwqlrmtlkcgyzzhvio.supabase.co/functions/v1/api-v1-chat",
        "messiah-v1",
      ),
    ).toBe("gpt-4o-mini");
    expect(
      resolveBuiltinChatModel(
        "https://gfqwqlrmtlkcgyzzhvio.supabase.co/functions/v1/api-v1-chat",
        "god-c4",
      ),
    ).toBe("gpt-4o-mini");
  });

  it("maps retired product ids to env model on OpenAI-compatible host", () => {
    process.env.SHUOGPT_CHAT_MODEL = "gpt-4o-mini";
    expect(resolveBuiltinChatModel("https://api.openai.com/v1", "messiah-v1")).toBe(
      "gpt-4o-mini",
    );
    expect(resolveBuiltinChatModel("https://api.openai.com/v1", "god-c4")).toBe(
      "gpt-4o-mini",
    );
    expect(resolveBuiltinChatModel("https://api.openai.com/v1", undefined)).toBe(
      "gpt-4o-mini",
    );
  });

  it("passes through explicit non-product models on bypass host", () => {
    process.env.SHUOGPT_CHAT_MODEL = "gpt-4o-mini";
    expect(
      resolveBuiltinChatModel("https://api.openai.com/v1", "claude-opus-4-6"),
    ).toBe("claude-opus-4-6");
  });
});

describe("listUpstreamCandidates builtin_chat", () => {
  it("uses bypass model when SHUOGPT_CHAT points at OpenAI-compatible host", () => {
    process.env.XAI_API_KEY = "";
    process.env.DEEPSEEK_API_KEY = "";
    process.env.SHUOGPT_CHAT_URL = "https://api.openai.com/v1";
    process.env.SHUOGPT_CHAT_API_KEY = "sk-test-bypass-key-for-unit";
    process.env.SHUOGPT_CHAT_MODEL = "gpt-4o-mini";

    const list = listUpstreamCandidates({ model: "messiah-v1" });
    const builtin = list.find((c) => c.label === "builtin_chat");
    expect(builtin).toBeTruthy();
    expect(builtin!.url).toContain("/chat/completions");
    expect(builtin!.model).toBe("gpt-4o-mini");
  });

  it("prefers deepseek_direct before builtin_chat when DEEPSEEK_API_KEY is set", () => {
    process.env.XAI_API_KEY = "";
    process.env.DEEPSEEK_API_KEY = "sk-test-deepseek-for-unit";
    process.env.SHUOGPT_CHAT_URL = "https://api.openai.com/v1";
    process.env.SHUOGPT_CHAT_API_KEY = "sk-test-bypass-key-for-unit";
    process.env.SHUOGPT_CHAT_MODEL = "gpt-4o-mini";

    const list = listUpstreamCandidates({ model: "messiah-v1" });
    expect(list[0]?.label).toBe("deepseek_direct");
    expect(list[0]?.model).toBe("deepseek-v4-flash");
    expect(list.find((c) => c.label === "builtin_chat")).toBeTruthy();
  });
});
