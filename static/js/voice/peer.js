// Tek kişiyle bağlantı: kusursuz pazarlık (perfect negotiation), kopunca ICE yenileme, ölçüm ve uyarlama.
import { S, pref } from "../store.js";
import { send as wsSend } from "../socket.js";
import { adaptBitrate, adaptBuffer, baseBuffer, tuneSdp } from "./tune.js";

const codecs = kind => RTCRtpReceiver.getCapabilities?.(kind)?.codecs || [];
const opusFirst = (() => {
  const c = codecs("audio"), pick = m => c.filter(x => x.mimeType.toLowerCase() === m);
  return [...pick("audio/red"), ...pick("audio/opus")]; // RED: her pakette bir öncekinin yedeği, kayıpta duyulmaz onarım
})();
const sharpFirst = (() => { // metin ve arayüz için VP9, kamera için donanımın sevdiği varsayılan
  const c = codecs("video"); return [...c.filter(x => x.mimeType === "video/VP9"), ...c.filter(x => x.mimeType !== "video/VP9")];
})();
const VIDEO = { cam: 1_800_000, screen: 6_000_000 };

export class Peer {
  /** host: {local: {rol: {track, stream}}, plan(): {bitrate, stereo, ptime, peers}, media(peer), state(peer), bye(peer)} */
  constructor(id, host, initiate) {
    Object.assign(this, { id, host, sid: crypto.randomUUID().slice(0, 8), rsid: null, started: initiate, ignoring: false, senders: {}, rmids: {}, media: {},
      polite: S.me.id > id, chain: Promise.resolve(), born: Date.now(), downSince: Date.now(), restarts: 0, out: {}, in: {}, stats: null, closed: false });
    const pc = this.pc = new RTCPeerConnection({ iceServers: S.config.ice, bundlePolicy: "max-bundle", rtcpMuxPolicy: "require", iceCandidatePoolSize: 1 });
    // Bağlıyken sinyal ve "ayrıldım" haberi sunucusuz da gider: WebSocket koptuğunda ses yönetilebilir kalır.
    this.dc = pc.createDataChannel("sinyal", { negotiated: true, id: 0 });
    this.dc.onmessage = e => { const d = JSON.parse(e.data); d.bye ? host.bye(this) : this.receive(d); };
    pc.onnegotiationneeded = () => { if (this.started) this.offer(); };
    pc.onicecandidate = e => e.candidate && this.run(() => this.send({ cand: e.candidate }));
    pc.onconnectionstatechange = () => this.connection();
    pc.oniceconnectionstatechange = () => this.connection();
    this.sync();
  }
  get connected() { return this.pc.connectionState === "connected"; }

  /** Pazarlık adımları sırayla yürür; aynı anda gelen mesajlar birbirinin durumunu bozamaz. */
  run(fn) { return this.chain = this.chain.then(() => this.closed ? null : fn()).catch(e => { if (!this.closed) console.warn("Ses bağlantısı:", e.message); }); }

  send(d) {
    const data = { ...d, sid: this.sid, to: this.rsid };
    if (S.online && this.host.joined()) wsSend("rtc", { to: this.id, data });
    else if (this.dc.readyState === "open") this.dc.send(JSON.stringify(data));
  }
  bye() { if (this.dc.readyState === "open") this.dc.send('{"bye":1}'); }

  offer() {
    this.started = true;
    return this.run(async () => {
      if (this.pc.signalingState !== "stable") { this.again = true; return; }
      this.again = false;
      const d = await this.pc.createOffer();
      await this.local(d);
    });
  }
  async local(d) {
    await this.pc.setLocalDescription({ type: d.type, sdp: tuneSdp(d.sdp, { ...this.host.plan(), stereo: true }) }); // stereo çözmeye her zaman hazırız
    this.send({ desc: this.pc.localDescription, mids: this.mids() });
  }
  mids() {
    const role = new Map(Object.entries(this.senders).map(([r, s]) => [s, r]));
    return Object.fromEntries(this.pc.getTransceivers().filter(t => t.mid !== null && role.has(t.sender)).map(t => [t.mid, role.get(t.sender)]));
  }

  receive(d) {
    if (d.to && d.to !== this.sid) return; // önceki bağlantımıza yazılmış
    return this.run(async () => {
      const { pc } = this;
      if (d.cand) {
        if (d.sid === this.rsid) await pc.addIceCandidate(d.cand).catch(e => { if (!this.ignoring) throw e; });
        return;
      }
      if (!d.desc) return;
      if (this.rsid && d.sid !== this.rsid) return;
      const offer = d.desc.type === "offer", clash = offer && pc.signalingState !== "stable";
      this.ignoring = clash && !this.polite;
      if (this.ignoring || !offer && pc.signalingState !== "have-local-offer") return;
      this.rsid = d.sid; this.rmids = d.mids || {};
      await pc.setRemoteDescription({ type: d.desc.type, sdp: tuneSdp(d.desc.sdp, this.host.plan()) });
      if (offer) {
        this.prefer();
        await this.local(await pc.createAnswer());
        this.started = true;
      }
      this.settle();
    });
  }

  /** Yerel izleri bağlantıya yansıtır: yeni iz eklenir, kapanan kaldırılır, değişen iz pazarlıksız yer değiştirir. */
  sync() {
    for (const role of ["mic", "cam", "screen", "saud"]) {
      const want = this.host.local[role], have = this.senders[role];
      if (want && !have) this.senders[role] = this.pc.addTrack(want.track, want.stream);
      else if (!want && have) { delete this.senders[role]; this.pc.removeTrack(have); }
      else if (want && have.track !== want.track) have.replaceTrack(want.track).catch(e => console.warn("İz değiştirilemedi:", e.message));
    }
    this.prefer();
  }
  prefer() {
    for (const t of this.pc.getTransceivers()) {
      const list = t.receiver.track.kind === "audio" ? opusFirst : t.sender === this.senders.screen ? sharpFirst : [];
      if (list.length) try { t.setCodecPreferences(list); } catch { /* tarayıcının kendi sırası da çalışır */ }
    }
  }

  settle() {
    if (this.pc.signalingState !== "stable") return;
    this.applySenders();
    const media = {};
    for (const t of this.pc.getTransceivers()) if (this.rmids[t.mid] && /recv/.test(t.currentDirection)) media[this.rmids[t.mid]] = t.receiver.track;
    this.media = media;
    this.setBuffer(this.in.target ?? baseBuffer(pref("latency")));
    this.host.media(this);
    if (this.again) this.offer();
  }
  setBuffer(ms) {
    for (const r of this.pc.getReceivers()) if (r.track === this.media.mic) {
      if ("jitterBufferTarget" in r) r.jitterBufferTarget = ms; else if ("playoutDelayHint" in r) r.playoutDelayHint = ms / 1000;
    }
  }
  applySenders() {
    const { bitrate, peers } = this.host.plan();
    this.out.rate = Math.min(bitrate, this.out.full === bitrate ? this.out.rate ?? bitrate : bitrate); this.out.full = bitrate;
    const crowd = Math.max(1, peers / 2);
    for (const [role, s] of Object.entries(this.senders)) {
      const p = s.getParameters(), e = p.encodings?.[0];
      if (!e) continue;
      const voice = role === "mic", video = VIDEO[role];
      e.maxBitrate = voice ? this.out.rate : video ? Math.round(video / crowd) : 160_000;
      e.priority = e.networkPriority = voice ? "high" : video ? "low" : "medium"; // görüntü sesi asla sıkıştırmasın
      if (role === "cam") e.scaleResolutionDownBy = peers > 5 ? 2 : peers > 2 ? 1.5 : 1;
      if (role === "screen") p.degradationPreference = pref("screenFps") >= 60 ? "maintain-framerate" : "maintain-resolution";
      s.setParameters(p).catch(() => {}); // pazarlık sürüyorsa settle() yeniden uygular
    }
  }

  // ── Kopma ve onarım ──
  connection() {
    if (this.closed) return;
    const s = this.pc.connectionState;
    if (s === "connected") { this.downSince = 0; this.restarts = 0; clearTimeout(this.timer); this.timer = null; }
    else {
      this.downSince ||= Date.now();
      if (s === "failed") this.restart();
      else if (this.pc.iceConnectionState === "disconnected" && !this.timer) this.timer = setTimeout(() => { this.timer = null; if (!this.connected) this.restart(); }, this.polite ? 2500 : 1200);
    }
    this.host.state(this);
  }
  restart() {
    if (this.closed || Date.now() - (this.restartAt || 0) < 3000) return;
    this.restartAt = Date.now(); this.restarts++;
    this.run(async () => {
      if (this.pc.signalingState === "have-local-offer") await this.pc.setLocalDescription({ type: "rollback" }); // yanıtı kaybolmuş teklif yolu tıkamasın
      this.pc.restartIce();
    });
  }
  close() { this.closed = true; clearTimeout(this.timer); this.pc.close(); }

  // ── Ölçüm ──
  async measure() {
    const { pc } = this, all = await pc.getStats();
    if (this.closed) return;
    const by = {};
    let pair;
    for (const r of all.values()) {
      if (r.type === "transport") pair = all.get(r.selectedCandidatePairId) || pair;
      else if (r.type === "candidate-pair" && r.nominated && r.state === "succeeded") pair ||= r;
      else if (r.type === "inbound-rtp" && r.trackIdentifier === this.media.mic?.id) by.in = r;
      else if (r.type === "outbound-rtp" && r.mid === this.midOf("mic")) by.out = r;
    }
    by.remote = by.out && all.get(by.out.remoteId);
    const was = this.last || {}, now = performance.now(), dt = (now - (was.at || now - 1000)) / 1000;
    const d = (r, k) => Math.max(0, (by[r]?.[k] || 0) - (was[r]?.[k] || 0));
    const got = d("in", "packetsReceived"), lost = d("in", "packetsLost"), played = d("in", "jitterBufferEmittedCount");
    const loss = got + lost ? lost / (got + lost) : 0;
    const concealed = d("in", "totalSamplesReceived") ? (d("in", "concealedSamples") - d("in", "silentConcealedSamples")) / d("in", "totalSamplesReceived") : 0;
    const rtt = Math.round((pair?.currentRoundTripTime ?? by.remote?.roundTripTime ?? 0) * 1000), jitter = Math.round((by.in?.jitter || 0) * 1000);
    if (by.in && got) this.setBuffer(adaptBuffer(this.in, { concealed, jitter }, baseBuffer(pref("latency"))));
    if (by.remote) {
      const before = this.out.rate;
      this.out.rate = adaptBitrate(this.out, { loss: by.remote.fractionLost || 0, rtt }, this.host.plan().bitrate);
      if (Math.abs(this.out.rate - before) > 1000) this.applySenders();
    }
    this.last = { at: now, in: by.in, out: by.out };
    this.stats = {
      rtt, jitter, loss, concealed, bitrate: Math.round(d("in", "bytesReceived") * 8 / dt / 1000), sent: Math.round(d("out", "bytesSent") * 8 / dt / 1000),
      target: Math.round(this.out.rate / 1000), buffer: played ? Math.round(d("in", "jitterBufferDelay") / played * 1000) : this.stats?.buffer || 0,
      relay: [pair?.localCandidateId, pair?.remoteCandidateId].some(id => all.get(id)?.candidateType === "relay"),
      red: this.senders.mic?.getParameters().codecs?.[0]?.mimeType === "audio/red", state: pc.connectionState, level: by.in?.audioLevel || 0,
    };
  }
  midOf(role) { return this.pc.getTransceivers().find(t => t.sender === this.senders[role])?.mid; }
}
