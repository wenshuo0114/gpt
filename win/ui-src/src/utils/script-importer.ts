/**
 * Import quick-reply / script library files. Supports .txt (line-delimited or
 * "===" separator) and .docx (via mammoth). Everything runs in the browser.
 */

export async function parseDocumentToReplies(file: File): Promise<string[]> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";

  if (ext === "txt" || ext === "md" || ext === "csv") {
    const text = await file.text();
    return splitScript(text);
  }

  if (ext === "docx") {
    const mammoth = await import("mammoth");
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    return splitScript(result.value);
  }

  if (ext === "doc") {
    throw new Error("旧版 .doc 格式不受支持,请另存为 .docx 后再导入。");
  }

  throw new Error("不支持的格式,请导入 TXT / DOCX 文档。");
}

function splitScript(raw: string): string[] {
  const bySeparator = raw.includes("===") ? raw.split(/={3,}/g) : raw.split(/\r?\n+/);
  return bySeparator.map((s) => s.trim()).filter((s) => s.length > 0 && s.length < 2000);
}
