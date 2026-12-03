export type PastedContent = { kind: "image"; blob: Blob } | { kind: "text"; text: string } | { kind: "empty" };

type ClipboardReader = Pick<Clipboard, "read" | "readText">;

// Call directly from the click handler. A second clipboard read after awaiting
// the first can require another native paste authorization in WebKit.
export async function readPastedContent(clipboard: ClipboardReader | undefined): Promise<PastedContent> {
  if (!clipboard) throw new Error("Clipboard API unavailable");

  if (typeof clipboard.read === "function") {
    const entries = await clipboard.read();
    // Prefer actual image bytes over the URL/alt text also offered by an image.
    for (const entry of entries) {
      const type = entry.types.includes("image/png") ? "image/png" : entry.types.find((value) => value.startsWith("image/"));
      if (type) {
        const blob = await entry.getType(type);
        if (!blob.size) throw new Error("Clipboard image is empty");
        return { kind: "image", blob };
      }
    }
    for (const entry of entries) {
      if (entry.types.includes("text/plain")) {
        const text = (await (await entry.getType("text/plain")).text()).trim();
        if (text) return { kind: "text", text };
      }
    }
    if (entries.some((entry) => entry.types.some((type) => type !== "text/plain"))) {
      throw new Error("Clipboard format unavailable");
    }
    return { kind: "empty" };
  }

  // Only use this on browsers without read(), never as a second permission
  // request after a rejected read(). Native paste remains the recovery path.
  if (typeof clipboard.readText !== "function") throw new Error("Clipboard API unavailable");
  const text = (await clipboard.readText()).trim();
  return text ? { kind: "text", text } : { kind: "empty" };
}
