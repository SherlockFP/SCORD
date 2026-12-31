// Karşılama sayfası.
import * as api from "../api.js";
import { S, on } from "../store.js";
import { add, button, fill, h, icon, iconButton, serverIcon } from "../ui.js";
import { go, registerView } from "../router.js";
import { openNav, openServer } from "../shell.js";
import { createServerFlow, inviteCode } from "./server-modals.js";

registerView("home", el => {
  const code = h("input.input", { placeholder: "Davet kodu", "aria-label": "Davet kodu", maxLength: 200, spellcheck: false });
  const card = (ic, title, text, path) => h("button.home-card", { type: "button", onclick: () => go(path) }, icon(ic), h("h3", null, title), h("span", null, text));
  const mine = h("section.home-list"), open = h("section.home-list");
  const tile = (s, run, text) => h("button.home-server", { type: "button", onclick: run }, serverIcon(s, 42), h("span.grow", null, h("b.ellipsis", null, s.name), h("small", null, text)));
  const drawMine = () => S.servers.size ? fill(mine, h("h3", null, "Sunucuların"), h("div.grid", null, [...S.servers.values()].map(s => tile(s, () => openServer(s.id), `${s.member_count} üye`)))) : fill(mine);
  add(el, h("div.home-page", null, h("div.home-in", null,
    iconButton("menu", "Menü", openNav, { class: "nav-toggle", style: { justifySelf: "start" } }),
    h("header.home-hero", null, h("img", { src: "/static/logo.svg", width: 80, height: 80, alt: "" }), h("h1", null, "İyi sohbetler burada başlar."),
      h("p", null, "Arkadaşlarını bir araya getir. Kendine bir sunucu kur ya da bir davetle sohbete katıl."),
      h("div.home-actions", null, button("Sunucu oluştur", () => createServerFlow(), { kind: "primary", icon: "plus" }), button("Arkadaş ekle", () => go("arkadaslar/ekle"), { icon: "user-plus" }))),
    h("form.home-code", { onsubmit: e => { e.preventDefault(); const c = inviteCode(code.value); if (c) go(`davet/${encodeURIComponent(c)}`); else code.focus(); } }, code, h("button.btn", { type: "submit" }, "Katıl")),
    mine,
    h("div.home-cards", null,
      card("users", "Çevreni bir araya getir", "Arkadaş ekle, özel mesajlaş, grup kur.", "arkadaslar"),
      card("newspaper", "Neler oluyor?", "Gönderiler ve 24 saatlik hikâyeler akışta.", "akis"),
      card("compass", "Yeni yerler keşfet", "Herkese açık topluluklara göz at.", "kesfet")),
    open)));
  drawMine();
  api.get("/discover").then(list => {
    const others = list.filter(s => !s.joined).slice(0, 6);
    if (others.length) fill(open, h("h3", null, "Aktif sunucular"), h("div.grid", null, others.map(s => tile(s, () => go("kesfet"), `${s.member_count} üye, ${s.online} çevrimiçi`))));
  }).catch(() => {}); // öneriler olmadan da sayfa tamdır
  return on("ready server_add server_remove server_update", drawMine);
});
