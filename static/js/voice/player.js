// Uzak sesi çalar. %100'e kadar doğrudan <audio> (en kısa yol), üstünde WebAudio kazancı.
import { emit, pref } from "../store.js";
import { ac } from "./ctx.js";

const players = new Set();
export class Player {
  constructor(track) {
    this.track = track; this.stream = new MediaStream([track]);
    // Chrome uzak WebRTC akışını WebAudio'ya ancak bir medya öğesine bağlıysa akıtır; öğe bu yüzden her durumda durur.
    this.el = new Audio(); this.el.autoplay = true; this.el.srcObject = this.stream;
    players.add(this); this.sink(); this.play();
  }
  play() { this.el.play().then(() => emit("voice:unblocked"), e => e.name === "NotAllowedError" && emit("voice:blocked")); }
  sink() { this.el.setSinkId?.(pref("speakerId") || "").catch(() => {}); }
  /** percent: 0-200 (kişi × genel düzey en çok 4 kat) */
  volume(gain, muted) {
    const boost = gain > 1 && !muted;
    this.el.muted = muted || boost; this.el.volume = Math.min(1, gain);
    if (boost) {
      if (!this.gain) { this.source = ac().createMediaStreamSource(this.stream); this.gain = new GainNode(ac(), { gain }); this.source.connect(this.gain).connect(ac().destination); }
      this.gain.gain.setTargetAtTime(gain, ac().currentTime, .015);
    } else if (this.gain) { this.source.disconnect(); this.gain.disconnect(); this.gain = this.source = null; }
  }
  stop() { players.delete(this); this.volume(0, true); this.el.srcObject = null; }
}
export const resumeAll = () => players.forEach(p => p.el.paused && p.play());
export const rerouteAll = () => players.forEach(p => p.sink());
