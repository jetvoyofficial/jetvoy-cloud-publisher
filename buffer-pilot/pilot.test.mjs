import test from "node:test";
import assert from "node:assert/strict";
import {inspectQueue, planRefill} from "./pilot.mjs";

const args = {apiKey: "fake-key", organizationId: "mock-org", channelId: "mock-channel"};
const queued = [{id:"p1",text:"Sample copy",status:"scheduled",channelId:args.channelId}];
const item = {id:"approved-id",text:"Alternate caption",approved:true,eligible:true,channelId:args.channelId};
const response = (edges, hasNextPage = false, endCursor = null) =>
  new Response(JSON.stringify({data: {posts: {edges:edges.map(node => ({node})),pageInfo:{hasNextPage,endCursor}}}}));

test("reads complete paginated data without publishing", async () => {
  let page = 0;
  const result = await inspectQueue({...args, fetchImpl: async (url, input) => {
    assert.equal(url, "https://api.buffer.com");
    assert.equal(input.headers.Authorization, "Bearer fake-key");
    assert.equal(input.redirect, "error");
    const {query} = JSON.parse(input.body);
    assert.match(query, /^query PilotQueue/);
    assert.match(query, /status: \[scheduled, sending\]/);
    assert.doesNotMatch(query, /createPost|mutation/i);
    if (++page === 1) return response(queued, true, "cursor");
    assert.match(query, /after: "cursor"/);
    return response([{...queued[0],id:"p2",status:"sending"}]);
  }});
  assert.equal(result.length, 2);
});

test("fails closed on auth, HTTP or GraphQL errors", async () => {
  const never = () => assert.fail("should not fetch");
  await assert.rejects(inspectQueue({...args, apiKey:"", fetchImpl:never}), /Missing/);
  await assert.rejects(inspectQueue({...args, fetchImpl:async () => new Response(null,{status:401})}), /HTTP 401/);
  await assert.rejects(inspectQueue({...args, fetchImpl:async () => new Response('{"errors":[{}]}')}), /complete page/);
  await assert.rejects(inspectQueue({...args, fetchImpl:async () => response(queued,true,null)}), /did not advance/);
});

test("plans at most one, rejects duplicates, wrong-channel and ineligible candidates", () => {
  const candidates = [
    {...item,id:"duplicate",text:"sample   COPY"}, {...item,id:"elsewhere",channelId:"other"},
    {...item,id:"unapproved",approved:false}, {...item,id:"ineligible",eligible:false},item,
    {...item,id:"second",text:"Another caption"}
  ];
  assert.deepEqual(planRefill({...args,queued,candidates}), {queueDepth:1,freeSlots:9,proposedCount:1,proposedId:"approved-id"});
  assert.equal(planRefill({...args,queued,candidates,cap:1}).proposedCount,0);
  assert.throws(() => planRefill({...args,queued,candidates,cap:11}), /Invalid/);
});
