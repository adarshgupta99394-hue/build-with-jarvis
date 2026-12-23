const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const cfg = require("./config");
const PUB = path.join(__dirname, "public"), DB = path.join(__dirname, "orders.json");
const load = () => fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB, "utf8")) : [];
const save = o => fs.writeFileSync(DB, JSON.stringify(o, null, 2));
const FILES = { month: "codes.txt", permanent: "codes-permanent.txt" };
const codes = plan => fs.readFileSync(path.join(__dirname, FILES[plan]), "utf8").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
// बचा हुआ स्टॉक = कोड - (approved और pending ऑर्डर)
const stock = (plan, orders) => {
  const mine = orders.filter(o => (o.plan || "month") === plan);
  const used = new Set(mine.map(o => o.code));
  return Math.max(0, codes(plan).filter(c => !used.has(c)).length - mine.filter(o => o.status === "pending").length);
};
const types = { ".html": "text/html; charset=utf-8", ".jpg": "image/jpeg", ".png": "image/png", ".css": "text/css", ".js": "text/javascript", ".mp4": "video/mp4" };
const json = (res, status, data) => { res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" }); res.end(JSON.stringify(data)); };
const body = req => new Promise(done => {
  let s = "";
  req.on("data", d => { s += d; if (s.length > 5000) req.destroy(); });
  req.on("end", () => { try { done(JSON.parse(s) || {}); } catch { done({}); } });
});
let fails = 0; setInterval(() => fails = 0, 600000);

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;
  if (p === "/api/info") {
    const orders = load(), info = {};
    for (const k in FILES) info[k] = { price: cfg.PRICES[k], inStock: stock(k, orders) > 0 };
    return json(res, 200, info);
  }

  if (p === "/api/order" && req.method === "POST") {
    const b = await body(req);
    const name = String(b.name || "").trim().slice(0, 60), phone = String(b.phone || "").trim(), utr = String(b.utr || "").trim();
    if (!name || !/^\d{10}$/.test(phone) || !/^\d{12}$/.test(utr))
      return json(res, 400, { error: "नाम, 10 अंकों का मोबाइल और 12 अंकों का UTR सही भरें।" });
    const orders = load();
    if (orders.some(o => o.utr === utr)) return json(res, 400, { error: "यह UTR पहले ही भेजा जा चुका है।" });
    const id = crypto.randomBytes(16).toString("hex");
    const plan = Object.keys(FILES).includes(b.plan) ? b.plan : "month";
    if (!stock(plan, orders)) return json(res, 400, { error: "यह प्लान स्टॉक से ख़त्म हो चुका है। पेमेंट कर चुके हैं तो WhatsApp 8009267416 पर बात करें।" });
    orders.push({ id, name, phone, utr, plan, status: "pending", date: new Date().toISOString() });
    save(orders);
    return json(res, 200, { id });
  }

  if (p === "/api/status") {
    const o = load().find(o => o.id === url.searchParams.get("id"));
    if (!o) return json(res, 404, { error: "ऑर्डर नहीं मिला।" });
    return json(res, 200, o.status === "approved"
      ? { status: o.status, apk: "/api/download?id=" + o.id, code: o.code } : { status: o.status });
  }

  if (p === "/api/download") {
    const o = load().find(o => o.id === url.searchParams.get("id") && o.status === "approved");
    const apk = path.join(__dirname, "private", "jarvis.apk");
    if (!o || !fs.existsSync(apk)) { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "Content-Type": "application/vnd.android.package-archive",
      "Content-Disposition": 'attachment; filename="jarvis.apk"', "Content-Length": fs.statSync(apk).size });
    return fs.createReadStream(apk).pipe(res);
  }

  if (p.startsWith("/api/admin/")) {
    if (cfg.ADMIN_PASSWORD === "change-this-password") return json(res, 403, { error: "पहले config.js में पासवर्ड बदलें, फिर server दोबारा चलाएँ।" });
    if (fails > 10) return json(res, 429, { error: "10 मिनट बाद कोशिश करें।" });
    if (req.headers["x-password"] !== encodeURIComponent(cfg.ADMIN_PASSWORD)) { fails++; return json(res, 401, { error: "गलत पासवर्ड" }); }
    const orders = load();
    if (p === "/api/admin/orders") return json(res, 200, { orders });
    if (req.method === "POST") {
      const b = await body(req);
      const fresh = load(), o = fresh.find(o => o.id === b.id);
      if (!o || o.status !== "pending") return json(res, 400, { error: "यह ऑर्डर pending नहीं है।" });
      if (b.action === "approve") {
        const code = codes(o.plan || "month").find(c => !fresh.some(x => x.code === c));
        if (!code) return json(res, 400, { error: "इस प्लान के कोड ख़त्म हैं, नए कोड डालें।" });
        o.status = "approved"; o.code = code;
      } else o.status = "rejected";
      save(fresh);
      return json(res, 200, { ok: true });
    }
  }

  // static files (केवल public फ़ोल्डर)
  let file;
  try { file = path.join(PUB, decodeURIComponent(p === "/" ? "index.html" : p === "/admin" ? "admin.html" : p)); }
  catch { res.writeHead(400); return res.end(); }
  if (!file.startsWith(PUB + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end("Not found"); }
  const size = fs.statSync(file).size;
  const head = { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Accept-Ranges": "bytes" };
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || "");
  if (m && +m[1] < size) {
    const start = +m[1], end = Math.max(start, m[2] ? Math.min(+m[2], size - 1) : size - 1);
    res.writeHead(206, { ...head, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { ...head, "Content-Length": size });
  fs.createReadStream(file).pipe(res);
}).listen(process.env.PORT || 3000, () => console.log("चालू: http://localhost:3000"));
