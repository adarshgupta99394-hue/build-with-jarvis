const $ = id => document.getElementById(id);
function loadStock(){
  fetch("/api/info").then(r => r.json()).then(info => {
    for(const [key, v] of Object.entries(info)){
      const card = document.querySelector(`[data-plan="${key}"]`), btn = card.querySelector("button"), opt = $("plan").querySelector(`[value="${key}"]`);
      card.querySelector("b").textContent = "₹" + v.price;
      btn.disabled = opt.disabled = !v.inStock;
      btn.textContent = v.inStock ? "खरीदें" : "स्टॉक ख़त्म हो चुका है";
      btn.onclick = () => { $("plan").value = key; amount(); $("buy").scrollIntoView({behavior:"smooth"}); };
    }
    if($("plan").selectedOptions[0]?.disabled) $("plan").value = Object.keys(info).find(k => info[k].inStock) || "";
    amount();
    $("send").disabled = !Object.values(info).some(v => v.inStock);
  });
}
const amount = () => $("amount").textContent = $("plan").value === "permanent" ? "₹749" : "₹249";
$("plan").onchange = amount;
loadStock(); setInterval(loadStock, 30000);
let timer;
async function check(){
  const id = localStorage.getItem("order"); if(!id) return;
  const r = await fetch("/api/status?id=" + id), d = await r.json(), box = $("result");
  if(d.status === "approved"){
    clearInterval(timer);
    box.textContent = "पेमेंट कन्फ़र्म हुआ। आपका कोड: " + d.code;
    const a = document.createElement("a"); a.className = "btn"; a.href = d.apk; a.textContent = "Jarvis APK डाउनलोड करें";
    box.append(document.createElement("br"), a);
  } else if(d.status === "pending") box.textContent = "जाँच चल रही है। यह पेज बाद में खोलने पर भी स्थिति दिखेगी।";
  else { clearInterval(timer); box.textContent = "पेमेंट कन्फ़र्म नहीं हुआ। UTR जाँचें या हमसे संपर्क करें।"; localStorage.removeItem("order"); }
}
function watch(){ clearInterval(timer); check(); timer = setInterval(check, 10000); }
$("send").onclick = async () => {
  const r = await fetch("/api/order", {method:"POST", body:JSON.stringify({plan:$("plan").value, name:$("name").value, phone:$("phone").value, utr:$("utr").value})});
  const d = await r.json();
  if(!r.ok) return $("result").textContent = d.error;
  localStorage.setItem("order", d.id); watch();
};
watch();

const WA = "https://wa.me/918009267416?text=" + encodeURIComponent("नमस्ते, मुझे Jarvis में मदद चाहिए।");
function add(text, cls, link){
  const d = document.createElement("div"); d.textContent = text; d.className = cls || "";
  if(link){ const a = document.createElement("a"); a.href = WA; a.target = "_blank"; a.textContent = " WhatsApp 8009267416 पर बात करें"; d.append(a); }
  $("log").append(d); $("log").scrollTop = 1e9;
}
function ask(q){
  add(q, "me");
  if(/काम नहीं|not work|invalid|गलत|kaam nahi/i.test(q)) add("अगर आपका कोड काम नहीं कर रहा, तो हमसे बात करें:", "", true);
  else if(/download|apk|install|डाउनलोड/i.test(q)) add("पेमेंट कन्फ़र्म होने पर इसी पेज पर डाउनलोड बटन दिखेगा। तरीका वीडियो में देखें।");
  else if(/price|plan|कीमत|प्लान/i.test(q)) add("1 महीना ₹249 और Permanent ₹749।");
  else if(/pay|utr|qr|पेमेंट/i.test(q)) add("QR से पेमेंट करें, फिर प्लान चुनकर 12 अंकों का UTR भेजें।");
  else add("इसके लिए हमसे बात करें:", "", true);
}
$("chatBtn").onclick = () => $("chat").hidden = !$("chat").hidden;
document.querySelectorAll(".chip").forEach(c => c.onclick = () => ask(c.textContent));
$("q").onkeydown = e => { const q = e.target.value.trim(); if(e.key === "Enter" && q){ e.target.value = ""; ask(q); } };
