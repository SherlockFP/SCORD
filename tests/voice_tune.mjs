// node tests/voice_tune.mjs
import assert from "node:assert/strict";
import { adaptBitrate, adaptBuffer, targetBitrate, threshold, tuneSdp } from "../static/js/voice/tune.js";

const sdp = ["v=0", "m=audio 9 UDP/TLS/RTP/SAVPF 63 111", "a=rtpmap:63 red/48000/2", "a=fmtp:63 111/111", "a=rtpmap:111 opus/48000/2",
  "a=fmtp:111 minptime=10;useinbandfec=1", "a=ptime:20", "m=video 9 UDP/TLS/RTP/SAVPF 96", "a=rtpmap:96 VP8/90000", "a=fmtp:96 x=1", ""].join("\r\n");
const out = tuneSdp(sdp, { bitrate: 96000, stereo: false, ptime: 10 });
assert.match(out, /a=fmtp:111 minptime=10;useinbandfec=1;usedtx=0;maxaveragebitrate=96000;stereo=0/);
assert.equal(out.match(/a=fmtp:111/g).length, 1);
assert.deepEqual(out.match(/a=ptime:\d+/g), ["a=ptime:10"]);
assert.ok(out.includes("a=fmtp:63 111/111") && out.includes("a=fmtp:96 x=1") && out.endsWith("\r\n"));
assert.equal(tuneSdp(out, { bitrate: 96000, stereo: false, ptime: 10 }), out);

assert.equal(targetBitrate("yuksek", 96, 1), 96000);
assert.equal(targetBitrate("dusuk", 96, 1), 32000);
assert.equal(targetBitrate("muzik", 64, 1), 256000);
assert.ok(targetBitrate("muzik", 64, 9) < 100000 && targetBitrate("yuksek", 96, 99) === 24000);
assert.ok(threshold(0) === 0 && threshold(80) > threshold(30));

const fine = { loss: 0, concealed: 0, jitter: 4 }, bad = { loss: .1, concealed: .05, jitter: 60 }, b = {};
assert.equal(adaptBuffer(b, fine, 0), 0);
for (let i = 0; i < 20; i++) adaptBuffer(b, bad, 0);
assert.equal(b.target, 240);
for (let i = 0; i < 40; i++) adaptBuffer(b, fine, 0);
assert.equal(b.target, 0);

const r = {};
assert.equal(adaptBitrate(r, { loss: 0, rtt: 30 }, 96000), 96000);
for (let i = 0; i < 20; i++) adaptBitrate(r, { loss: .2, rtt: 30 }, 96000);
assert.equal(r.rate, 24000);
for (let i = 0; i < 40; i++) adaptBitrate(r, { loss: 0, rtt: 30 }, 96000);
assert.equal(r.rate, 96000);
assert.ok(adaptBitrate(r, { loss: 0, rtt: 900 }, 96000) < 96000);
console.log("tamam");
