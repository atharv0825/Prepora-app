import { describe, expect, it } from "vitest";
import { parseRange, rangeResponse, serveVideo } from "../video-ranges.mjs";

const bytes = new Uint8Array(Array.from({ length: 100 }, (_, i) => i));
const full = () =>
  new Response(bytes, { status: 200, headers: { "content-type": "video/mp4", "cache-control": "public,max-age=604800" } });
const req = (range?: string, method = "GET") =>
  new Request("https://prepora.site/videos/hero.mp4", { method, headers: range ? { range } : {} });

describe("parseRange", () => {
  it("reads start-end, open end and suffix ranges", () => {
    expect(parseRange("bytes=0-9", 100)).toEqual({ start: 0, end: 9 });
    expect(parseRange("bytes=90-", 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange("bytes=95-500", 100)).toEqual({ start: 95, end: 99 });
  });
  it("whole file when there is no usable range", () => {
    expect(parseRange(null, 100)).toBeNull();
    expect(parseRange("bytes=0-1,5-9", 100)).toBeNull();
    expect(parseRange("items=0-1", 100)).toBeNull();
  });
  it("unsatisfiable outside the file", () => {
    expect(parseRange("bytes=100-", 100)).toBe("unsatisfiable");
    expect(parseRange("bytes=9-3", 100)).toBe("unsatisfiable");
    expect(parseRange("bytes=-0", 100)).toBe("unsatisfiable");
  });
});

describe("rangeResponse", () => {
  it("answers 206 with the asked bytes", async () => {
    const res = await rangeResponse(req("bytes=10-19"), full());
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 10-19/100");
    expect(res.headers.get("content-length")).toBe("10");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("content-type")).toBe("video/mp4");
    expect(res.headers.get("cache-control")).toBe("public,max-age=604800");
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
  });
  it("answers the whole file with Accept-Ranges when no range is asked", async () => {
    const res = await rangeResponse(req(), full());
    expect(res.status).toBe(200);
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect((await res.arrayBuffer()).byteLength).toBe(100);
  });
  it("answers 416 outside the file", async () => {
    const res = await rangeResponse(req("bytes=200-"), full());
    expect(res.status).toBe(416);
    expect(res.headers.get("content-range")).toBe("bytes */100");
  });
  it("HEAD gets headers only", async () => {
    const res = await rangeResponse(req("bytes=0-1", "HEAD"), full());
    expect(res.status).toBe(206);
    expect(res.headers.get("content-length")).toBe("2");
    expect(res.body).toBeNull();
  });
  it("passes non-200 answers through (404 stays 404)", async () => {
    const res = await rangeResponse(req("bytes=0-1"), new Response("nope", { status: 404 }));
    expect(res.status).toBe(404);
  });
});

describe("serveVideo", () => {
  it("asks ASSETS for the whole file, without the Range header", async () => {
    let seen: Request | undefined;
    const env = { ASSETS: { fetch: async (r: Request) => ((seen = r), full()) } };
    const res = await serveVideo(req("bytes=0-3"), env);
    expect(seen?.headers.get("range")).toBeNull();
    expect(res.status).toBe(206);
  });
  it("refuses other methods", async () => {
    const env = { ASSETS: { fetch: async () => full() } };
    expect((await serveVideo(req(undefined, "POST"), env)).status).toBe(405);
  });
});
