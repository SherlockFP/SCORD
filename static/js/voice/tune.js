// Ses kalitesi ve gecikme kararları. Saf fonksiyonlar: tarayıcı gerektirmez, tests/voice_tune.mjs ile denenir.

const BUFFER = { dusuk: 0, dengeli: 60, kararli: 150 };
export const baseBuffer = latency => BUFFER[latency] ?? 0;
/** 10 ms'lik paketler konuşmayı bir kare erken yola çıkarır, karşılığında biraz fazla başlık verisi taşır. */
export const packetTime = latency => latency === "dusuk" ? 10 : 20;

/** Kişi başına hedef Opus bit hızı. Mesh'te herkese ayrı gönderildiği için kalabalıkta toplam yükleme sınırlanır. */
export function targetBitrate(quality, channelKbps, peers) {
  const want = quality === "dusuk" ? 32 : quality === "muzik" ? 256 : channelKbps || 64;
  return Math.round(Math.max(24, Math.min(want, 1600 / Math.max(1, peers) / 2)) * 1000); // /2: RED her paketi bir kez yineler
}
export const threshold = sensitivity => sensitivity > 0 ? 10 ** ((-72 + sensitivity * .52) / 20) : 0;

/**
 * Opus ayarlarını SDP'ye yazar. Karşı tarafın SDP'sindeki değerler BİZİM kodlayıcımızı, kendi SDP'mizdekiler çözücümüzü belirler.
 * BUNDLE altında aynı yük türü her m-satırında aynı fmtp'yi taşımak zorunda olduğundan bütün ses satırlarına aynısı yazılır.
 */
export function tuneSdp(sdp, { bitrate, stereo, ptime }) {
  const pts = new Set([...sdp.matchAll(/^a=rtpmap:(\d+) opus\/48000/gmi)].map(m => m[1]));
  const fmtp = `minptime=10;useinbandfec=1;usedtx=0;maxaveragebitrate=${bitrate};stereo=${+stereo};sprop-stereo=${+stereo}`;
  const out = [];
  for (const line of sdp.split("\r\n")) {
    if (/^a=ptime:/.test(line) || pts.has(/^a=fmtp:(\d+) /.exec(line)?.[1])) continue;
    out.push(line);
    const pt = /^a=rtpmap:(\d+) opus\/48000/i.exec(line)?.[1];
    if (pt) out.push(`a=fmtp:${pt} ${fmtp}`, `a=ptime:${ptime}`);
  }
  return out.join("\r\n");
}

/**
 * Alıcı tamponunun alt sınırı. NetEq titremeye kendisi uyar; bu sınır yalnızca duyulur kesinti sürüyorsa büyür
 * ve ortam düzelince birkaç saniyede tabana iner ki gecikme gereksiz yere birikmesin.
 */
export function adaptBuffer(s, { concealed, jitter }, base) {
  const bad = concealed > .03 || jitter > 50;
  s.calm = bad ? 0 : (s.calm || 0) + 1;
  s.target = Math.max(base, s.target ?? base);
  if (bad) s.target = Math.min(base + 150, s.target + 25);
  else if (s.calm > 3) s.target = s.target - base < 8 ? base : base + (s.target - base) * .7;
  return s.target = Math.round(s.target);
}
/** Gönderici bit hızı: karşı tarafın bildirdiği kayıpta ya da şişen gecikmede düşer, düzelince kademeli geri döner. */
export function adaptBitrate(s, { loss, rtt }, full) {
  s.best = Math.min(rtt || Infinity, (s.best ?? Infinity) + .5); // yol değişirse taban da yavaşça uyum sağlar
  const bad = loss > .05 || rtt > s.best * 2 + 80;
  s.good = bad ? 0 : (s.good || 0) + 1;
  s.rate = Math.min(full, s.rate ?? full);
  if (bad) s.rate = Math.max(24000, s.rate * .75);
  else if (s.good > 4) s.rate = Math.min(full, s.rate * 1.12);
  return s.rate = Math.round(s.rate);
}
