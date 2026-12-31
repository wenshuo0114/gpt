import { describe, expect, it } from "vitest";
import {
  DEFAULT_SHUOGPT_CHAT_MODEL,
  DEFAULT_SHUOGPT_CHAT_URL,
  coerceModelForEndpoint,
  extractChatContent,
  extractUpstreamErrorMessage,
  normalizeUpstreamModelId,
  resolveChatCompletionsUrl,
} from "@/lib/chat-upstream";

describe("resolveChatCompletionsUrl", () => {
  it("keeps full api-v1-chat URL as-is", () => {
    const edge =
      "https://gfqwqlrmtlkcgyzzhvio.supabase.co/functions/v1/api-v1-chat";
    expect(resolveChatCompletionsUrl(edge)).toBe(edge);
    expect(resolveChatCompletionsUrl(edge + "/")).toBe(edge);
  });

  it("default upstream is DeepSeek chat completions", () => {
    expect(DEFAULT_SHUOGPT_CHAT_URL).toBe(
      "https://api.deepseek.com/v1/chat/completions",
    );
    expect(resolveChatCompletionsUrl("https://api.deepseek.com/v1")).toBe(
      "https://api.deepseek.com/v1/chat/completions",
    );
  });

  it("keeps OpenAI chat/completions URL as-is", () => {
    expect(resolveChatCompletionsUrl("https://api.openai.com/v1/chat/completions")).toBe(
      "https://api.openai.com/v1/chat/completions",
    );
  });

  it("appends /chat/completions to OpenAI-style roots", () => {
    expect(resolveChatCompletionsUrl("https://api.openai.com/v1")).toBe(
      "https://api.openai.com/v1/chat/completions",
    );
    expect(resolveChatCompletionsUrl("https://api.deepseek.com/v1/")).toBe(
      "https://api.deepseek.com/v1/chat/completions",
    );
  });
});

describe("extractChatContent", () => {
  it("reads OpenAI choices[0].message.content", () => {
    expect(
      extractChatContent({
        choices: [{ message: { role: "assistant", content: "你好" } }],
      }),
    ).toBe("你好");
  });

  it("reads flat content field", () => {
    expect(extractChatContent({ content: "hi" })).toBe("hi");
  });
});

describe("extractUpstreamErrorMessage", () => {
  it("prefers nested error.message from upstream gateway", () => {
    const raw = JSON.stringify({
      error: {
        message: "Missing or malformed API key. Use Authorization: Bearer sk-...",
        type: "invalid_request_error",
        code: "invalid_api_key",
      },
    });
    expect(extractUpstreamErrorMessage(401, raw)).toContain("Bearer sk-");
  });
});

describe("default upstream model", () => {
  it("defaults to DeepSeek flash for translation", () => {
    expect(DEFAULT_SHUOGPT_CHAT_MODEL).toBe("deepseek-v4-flash");
  });
});

describe("DeepSeek model migration", () => {
  it("maps deepseek-chat → deepseek-v4-flash", () => {
    expect(normalizeUpstreamModelId("deepseek-chat")).toBe("deepseek-v4-flash");
    expect(normalizeUpstreamModelId("DeepSeek-Chat")).toBe("deepseek-v4-flash");
  });

  it("forces valid model on DeepSeek host", () => {
    expect(coerceModelForEndpoint("https://api.deepseek.com/v1/chat/completions", "deepseek-chat")).toBe(
      "deepseek-v4-flash",
    );
    expect(coerceModelForEndpoint("https://api.deepseek.com/v1", "deepseek-v4-pro")).toBe(
      "deepseek-v4-pro",
    );
    expect(coerceModelForEndpoint("https://api.deepseek.com/v1", "messiah-v1")).toBe(
      "deepseek-v4-flash",
    );
    expect(coerceModelForEndpoint("https://api.deepseek.com/v1", "god-c4")).toBe(
      "deepseek-v4-pro",
    );
  });
});
