import { describe, expect, it, vi } from "vitest";
import { readPastedContent } from "../src/clipboard";

function item(values: Record<string, Blob>): ClipboardItem {
  return { types: Object.keys(values), getType: vi.fn(async (type: string) => values[type]!) } as unknown as ClipboardItem;
}

describe("paste button clipboard reads", () => {
  it("reads text from the authorized snapshot without a second readText permission request", async () => {
    const readText = vi.fn().mockRejectedValue(new Error("Second read not authorized"));
    const read = vi.fn().mockResolvedValue([item({ "text/plain": new Blob(["  hello  "]) })]);
    expect(await readPastedContent({ read, readText })).toEqual({ kind: "text", text: "hello" });
    expect(read).toHaveBeenCalledTimes(1);
    expect(readText).not.toHaveBeenCalled();
  });

  it("prefers image bytes even when an earlier item offers a text URL", async () => {
    const png = new Blob(["png"], { type: "image/png" });
    const readText = vi.fn();
    const image = item({ "image/jpeg": new Blob(["jpeg"]), "image/png": png });
    const read = vi.fn().mockResolvedValue([item({ "text/plain": new Blob(["https://example.com/image"]) }), image]);
    expect(await readPastedContent({ read, readText })).toEqual({ kind: "image", blob: png });
    expect(image.getType).toHaveBeenCalledWith("image/png");
    expect(readText).not.toHaveBeenCalled();
  });

  it("keeps an image extraction error instead of sending its alt text", async () => {
    const error = new Error("Image representation unavailable");
    const readText = vi.fn();
    const image = item({ "image/png": new Blob(["png"]), "text/plain": new Blob(["alt"]) });
    vi.mocked(image.getType).mockRejectedValue(error);
    await expect(readPastedContent({ read: vi.fn().mockResolvedValue([image]), readText })).rejects.toBe(error);
    expect(readText).not.toHaveBeenCalled();
  });

  it("does not retry another permission request after a denied read", async () => {
    const error = new DOMException("Not allowed", "NotAllowedError");
    const readText = vi.fn();
    await expect(readPastedContent({ read: vi.fn().mockRejectedValue(error), readText })).rejects.toBe(error);
    expect(readText).not.toHaveBeenCalled();
  });

  it("calls read synchronously with its receiver intact before yielding", async () => {
    const clipboard = {
      read: vi.fn(function (this: unknown) {
        expect(this).toBe(clipboard);
        return Promise.resolve([]);
      }),
      readText: vi.fn(),
    };
    const pending = readPastedContent(clipboard);
    expect(clipboard.read).toHaveBeenCalledTimes(1);
    await expect(pending).resolves.toEqual({ kind: "empty" });
  });

  it.each([{ entries: [] }, { entries: [item({ "text/plain": new Blob([" \n "]) })] }])("recognizes an empty snapshot without reading twice", async ({ entries }) => {
    const readText = vi.fn();
    expect(await readPastedContent({ read: vi.fn().mockResolvedValue(entries), readText })).toEqual({ kind: "empty" });
    expect(readText).not.toHaveBeenCalled();
  });

  it("uses readText only when read is not implemented", async () => {
    const readText = vi.fn().mockResolvedValue(" text-only browser ");
    const clipboard = { readText } as unknown as Clipboard;
    expect(await readPastedContent(clipboard)).toEqual({ kind: "text", text: "text-only browser" });
    expect(readText).toHaveBeenCalledTimes(1);
  });

  it("rejects unsupported formats and zero-byte images for native paste recovery", async () => {
    for (const entry of [item({ "text/html": new Blob(["<img>"]) }), item({ "image/png": new Blob([]) })]) {
      await expect(readPastedContent({ read: vi.fn().mockResolvedValue([entry]), readText: vi.fn() })).rejects.toThrow();
    }
  });

  it("reports unavailable APIs for native paste recovery", async () => {
    await expect(readPastedContent(undefined)).rejects.toThrow("unavailable");
    await expect(readPastedContent({} as Clipboard)).rejects.toThrow("unavailable");
  });
});
