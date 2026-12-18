// Buffer queue pilot. No post creation or other API mutations are implemented.
const NODE = "id text dueAt status channelId";
const PAGE = "pageInfo {endCursor hasNextPage} edges {node {" + NODE + "}}";
const SAFE_ID = /^[\w:-]{1,150}$/;
const endpoint = "https://api.buffer.com";

export async function inspectQueue({apiKey, organizationId, channelId, fetchImpl = globalThis.fetch}) {
  if (!apiKey || !SAFE_ID.test(organizationId || "") || !SAFE_ID.test(channelId || "")) {
    throw new Error("Missing Buffer API credentials or invalid organization/channel ID.");
  }
  const collected = [];
  let cursor = null;
  const seen = new Set();
  for (let page = 0; page < 10; page++) {
    // All non-constant values are JSON-escaped. The only operation is a read query.
    const query = "query PilotQueue { posts(first: 50"
      + (cursor ? ", after: " + JSON.stringify(cursor) : "") + ", input: {organizationId: "
      + JSON.stringify(organizationId) + ", filter: {status: [scheduled, sending], channelIds: ["
      + JSON.stringify(channelId) + "]}}) {" + PAGE + "} }";
    const res = await fetchImpl(endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
      headers: {Authorization: "Bearer " + apiKey, "Content-Type": "application/json"},
      body: JSON.stringify({query}),
    });
    if (!res.ok) throw new Error("Buffer queue query failed (HTTP " + res.status + ").");
    const result = await res.json();
    const chunk = result?.data?.posts;
    if (result?.errors?.length || !Array.isArray(chunk?.edges)
        || typeof chunk?.pageInfo?.hasNextPage !== "boolean") {
      throw new Error("Buffer queue query did not return a complete page.");
    }
    for (const {node} of chunk.edges) {
      if (!node?.id || seen.has(node.id) || node.channelId !== channelId
          || !["scheduled", "sending"].includes(node.status)) {
        throw new Error("Queue results were inconsistent.");
      }
      seen.add(node.id);
      collected.push(node);
    }
    if (!chunk.pageInfo.hasNextPage) return collected;
    const next = chunk.pageInfo.endCursor;
    if (typeof next !== "string" || !next || next === cursor) {
      throw new Error("Queue pagination did not advance.");
    }
    cursor = next;
  }
  throw new Error("Queue exceeded the pilot's safe pagination budget.");
}

// Plan only. candidates are trusted, eligible, approved items already deduped
// against recently sent posts, alternate publishers and the brand/asset ledger.
// Records and content are never printed or written remotely.
export function planRefill({channelId, queued, candidates, cap = 10, pilotLimit = 1}) {
  if (!SAFE_ID.test(channelId || "") || !Number.isInteger(cap) || cap < 1 || cap > 10
      || pilotLimit !== 1 || !Array.isArray(queued) || !Array.isArray(candidates)) {
    throw new Error("Invalid pilot inputs.");
  }
  const normalize = value => String(value ?? "").normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
  const used = new Set(queued.map(item => normalize(item.text)));
  const slots = Math.max(0, cap - queued.length);
  const candidate = slots ? candidates.find(item => {
    const text = normalize(item?.text);
    return item?.approved === true && item?.eligible === true && item?.channelId === channelId
      && SAFE_ID.test(item?.id || "") && text && !used.has(text);
  }) : undefined;
  return {queueDepth: queued.length, freeSlots: slots, proposedCount: candidate ? 1 : 0,
    proposedId: candidate?.id ?? null};
}
