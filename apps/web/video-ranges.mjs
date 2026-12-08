// Byte-range answers for the landing videos (/videos/*).
//
// Workers static assets always answer with the whole file (200), even when the browser asks for
// a range. Chrome then plays the file only as fast as it downloads, so on a cold first visit the
// video stalls half-way; iPhone Safari refuses to play video without 206 answers at all.
// wrangler.jsonc sends /videos/* to the Worker first (assets.run_worker_first); this module
// fetches the file from the ASSETS binding and answers the Range itself. The files are small
// (under 2 MB), so slicing them in memory is cheap.

/**
 * Parses a single "bytes=" range against a file of `size` bytes.
 * Returns { start, end } (inclusive), null when there is no usable Range header (answer the
 * whole file), or "unsatisfiable" (answer 416). Multi-range requests get the whole file.
 * @param {string | null} header
 * @param {number} size
 */
export function parseRange(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return null;
  const [, a, b] = m;
  if (a === "" && b === "") return null;
  let start;
  let end;
  if (a === "") {
    // Suffix range: the last N bytes.
    const n = Number(b);
    if (n === 0) return "unsatisfiable";
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(a);
    end = b === "" ? size - 1 : Math.min(Number(b), size - 1);
  }
  if (start >= size || start > end) return "unsatisfiable";
  return { start, end };
}

/**
 * Turns a full 200 response into the answer for `request`: 206 with the asked bytes, 416 when
 * the range is outside the file, or the whole file with Accept-Ranges when no range was asked.
 * @param {Request} request
 * @param {Response} full
 */
export async function rangeResponse(request, full) {
  if (full.status !== 200) return full;
  const body = await full.arrayBuffer();
  const size = body.byteLength;
  const headers = new Headers(full.headers);
  headers.set("accept-ranges", "bytes");
  headers.delete("content-encoding"); // the bytes below are the file itself

  const range = parseRange(request.headers.get("range"), size);
  const head = request.method === "HEAD";
  if (range === "unsatisfiable") {
    headers.set("content-range", `bytes */${size}`);
    headers.set("content-length", "0");
    return new Response(null, { status: 416, headers });
  }
  if (range === null) {
    headers.set("content-length", String(size));
    return new Response(head ? null : body, { status: 200, headers });
  }
  const slice = body.slice(range.start, range.end + 1);
  headers.set("content-range", `bytes ${range.start}-${range.end}/${size}`);
  headers.set("content-length", String(slice.byteLength));
  return new Response(head ? null : slice, { status: 206, headers });
}

/**
 * The Worker's answer for /videos/* (GET and HEAD). Asks ASSETS for the whole file (no Range,
 * so the asset layer can use its cache), then cuts the range out.
 * @param {Request} request
 * @param {{ ASSETS: { fetch: (r: Request) => Promise<Response> } }} env
 */
export async function serveVideo(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  }
  const full = await env.ASSETS.fetch(new Request(request.url, { method: "GET" }));
  return rangeResponse(request, full);
}
