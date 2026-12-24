import { createRequire } from "node:module";
// \0rolldown/runtime.js
var __require = /* #__PURE__ */ (() => createRequire(import.meta.url))();
// src/core/dates.ts
var pad = (n, l = 2) => String(n).padStart(l, "0");
/** Kiểm tra ngày có thật trên lịch (loại 31/02, tháng 13…). */
function validYmd(y, m, d, maxYear = (/* @__PURE__ */ new Date()).getFullYear() + 1) {
	if (y < 1900 || y > maxYear || m < 1 || m > 12 || d < 1) return false;
	return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}
var build = (y, m, d, h = 12, mi = 0, s = 0) => `${pad(y, 4)}-${pad(m)}-${pad(d)}T${pad(h)}:${pad(mi)}:${pad(s)}`;
/** Đọc chuỗi EXIF "YYYY:MM:DD HH:mm:ss" đúng như giờ địa phương nơi chụp. */
function parseExifDate(v) {
	if (typeof v !== "string") return null;
	const m = v.match(/^(\d{4})[:\-/](\d{2})[:\-/](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
	if (!m) return null;
	const [y, mo, d, h, mi, s] = m.slice(1).map((x) => Number(x ?? 0));
	if (!validYmd(y, mo, d) || h > 23 || mi > 59 || s > 59) return null;
	return build(y, mo, d, h, mi, s);
}
/** "+07:00" → 420 */
function parseOffset(v) {
	if (typeof v !== "string") return null;
	const m = v.match(/^([+-])(\d{2}):?(\d{2})$/);
	if (!m) return null;
	return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}
/** Tên file: IMG_20240131_182233, 2024-01-31 18.22.33, Screenshot…, WhatsApp, 31-01-2024, zalo epoch ms… */
function dateFromText(name) {
	const s = name.replace(/\.[a-z0-9]{2,5}$/i, "");
	let m = s.match(/(?<!\d)((?:19|20)\d{2})[-_.]?(\d{2})[-_.]?(\d{2})(?:[-_ .T]*(?:at |lúc )?(\d{2})[-_.:hH]?(\d{2})(?:[-_.:mM]?(\d{2}))?(?:\d{3})?)?(?!\d)/);
	if (m) {
		const [y, mo, d] = [
			Number(m[1]),
			Number(m[2]),
			Number(m[3])
		];
		if (validYmd(y, mo, d)) {
			const h = Number(m[4]), mi = Number(m[5]), sec = Number(m[6] ?? 0);
			const ok = m[4] !== void 0 && h < 24 && mi < 60 && sec < 60;
			return {
				date: ok ? build(y, mo, d, h, mi, sec) : build(y, mo, d),
				hasTime: ok
			};
		}
	}
	m = s.match(/(?<!\d)(\d{1,2})[-_. ](\d{1,2})[-_. ]((?:19|20)\d{2})(?!\d)/);
	if (m && validYmd(Number(m[3]), Number(m[2]), Number(m[1]))) return {
		date: build(Number(m[3]), Number(m[2]), Number(m[1])),
		hasTime: false
	};
	m = s.match(/(?<!\d)(1[0-9]{12})(?!\d)/);
	if (m) {
		const t = epochToLocal(Number(m[1]), 420);
		if (validYmd(Number(t.slice(0, 4)), Number(t.slice(5, 7)), Number(t.slice(8, 10)))) return {
			date: t,
			hasTime: true
		};
	}
	return null;
}
/** Thư mục gần ảnh nhất được ưu tiên. Chấp nhận "2024", "2024-05", "Tháng 5-2024", "20240531 Đà Lạt". */
function dateFromFolder(path) {
	const parts = path.split(/[\\/]/).filter(Boolean).reverse();
	for (const p of parts) {
		const full = dateFromText(p + ".x");
		if (full) return full.date;
		let m = p.match(/(?<!\d)((?:19|20)\d{2})[-_. ](\d{1,2})(?!\d)/);
		if (m && validYmd(Number(m[1]), Number(m[2]), 1)) return build(Number(m[1]), Number(m[2]), 1);
		m = p.match(/(?:tháng|thang|t)?\s*(?<!\d)(\d{1,2})[-_. ]+(?:năm |nam )?((?:19|20)\d{2})(?!\d)/i);
		if (m && validYmd(Number(m[2]), Number(m[1]), 1)) return build(Number(m[2]), Number(m[1]), 1);
	}
	for (const p of parts) {
		const m = p.match(/(?<!\d)((?:19|20)\d{2})(?!\d)/);
		if (m && validYmd(Number(m[1]), 1, 1)) return build(Number(m[1]), 1, 1);
	}
	return null;
}
function epochToLocal(ms, offsetMin = 420) {
	return new Date(ms + offsetMin * 6e4).toISOString().slice(0, 19);
}
/**
* Xác định thời gian chụp theo thứ tự ưu tiên 1→6.
* Ngày tải lên KHÔNG BAO GIỜ được dùng làm ngày chụp.
*/
function resolveTaken(input) {
	const off = parseOffset(input.exif?.OffsetTimeOriginal) ?? parseOffset(input.exif?.OffsetTimeDigitized) ?? parseOffset(input.exif?.OffsetTime);
	const orig = parseExifDate(input.exif?.DateTimeOriginal);
	if (orig) return {
		takenAt: orig,
		source: "exif",
		guessed: false,
		tzOffset: off
	};
	const created = parseExifDate(input.exif?.CreateDate) ?? input.metadataDate ?? null;
	if (created) return {
		takenAt: created,
		source: "metadata",
		guessed: false,
		tzOffset: off
	};
	const fn = dateFromText(input.fileName);
	if (fn) return {
		takenAt: fn.date,
		source: "filename",
		guessed: true,
		tzOffset: null
	};
	const fd = input.folderPath ? dateFromFolder(input.folderPath) : null;
	if (fd) return {
		takenAt: fd,
		source: "folder",
		guessed: true,
		tzOffset: null
	};
	if (input.mtime) return {
		takenAt: epochToLocal(input.mtime),
		source: "mtime",
		guessed: true,
		tzOffset: null
	};
	return {
		takenAt: "",
		source: "unknown",
		guessed: true,
		tzOffset: null
	};
}
var SOURCE_LABEL = {
	exif: "Ngày chụp gốc trong ảnh",
	metadata: "Ngày tạo trong ảnh",
	filename: "Đoán từ tên file",
	folder: "Đoán từ tên thư mục",
	mtime: "Đoán từ ngày sửa file",
	manual: "Gia đình nhập",
	unknown: "Chưa rõ ngày"
};
var WD = [
	"Chủ nhật",
	"Thứ Hai",
	"Thứ Ba",
	"Thứ Tư",
	"Thứ Năm",
	"Thứ Sáu",
	"Thứ Bảy"
];
var ymd = (s) => (s ?? "").slice(0, 10);
function todayYmd(now = /* @__PURE__ */ new Date()) {
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
function fmtDate(s, style = "short") {
	const v = ymd(s);
	if (!v) return "Chưa rõ ngày";
	const [y, m, d] = v.split("-").map(Number);
	if (style === "month") return `Tháng ${m}, ${y}`;
	if (style === "short") return `${pad(d)}.${pad(m)}.${y}`;
	const long = `${d} tháng ${m}, ${y}`;
	return style === "long" ? long : `${WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${long}`;
}
function fmtRange(a, b) {
	if (!a && !b) return "";
	if (!b || ymd(a) === ymd(b)) return fmtDate(a || b);
	if (!a) return fmtDate(b);
	return `${fmtDate(a)} – ${fmtDate(b)}`;
}
function addDays(date, n) {
	const [y, m, d] = ymd(date).split("-").map(Number);
	return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
var minutesBetween = (a, b) => (Date.parse(b + "Z") - Date.parse(a + "Z")) / 6e4;
// src/core/hash.ts
async function sha256Hex(data) {
	const d = await crypto.subtle.digest("SHA-256", data);
	return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** dHash 64 bit từ ảnh xám 9×8 (72 giá trị). */
function dHash(gray) {
	let hex = "";
	for (let y = 0; y < 8; y++) {
		let byte = 0;
		for (let x = 0; x < 8; x++) byte = byte << 1 | (gray[y * 9 + x] < gray[y * 9 + x + 1] ? 1 : 0);
		hex += byte.toString(16).padStart(2, "0");
	}
	return hex;
}
var POP = Array.from({ length: 16 }, (_, i) => (i & 1) + (i >> 1 & 1) + (i >> 2 & 1) + (i >> 3 & 1));
function hamming(a, b) {
	if (!a || !b || a.length !== b.length) return 64;
	let n = 0;
	for (let i = 0; i < a.length; i++) n += POP[parseInt(a[i], 16) ^ parseInt(b[i], 16)];
	return n;
}
/** Hash phẳng (ảnh gần đơn sắc) không đủ tin cậy để so sánh. */
var flat = (h) => {
	let n = 0;
	for (const c of h) n += POP[parseInt(c, 16)];
	return n < 6 || n > 58;
};
var pop32 = (v) => {
	v -= v >>> 1 & 0x55555555;
	v = (v & 858993459) + (v >>> 2 & 858993459);
	return (v + (v >>> 4) & 0xf0f0f0f) * 16843009 >>> 24;
};
/**
* Nhóm ảnh gần giống nhau. Hash 64 bit chia 6 khối: hai hash lệch ≤ 5 bit
* chắc chắn trùng ít nhất một khối, nên không phải so từng cặp.
*/
function similarGroups(items, maxDist = 5) {
	const n = items.length, parent = Int32Array.from({ length: n }, (_, i) => i), hi = new Uint32Array(n), lo = new Uint32Array(n);
	const find = (i) => {
		while (parent[i] !== i) {
			parent[i] = parent[parent[i]];
			i = parent[i];
		}
		return i;
	};
	const buckets = Array.from({ length: 6 }, () => /* @__PURE__ */ new Map());
	for (let i = 0; i < n; i++) {
		const it = items[i];
		if (it.phash.length !== 16 || flat(it.phash)) continue;
		const h = hi[i] = parseInt(it.phash.slice(0, 8), 16), l = lo[i] = parseInt(it.phash.slice(8), 16), r = it.w / it.h;
		const keys = [
			h & 2047,
			h >>> 11 & 2047,
			h >>> 22,
			l & 2047,
			l >>> 11 & 2047,
			l >>> 22
		];
		for (let b = 0; b < 6; b++) {
			const arr = buckets[b].get(keys[b]);
			if (!arr) {
				buckets[b].set(keys[b], [i]);
				continue;
			}
			for (const j of arr) if (pop32(h ^ hi[j]) + pop32(l ^ lo[j]) <= maxDist) {
				const o = items[j], q = o.w / o.h;
				if (Math.abs(r - q) / q < .08) parent[find(i)] = find(j);
			}
			arr.push(i);
		}
	}
	const g = /* @__PURE__ */ new Map();
	for (let i = 0; i < n; i++) {
		const r = find(i), a = g.get(r);
		if (a) a.push(items[i].id);
		else g.set(r, [items[i].id]);
	}
	return [...g.values()].filter((x) => x.length > 1);
}
// src/core/events.ts
function haversineKm(a, b) {
	const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
	const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
	return 12742 * Math.asin(Math.sqrt(s));
}
/** Tên trung tính, chỉ dựa trên giờ/ngày – không khẳng định điều chưa biết. */
function neutralTitle(startAt, endAt) {
	if (!startAt) return "Những bức ảnh chưa rõ ngày";
	const days = Math.round((Date.parse(ymd(endAt)) - Date.parse(ymd(startAt))) / 864e5) + 1;
	if (days > 1) return `${days} ngày bên nhau`;
	const h = Number(startAt.slice(11, 13));
	const wd = (/* @__PURE__ */ new Date(ymd(startAt) + "T00:00:00Z")).getUTCDay();
	const part = h < 5 ? "Một đêm" : h < 11 ? "Một buổi sáng" : h < 14 ? "Một buổi trưa" : h < 18 ? "Một buổi chiều" : "Một buổi tối";
	return wd === 0 || wd === 6 ? `${part} cuối tuần` : part;
}
/**
* Gom ảnh gần nhau về thời gian (≤ gapMin) và địa điểm (≤ km).
* Nhịp chụp dày thì khoảng cách cho phép co lại, nhịp thưa thì nới ra.
*/
function clusterEvents(photos, opts = {}) {
	const gap = opts.gapMin ?? 180, km = opts.km ?? 25;
	const dated = photos.filter((p) => p.takenAt && p.takenSource !== "mtime" && p.takenSource !== "unknown").sort((a, b) => a.takenAt < b.takenAt ? -1 : a.takenAt > b.takenAt ? 1 : 0);
	const out = [];
	let cur = [];
	for (const p of dated) {
		const last = cur[cur.length - 1];
		if (last) {
			const g = minutesBetween(last.takenAt, p.takenAt);
			const a = opts.gps?.get(last.id), b = opts.gps?.get(p.id);
			const near = a && b ? haversineKm(a, b) <= km : true;
			if (g > (!!last.place && last.place === p.place && ymd(last.takenAt) !== ymd(p.takenAt) ? 1440 : gap) || !near) {
				out.push(cur);
				cur = [];
			}
		}
		cur.push(p);
	}
	if (cur.length) out.push(cur);
	return out.map((g) => {
		const places = /* @__PURE__ */ new Map();
		g.forEach((p) => p.place && places.set(p.place, (places.get(p.place) ?? 0) + 1));
		const place = [...places].sort((a, b) => b[1] - a[1])[0]?.[0];
		const startAt = g[0].takenAt, endAt = g[g.length - 1].takenAt;
		const base = neutralTitle(startAt, endAt);
		return {
			photoIds: g.map((p) => p.id),
			startAt,
			endAt,
			place,
			title: place ? `${base} ở ${place}` : base
		};
	});
}
function suggestCover(photos) {
	const s = (p) => (p.favorite ? 5 : 0) + (p.kind === "image" ? 2 : 0) + Math.min(2, p.w * p.h / 8e6) + (p.focalSet ? 1 : 0);
	return photos.length ? photos.reduce((m, p) => s(p) > s(m) ? p : m) : void 0;
}
// src/core/writer.ts
var cap$1 = (s) => s ? s[0].toUpperCase() + s.slice(1) : s;
var dot = (s) => s && !/[.!?…]$/.test(s.trim()) ? s.trim() + "." : s.trim();
function writeFromTemplate(kind, tone, f, n = 0) {
	const me = tone === "Góc nhìn của Ba" ? "Ba" : tone === "Góc nhìn của Mẹ" ? "Mẹ" : "Ba Mẹ";
	const where = f.place ? ` ở ${f.place}` : "", note = dot(cap$1(f.note ?? ""));
	const head = [f.dates, f.place].filter(Boolean).join(", ");
	const pick = (a) => a[n % a.length];
	const line = (x) => x.replace(/\s+/g, " ").trim();
	switch (kind) {
		case "title": return [
			f.event,
			f.place && `Những ngày ở ${f.place}`,
			f.place && f.dates && `${f.place}, ${f.dates}`,
			f.title,
			"Chuyện của nhà mình",
			"Hôm ấy cả nhà ở bên nhau"
		].filter(Boolean).slice(0, 5).join("\n");
		case "caption": return [
			f.note,
			head,
			f.event,
			f.age,
			f.who
		].filter((x) => !!x).map((x) => cap$1(x)).join("\n") || "Một ngày của nhà mình";
		case "intro": return line([
			pick({
				"Ấm áp": ["Một ngày chẳng cần gì đặc biệt, ngoài việc cả nhà được ở bên nhau.", "Có những ngày trôi qua rất khẽ, đến lúc xem lại ảnh mới biết mình đã vui."],
				"Tình cảm": ["Những tấm ảnh này được giữ lại cho sau này, khi ai đó trong nhà muốn nhớ.", "Giữ lại đây, vì có những điều chỉ kịp nhìn thấy một lần."],
				"Hài hước": ["Trong ảnh ai cũng tươi. Phần hậu trường xin phép không kể.", "Ảnh đẹp là nhờ chọn kỹ. Ảnh không đẹp vẫn còn nguyên trong máy."],
				"Dễ thương": ["Đây là cuốn album be bé về một nhà be bé.", "Lật nhẹ tay nhé, trong này toàn chuyện nhỏ xíu."],
				"Hoài niệm": ["Mở lại những tấm ảnh này, thấy ngày ấy vẫn còn nguyên ở đó.", "Rồi sẽ có lúc cả nhà ngồi lại và hỏi nhau: hồi đó là khi nào nhỉ?"],
				"Góc nhìn của Ba": ["Ba không giỏi kể chuyện, nên Ba chụp lại.", "Ba ghi lại đây, phòng khi sau này Ba quên."],
				"Góc nhìn của Mẹ": ["Mẹ giữ lại từng tấm, kể cả những tấm hơi nhòe.", "Mẹ viết mấy dòng này để sau này còn nhớ."],
				"Lời kể của gia đình": ["Chuyện này nhà mình kể lại bằng ảnh.", "Đây là một trang trong cuốn sách chung của cả nhà."],
				"Góc nhìn đáng yêu của em bé": ["Con chưa biết viết, nên con nhờ Ba Mẹ viết hộ.", "Đây là album của con. Người lớn chỉ được xem ké."]
			}[tone]),
			head && `${head}.`,
			f.event && dot(cap$1(f.event)),
			note
		].filter(Boolean).join(" "));
		case "outro": return line([note, pick({
			"Hài hước": ["Hết ảnh rồi. Lần sau nhớ sạc đầy pin."],
			"Góc nhìn đáng yêu của em bé": ["Hết rồi. Mở lại từ đầu cho con xem nữa đi."],
			"Hoài niệm": ["Có lẽ sau này, đó lại là những ngày mà chúng ta nhớ nhất."]
		}[tone] ?? ["Câu chuyện dừng ở đây, còn nhà mình thì đi tiếp.", "Có lẽ sau này, đó lại là những ngày mà chúng ta nhớ nhất."])].filter(Boolean).join(" "));
		case "letter": return [
			`Gửi ${f.child || "con"},`,
			"",
			line([
				head && `Hôm nay là ${head}.`,
				f.age && `${f.age}.`,
				`${me} viết mấy dòng này để dành cho con.`
			].filter(Boolean).join(" ")),
			note,
			`Rồi một ngày con sẽ lớn, sẽ có những chuyến đi của riêng mình. ${me} chỉ mong khi mở lại những trang này, con thấy tuổi thơ mình đã được yêu thương nhiều như thế nào.`,
			"",
			`${me} của con`
		].filter((x, i) => x !== "" || i === 1 || i === 5).join("\n");
		case "rewrite": return note || "Hãy viết vài dòng vào ô ghi chú trước.";
		case "year":
		case "month": return line([
			`${kind === "year" ? "Một năm" : "Một tháng"} của nhà mình${head ? `: ${head}` : ""}.`,
			f.count && `${f.count} bức ảnh được giữ lại.`,
			note,
			"Phần còn lại nằm trong trí nhớ của mỗi người."
		].filter(Boolean).join(" "));
		case "growth": return line([
			f.child && `Đây là hành trình của ${f.child}.`,
			f.age && `${f.age}.`,
			note,
			`${me} đi bên cạnh và ghi lại.`
		].filter(Boolean).join(" "));
		default: return line([
			head && `${head}.`,
			f.event ? `${dot(cap$1(f.event))}` : `Cả nhà bên nhau${where}.`,
			f.who && `Có ${f.who}.`,
			note
		].filter(Boolean).join(" "));
	}
}
// node_modules/exifr/dist/full.esm.mjs
var e = "undefined" != typeof self ? self : global;
var t$1 = "undefined" != typeof navigator;
var i = t$1 && "undefined" == typeof HTMLImageElement;
var n$1 = !("undefined" == typeof global || "undefined" == typeof process || !process.versions || !process.versions.node);
var s = e.Buffer;
var r = e.BigInt;
var a = !!s;
var o = (e) => e;
function l(e, t = o) {
	if (n$1) try {
		return "function" == typeof __require ? Promise.resolve(t(__require(e))) : import(
			/* webpackIgnore: true */
			e
).then(t);
	} catch (t) {
		console.warn(`Couldn't load ${e}`);
	}
}
var h = e.fetch;
var u = (e) => h = e;
if (!e.fetch) {
	const e = l("http", ((e) => e)), t = l("https", ((e) => e)), i = (n, { headers: s } = {}) => new Promise((async (r, a) => {
		let { port: o, hostname: l, pathname: h, protocol: u, search: c } = new URL(n);
		const f = {
			method: "GET",
			hostname: l,
			path: encodeURI(h) + c,
			headers: s
		};
		"" !== o && (f.port = Number(o));
		const d = ("https:" === u ? await t : await e).request(f, ((e) => {
			if (301 === e.statusCode || 302 === e.statusCode) {
				let t = new URL(e.headers.location, n).toString();
				return i(t, { headers: s }).then(r).catch(a);
			}
			r({
				status: e.statusCode,
				arrayBuffer: () => new Promise(((t) => {
					let i = [];
					e.on("data", ((e) => i.push(e))), e.on("end", (() => t(Buffer.concat(i))));
				}))
			});
		}));
		d.on("error", a), d.end();
	}));
	u(i);
}
function c(e, t, i) {
	return t in e ? Object.defineProperty(e, t, {
		value: i,
		enumerable: !0,
		configurable: !0,
		writable: !0
	}) : e[t] = i, e;
}
var f = (e) => p(e) ? void 0 : e;
var d = (e) => void 0 !== e;
function p(e) {
	return void 0 === e || (e instanceof Map ? 0 === e.size : 0 === Object.values(e).filter(d).length);
}
function g(e) {
	let t = new Error(e);
	throw delete t.stack, t;
}
function m(e) {
	return "" === (e = function(e) {
		for (; e.endsWith("\0");) e = e.slice(0, -1);
		return e;
	}(e).trim()) ? void 0 : e;
}
function S$1(e) {
	let t = function(e) {
		let t = 0;
		return e.ifd0.enabled && (t += 1024), e.exif.enabled && (t += 2048), e.makerNote && (t += 2048), e.userComment && (t += 1024), e.gps.enabled && (t += 512), e.interop.enabled && (t += 100), e.ifd1.enabled && (t += 1024), t + 2048;
	}(e);
	return e.jfif.enabled && (t += 50), e.xmp.enabled && (t += 2e4), e.iptc.enabled && (t += 14e3), e.icc.enabled && (t += 6e3), t;
}
var C = (e) => String.fromCharCode.apply(null, e);
var y = "undefined" != typeof TextDecoder ? new TextDecoder("utf-8") : void 0;
function b(e) {
	return y ? y.decode(e) : a ? Buffer.from(e).toString("utf8") : decodeURIComponent(escape(C(e)));
}
var I = class I {
	static from(e, t) {
		return e instanceof this && e.le === t ? e : new I(e, void 0, void 0, t);
	}
	constructor(e, t = 0, i, n) {
		if ("boolean" == typeof n && (this.le = n), Array.isArray(e) && (e = new Uint8Array(e)), 0 === e) this.byteOffset = 0, this.byteLength = 0;
		else if (e instanceof ArrayBuffer) {
			void 0 === i && (i = e.byteLength - t);
			let n = new DataView(e, t, i);
			this._swapDataView(n);
		} else if (e instanceof Uint8Array || e instanceof DataView || e instanceof I) {
			void 0 === i && (i = e.byteLength - t), (t += e.byteOffset) + i > e.byteOffset + e.byteLength && g("Creating view outside of available memory in ArrayBuffer");
			let n = new DataView(e.buffer, t, i);
			this._swapDataView(n);
		} else if ("number" == typeof e) {
			let t = new DataView(new ArrayBuffer(e));
			this._swapDataView(t);
		} else g("Invalid input argument for BufferView: " + e);
	}
	_swapArrayBuffer(e) {
		this._swapDataView(new DataView(e));
	}
	_swapBuffer(e) {
		this._swapDataView(new DataView(e.buffer, e.byteOffset, e.byteLength));
	}
	_swapDataView(e) {
		this.dataView = e, this.buffer = e.buffer, this.byteOffset = e.byteOffset, this.byteLength = e.byteLength;
	}
	_lengthToEnd(e) {
		return this.byteLength - e;
	}
	set(e, t, i = I) {
		return e instanceof DataView || e instanceof I ? e = new Uint8Array(e.buffer, e.byteOffset, e.byteLength) : e instanceof ArrayBuffer && (e = new Uint8Array(e)), e instanceof Uint8Array || g("BufferView.set(): Invalid data argument."), this.toUint8().set(e, t), new i(this, t, e.byteLength);
	}
	subarray(e, t) {
		return t = t || this._lengthToEnd(e), new I(this, e, t);
	}
	toUint8() {
		return new Uint8Array(this.buffer, this.byteOffset, this.byteLength);
	}
	getUint8Array(e, t) {
		return new Uint8Array(this.buffer, this.byteOffset + e, t);
	}
	getString(e = 0, t = this.byteLength) {
		return b(this.getUint8Array(e, t));
	}
	getLatin1String(e = 0, t = this.byteLength) {
		return C(this.getUint8Array(e, t));
	}
	getUnicodeString(e = 0, t = this.byteLength) {
		const i = [];
		for (let n = 0; n < t && e + n < this.byteLength; n += 2) i.push(this.getUint16(e + n));
		return C(i);
	}
	getInt8(e) {
		return this.dataView.getInt8(e);
	}
	getUint8(e) {
		return this.dataView.getUint8(e);
	}
	getInt16(e, t = this.le) {
		return this.dataView.getInt16(e, t);
	}
	getInt32(e, t = this.le) {
		return this.dataView.getInt32(e, t);
	}
	getUint16(e, t = this.le) {
		return this.dataView.getUint16(e, t);
	}
	getUint32(e, t = this.le) {
		return this.dataView.getUint32(e, t);
	}
	getFloat32(e, t = this.le) {
		return this.dataView.getFloat32(e, t);
	}
	getFloat64(e, t = this.le) {
		return this.dataView.getFloat64(e, t);
	}
	getFloat(e, t = this.le) {
		return this.dataView.getFloat32(e, t);
	}
	getDouble(e, t = this.le) {
		return this.dataView.getFloat64(e, t);
	}
	getUintBytes(e, t, i) {
		switch (t) {
			case 1: return this.getUint8(e, i);
			case 2: return this.getUint16(e, i);
			case 4: return this.getUint32(e, i);
			case 8: return this.getUint64 && this.getUint64(e, i);
		}
	}
	getUint(e, t, i) {
		switch (t) {
			case 8: return this.getUint8(e, i);
			case 16: return this.getUint16(e, i);
			case 32: return this.getUint32(e, i);
			case 64: return this.getUint64 && this.getUint64(e, i);
		}
	}
	toString(e) {
		return this.dataView.toString(e, this.constructor.name);
	}
	ensureChunk() {}
};
function P$1(e, t) {
	g(`${e} '${t}' was not loaded, try using full build of exifr.`);
}
var k = class extends Map {
	constructor(e) {
		super(), this.kind = e;
	}
	get(e, t) {
		return this.has(e) || P$1(this.kind, e), t && (e in t || function(e, t) {
			g(`Unknown ${e} '${t}'.`);
		}(this.kind, e), t[e].enabled || P$1(this.kind, e)), super.get(e);
	}
	keyList() {
		return Array.from(this.keys());
	}
};
var w = new k("file parser");
var T$1 = new k("segment parser");
var A = new k("file reader");
function D(e, n) {
	return "string" == typeof e ? O(e, n) : t$1 && !i && e instanceof HTMLImageElement ? O(e.src, n) : e instanceof Uint8Array || e instanceof ArrayBuffer || e instanceof DataView ? new I(e) : t$1 && e instanceof Blob ? x(e, n, "blob", R$1) : void g("Invalid input argument");
}
function O(e, i) {
	return (s = e).startsWith("data:") || s.length > 1e4 ? v(e, i, "base64") : n$1 && e.includes("://") ? x(e, i, "url", M) : n$1 ? v(e, i, "fs") : t$1 ? x(e, i, "url", M) : void g("Invalid input argument");
	var s;
}
async function x(e, t, i, n) {
	return A.has(i) ? v(e, t, i) : n ? async function(e, t) {
		return new I(await t(e));
	}(e, n) : void g(`Parser ${i} is not loaded`);
}
async function v(e, t, i) {
	let n = new (A.get(i))(e, t);
	return await n.read(), n;
}
var M = (e) => h(e).then(((e) => e.arrayBuffer()));
var R$1 = (e) => new Promise(((t, i) => {
	let n = new FileReader();
	n.onloadend = () => t(n.result || /* @__PURE__ */ new ArrayBuffer()), n.onerror = i, n.readAsArrayBuffer(e);
}));
var L = class extends Map {
	get tagKeys() {
		return this.allKeys || (this.allKeys = Array.from(this.keys())), this.allKeys;
	}
	get tagValues() {
		return this.allValues || (this.allValues = Array.from(this.values())), this.allValues;
	}
};
function U(e, t, i) {
	let n = new L();
	for (let [e, t] of i) n.set(e, t);
	if (Array.isArray(t)) for (let i of t) e.set(i, n);
	else e.set(t, n);
	return n;
}
function F(e, t, i) {
	let n, s = e.get(t);
	for (n of i) s.set(n[0], n[1]);
}
var E = /* @__PURE__ */ new Map();
var B = /* @__PURE__ */ new Map();
var N = /* @__PURE__ */ new Map();
var G$1 = [
	"chunked",
	"firstChunkSize",
	"firstChunkSizeNode",
	"firstChunkSizeBrowser",
	"chunkSize",
	"chunkLimit"
];
var V = [
	"jfif",
	"xmp",
	"icc",
	"iptc",
	"ihdr"
];
var z = ["tiff", ...V];
var H = [
	"ifd0",
	"ifd1",
	"exif",
	"gps",
	"interop"
];
var j = [...z, ...H];
var W = ["makerNote", "userComment"];
var K = [
	"translateKeys",
	"translateValues",
	"reviveValues",
	"multiSegment"
];
var X = [
	...K,
	"sanitize",
	"mergeOutput",
	"silentErrors"
];
var _ = class {
	get translate() {
		return this.translateKeys || this.translateValues || this.reviveValues;
	}
};
var Y = class extends _ {
	get needed() {
		return this.enabled || this.deps.size > 0;
	}
	constructor(e, t, i, n) {
		if (super(), c(this, "enabled", !1), c(this, "skip", /* @__PURE__ */ new Set()), c(this, "pick", /* @__PURE__ */ new Set()), c(this, "deps", /* @__PURE__ */ new Set()), c(this, "translateKeys", !1), c(this, "translateValues", !1), c(this, "reviveValues", !1), this.key = e, this.enabled = t, this.parse = this.enabled, this.applyInheritables(n), this.canBeFiltered = H.includes(e), this.canBeFiltered && (this.dict = E.get(e)), void 0 !== i) if (Array.isArray(i)) this.parse = this.enabled = !0, this.canBeFiltered && i.length > 0 && this.translateTagSet(i, this.pick);
		else if ("object" == typeof i) {
			if (this.enabled = !0, this.parse = !1 !== i.parse, this.canBeFiltered) {
				let { pick: e, skip: t } = i;
				e && e.length > 0 && this.translateTagSet(e, this.pick), t && t.length > 0 && this.translateTagSet(t, this.skip);
			}
			this.applyInheritables(i);
		} else !0 === i || !1 === i ? this.parse = this.enabled = i : g(`Invalid options argument: ${i}`);
	}
	applyInheritables(e) {
		let t, i;
		for (t of K) i = e[t], void 0 !== i && (this[t] = i);
	}
	translateTagSet(e, t) {
		if (this.dict) {
			let i, n, { tagKeys: s, tagValues: r } = this.dict;
			for (i of e) "string" == typeof i ? (n = r.indexOf(i), -1 === n && (n = s.indexOf(Number(i))), -1 !== n && t.add(Number(s[n]))) : t.add(i);
		} else for (let i of e) t.add(i);
	}
	finalizeFilters() {
		!this.enabled && this.deps.size > 0 ? (this.enabled = !0, ee(this.pick, this.deps)) : this.enabled && this.pick.size > 0 && ee(this.pick, this.deps);
	}
};
var $ = {
	jfif: !1,
	tiff: !0,
	xmp: !1,
	icc: !1,
	iptc: !1,
	ifd0: !0,
	ifd1: !1,
	exif: !0,
	gps: !0,
	interop: !1,
	ihdr: void 0,
	makerNote: !1,
	userComment: !1,
	multiSegment: !1,
	skip: [],
	pick: [],
	translateKeys: !0,
	translateValues: !0,
	reviveValues: !0,
	sanitize: !0,
	mergeOutput: !0,
	silentErrors: !0,
	chunked: !0,
	firstChunkSize: void 0,
	firstChunkSizeNode: 512,
	firstChunkSizeBrowser: 65536,
	chunkSize: 65536,
	chunkLimit: 5
};
var J = /* @__PURE__ */ new Map();
var q = class extends _ {
	static useCached(e) {
		let t = J.get(e);
		return void 0 !== t || (t = new this(e), J.set(e, t)), t;
	}
	constructor(e) {
		super(), !0 === e ? this.setupFromTrue() : void 0 === e ? this.setupFromUndefined() : Array.isArray(e) ? this.setupFromArray(e) : "object" == typeof e ? this.setupFromObject(e) : g(`Invalid options argument ${e}`), void 0 === this.firstChunkSize && (this.firstChunkSize = t$1 ? this.firstChunkSizeBrowser : this.firstChunkSizeNode), this.mergeOutput && (this.ifd1.enabled = !1), this.filterNestedSegmentTags(), this.traverseTiffDependencyTree(), this.checkLoadedPlugins();
	}
	setupFromUndefined() {
		let e;
		for (e of G$1) this[e] = $[e];
		for (e of X) this[e] = $[e];
		for (e of W) this[e] = $[e];
		for (e of j) this[e] = new Y(e, $[e], void 0, this);
	}
	setupFromTrue() {
		let e;
		for (e of G$1) this[e] = $[e];
		for (e of X) this[e] = $[e];
		for (e of W) this[e] = !0;
		for (e of j) this[e] = new Y(e, !0, void 0, this);
	}
	setupFromArray(e) {
		let t;
		for (t of G$1) this[t] = $[t];
		for (t of X) this[t] = $[t];
		for (t of W) this[t] = $[t];
		for (t of j) this[t] = new Y(t, !1, void 0, this);
		this.setupGlobalFilters(e, void 0, H);
	}
	setupFromObject(e) {
		let t;
		for (t of (H.ifd0 = H.ifd0 || H.image, H.ifd1 = H.ifd1 || H.thumbnail, Object.assign(this, e), G$1)) this[t] = Z(e[t], $[t]);
		for (t of X) this[t] = Z(e[t], $[t]);
		for (t of W) this[t] = Z(e[t], $[t]);
		for (t of z) this[t] = new Y(t, $[t], e[t], this);
		for (t of H) this[t] = new Y(t, $[t], e[t], this.tiff);
		this.setupGlobalFilters(e.pick, e.skip, H, j), !0 === e.tiff ? this.batchEnableWithBool(H, !0) : !1 === e.tiff ? this.batchEnableWithUserValue(H, e) : Array.isArray(e.tiff) ? this.setupGlobalFilters(e.tiff, void 0, H) : "object" == typeof e.tiff && this.setupGlobalFilters(e.tiff.pick, e.tiff.skip, H);
	}
	batchEnableWithBool(e, t) {
		for (let i of e) this[i].enabled = t;
	}
	batchEnableWithUserValue(e, t) {
		for (let i of e) {
			let e = t[i];
			this[i].enabled = !1 !== e && void 0 !== e;
		}
	}
	setupGlobalFilters(e, t, i, n = i) {
		if (e && e.length) {
			for (let e of n) this[e].enabled = !1;
			let t = Q(e, i);
			for (let [e, i] of t) ee(this[e].pick, i), this[e].enabled = !0;
		} else if (t && t.length) {
			let e = Q(t, i);
			for (let [t, i] of e) ee(this[t].skip, i);
		}
	}
	filterNestedSegmentTags() {
		let { ifd0: e, exif: t, xmp: i, iptc: n, icc: s } = this;
		this.makerNote ? t.deps.add(37500) : t.skip.add(37500), this.userComment ? t.deps.add(37510) : t.skip.add(37510), i.enabled || e.skip.add(700), n.enabled || e.skip.add(33723), s.enabled || e.skip.add(34675);
	}
	traverseTiffDependencyTree() {
		let { ifd0: e, exif: t, gps: i, interop: n } = this;
		n.needed && (t.deps.add(40965), e.deps.add(40965)), t.needed && e.deps.add(34665), i.needed && e.deps.add(34853), this.tiff.enabled = H.some(((e) => !0 === this[e].enabled)) || this.makerNote || this.userComment;
		for (let e of H) this[e].finalizeFilters();
	}
	get onlyTiff() {
		return !V.map(((e) => this[e].enabled)).some(((e) => !0 === e)) && this.tiff.enabled;
	}
	checkLoadedPlugins() {
		for (let e of z) this[e].enabled && !T$1.has(e) && P$1("segment parser", e);
	}
};
function Q(e, t) {
	let i, n, s, r, a = [];
	for (s of t) {
		for (r of (i = E.get(s), n = [], i)) (e.includes(r[0]) || e.includes(r[1])) && n.push(r[0]);
		n.length && a.push([s, n]);
	}
	return a;
}
function Z(e, t) {
	return void 0 !== e ? e : void 0 !== t ? t : void 0;
}
function ee(e, t) {
	for (let i of t) e.add(i);
}
c(q, "default", $);
var te = class {
	constructor(e) {
		c(this, "parsers", {}), c(this, "output", {}), c(this, "errors", []), c(this, "pushToErrors", ((e) => this.errors.push(e))), this.options = q.useCached(e);
	}
	async read(e) {
		this.file = await D(e, this.options);
	}
	setup() {
		if (this.fileParser) return;
		let { file: e } = this, t = e.getUint16(0);
		for (let [i, n] of w) if (n.canHandle(e, t)) return this.fileParser = new n(this.options, this.file, this.parsers), e[i] = !0;
		this.file.close && this.file.close(), g("Unknown file format");
	}
	async parse() {
		let { output: e, errors: t } = this;
		return this.setup(), this.options.silentErrors ? (await this.executeParsers().catch(this.pushToErrors), t.push(...this.fileParser.errors)) : await this.executeParsers(), this.file.close && this.file.close(), this.options.silentErrors && t.length > 0 && (e.errors = t), f(e);
	}
	async executeParsers() {
		let { output: e } = this;
		await this.fileParser.parse();
		let t = Object.values(this.parsers).map((async (t) => {
			let i = await t.parse();
			t.assignToOutput(e, i);
		}));
		this.options.silentErrors && (t = t.map(((e) => e.catch(this.pushToErrors)))), await Promise.all(t);
	}
	async extractThumbnail() {
		this.setup();
		let { options: e, file: t } = this, i = T$1.get("tiff", e);
		var n;
		if (t.tiff ? n = {
			start: 0,
			type: "tiff"
		} : t.jpeg && (n = await this.fileParser.getOrFindSegment("tiff")), void 0 === n) return;
		let s = await this.fileParser.ensureSegmentChunk(n), a = await (this.parsers.tiff = new i(s, e, t)).extractThumbnail();
		return t.close && t.close(), a;
	}
};
async function ie(e, t) {
	let i = new te(t);
	return await i.read(e), i.parse();
}
var ne = Object.freeze({
	__proto__: null,
	parse: ie,
	Exifr: te,
	fileParsers: w,
	segmentParsers: T$1,
	fileReaders: A,
	tagKeys: E,
	tagValues: B,
	tagRevivers: N,
	createDictionary: U,
	extendDictionary: F,
	fetchUrlAsArrayBuffer: M,
	readBlobAsArrayBuffer: R$1,
	chunkedProps: G$1,
	otherSegments: V,
	segments: z,
	tiffBlocks: H,
	segmentsAndBlocks: j,
	tiffExtractables: W,
	inheritables: K,
	allFormatters: X,
	Options: q
});
var se = class {
	constructor(e, t, i) {
		c(this, "errors", []), c(this, "ensureSegmentChunk", (async (e) => {
			let t = e.start, i = e.size || 65536;
			if (this.file.chunked) if (this.file.available(t, i)) e.chunk = this.file.subarray(t, i);
			else try {
				e.chunk = await this.file.readChunk(t, i);
			} catch (t) {
				g(`Couldn't read segment: ${JSON.stringify(e)}. ${t.message}`);
			}
			else this.file.byteLength > t + i ? e.chunk = this.file.subarray(t, i) : void 0 === e.size ? e.chunk = this.file.subarray(t) : g("Segment unreachable: " + JSON.stringify(e));
			return e.chunk;
		})), this.extendOptions && this.extendOptions(e), this.options = e, this.file = t, this.parsers = i;
	}
	injectSegment(e, t) {
		this.options[e].enabled && this.createParser(e, t);
	}
	createParser(e, t) {
		let i = new (T$1.get(e))(t, this.options, this.file);
		return this.parsers[e] = i;
	}
	createParsers(e) {
		for (let t of e) {
			let { type: e, chunk: i } = t, n = this.options[e];
			if (n && n.enabled) {
				let t = this.parsers[e];
				t && t.append || t || this.createParser(e, i);
			}
		}
	}
	async readSegments(e) {
		let t = e.map(this.ensureSegmentChunk);
		await Promise.all(t);
	}
};
var re = class {
	static findPosition(e, t) {
		let i = e.getUint16(t + 2) + 2, n = "function" == typeof this.headerLength ? this.headerLength(e, t, i) : this.headerLength, s = t + n, r = i - n;
		return {
			offset: t,
			length: i,
			headerLength: n,
			start: s,
			size: r,
			end: s + r
		};
	}
	static parse(e, t = {}) {
		return new this(e, new q({ [this.type]: t }), e).parse();
	}
	normalizeInput(e) {
		return e instanceof I ? e : new I(e);
	}
	constructor(e, t = {}, i) {
		c(this, "errors", []), c(this, "raw", /* @__PURE__ */ new Map()), c(this, "handleError", ((e) => {
			if (!this.options.silentErrors) throw e;
			this.errors.push(e.message);
		})), this.chunk = this.normalizeInput(e), this.file = i, this.type = this.constructor.type, this.globalOptions = this.options = t, this.localOptions = t[this.type], this.canTranslate = this.localOptions && this.localOptions.translate;
	}
	translate() {
		this.canTranslate && (this.translated = this.translateBlock(this.raw, this.type));
	}
	get output() {
		return this.translated ? this.translated : this.raw ? Object.fromEntries(this.raw) : void 0;
	}
	translateBlock(e, t) {
		let i = N.get(t), n = B.get(t), s = E.get(t), r = this.options[t], a = r.reviveValues && !!i, o = r.translateValues && !!n, l = r.translateKeys && !!s, h = {};
		for (let [t, r] of e) a && i.has(t) ? r = i.get(t)(r) : o && n.has(t) && (r = this.translateValue(r, n.get(t))), l && s.has(t) && (t = s.get(t) || t), h[t] = r;
		return h;
	}
	translateValue(e, t) {
		return t[e] || t.DEFAULT || e;
	}
	assignToOutput(e, t) {
		this.assignObjectToOutput(e, this.constructor.type, t);
	}
	assignObjectToOutput(e, t, i) {
		if (this.globalOptions.mergeOutput) return Object.assign(e, i);
		e[t] ? Object.assign(e[t], i) : e[t] = i;
	}
};
c(re, "headerLength", 4), c(re, "type", void 0), c(re, "multiSegment", !1), c(re, "canHandle", (() => !1));
function ae(e) {
	return 192 === e || 194 === e || 196 === e || 219 === e || 221 === e || 218 === e || 254 === e;
}
function oe(e) {
	return e >= 224 && e <= 239;
}
function le(e, t, i) {
	for (let [n, s] of T$1) if (s.canHandle(e, t, i)) return n;
}
var he = class extends se {
	constructor(...e) {
		super(...e), c(this, "appSegments", []), c(this, "jpegSegments", []), c(this, "unknownSegments", []);
	}
	static canHandle(e, t) {
		return 65496 === t;
	}
	async parse() {
		await this.findAppSegments(), await this.readSegments(this.appSegments), this.mergeMultiSegments(), this.createParsers(this.mergedAppSegments || this.appSegments);
	}
	setupSegmentFinderArgs(e) {
		!0 === e ? (this.findAll = !0, this.wanted = new Set(T$1.keyList())) : (e = void 0 === e ? T$1.keyList().filter(((e) => this.options[e].enabled)) : e.filter(((e) => this.options[e].enabled && T$1.has(e))), this.findAll = !1, this.remaining = new Set(e), this.wanted = new Set(e)), this.unfinishedMultiSegment = !1;
	}
	async findAppSegments(e = 0, t) {
		this.setupSegmentFinderArgs(t);
		let { file: i, findAll: n, wanted: s, remaining: r } = this;
		if (!n && this.file.chunked && (n = Array.from(s).some(((e) => {
			let t = T$1.get(e), i = this.options[e];
			return t.multiSegment && i.multiSegment;
		})), n && await this.file.readWhole()), e = this.findAppSegmentsInRange(e, i.byteLength), !this.options.onlyTiff && i.chunked) {
			let t = !1;
			for (; r.size > 0 && !t && (i.canReadNextChunk || this.unfinishedMultiSegment);) {
				let { nextChunkOffset: n } = i, s = this.appSegments.some(((e) => !this.file.available(e.offset || e.start, e.length || e.size)));
				if (t = e > n && !s ? !await i.readNextChunk(e) : !await i.readNextChunk(n), void 0 === (e = this.findAppSegmentsInRange(e, i.byteLength))) return;
			}
		}
	}
	findAppSegmentsInRange(e, t) {
		t -= 2;
		let i, n, s, r, a, o, { file: l, findAll: h, wanted: u, remaining: c, options: f } = this;
		for (; e < t; e++) if (255 === l.getUint8(e)) {
			if (i = l.getUint8(e + 1), oe(i)) {
				if (n = l.getUint16(e + 2), s = le(l, e, n), s && u.has(s) && (r = T$1.get(s), a = r.findPosition(l, e), o = f[s], a.type = s, this.appSegments.push(a), !h && (r.multiSegment && o.multiSegment ? (this.unfinishedMultiSegment = a.chunkNumber < a.chunkCount, this.unfinishedMultiSegment || c.delete(s)) : c.delete(s), 0 === c.size))) break;
				f.recordUnknownSegments && (a = re.findPosition(l, e), a.marker = i, this.unknownSegments.push(a)), e += n + 1;
			} else if (ae(i)) {
				if (n = l.getUint16(e + 2), 218 === i && !1 !== f.stopAfterSos) return;
				f.recordJpegSegments && this.jpegSegments.push({
					offset: e,
					length: n,
					marker: i
				}), e += n + 1;
			}
		}
		return e;
	}
	mergeMultiSegments() {
		if (!this.appSegments.some(((e) => e.multiSegment))) return;
		let e = function(e, t) {
			let i, n, s, r = /* @__PURE__ */ new Map();
			for (let a = 0; a < e.length; a++) i = e[a], n = i[t], r.has(n) ? s = r.get(n) : r.set(n, s = []), s.push(i);
			return Array.from(r);
		}(this.appSegments, "type");
		this.mergedAppSegments = e.map((([e, t]) => {
			let i = T$1.get(e, this.options);
			if (i.handleMultiSegments) return {
				type: e,
				chunk: i.handleMultiSegments(t)
			};
			return t[0];
		}));
	}
	getSegment(e) {
		return this.appSegments.find(((t) => t.type === e));
	}
	async getOrFindSegment(e) {
		let t = this.getSegment(e);
		return void 0 === t && (await this.findAppSegments(0, [e]), t = this.getSegment(e)), t;
	}
};
c(he, "type", "jpeg"), w.set("jpeg", he);
var ue = [
	void 0,
	1,
	1,
	2,
	4,
	8,
	1,
	1,
	2,
	4,
	8,
	4,
	8,
	4
];
var ce = class extends re {
	parseHeader() {
		var e = this.chunk.getUint16();
		18761 === e ? this.le = !0 : 19789 === e && (this.le = !1), this.chunk.le = this.le, this.headerParsed = !0;
	}
	parseTags(e, t, i = /* @__PURE__ */ new Map()) {
		let { pick: n, skip: s } = this.options[t];
		n = new Set(n);
		let r = n.size > 0, a = 0 === s.size, o = this.chunk.getUint16(e);
		e += 2;
		for (let l = 0; l < o; l++) {
			let o = this.chunk.getUint16(e);
			if (r) {
				if (n.has(o) && (i.set(o, this.parseTag(e, o, t)), n.delete(o), 0 === n.size)) break;
			} else !a && s.has(o) || i.set(o, this.parseTag(e, o, t));
			e += 12;
		}
		return i;
	}
	parseTag(e, t, i) {
		let { chunk: n } = this, s = n.getUint16(e + 2), r = n.getUint32(e + 4), a = ue[s];
		if (a * r <= 4 ? e += 8 : e = n.getUint32(e + 8), (s < 1 || s > 13) && g(`Invalid TIFF value type. block: ${i.toUpperCase()}, tag: ${t.toString(16)}, type: ${s}, offset ${e}`), e > n.byteLength && g(`Invalid TIFF value offset. block: ${i.toUpperCase()}, tag: ${t.toString(16)}, type: ${s}, offset ${e} is outside of chunk size ${n.byteLength}`), 1 === s) return n.getUint8Array(e, r);
		if (2 === s) return m(n.getString(e, r));
		if (7 === s) return n.getUint8Array(e, r);
		if (1 === r) return this.parseTagValue(s, e);
		{
			let t = new (function(e) {
				switch (e) {
					case 1: return Uint8Array;
					case 3: return Uint16Array;
					case 4: return Uint32Array;
					case 5: return Array;
					case 6: return Int8Array;
					case 8: return Int16Array;
					case 9: return Int32Array;
					case 10: return Array;
					case 11: return Float32Array;
					case 12: return Float64Array;
					default: return Array;
				}
			}(s))(r), i = a;
			for (let n = 0; n < r; n++) t[n] = this.parseTagValue(s, e), e += i;
			return t;
		}
	}
	parseTagValue(e, t) {
		let { chunk: i } = this;
		switch (e) {
			case 1: return i.getUint8(t);
			case 3: return i.getUint16(t);
			case 4: return i.getUint32(t);
			case 5: return i.getUint32(t) / i.getUint32(t + 4);
			case 6: return i.getInt8(t);
			case 8: return i.getInt16(t);
			case 9: return i.getInt32(t);
			case 10: return i.getInt32(t) / i.getInt32(t + 4);
			case 11: return i.getFloat(t);
			case 12: return i.getDouble(t);
			case 13: return i.getUint32(t);
			default: g(`Invalid tiff type ${e}`);
		}
	}
};
var fe = class extends ce {
	static canHandle(e, t) {
		return 225 === e.getUint8(t + 1) && 0x45786966 === e.getUint32(t + 4) && 0 === e.getUint16(t + 8);
	}
	async parse() {
		this.parseHeader();
		let { options: e } = this;
		return e.ifd0.enabled && await this.parseIfd0Block(), e.exif.enabled && await this.safeParse("parseExifBlock"), e.gps.enabled && await this.safeParse("parseGpsBlock"), e.interop.enabled && await this.safeParse("parseInteropBlock"), e.ifd1.enabled && await this.safeParse("parseThumbnailBlock"), this.createOutput();
	}
	safeParse(e) {
		let t = this[e]();
		return void 0 !== t.catch && (t = t.catch(this.handleError)), t;
	}
	findIfd0Offset() {
		void 0 === this.ifd0Offset && (this.ifd0Offset = this.chunk.getUint32(4));
	}
	findIfd1Offset() {
		if (void 0 === this.ifd1Offset) {
			this.findIfd0Offset();
			let e = this.chunk.getUint16(this.ifd0Offset), t = this.ifd0Offset + 2 + 12 * e;
			this.ifd1Offset = this.chunk.getUint32(t);
		}
	}
	parseBlock(e, t) {
		let i = /* @__PURE__ */ new Map();
		return this[t] = i, this.parseTags(e, t, i), i;
	}
	async parseIfd0Block() {
		if (this.ifd0) return;
		let { file: e } = this;
		this.findIfd0Offset(), this.ifd0Offset < 8 && g("Malformed EXIF data"), !e.chunked && this.ifd0Offset > e.byteLength && g(`IFD0 offset points to outside of file.\nthis.ifd0Offset: ${this.ifd0Offset}, file.byteLength: ${e.byteLength}`), e.tiff && await e.ensureChunk(this.ifd0Offset, S$1(this.options));
		let t = this.parseBlock(this.ifd0Offset, "ifd0");
		return 0 !== t.size ? (this.exifOffset = t.get(34665), this.interopOffset = t.get(40965), this.gpsOffset = t.get(34853), this.xmp = t.get(700), this.iptc = t.get(33723), this.icc = t.get(34675), this.options.sanitize && (t.delete(34665), t.delete(40965), t.delete(34853), t.delete(700), t.delete(33723), t.delete(34675)), t) : void 0;
	}
	async parseExifBlock() {
		if (this.exif) return;
		if (this.ifd0 || await this.parseIfd0Block(), void 0 === this.exifOffset) return;
		this.file.tiff && await this.file.ensureChunk(this.exifOffset, S$1(this.options));
		let e = this.parseBlock(this.exifOffset, "exif");
		return this.interopOffset || (this.interopOffset = e.get(40965)), this.makerNote = e.get(37500), this.userComment = e.get(37510), this.options.sanitize && (e.delete(40965), e.delete(37500), e.delete(37510)), this.unpack(e, 41728), this.unpack(e, 41729), e;
	}
	unpack(e, t) {
		let i = e.get(t);
		i && 1 === i.length && e.set(t, i[0]);
	}
	async parseGpsBlock() {
		if (this.gps) return;
		if (this.ifd0 || await this.parseIfd0Block(), void 0 === this.gpsOffset) return;
		let e = this.parseBlock(this.gpsOffset, "gps");
		return e && e.has(2) && e.has(4) && (e.set("latitude", de(...e.get(2), e.get(1))), e.set("longitude", de(...e.get(4), e.get(3)))), e;
	}
	async parseInteropBlock() {
		if (!this.interop && (this.ifd0 || await this.parseIfd0Block(), void 0 !== this.interopOffset || this.exif || await this.parseExifBlock(), void 0 !== this.interopOffset)) return this.parseBlock(this.interopOffset, "interop");
	}
	async parseThumbnailBlock(e = !1) {
		if (!this.ifd1 && !this.ifd1Parsed && (!this.options.mergeOutput || e)) return this.findIfd1Offset(), this.ifd1Offset > 0 && (this.parseBlock(this.ifd1Offset, "ifd1"), this.ifd1Parsed = !0), this.ifd1;
	}
	async extractThumbnail() {
		if (this.headerParsed || this.parseHeader(), this.ifd1Parsed || await this.parseThumbnailBlock(!0), void 0 === this.ifd1) return;
		let e = this.ifd1.get(513), t = this.ifd1.get(514);
		return this.chunk.getUint8Array(e, t);
	}
	get image() {
		return this.ifd0;
	}
	get thumbnail() {
		return this.ifd1;
	}
	createOutput() {
		let e, t, i, n = {};
		for (t of H) if (e = this[t], !p(e)) if (i = this.canTranslate ? this.translateBlock(e, t) : Object.fromEntries(e), this.options.mergeOutput) {
			if ("ifd1" === t) continue;
			Object.assign(n, i);
		} else n[t] = i;
		return this.makerNote && (n.makerNote = this.makerNote), this.userComment && (n.userComment = this.userComment), n;
	}
	assignToOutput(e, t) {
		if (this.globalOptions.mergeOutput) Object.assign(e, t);
		else for (let [i, n] of Object.entries(t)) this.assignObjectToOutput(e, i, n);
	}
};
function de(e, t, i, n) {
	var s = e + t / 60 + i / 3600;
	return "S" !== n && "W" !== n || (s *= -1), s;
}
c(fe, "type", "tiff"), c(fe, "headerLength", 10), T$1.set("tiff", fe);
var pe = Object.freeze({
	__proto__: null,
	default: ne,
	Exifr: te,
	fileParsers: w,
	segmentParsers: T$1,
	fileReaders: A,
	tagKeys: E,
	tagValues: B,
	tagRevivers: N,
	createDictionary: U,
	extendDictionary: F,
	fetchUrlAsArrayBuffer: M,
	readBlobAsArrayBuffer: R$1,
	chunkedProps: G$1,
	otherSegments: V,
	segments: z,
	tiffBlocks: H,
	segmentsAndBlocks: j,
	tiffExtractables: W,
	inheritables: K,
	allFormatters: X,
	Options: q,
	parse: ie
});
var ge = {
	ifd0: !1,
	ifd1: !1,
	exif: !1,
	gps: !1,
	interop: !1,
	sanitize: !1,
	reviveValues: !0,
	translateKeys: !1,
	translateValues: !1,
	mergeOutput: !1
};
var me = Object.assign({}, ge, {
	firstChunkSize: 4e4,
	gps: [
		1,
		2,
		3,
		4
	]
});
async function Se(e) {
	let t = new te(me);
	await t.read(e);
	let i = await t.parse();
	if (i && i.gps) {
		let { latitude: e, longitude: t } = i.gps;
		return {
			latitude: e,
			longitude: t
		};
	}
}
var Ce = Object.assign({}, ge, {
	tiff: !1,
	ifd1: !0,
	mergeOutput: !1
});
async function ye(e) {
	let t = new te(Ce);
	await t.read(e);
	let i = await t.extractThumbnail();
	return i && a ? s.from(i) : i;
}
async function be(e) {
	let t = await this.thumbnail(e);
	if (void 0 !== t) {
		let e = new Blob([t]);
		return URL.createObjectURL(e);
	}
}
var Ie = Object.assign({}, ge, {
	firstChunkSize: 4e4,
	ifd0: [274]
});
async function Pe(e) {
	let t = new te(Ie);
	await t.read(e);
	let i = await t.parse();
	if (i && i.ifd0) return i.ifd0[274];
}
var ke = Object.freeze({
	1: {
		dimensionSwapped: !1,
		scaleX: 1,
		scaleY: 1,
		deg: 0,
		rad: 0
	},
	2: {
		dimensionSwapped: !1,
		scaleX: -1,
		scaleY: 1,
		deg: 0,
		rad: 0
	},
	3: {
		dimensionSwapped: !1,
		scaleX: 1,
		scaleY: 1,
		deg: 180,
		rad: 180 * Math.PI / 180
	},
	4: {
		dimensionSwapped: !1,
		scaleX: -1,
		scaleY: 1,
		deg: 180,
		rad: 180 * Math.PI / 180
	},
	5: {
		dimensionSwapped: !0,
		scaleX: 1,
		scaleY: -1,
		deg: 90,
		rad: 90 * Math.PI / 180
	},
	6: {
		dimensionSwapped: !0,
		scaleX: 1,
		scaleY: 1,
		deg: 90,
		rad: 90 * Math.PI / 180
	},
	7: {
		dimensionSwapped: !0,
		scaleX: 1,
		scaleY: -1,
		deg: 270,
		rad: 270 * Math.PI / 180
	},
	8: {
		dimensionSwapped: !0,
		scaleX: 1,
		scaleY: 1,
		deg: 270,
		rad: 270 * Math.PI / 180
	}
});
var we = !0;
var Te = !0;
if ("object" == typeof navigator) {
	let e = navigator.userAgent;
	if (e.includes("iPad") || e.includes("iPhone")) {
		let t = e.match(/OS (\d+)_(\d+)/);
		if (t) {
			let [, e, i] = t;
			we = Number(e) + .1 * Number(i) < 13.4, Te = !1;
		}
	} else if (e.includes("OS X 10")) {
		let [, t] = e.match(/OS X 10[_.](\d+)/);
		we = Te = Number(t) < 15;
	}
	if (e.includes("Chrome/")) {
		let [, t] = e.match(/Chrome\/(\d+)/);
		we = Te = Number(t) < 81;
	} else if (e.includes("Firefox/")) {
		let [, t] = e.match(/Firefox\/(\d+)/);
		we = Te = Number(t) < 77;
	}
}
async function Ae(e) {
	let t = await Pe(e);
	return Object.assign({
		canvas: we,
		css: Te
	}, ke[t]);
}
var De = class extends I {
	constructor(...e) {
		super(...e), c(this, "ranges", new Oe()), 0 !== this.byteLength && this.ranges.add(0, this.byteLength);
	}
	_tryExtend(e, t, i) {
		if (0 === e && 0 === this.byteLength && i) {
			let e = new DataView(i.buffer || i, i.byteOffset, i.byteLength);
			this._swapDataView(e);
		} else {
			let i = e + t;
			if (i > this.byteLength) {
				let { dataView: e } = this._extend(i);
				this._swapDataView(e);
			}
		}
	}
	_extend(e) {
		let t;
		t = a ? s.allocUnsafe(e) : new Uint8Array(e);
		let i = new DataView(t.buffer, t.byteOffset, t.byteLength);
		return t.set(new Uint8Array(this.buffer, this.byteOffset, this.byteLength), 0), {
			uintView: t,
			dataView: i
		};
	}
	subarray(e, t, i = !1) {
		return t = t || this._lengthToEnd(e), i && this._tryExtend(e, t), this.ranges.add(e, t), super.subarray(e, t);
	}
	set(e, t, i = !1) {
		i && this._tryExtend(t, e.byteLength, e);
		let n = super.set(e, t);
		return this.ranges.add(t, n.byteLength), n;
	}
	async ensureChunk(e, t) {
		this.chunked && (this.ranges.available(e, t) || await this.readChunk(e, t));
	}
	available(e, t) {
		return this.ranges.available(e, t);
	}
};
var Oe = class {
	constructor() {
		c(this, "list", []);
	}
	get length() {
		return this.list.length;
	}
	add(e, t, i = 0) {
		let n = e + t, s = this.list.filter(((t) => xe(e, t.offset, n) || xe(e, t.end, n)));
		if (s.length > 0) {
			e = Math.min(e, ...s.map(((e) => e.offset))), n = Math.max(n, ...s.map(((e) => e.end))), t = n - e;
			let i = s.shift();
			i.offset = e, i.length = t, i.end = n, this.list = this.list.filter(((e) => !s.includes(e)));
		} else this.list.push({
			offset: e,
			length: t,
			end: n
		});
	}
	available(e, t) {
		let i = e + t;
		return this.list.some(((t) => t.offset <= e && i <= t.end));
	}
};
function xe(e, t, i) {
	return e <= t && t <= i;
}
var ve = class extends De {
	constructor(e, t) {
		super(0), c(this, "chunksRead", 0), this.input = e, this.options = t;
	}
	async readWhole() {
		this.chunked = !1, await this.readChunk(this.nextChunkOffset);
	}
	async readChunked() {
		this.chunked = !0, await this.readChunk(0, this.options.firstChunkSize);
	}
	async readNextChunk(e = this.nextChunkOffset) {
		if (this.fullyRead) return this.chunksRead++, !1;
		let t = this.options.chunkSize, i = await this.readChunk(e, t);
		return !!i && i.byteLength === t;
	}
	async readChunk(e, t) {
		if (this.chunksRead++, 0 !== (t = this.safeWrapAddress(e, t))) return this._readChunk(e, t);
	}
	safeWrapAddress(e, t) {
		return void 0 !== this.size && e + t > this.size ? Math.max(0, this.size - e) : t;
	}
	get nextChunkOffset() {
		if (0 !== this.ranges.list.length) return this.ranges.list[0].length;
	}
	get canReadNextChunk() {
		return this.chunksRead < this.options.chunkLimit;
	}
	get fullyRead() {
		return void 0 !== this.size && this.nextChunkOffset === this.size;
	}
	read() {
		return this.options.chunked ? this.readChunked() : this.readWhole();
	}
	close() {}
};
A.set("blob", class extends ve {
	async readWhole() {
		this.chunked = !1;
		let e = await R$1(this.input);
		this._swapArrayBuffer(e);
	}
	readChunked() {
		return this.chunked = !0, this.size = this.input.size, super.readChunked();
	}
	async _readChunk(e, t) {
		let i = t ? e + t : void 0, s = await R$1(this.input.slice(e, i));
		return this.set(s, e, !0);
	}
});
var Me = Object.freeze({
	__proto__: null,
	default: pe,
	Exifr: te,
	fileParsers: w,
	segmentParsers: T$1,
	fileReaders: A,
	tagKeys: E,
	tagValues: B,
	tagRevivers: N,
	createDictionary: U,
	extendDictionary: F,
	fetchUrlAsArrayBuffer: M,
	readBlobAsArrayBuffer: R$1,
	chunkedProps: G$1,
	otherSegments: V,
	segments: z,
	tiffBlocks: H,
	segmentsAndBlocks: j,
	tiffExtractables: W,
	inheritables: K,
	allFormatters: X,
	Options: q,
	parse: ie,
	gpsOnlyOptions: me,
	gps: Se,
	thumbnailOnlyOptions: Ce,
	thumbnail: ye,
	thumbnailUrl: be,
	orientationOnlyOptions: Ie,
	orientation: Pe,
	rotations: ke,
	get rotateCanvas() {
		return we;
	},
	get rotateCss() {
		return Te;
	},
	rotation: Ae
});
A.set("url", class extends ve {
	async readWhole() {
		this.chunked = !1;
		let e = await M(this.input);
		e instanceof ArrayBuffer ? this._swapArrayBuffer(e) : e instanceof Uint8Array && this._swapBuffer(e);
	}
	async _readChunk(e, t) {
		let i = t ? e + t - 1 : void 0, n = this.options.httpHeaders || {};
		(e || i) && (n.range = `bytes=${[e, i].join("-")}`);
		let s = await h(this.input, { headers: n }), r = await s.arrayBuffer(), a = r.byteLength;
		if (416 !== s.status) return a !== t && (this.size = e + a), this.set(r, e, !0);
	}
});
I.prototype.getUint64 = function(e) {
	let t = this.getUint32(e), i = this.getUint32(e + 4);
	return t < 0xfffff ? t << 32 | i : (console.warn("Using BigInt because of type 64uint but JS can only handle 53b numbers."), r(t) << r(32) | r(i));
};
var Re = class extends se {
	parseBoxes(e = 0) {
		let t = [];
		for (; e < this.file.byteLength - 4;) {
			let i = this.parseBoxHead(e);
			if (t.push(i), 0 === i.length) break;
			e += i.length;
		}
		return t;
	}
	parseSubBoxes(e) {
		e.boxes = this.parseBoxes(e.start);
	}
	findBox(e, t) {
		return void 0 === e.boxes && this.parseSubBoxes(e), e.boxes.find(((e) => e.kind === t));
	}
	parseBoxHead(e) {
		let t = this.file.getUint32(e), i = this.file.getString(e + 4, 4), n = e + 8;
		return 1 === t && (t = this.file.getUint64(e + 8), n += 8), {
			offset: e,
			length: t,
			kind: i,
			start: n
		};
	}
	parseBoxFullHead(e) {
		if (void 0 !== e.version) return;
		e.version = this.file.getUint32(e.start) >> 24, e.start += 4;
	}
};
var Le = class extends Re {
	static canHandle(e, t) {
		if (0 !== t) return !1;
		let i = e.getUint16(2);
		if (i > 50) return !1;
		let n = 16, s = [];
		for (; n < i;) s.push(e.getString(n, 4)), n += 4;
		return s.includes(this.type);
	}
	async parse() {
		let e = this.file.getUint32(0), t = this.parseBoxHead(e);
		for (; "meta" !== t.kind;) e += t.length, await this.file.ensureChunk(e, 16), t = this.parseBoxHead(e);
		await this.file.ensureChunk(t.offset, t.length), this.parseBoxFullHead(t), this.parseSubBoxes(t), this.options.icc.enabled && await this.findIcc(t), this.options.tiff.enabled && await this.findExif(t);
	}
	async registerSegment(e, t, i) {
		await this.file.ensureChunk(t, i);
		let n = this.file.subarray(t, i);
		this.createParser(e, n);
	}
	async findIcc(e) {
		let t = this.findBox(e, "iprp");
		if (void 0 === t) return;
		let i = this.findBox(t, "ipco");
		if (void 0 === i) return;
		let n = this.findBox(i, "colr");
		void 0 !== n && await this.registerSegment("icc", n.offset + 12, n.length);
	}
	async findExif(e) {
		let t = this.findBox(e, "iinf");
		if (void 0 === t) return;
		let i = this.findBox(e, "iloc");
		if (void 0 === i) return;
		let n = this.findExifLocIdInIinf(t), s = this.findExtentInIloc(i, n);
		if (void 0 === s) return;
		let [r, a] = s;
		await this.file.ensureChunk(r, a);
		let o = 4 + this.file.getUint32(r);
		r += o, a -= o, await this.registerSegment("tiff", r, a);
	}
	findExifLocIdInIinf(e) {
		this.parseBoxFullHead(e);
		let t, i, n, s, r = e.start, a = this.file.getUint16(r);
		for (r += 2; a--;) {
			if (t = this.parseBoxHead(r), this.parseBoxFullHead(t), i = t.start, t.version >= 2 && (n = 3 === t.version ? 4 : 2, s = this.file.getString(i + n + 2, 4), "Exif" === s)) return this.file.getUintBytes(i, n);
			r += t.length;
		}
	}
	get8bits(e) {
		let t = this.file.getUint8(e);
		return [t >> 4, 15 & t];
	}
	findExtentInIloc(e, t) {
		this.parseBoxFullHead(e);
		let i = e.start, [n, s] = this.get8bits(i++), [r, a] = this.get8bits(i++), o = 2 === e.version ? 4 : 2, l = 1 === e.version || 2 === e.version ? 2 : 0, h = a + n + s, u = 2 === e.version ? 4 : 2, c = this.file.getUintBytes(i, u);
		for (i += u; c--;) {
			let e = this.file.getUintBytes(i, o);
			i += o + l + 2 + r;
			let u = this.file.getUint16(i);
			if (i += 2, e === t) return u > 1 && console.warn("ILOC box has more than one extent but we're only processing one\nPlease create an issue at https://github.com/MikeKovarik/exifr with this file"), [this.file.getUintBytes(i + a, n), this.file.getUintBytes(i + a + n, s)];
			i += u * h;
		}
	}
};
var Ue = class extends Le {};
c(Ue, "type", "heic");
var Fe = class extends Le {};
c(Fe, "type", "avif"), w.set("heic", Ue), w.set("avif", Fe), U(E, ["ifd0", "ifd1"], [
	[256, "ImageWidth"],
	[257, "ImageHeight"],
	[258, "BitsPerSample"],
	[259, "Compression"],
	[262, "PhotometricInterpretation"],
	[270, "ImageDescription"],
	[271, "Make"],
	[272, "Model"],
	[273, "StripOffsets"],
	[274, "Orientation"],
	[277, "SamplesPerPixel"],
	[278, "RowsPerStrip"],
	[279, "StripByteCounts"],
	[282, "XResolution"],
	[283, "YResolution"],
	[284, "PlanarConfiguration"],
	[296, "ResolutionUnit"],
	[301, "TransferFunction"],
	[305, "Software"],
	[306, "ModifyDate"],
	[315, "Artist"],
	[316, "HostComputer"],
	[317, "Predictor"],
	[318, "WhitePoint"],
	[319, "PrimaryChromaticities"],
	[513, "ThumbnailOffset"],
	[514, "ThumbnailLength"],
	[529, "YCbCrCoefficients"],
	[530, "YCbCrSubSampling"],
	[531, "YCbCrPositioning"],
	[532, "ReferenceBlackWhite"],
	[700, "ApplicationNotes"],
	[33432, "Copyright"],
	[33723, "IPTC"],
	[34665, "ExifIFD"],
	[34675, "ICC"],
	[34853, "GpsIFD"],
	[330, "SubIFD"],
	[40965, "InteropIFD"],
	[40091, "XPTitle"],
	[40092, "XPComment"],
	[40093, "XPAuthor"],
	[40094, "XPKeywords"],
	[40095, "XPSubject"]
]), U(E, "exif", [
	[33434, "ExposureTime"],
	[33437, "FNumber"],
	[34850, "ExposureProgram"],
	[34852, "SpectralSensitivity"],
	[34855, "ISO"],
	[34858, "TimeZoneOffset"],
	[34859, "SelfTimerMode"],
	[34864, "SensitivityType"],
	[34865, "StandardOutputSensitivity"],
	[34866, "RecommendedExposureIndex"],
	[34867, "ISOSpeed"],
	[34868, "ISOSpeedLatitudeyyy"],
	[34869, "ISOSpeedLatitudezzz"],
	[36864, "ExifVersion"],
	[36867, "DateTimeOriginal"],
	[36868, "CreateDate"],
	[36873, "GooglePlusUploadCode"],
	[36880, "OffsetTime"],
	[36881, "OffsetTimeOriginal"],
	[36882, "OffsetTimeDigitized"],
	[37121, "ComponentsConfiguration"],
	[37122, "CompressedBitsPerPixel"],
	[37377, "ShutterSpeedValue"],
	[37378, "ApertureValue"],
	[37379, "BrightnessValue"],
	[37380, "ExposureCompensation"],
	[37381, "MaxApertureValue"],
	[37382, "SubjectDistance"],
	[37383, "MeteringMode"],
	[37384, "LightSource"],
	[37385, "Flash"],
	[37386, "FocalLength"],
	[37393, "ImageNumber"],
	[37394, "SecurityClassification"],
	[37395, "ImageHistory"],
	[37396, "SubjectArea"],
	[37500, "MakerNote"],
	[37510, "UserComment"],
	[37520, "SubSecTime"],
	[37521, "SubSecTimeOriginal"],
	[37522, "SubSecTimeDigitized"],
	[37888, "AmbientTemperature"],
	[37889, "Humidity"],
	[37890, "Pressure"],
	[37891, "WaterDepth"],
	[37892, "Acceleration"],
	[37893, "CameraElevationAngle"],
	[40960, "FlashpixVersion"],
	[40961, "ColorSpace"],
	[40962, "ExifImageWidth"],
	[40963, "ExifImageHeight"],
	[40964, "RelatedSoundFile"],
	[41483, "FlashEnergy"],
	[41486, "FocalPlaneXResolution"],
	[41487, "FocalPlaneYResolution"],
	[41488, "FocalPlaneResolutionUnit"],
	[41492, "SubjectLocation"],
	[41493, "ExposureIndex"],
	[41495, "SensingMethod"],
	[41728, "FileSource"],
	[41729, "SceneType"],
	[41730, "CFAPattern"],
	[41985, "CustomRendered"],
	[41986, "ExposureMode"],
	[41987, "WhiteBalance"],
	[41988, "DigitalZoomRatio"],
	[41989, "FocalLengthIn35mmFormat"],
	[41990, "SceneCaptureType"],
	[41991, "GainControl"],
	[41992, "Contrast"],
	[41993, "Saturation"],
	[41994, "Sharpness"],
	[41996, "SubjectDistanceRange"],
	[42016, "ImageUniqueID"],
	[42032, "OwnerName"],
	[42033, "SerialNumber"],
	[42034, "LensInfo"],
	[42035, "LensMake"],
	[42036, "LensModel"],
	[42037, "LensSerialNumber"],
	[42080, "CompositeImage"],
	[42081, "CompositeImageCount"],
	[42082, "CompositeImageExposureTimes"],
	[42240, "Gamma"],
	[59932, "Padding"],
	[59933, "OffsetSchema"],
	[65e3, "OwnerName"],
	[65001, "SerialNumber"],
	[65002, "Lens"],
	[65100, "RawFile"],
	[65101, "Converter"],
	[65102, "WhiteBalance"],
	[65105, "Exposure"],
	[65106, "Shadows"],
	[65107, "Brightness"],
	[65108, "Contrast"],
	[65109, "Saturation"],
	[65110, "Sharpness"],
	[65111, "Smoothness"],
	[65112, "MoireFilter"],
	[40965, "InteropIFD"]
]), U(E, "gps", [
	[0, "GPSVersionID"],
	[1, "GPSLatitudeRef"],
	[2, "GPSLatitude"],
	[3, "GPSLongitudeRef"],
	[4, "GPSLongitude"],
	[5, "GPSAltitudeRef"],
	[6, "GPSAltitude"],
	[7, "GPSTimeStamp"],
	[8, "GPSSatellites"],
	[9, "GPSStatus"],
	[10, "GPSMeasureMode"],
	[11, "GPSDOP"],
	[12, "GPSSpeedRef"],
	[13, "GPSSpeed"],
	[14, "GPSTrackRef"],
	[15, "GPSTrack"],
	[16, "GPSImgDirectionRef"],
	[17, "GPSImgDirection"],
	[18, "GPSMapDatum"],
	[19, "GPSDestLatitudeRef"],
	[20, "GPSDestLatitude"],
	[21, "GPSDestLongitudeRef"],
	[22, "GPSDestLongitude"],
	[23, "GPSDestBearingRef"],
	[24, "GPSDestBearing"],
	[25, "GPSDestDistanceRef"],
	[26, "GPSDestDistance"],
	[27, "GPSProcessingMethod"],
	[28, "GPSAreaInformation"],
	[29, "GPSDateStamp"],
	[30, "GPSDifferential"],
	[31, "GPSHPositioningError"]
]), U(B, ["ifd0", "ifd1"], [[274, {
	1: "Horizontal (normal)",
	2: "Mirror horizontal",
	3: "Rotate 180",
	4: "Mirror vertical",
	5: "Mirror horizontal and rotate 270 CW",
	6: "Rotate 90 CW",
	7: "Mirror horizontal and rotate 90 CW",
	8: "Rotate 270 CW"
}], [296, {
	1: "None",
	2: "inches",
	3: "cm"
}]]);
var Ee = U(B, "exif", [
	[34850, {
		0: "Not defined",
		1: "Manual",
		2: "Normal program",
		3: "Aperture priority",
		4: "Shutter priority",
		5: "Creative program",
		6: "Action program",
		7: "Portrait mode",
		8: "Landscape mode"
	}],
	[37121, {
		0: "-",
		1: "Y",
		2: "Cb",
		3: "Cr",
		4: "R",
		5: "G",
		6: "B"
	}],
	[37383, {
		0: "Unknown",
		1: "Average",
		2: "CenterWeightedAverage",
		3: "Spot",
		4: "MultiSpot",
		5: "Pattern",
		6: "Partial",
		255: "Other"
	}],
	[37384, {
		0: "Unknown",
		1: "Daylight",
		2: "Fluorescent",
		3: "Tungsten (incandescent light)",
		4: "Flash",
		9: "Fine weather",
		10: "Cloudy weather",
		11: "Shade",
		12: "Daylight fluorescent (D 5700 - 7100K)",
		13: "Day white fluorescent (N 4600 - 5400K)",
		14: "Cool white fluorescent (W 3900 - 4500K)",
		15: "White fluorescent (WW 3200 - 3700K)",
		17: "Standard light A",
		18: "Standard light B",
		19: "Standard light C",
		20: "D55",
		21: "D65",
		22: "D75",
		23: "D50",
		24: "ISO studio tungsten",
		255: "Other"
	}],
	[37385, {
		0: "Flash did not fire",
		1: "Flash fired",
		5: "Strobe return light not detected",
		7: "Strobe return light detected",
		9: "Flash fired, compulsory flash mode",
		13: "Flash fired, compulsory flash mode, return light not detected",
		15: "Flash fired, compulsory flash mode, return light detected",
		16: "Flash did not fire, compulsory flash mode",
		24: "Flash did not fire, auto mode",
		25: "Flash fired, auto mode",
		29: "Flash fired, auto mode, return light not detected",
		31: "Flash fired, auto mode, return light detected",
		32: "No flash function",
		65: "Flash fired, red-eye reduction mode",
		69: "Flash fired, red-eye reduction mode, return light not detected",
		71: "Flash fired, red-eye reduction mode, return light detected",
		73: "Flash fired, compulsory flash mode, red-eye reduction mode",
		77: "Flash fired, compulsory flash mode, red-eye reduction mode, return light not detected",
		79: "Flash fired, compulsory flash mode, red-eye reduction mode, return light detected",
		89: "Flash fired, auto mode, red-eye reduction mode",
		93: "Flash fired, auto mode, return light not detected, red-eye reduction mode",
		95: "Flash fired, auto mode, return light detected, red-eye reduction mode"
	}],
	[41495, {
		1: "Not defined",
		2: "One-chip color area sensor",
		3: "Two-chip color area sensor",
		4: "Three-chip color area sensor",
		5: "Color sequential area sensor",
		7: "Trilinear sensor",
		8: "Color sequential linear sensor"
	}],
	[41728, {
		1: "Film Scanner",
		2: "Reflection Print Scanner",
		3: "Digital Camera"
	}],
	[41729, { 1: "Directly photographed" }],
	[41985, {
		0: "Normal",
		1: "Custom",
		2: "HDR (no original saved)",
		3: "HDR (original saved)",
		4: "Original (for HDR)",
		6: "Panorama",
		7: "Portrait HDR",
		8: "Portrait"
	}],
	[41986, {
		0: "Auto",
		1: "Manual",
		2: "Auto bracket"
	}],
	[41987, {
		0: "Auto",
		1: "Manual"
	}],
	[41990, {
		0: "Standard",
		1: "Landscape",
		2: "Portrait",
		3: "Night",
		4: "Other"
	}],
	[41991, {
		0: "None",
		1: "Low gain up",
		2: "High gain up",
		3: "Low gain down",
		4: "High gain down"
	}],
	[41996, {
		0: "Unknown",
		1: "Macro",
		2: "Close",
		3: "Distant"
	}],
	[42080, {
		0: "Unknown",
		1: "Not a Composite Image",
		2: "General Composite Image",
		3: "Composite Image Captured While Shooting"
	}]
]);
var Be = {
	1: "No absolute unit of measurement",
	2: "Inch",
	3: "Centimeter"
};
Ee.set(37392, Be), Ee.set(41488, Be);
var Ne = {
	0: "Normal",
	1: "Low",
	2: "High"
};
function Ge(e) {
	return "object" == typeof e && void 0 !== e.length ? e[0] : e;
}
function Ve(e) {
	let t = Array.from(e).slice(1);
	return t[1] > 15 && (t = t.map(((e) => String.fromCharCode(e)))), "0" !== t[2] && 0 !== t[2] || t.pop(), t.join(".");
}
function ze(e) {
	if ("string" == typeof e) {
		var [t, i, n, s, r, a] = e.trim().split(/[-: ]/g).map(Number), o = new Date(t, i - 1, n);
		return Number.isNaN(s) || Number.isNaN(r) || Number.isNaN(a) || (o.setHours(s), o.setMinutes(r), o.setSeconds(a)), Number.isNaN(+o) ? e : o;
	}
}
function He(e) {
	if ("string" == typeof e) return e;
	let t = [];
	if (0 === e[1] && 0 === e[e.length - 1]) for (let i = 0; i < e.length; i += 2) t.push(je(e[i + 1], e[i]));
	else for (let i = 0; i < e.length; i += 2) t.push(je(e[i], e[i + 1]));
	return m(String.fromCodePoint(...t));
}
function je(e, t) {
	return e << 8 | t;
}
Ee.set(41992, Ne), Ee.set(41993, Ne), Ee.set(41994, Ne), U(N, ["ifd0", "ifd1"], [
	[50827, function(e) {
		return "string" != typeof e ? b(e) : e;
	}],
	[306, ze],
	[40091, He],
	[40092, He],
	[40093, He],
	[40094, He],
	[40095, He]
]), U(N, "exif", [
	[40960, Ve],
	[36864, Ve],
	[36867, ze],
	[36868, ze],
	[40962, Ge],
	[40963, Ge]
]), U(N, "gps", [[0, (e) => Array.from(e).join(".")], [7, (e) => Array.from(e).join(":")]]);
var We = class extends re {
	static canHandle(e, t) {
		return 225 === e.getUint8(t + 1) && 0x68747470 === e.getUint32(t + 4) && "http://ns.adobe.com/" === e.getString(t + 4, 20);
	}
	static headerLength(e, t) {
		return "http://ns.adobe.com/xmp/extension/" === e.getString(t + 4, 34) ? 79 : 33;
	}
	static findPosition(e, t) {
		let i = super.findPosition(e, t);
		return i.multiSegment = i.extended = 79 === i.headerLength, i.multiSegment ? (i.chunkCount = e.getUint8(t + 72), i.chunkNumber = e.getUint8(t + 76), 0 !== e.getUint8(t + 77) && i.chunkNumber++) : (i.chunkCount = 1 / 0, i.chunkNumber = -1), i;
	}
	static handleMultiSegments(e) {
		return e.map(((e) => e.chunk.getString())).join("");
	}
	normalizeInput(e) {
		return "string" == typeof e ? e : I.from(e).getString();
	}
	parse(e = this.chunk) {
		if (!this.localOptions.parse) return e;
		e = function(e) {
			let t = {}, i = {};
			for (let e of Ze) t[e] = [], i[e] = 0;
			return e.replace(et, ((e, n, s) => {
				if ("<" === n) {
					let n = ++i[s];
					return t[s].push(n), `${e}#${n}`;
				}
				return `${e}#${t[s].pop()}`;
			}));
		}(e);
		let t = Xe.findAll(e, "rdf", "Description");
		0 === t.length && t.push(new Xe("rdf", "Description", void 0, e));
		let i, n = {};
		for (let e of t) for (let t of e.properties) i = Je(t.ns, n), _e(t, i);
		return function(e) {
			let t;
			for (let i in e) t = e[i] = f(e[i]), void 0 === t && delete e[i];
			return f(e);
		}(n);
	}
	assignToOutput(e, t) {
		if (this.localOptions.parse) for (let [i, n] of Object.entries(t)) switch (i) {
			case "tiff":
				this.assignObjectToOutput(e, "ifd0", n);
				break;
			case "exif":
				this.assignObjectToOutput(e, "exif", n);
				break;
			case "xmlns": break;
			default: this.assignObjectToOutput(e, i, n);
		}
		else e.xmp = t;
	}
};
c(We, "type", "xmp"), c(We, "multiSegment", !0), T$1.set("xmp", We);
var Ke = class Ke {
	static findAll(e) {
		return qe(e, /([a-zA-Z0-9-]+):([a-zA-Z0-9-]+)=("[^"]*"|'[^']*')/gm).map(Ke.unpackMatch);
	}
	static unpackMatch(e) {
		let t = e[1], i = e[2], n = e[3].slice(1, -1);
		return n = Qe(n), new Ke(t, i, n);
	}
	constructor(e, t, i) {
		this.ns = e, this.name = t, this.value = i;
	}
	serialize() {
		return this.value;
	}
};
var Xe = class Xe {
	static findAll(e, t, i) {
		if (void 0 !== t || void 0 !== i) {
			t = t || "[\\w\\d-]+", i = i || "[\\w\\d-]+";
			var n = new RegExp(`<(${t}):(${i})(#\\d+)?((\\s+?[\\w\\d-:]+=("[^"]*"|'[^']*'))*\\s*)(\\/>|>([\\s\\S]*?)<\\/\\1:\\2\\3>)`, "gm");
		} else n = /<([\w\d-]+):([\w\d-]+)(#\d+)?((\s+?[\w\d-:]+=("[^"]*"|'[^']*'))*\s*)(\/>|>([\s\S]*?)<\/\1:\2\3>)/gm;
		return qe(e, n).map(Xe.unpackMatch);
	}
	static unpackMatch(e) {
		let t = e[1], i = e[2], n = e[4], s = e[8];
		return new Xe(t, i, n, s);
	}
	constructor(e, t, i, n) {
		this.ns = e, this.name = t, this.attrString = i, this.innerXml = n, this.attrs = Ke.findAll(i), this.children = Xe.findAll(n), this.value = 0 === this.children.length ? Qe(n) : void 0, this.properties = [...this.attrs, ...this.children];
	}
	get isPrimitive() {
		return void 0 !== this.value && 0 === this.attrs.length && 0 === this.children.length;
	}
	get isListContainer() {
		return 1 === this.children.length && this.children[0].isList;
	}
	get isList() {
		let { ns: e, name: t } = this;
		return "rdf" === e && ("Seq" === t || "Bag" === t || "Alt" === t);
	}
	get isListItem() {
		return "rdf" === this.ns && "li" === this.name;
	}
	serialize() {
		if (0 === this.properties.length && void 0 === this.value) return;
		if (this.isPrimitive) return this.value;
		if (this.isListContainer) return this.children[0].serialize();
		if (this.isList) return $e(this.children.map(Ye));
		if (this.isListItem && 1 === this.children.length && 0 === this.attrs.length) return this.children[0].serialize();
		let e = {};
		for (let t of this.properties) _e(t, e);
		return void 0 !== this.value && (e.value = this.value), f(e);
	}
};
function _e(e, t) {
	let i = e.serialize();
	void 0 !== i && (t[e.name] = i);
}
var Ye = (e) => e.serialize();
var $e = (e) => 1 === e.length ? e[0] : e;
var Je = (e, t) => t[e] ? t[e] : t[e] = {};
function qe(e, t) {
	let i, n = [];
	if (!e) return n;
	for (; null !== (i = t.exec(e));) n.push(i);
	return n;
}
function Qe(e) {
	if (function(e) {
		return null == e || "null" === e || "undefined" === e || "" === e || "" === e.trim();
	}(e)) return;
	let t = Number(e);
	if (!Number.isNaN(t)) return t;
	let i = e.toLowerCase();
	return "true" === i || "false" !== i && e.trim();
}
var Ze = [
	"rdf:li",
	"rdf:Seq",
	"rdf:Bag",
	"rdf:Alt",
	"rdf:Description"
];
var et = new RegExp(`(<|\\/)(${Ze.join("|")})`, "g");
var tt = Object.freeze({
	__proto__: null,
	default: Me,
	Exifr: te,
	fileParsers: w,
	segmentParsers: T$1,
	fileReaders: A,
	tagKeys: E,
	tagValues: B,
	tagRevivers: N,
	createDictionary: U,
	extendDictionary: F,
	fetchUrlAsArrayBuffer: M,
	readBlobAsArrayBuffer: R$1,
	chunkedProps: G$1,
	otherSegments: V,
	segments: z,
	tiffBlocks: H,
	segmentsAndBlocks: j,
	tiffExtractables: W,
	inheritables: K,
	allFormatters: X,
	Options: q,
	parse: ie,
	gpsOnlyOptions: me,
	gps: Se,
	thumbnailOnlyOptions: Ce,
	thumbnail: ye,
	thumbnailUrl: be,
	orientationOnlyOptions: Ie,
	orientation: Pe,
	rotations: ke,
	get rotateCanvas() {
		return we;
	},
	get rotateCss() {
		return Te;
	},
	rotation: Ae
});
var at = l("fs", ((e) => e.promises));
A.set("fs", class extends ve {
	async readWhole() {
		this.chunked = !1, this.fs = await at;
		let e = await this.fs.readFile(this.input);
		this._swapBuffer(e);
	}
	async readChunked() {
		this.chunked = !0, this.fs = await at, await this.open(), await this.readChunk(0, this.options.firstChunkSize);
	}
	async open() {
		void 0 === this.fh && (this.fh = await this.fs.open(this.input, "r"), this.size = (await this.fh.stat(this.input)).size);
	}
	async _readChunk(e, t) {
		void 0 === this.fh && await this.open(), e + t > this.size && (t = this.size - e);
		var i = this.subarray(e, t, !0);
		return await this.fh.read(i.dataView, 0, t, e), i;
	}
	async close() {
		if (this.fh) {
			let e = this.fh;
			this.fh = void 0, await e.close();
		}
	}
});
A.set("base64", class extends ve {
	constructor(...e) {
		super(...e), this.input = this.input.replace(/^data:([^;]+);base64,/gim, ""), this.size = this.input.length / 4 * 3, this.input.endsWith("==") ? this.size -= 2 : this.input.endsWith("=") && (this.size -= 1);
	}
	async _readChunk(e, t) {
		let i, n, r = this.input;
		void 0 === e ? (e = 0, i = 0, n = 0) : (i = 4 * Math.floor(e / 3), n = e - i / 4 * 3), void 0 === t && (t = this.size);
		let o = e + t, l = i + 4 * Math.ceil(o / 3);
		r = r.slice(i, l);
		let h = Math.min(t, this.size - e);
		if (a) {
			let t = s.from(r, "base64").slice(n, n + h);
			return this.set(t, e, !0);
		}
		{
			let t = this.subarray(e, h, !0), i = atob(r), s = t.toUint8();
			for (let e = 0; e < h; e++) s[e] = i.charCodeAt(n + e);
			return t;
		}
	}
});
var ot = class extends se {
	static canHandle(e, t) {
		return 18761 === t || 19789 === t;
	}
	extendOptions(e) {
		let { ifd0: t, xmp: i, iptc: n, icc: s } = e;
		i.enabled && t.deps.add(700), n.enabled && t.deps.add(33723), s.enabled && t.deps.add(34675), t.finalizeFilters();
	}
	async parse() {
		let { tiff: e, xmp: t, iptc: i, icc: n } = this.options;
		if (e.enabled || t.enabled || i.enabled || n.enabled) {
			let e = Math.max(S$1(this.options), this.options.chunkSize);
			await this.file.ensureChunk(0, e), this.createParser("tiff", this.file), this.parsers.tiff.parseHeader(), await this.parsers.tiff.parseIfd0Block(), this.adaptTiffPropAsSegment("xmp"), this.adaptTiffPropAsSegment("iptc"), this.adaptTiffPropAsSegment("icc");
		}
	}
	adaptTiffPropAsSegment(e) {
		if (this.parsers.tiff[e]) {
			let t = this.parsers.tiff[e];
			this.injectSegment(e, t);
		}
	}
};
c(ot, "type", "tiff"), w.set("tiff", ot);
var lt = l("zlib");
var ht = [
	"ihdr",
	"iccp",
	"text",
	"itxt",
	"exif"
];
var ut = class extends se {
	constructor(...e) {
		super(...e), c(this, "catchError", ((e) => this.errors.push(e))), c(this, "metaChunks", []), c(this, "unknownChunks", []);
	}
	static canHandle(e, t) {
		return 35152 === t && 0x89504e47 === e.getUint32(0) && 0xd0a1a0a === e.getUint32(4);
	}
	async parse() {
		let { file: e } = this;
		await this.findPngChunksInRange(8, e.byteLength), await this.readSegments(this.metaChunks), this.findIhdr(), this.parseTextChunks(), await this.findExif().catch(this.catchError), await this.findXmp().catch(this.catchError), await this.findIcc().catch(this.catchError);
	}
	async findPngChunksInRange(e, t) {
		let { file: i } = this;
		for (; e < t;) {
			let t = i.getUint32(e), n = i.getUint32(e + 4), s = i.getString(e + 4, 4).toLowerCase(), r = t + 4 + 4 + 4, a = {
				type: s,
				offset: e,
				length: r,
				start: e + 4 + 4,
				size: t,
				marker: n
			};
			ht.includes(s) ? this.metaChunks.push(a) : this.unknownChunks.push(a), e += r;
		}
	}
	parseTextChunks() {
		let e = this.metaChunks.filter(((e) => "text" === e.type));
		for (let t of e) {
			let [e, i] = this.file.getString(t.start, t.size).split("\0");
			this.injectKeyValToIhdr(e, i);
		}
	}
	injectKeyValToIhdr(e, t) {
		let i = this.parsers.ihdr;
		i && i.raw.set(e, t);
	}
	findIhdr() {
		let e = this.metaChunks.find(((e) => "ihdr" === e.type));
		e && !1 !== this.options.ihdr.enabled && this.createParser("ihdr", e.chunk);
	}
	async findExif() {
		let e = this.metaChunks.find(((e) => "exif" === e.type));
		e && this.injectSegment("tiff", e.chunk);
	}
	async findXmp() {
		let e = this.metaChunks.filter(((e) => "itxt" === e.type));
		for (let t of e) "XML:com.adobe.xmp" === t.chunk.getString(0, 17) && this.injectSegment("xmp", t.chunk);
	}
	async findIcc() {
		let e = this.metaChunks.find(((e) => "iccp" === e.type));
		if (!e) return;
		let { chunk: t } = e, i = t.getUint8Array(0, 81), s = 0;
		for (; s < 80 && 0 !== i[s];) s++;
		let r = s + 2, a = t.getString(0, s);
		if (this.injectKeyValToIhdr("ProfileName", a), n$1) {
			let e = await lt, i = t.getUint8Array(r);
			i = e.inflateSync(i), this.injectSegment("icc", i);
		}
	}
};
c(ut, "type", "png"), w.set("png", ut), U(E, "interop", [
	[1, "InteropIndex"],
	[2, "InteropVersion"],
	[4096, "RelatedImageFileFormat"],
	[4097, "RelatedImageWidth"],
	[4098, "RelatedImageHeight"]
]), F(E, "ifd0", [
	[11, "ProcessingSoftware"],
	[254, "SubfileType"],
	[255, "OldSubfileType"],
	[263, "Thresholding"],
	[264, "CellWidth"],
	[265, "CellLength"],
	[266, "FillOrder"],
	[269, "DocumentName"],
	[280, "MinSampleValue"],
	[281, "MaxSampleValue"],
	[285, "PageName"],
	[286, "XPosition"],
	[287, "YPosition"],
	[290, "GrayResponseUnit"],
	[297, "PageNumber"],
	[321, "HalftoneHints"],
	[322, "TileWidth"],
	[323, "TileLength"],
	[332, "InkSet"],
	[337, "TargetPrinter"],
	[18246, "Rating"],
	[18249, "RatingPercent"],
	[33550, "PixelScale"],
	[34264, "ModelTransform"],
	[34377, "PhotoshopSettings"],
	[50706, "DNGVersion"],
	[50707, "DNGBackwardVersion"],
	[50708, "UniqueCameraModel"],
	[50709, "LocalizedCameraModel"],
	[50736, "DNGLensInfo"],
	[50739, "ShadowScale"],
	[50740, "DNGPrivateData"],
	[33920, "IntergraphMatrix"],
	[33922, "ModelTiePoint"],
	[34118, "SEMInfo"],
	[34735, "GeoTiffDirectory"],
	[34736, "GeoTiffDoubleParams"],
	[34737, "GeoTiffAsciiParams"],
	[50341, "PrintIM"],
	[50721, "ColorMatrix1"],
	[50722, "ColorMatrix2"],
	[50723, "CameraCalibration1"],
	[50724, "CameraCalibration2"],
	[50725, "ReductionMatrix1"],
	[50726, "ReductionMatrix2"],
	[50727, "AnalogBalance"],
	[50728, "AsShotNeutral"],
	[50729, "AsShotWhiteXY"],
	[50730, "BaselineExposure"],
	[50731, "BaselineNoise"],
	[50732, "BaselineSharpness"],
	[50734, "LinearResponseLimit"],
	[50735, "CameraSerialNumber"],
	[50741, "MakerNoteSafety"],
	[50778, "CalibrationIlluminant1"],
	[50779, "CalibrationIlluminant2"],
	[50781, "RawDataUniqueID"],
	[50827, "OriginalRawFileName"],
	[50828, "OriginalRawFileData"],
	[50831, "AsShotICCProfile"],
	[50832, "AsShotPreProfileMatrix"],
	[50833, "CurrentICCProfile"],
	[50834, "CurrentPreProfileMatrix"],
	[50879, "ColorimetricReference"],
	[50885, "SRawType"],
	[50898, "PanasonicTitle"],
	[50899, "PanasonicTitle2"],
	[50931, "CameraCalibrationSig"],
	[50932, "ProfileCalibrationSig"],
	[50933, "ProfileIFD"],
	[50934, "AsShotProfileName"],
	[50936, "ProfileName"],
	[50937, "ProfileHueSatMapDims"],
	[50938, "ProfileHueSatMapData1"],
	[50939, "ProfileHueSatMapData2"],
	[50940, "ProfileToneCurve"],
	[50941, "ProfileEmbedPolicy"],
	[50942, "ProfileCopyright"],
	[50964, "ForwardMatrix1"],
	[50965, "ForwardMatrix2"],
	[50966, "PreviewApplicationName"],
	[50967, "PreviewApplicationVersion"],
	[50968, "PreviewSettingsName"],
	[50969, "PreviewSettingsDigest"],
	[50970, "PreviewColorSpace"],
	[50971, "PreviewDateTime"],
	[50972, "RawImageDigest"],
	[50973, "OriginalRawFileDigest"],
	[50981, "ProfileLookTableDims"],
	[50982, "ProfileLookTableData"],
	[51043, "TimeCodes"],
	[51044, "FrameRate"],
	[51058, "TStop"],
	[51081, "ReelName"],
	[51089, "OriginalDefaultFinalSize"],
	[51090, "OriginalBestQualitySize"],
	[51091, "OriginalDefaultCropSize"],
	[51105, "CameraLabel"],
	[51107, "ProfileHueSatMapEncoding"],
	[51108, "ProfileLookTableEncoding"],
	[51109, "BaselineExposureOffset"],
	[51110, "DefaultBlackRender"],
	[51111, "NewRawImageDigest"],
	[51112, "RawToPreviewGain"]
]);
var ct = [
	[273, "StripOffsets"],
	[279, "StripByteCounts"],
	[288, "FreeOffsets"],
	[289, "FreeByteCounts"],
	[291, "GrayResponseCurve"],
	[292, "T4Options"],
	[293, "T6Options"],
	[300, "ColorResponseUnit"],
	[320, "ColorMap"],
	[324, "TileOffsets"],
	[325, "TileByteCounts"],
	[326, "BadFaxLines"],
	[327, "CleanFaxData"],
	[328, "ConsecutiveBadFaxLines"],
	[330, "SubIFD"],
	[333, "InkNames"],
	[334, "NumberofInks"],
	[336, "DotRange"],
	[338, "ExtraSamples"],
	[339, "SampleFormat"],
	[340, "SMinSampleValue"],
	[341, "SMaxSampleValue"],
	[342, "TransferRange"],
	[343, "ClipPath"],
	[344, "XClipPathUnits"],
	[345, "YClipPathUnits"],
	[346, "Indexed"],
	[347, "JPEGTables"],
	[351, "OPIProxy"],
	[400, "GlobalParametersIFD"],
	[401, "ProfileType"],
	[402, "FaxProfile"],
	[403, "CodingMethods"],
	[404, "VersionYear"],
	[405, "ModeNumber"],
	[433, "Decode"],
	[434, "DefaultImageColor"],
	[435, "T82Options"],
	[437, "JPEGTables"],
	[512, "JPEGProc"],
	[515, "JPEGRestartInterval"],
	[517, "JPEGLosslessPredictors"],
	[518, "JPEGPointTransforms"],
	[519, "JPEGQTables"],
	[520, "JPEGDCTables"],
	[521, "JPEGACTables"],
	[559, "StripRowCounts"],
	[999, "USPTOMiscellaneous"],
	[18247, "XP_DIP_XML"],
	[18248, "StitchInfo"],
	[28672, "SonyRawFileType"],
	[28688, "SonyToneCurve"],
	[28721, "VignettingCorrection"],
	[28722, "VignettingCorrParams"],
	[28724, "ChromaticAberrationCorrection"],
	[28725, "ChromaticAberrationCorrParams"],
	[28726, "DistortionCorrection"],
	[28727, "DistortionCorrParams"],
	[29895, "SonyCropTopLeft"],
	[29896, "SonyCropSize"],
	[32781, "ImageID"],
	[32931, "WangTag1"],
	[32932, "WangAnnotation"],
	[32933, "WangTag3"],
	[32934, "WangTag4"],
	[32953, "ImageReferencePoints"],
	[32954, "RegionXformTackPoint"],
	[32955, "WarpQuadrilateral"],
	[32956, "AffineTransformMat"],
	[32995, "Matteing"],
	[32996, "DataType"],
	[32997, "ImageDepth"],
	[32998, "TileDepth"],
	[33300, "ImageFullWidth"],
	[33301, "ImageFullHeight"],
	[33302, "TextureFormat"],
	[33303, "WrapModes"],
	[33304, "FovCot"],
	[33305, "MatrixWorldToScreen"],
	[33306, "MatrixWorldToCamera"],
	[33405, "Model2"],
	[33421, "CFARepeatPatternDim"],
	[33422, "CFAPattern2"],
	[33423, "BatteryLevel"],
	[33424, "KodakIFD"],
	[33445, "MDFileTag"],
	[33446, "MDScalePixel"],
	[33447, "MDColorTable"],
	[33448, "MDLabName"],
	[33449, "MDSampleInfo"],
	[33450, "MDPrepDate"],
	[33451, "MDPrepTime"],
	[33452, "MDFileUnits"],
	[33589, "AdventScale"],
	[33590, "AdventRevision"],
	[33628, "UIC1Tag"],
	[33629, "UIC2Tag"],
	[33630, "UIC3Tag"],
	[33631, "UIC4Tag"],
	[33918, "IntergraphPacketData"],
	[33919, "IntergraphFlagRegisters"],
	[33921, "INGRReserved"],
	[34016, "Site"],
	[34017, "ColorSequence"],
	[34018, "IT8Header"],
	[34019, "RasterPadding"],
	[34020, "BitsPerRunLength"],
	[34021, "BitsPerExtendedRunLength"],
	[34022, "ColorTable"],
	[34023, "ImageColorIndicator"],
	[34024, "BackgroundColorIndicator"],
	[34025, "ImageColorValue"],
	[34026, "BackgroundColorValue"],
	[34027, "PixelIntensityRange"],
	[34028, "TransparencyIndicator"],
	[34029, "ColorCharacterization"],
	[34030, "HCUsage"],
	[34031, "TrapIndicator"],
	[34032, "CMYKEquivalent"],
	[34152, "AFCP_IPTC"],
	[34232, "PixelMagicJBIGOptions"],
	[34263, "JPLCartoIFD"],
	[34306, "WB_GRGBLevels"],
	[34310, "LeafData"],
	[34687, "TIFF_FXExtensions"],
	[34688, "MultiProfiles"],
	[34689, "SharedData"],
	[34690, "T88Options"],
	[34732, "ImageLayer"],
	[34750, "JBIGOptions"],
	[34856, "Opto-ElectricConvFactor"],
	[34857, "Interlace"],
	[34908, "FaxRecvParams"],
	[34909, "FaxSubAddress"],
	[34910, "FaxRecvTime"],
	[34929, "FedexEDR"],
	[34954, "LeafSubIFD"],
	[37387, "FlashEnergy"],
	[37388, "SpatialFrequencyResponse"],
	[37389, "Noise"],
	[37390, "FocalPlaneXResolution"],
	[37391, "FocalPlaneYResolution"],
	[37392, "FocalPlaneResolutionUnit"],
	[37397, "ExposureIndex"],
	[37398, "TIFF-EPStandardID"],
	[37399, "SensingMethod"],
	[37434, "CIP3DataFile"],
	[37435, "CIP3Sheet"],
	[37436, "CIP3Side"],
	[37439, "StoNits"],
	[37679, "MSDocumentText"],
	[37680, "MSPropertySetStorage"],
	[37681, "MSDocumentTextPosition"],
	[37724, "ImageSourceData"],
	[40965, "InteropIFD"],
	[40976, "SamsungRawPointersOffset"],
	[40977, "SamsungRawPointersLength"],
	[41217, "SamsungRawByteOrder"],
	[41218, "SamsungRawUnknown"],
	[41484, "SpatialFrequencyResponse"],
	[41485, "Noise"],
	[41489, "ImageNumber"],
	[41490, "SecurityClassification"],
	[41491, "ImageHistory"],
	[41494, "TIFF-EPStandardID"],
	[41995, "DeviceSettingDescription"],
	[42112, "GDALMetadata"],
	[42113, "GDALNoData"],
	[44992, "ExpandSoftware"],
	[44993, "ExpandLens"],
	[44994, "ExpandFilm"],
	[44995, "ExpandFilterLens"],
	[44996, "ExpandScanner"],
	[44997, "ExpandFlashLamp"],
	[46275, "HasselbladRawImage"],
	[48129, "PixelFormat"],
	[48130, "Transformation"],
	[48131, "Uncompressed"],
	[48132, "ImageType"],
	[48256, "ImageWidth"],
	[48257, "ImageHeight"],
	[48258, "WidthResolution"],
	[48259, "HeightResolution"],
	[48320, "ImageOffset"],
	[48321, "ImageByteCount"],
	[48322, "AlphaOffset"],
	[48323, "AlphaByteCount"],
	[48324, "ImageDataDiscard"],
	[48325, "AlphaDataDiscard"],
	[50215, "OceScanjobDesc"],
	[50216, "OceApplicationSelector"],
	[50217, "OceIDNumber"],
	[50218, "OceImageLogic"],
	[50255, "Annotations"],
	[50459, "HasselbladExif"],
	[50547, "OriginalFileName"],
	[50560, "USPTOOriginalContentType"],
	[50656, "CR2CFAPattern"],
	[50710, "CFAPlaneColor"],
	[50711, "CFALayout"],
	[50712, "LinearizationTable"],
	[50713, "BlackLevelRepeatDim"],
	[50714, "BlackLevel"],
	[50715, "BlackLevelDeltaH"],
	[50716, "BlackLevelDeltaV"],
	[50717, "WhiteLevel"],
	[50718, "DefaultScale"],
	[50719, "DefaultCropOrigin"],
	[50720, "DefaultCropSize"],
	[50733, "BayerGreenSplit"],
	[50737, "ChromaBlurRadius"],
	[50738, "AntiAliasStrength"],
	[50752, "RawImageSegmentation"],
	[50780, "BestQualityScale"],
	[50784, "AliasLayerMetadata"],
	[50829, "ActiveArea"],
	[50830, "MaskedAreas"],
	[50935, "NoiseReductionApplied"],
	[50974, "SubTileBlockSize"],
	[50975, "RowInterleaveFactor"],
	[51008, "OpcodeList1"],
	[51009, "OpcodeList2"],
	[51022, "OpcodeList3"],
	[51041, "NoiseProfile"],
	[51114, "CacheVersion"],
	[51125, "DefaultUserCrop"],
	[51157, "NikonNEFInfo"],
	[65024, "KdcIFD"]
];
F(E, "ifd0", ct), F(E, "exif", ct), U(B, "gps", [[23, {
	M: "Magnetic North",
	T: "True North"
}], [25, {
	K: "Kilometers",
	M: "Miles",
	N: "Nautical Miles"
}]]);
var ft = class extends re {
	static canHandle(e, t) {
		return 224 === e.getUint8(t + 1) && 0x4a464946 === e.getUint32(t + 4) && 0 === e.getUint8(t + 8);
	}
	parse() {
		return this.parseTags(), this.translate(), this.output;
	}
	parseTags() {
		this.raw = /* @__PURE__ */ new Map([
			[0, this.chunk.getUint16(0)],
			[2, this.chunk.getUint8(2)],
			[3, this.chunk.getUint16(3)],
			[5, this.chunk.getUint16(5)],
			[7, this.chunk.getUint8(7)],
			[8, this.chunk.getUint8(8)]
		]);
	}
};
c(ft, "type", "jfif"), c(ft, "headerLength", 9), T$1.set("jfif", ft), U(E, "jfif", [
	[0, "JFIFVersion"],
	[2, "ResolutionUnit"],
	[3, "XResolution"],
	[5, "YResolution"],
	[7, "ThumbnailWidth"],
	[8, "ThumbnailHeight"]
]);
var dt = class extends re {
	parse() {
		return this.parseTags(), this.translate(), this.output;
	}
	parseTags() {
		this.raw = new Map([
			[0, this.chunk.getUint32(0)],
			[4, this.chunk.getUint32(4)],
			[8, this.chunk.getUint8(8)],
			[9, this.chunk.getUint8(9)],
			[10, this.chunk.getUint8(10)],
			[11, this.chunk.getUint8(11)],
			[12, this.chunk.getUint8(12)],
			...Array.from(this.raw)
		]);
	}
};
c(dt, "type", "ihdr"), T$1.set("ihdr", dt), U(E, "ihdr", [
	[0, "ImageWidth"],
	[4, "ImageHeight"],
	[8, "BitDepth"],
	[9, "ColorType"],
	[10, "Compression"],
	[11, "Filter"],
	[12, "Interlace"]
]), U(B, "ihdr", [
	[9, {
		0: "Grayscale",
		2: "RGB",
		3: "Palette",
		4: "Grayscale with Alpha",
		6: "RGB with Alpha",
		DEFAULT: "Unknown"
	}],
	[10, {
		0: "Deflate/Inflate",
		DEFAULT: "Unknown"
	}],
	[11, {
		0: "Adaptive",
		DEFAULT: "Unknown"
	}],
	[12, {
		0: "Noninterlaced",
		1: "Adam7 Interlace",
		DEFAULT: "Unknown"
	}]
]);
var pt = class extends re {
	static canHandle(e, t) {
		return 226 === e.getUint8(t + 1) && 0x4943435f === e.getUint32(t + 4);
	}
	static findPosition(e, t) {
		let i = super.findPosition(e, t);
		return i.chunkNumber = e.getUint8(t + 16), i.chunkCount = e.getUint8(t + 17), i.multiSegment = i.chunkCount > 1, i;
	}
	static handleMultiSegments(e) {
		return function(e) {
			return new I(function(e) {
				let t = e[0].constructor, i = 0;
				for (let t of e) i += t.length;
				let n = new t(i), s = 0;
				for (let t of e) n.set(t, s), s += t.length;
				return n;
			}(e.map(((e) => e.chunk.toUint8()))));
		}(e);
	}
	parse() {
		return this.raw = /* @__PURE__ */ new Map(), this.parseHeader(), this.parseTags(), this.translate(), this.output;
	}
	parseHeader() {
		let { raw: e } = this;
		this.chunk.byteLength < 84 && g("ICC header is too short");
		for (let [t, i] of Object.entries(gt)) {
			t = parseInt(t, 10);
			let n = i(this.chunk, t);
			"\0\0\0\0" !== n && e.set(t, n);
		}
	}
	parseTags() {
		let e, t, i, n, s, { raw: r } = this, a = this.chunk.getUint32(128), o = 132, l = this.chunk.byteLength;
		for (; a--;) {
			if (e = this.chunk.getString(o, 4), t = this.chunk.getUint32(o + 4), i = this.chunk.getUint32(o + 8), n = this.chunk.getString(t, 4), t + i > l) return void console.warn("reached the end of the first ICC chunk. Enable options.tiff.multiSegment to read all ICC segments.");
			s = this.parseTag(n, t, i), void 0 !== s && "\0\0\0\0" !== s && r.set(e, s), o += 12;
		}
	}
	parseTag(e, t, i) {
		switch (e) {
			case "desc": return this.parseDesc(t);
			case "mluc": return this.parseMluc(t);
			case "text": return this.parseText(t, i);
			case "sig ": return this.parseSig(t);
		}
		if (!(t + i > this.chunk.byteLength)) return this.chunk.getUint8Array(t, i);
	}
	parseDesc(e) {
		let t = this.chunk.getUint32(e + 8) - 1;
		return m(this.chunk.getString(e + 12, t));
	}
	parseText(e, t) {
		return m(this.chunk.getString(e + 8, t - 8));
	}
	parseSig(e) {
		return m(this.chunk.getString(e + 8, 4));
	}
	parseMluc(e) {
		let { chunk: t } = this, i = t.getUint32(e + 8), n = t.getUint32(e + 12), s = e + 16, r = [];
		for (let a = 0; a < i; a++) {
			let i = t.getString(s + 0, 2), a = t.getString(s + 2, 2), o = t.getUint32(s + 4), l = t.getUint32(s + 8) + e, h = m(t.getUnicodeString(l, o));
			r.push({
				lang: i,
				country: a,
				text: h
			}), s += n;
		}
		return 1 === i ? r[0].text : r;
	}
	translateValue(e, t) {
		return "string" == typeof e ? t[e] || t[e.toLowerCase()] || e : t[e] || e;
	}
};
c(pt, "type", "icc"), c(pt, "multiSegment", !0), c(pt, "headerLength", 18);
var gt = {
	4: mt,
	8: function(e, t) {
		return [
			e.getUint8(t),
			e.getUint8(t + 1) >> 4,
			e.getUint8(t + 1) % 16
		].map(((e) => e.toString(10))).join(".");
	},
	12: mt,
	16: mt,
	20: mt,
	24: function(e, t) {
		const i = e.getUint16(t), n = e.getUint16(t + 2) - 1, s = e.getUint16(t + 4), r = e.getUint16(t + 6), a = e.getUint16(t + 8), o = e.getUint16(t + 10);
		return new Date(Date.UTC(i, n, s, r, a, o));
	},
	36: mt,
	40: mt,
	48: mt,
	52: mt,
	64: (e, t) => e.getUint32(t),
	80: mt
};
function mt(e, t) {
	return m(e.getString(t, 4));
}
T$1.set("icc", pt), U(E, "icc", [
	[4, "ProfileCMMType"],
	[8, "ProfileVersion"],
	[12, "ProfileClass"],
	[16, "ColorSpaceData"],
	[20, "ProfileConnectionSpace"],
	[24, "ProfileDateTime"],
	[36, "ProfileFileSignature"],
	[40, "PrimaryPlatform"],
	[44, "CMMFlags"],
	[48, "DeviceManufacturer"],
	[52, "DeviceModel"],
	[56, "DeviceAttributes"],
	[64, "RenderingIntent"],
	[68, "ConnectionSpaceIlluminant"],
	[80, "ProfileCreator"],
	[84, "ProfileID"],
	["Header", "ProfileHeader"],
	["MS00", "WCSProfiles"],
	["bTRC", "BlueTRC"],
	["bXYZ", "BlueMatrixColumn"],
	["bfd", "UCRBG"],
	["bkpt", "MediaBlackPoint"],
	["calt", "CalibrationDateTime"],
	["chad", "ChromaticAdaptation"],
	["chrm", "Chromaticity"],
	["ciis", "ColorimetricIntentImageState"],
	["clot", "ColorantTableOut"],
	["clro", "ColorantOrder"],
	["clrt", "ColorantTable"],
	["cprt", "ProfileCopyright"],
	["crdi", "CRDInfo"],
	["desc", "ProfileDescription"],
	["devs", "DeviceSettings"],
	["dmdd", "DeviceModelDesc"],
	["dmnd", "DeviceMfgDesc"],
	["dscm", "ProfileDescriptionML"],
	["fpce", "FocalPlaneColorimetryEstimates"],
	["gTRC", "GreenTRC"],
	["gXYZ", "GreenMatrixColumn"],
	["gamt", "Gamut"],
	["kTRC", "GrayTRC"],
	["lumi", "Luminance"],
	["meas", "Measurement"],
	["meta", "Metadata"],
	["mmod", "MakeAndModel"],
	["ncl2", "NamedColor2"],
	["ncol", "NamedColor"],
	["ndin", "NativeDisplayInfo"],
	["pre0", "Preview0"],
	["pre1", "Preview1"],
	["pre2", "Preview2"],
	["ps2i", "PS2RenderingIntent"],
	["ps2s", "PostScript2CSA"],
	["psd0", "PostScript2CRD0"],
	["psd1", "PostScript2CRD1"],
	["psd2", "PostScript2CRD2"],
	["psd3", "PostScript2CRD3"],
	["pseq", "ProfileSequenceDesc"],
	["psid", "ProfileSequenceIdentifier"],
	["psvm", "PS2CRDVMSize"],
	["rTRC", "RedTRC"],
	["rXYZ", "RedMatrixColumn"],
	["resp", "OutputResponse"],
	["rhoc", "ReflectionHardcopyOrigColorimetry"],
	["rig0", "PerceptualRenderingIntentGamut"],
	["rig2", "SaturationRenderingIntentGamut"],
	["rpoc", "ReflectionPrintOutputColorimetry"],
	["sape", "SceneAppearanceEstimates"],
	["scoe", "SceneColorimetryEstimates"],
	["scrd", "ScreeningDesc"],
	["scrn", "Screening"],
	["targ", "CharTarget"],
	["tech", "Technology"],
	["vcgt", "VideoCardGamma"],
	["view", "ViewingConditions"],
	["vued", "ViewingCondDesc"],
	["wtpt", "MediaWhitePoint"]
]);
var St = {
	"4d2p": "Erdt Systems",
	AAMA: "Aamazing Technologies",
	ACER: "Acer",
	ACLT: "Acolyte Color Research",
	ACTI: "Actix Sytems",
	ADAR: "Adara Technology",
	ADBE: "Adobe",
	ADI: "ADI Systems",
	AGFA: "Agfa Graphics",
	ALMD: "Alps Electric",
	ALPS: "Alps Electric",
	ALWN: "Alwan Color Expertise",
	AMTI: "Amiable Technologies",
	AOC: "AOC International",
	APAG: "Apago",
	APPL: "Apple Computer",
	AST: "AST",
	"AT&T": "AT&T",
	BAEL: "BARBIERI electronic",
	BRCO: "Barco NV",
	BRKP: "Breakpoint",
	BROT: "Brother",
	BULL: "Bull",
	BUS: "Bus Computer Systems",
	"C-IT": "C-Itoh",
	CAMR: "Intel",
	CANO: "Canon",
	CARR: "Carroll Touch",
	CASI: "Casio",
	CBUS: "Colorbus PL",
	CEL: "Crossfield",
	CELx: "Crossfield",
	CGS: "CGS Publishing Technologies International",
	CHM: "Rochester Robotics",
	CIGL: "Colour Imaging Group, London",
	CITI: "Citizen",
	CL00: "Candela",
	CLIQ: "Color IQ",
	CMCO: "Chromaco",
	CMiX: "CHROMiX",
	COLO: "Colorgraphic Communications",
	COMP: "Compaq",
	COMp: "Compeq/Focus Technology",
	CONR: "Conrac Display Products",
	CORD: "Cordata Technologies",
	CPQ: "Compaq",
	CPRO: "ColorPro",
	CRN: "Cornerstone",
	CTX: "CTX International",
	CVIS: "ColorVision",
	CWC: "Fujitsu Laboratories",
	DARI: "Darius Technology",
	DATA: "Dataproducts",
	DCP: "Dry Creek Photo",
	DCRC: "Digital Contents Resource Center, Chung-Ang University",
	DELL: "Dell Computer",
	DIC: "Dainippon Ink and Chemicals",
	DICO: "Diconix",
	DIGI: "Digital",
	"DL&C": "Digital Light & Color",
	DPLG: "Doppelganger",
	DS: "Dainippon Screen",
	DSOL: "DOOSOL",
	DUPN: "DuPont",
	EPSO: "Epson",
	ESKO: "Esko-Graphics",
	ETRI: "Electronics and Telecommunications Research Institute",
	EVER: "Everex Systems",
	EXAC: "ExactCODE",
	Eizo: "Eizo",
	FALC: "Falco Data Products",
	FF: "Fuji Photo Film",
	FFEI: "FujiFilm Electronic Imaging",
	FNRD: "Fnord Software",
	FORA: "Fora",
	FORE: "Forefront Technology",
	FP: "Fujitsu",
	FPA: "WayTech Development",
	FUJI: "Fujitsu",
	FX: "Fuji Xerox",
	GCC: "GCC Technologies",
	GGSL: "Global Graphics Software",
	GMB: "Gretagmacbeth",
	GMG: "GMG",
	GOLD: "GoldStar Technology",
	GOOG: "Google",
	GPRT: "Giantprint",
	GTMB: "Gretagmacbeth",
	GVC: "WayTech Development",
	GW2K: "Sony",
	HCI: "HCI",
	HDM: "Heidelberger Druckmaschinen",
	HERM: "Hermes",
	HITA: "Hitachi America",
	HP: "Hewlett-Packard",
	HTC: "Hitachi",
	HiTi: "HiTi Digital",
	IBM: "IBM",
	IDNT: "Scitex",
	IEC: "Hewlett-Packard",
	IIYA: "Iiyama North America",
	IKEG: "Ikegami Electronics",
	IMAG: "Image Systems",
	IMI: "Ingram Micro",
	INTC: "Intel",
	INTL: "N/A (INTL)",
	INTR: "Intra Electronics",
	IOCO: "Iocomm International Technology",
	IPS: "InfoPrint Solutions Company",
	IRIS: "Scitex",
	ISL: "Ichikawa Soft Laboratory",
	ITNL: "N/A (ITNL)",
	IVM: "IVM",
	IWAT: "Iwatsu Electric",
	Idnt: "Scitex",
	Inca: "Inca Digital Printers",
	Iris: "Scitex",
	JPEG: "Joint Photographic Experts Group",
	JSFT: "Jetsoft Development",
	JVC: "JVC Information Products",
	KART: "Scitex",
	KFC: "KFC Computek Components",
	KLH: "KLH Computers",
	KMHD: "Konica Minolta",
	KNCA: "Konica",
	KODA: "Kodak",
	KYOC: "Kyocera",
	Kart: "Scitex",
	LCAG: "Leica",
	LCCD: "Leeds Colour",
	LDAK: "Left Dakota",
	LEAD: "Leading Technology",
	LEXM: "Lexmark International",
	LINK: "Link Computer",
	LINO: "Linotronic",
	LITE: "Lite-On",
	Leaf: "Leaf",
	Lino: "Linotronic",
	MAGC: "Mag Computronic",
	MAGI: "MAG Innovision",
	MANN: "Mannesmann",
	MICN: "Micron Technology",
	MICR: "Microtek",
	MICV: "Microvitec",
	MINO: "Minolta",
	MITS: "Mitsubishi Electronics America",
	MITs: "Mitsuba",
	MNLT: "Minolta",
	MODG: "Modgraph",
	MONI: "Monitronix",
	MONS: "Monaco Systems",
	MORS: "Morse Technology",
	MOTI: "Motive Systems",
	MSFT: "Microsoft",
	MUTO: "MUTOH INDUSTRIES",
	Mits: "Mitsubishi Electric",
	NANA: "NANAO",
	NEC: "NEC",
	NEXP: "NexPress Solutions",
	NISS: "Nissei Sangyo America",
	NKON: "Nikon",
	NONE: "none",
	OCE: "Oce Technologies",
	OCEC: "OceColor",
	OKI: "Oki",
	OKID: "Okidata",
	OKIP: "Okidata",
	OLIV: "Olivetti",
	OLYM: "Olympus",
	ONYX: "Onyx Graphics",
	OPTI: "Optiquest",
	PACK: "Packard Bell",
	PANA: "Matsushita Electric Industrial",
	PANT: "Pantone",
	PBN: "Packard Bell",
	PFU: "PFU",
	PHIL: "Philips Consumer Electronics",
	PNTX: "HOYA",
	POne: "Phase One A/S",
	PREM: "Premier Computer Innovations",
	PRIN: "Princeton Graphic Systems",
	PRIP: "Princeton Publishing Labs",
	QLUX: "Hong Kong",
	QMS: "QMS",
	QPCD: "QPcard AB",
	QUAD: "QuadLaser",
	QUME: "Qume",
	RADI: "Radius",
	RDDx: "Integrated Color Solutions",
	RDG: "Roland DG",
	REDM: "REDMS Group",
	RELI: "Relisys",
	RGMS: "Rolf Gierling Multitools",
	RICO: "Ricoh",
	RNLD: "Edmund Ronald",
	ROYA: "Royal",
	RPC: "Ricoh Printing Systems",
	RTL: "Royal Information Electronics",
	SAMP: "Sampo",
	SAMS: "Samsung",
	SANT: "Jaime Santana Pomares",
	SCIT: "Scitex",
	SCRN: "Dainippon Screen",
	SDP: "Scitex",
	SEC: "Samsung",
	SEIK: "Seiko Instruments",
	SEIk: "Seikosha",
	SGUY: "ScanGuy.com",
	SHAR: "Sharp Laboratories",
	SICC: "International Color Consortium",
	SONY: "Sony",
	SPCL: "SpectraCal",
	STAR: "Star",
	STC: "Sampo Technology",
	Scit: "Scitex",
	Sdp: "Scitex",
	Sony: "Sony",
	TALO: "Talon Technology",
	TAND: "Tandy",
	TATU: "Tatung",
	TAXA: "TAXAN America",
	TDS: "Tokyo Denshi Sekei",
	TECO: "TECO Information Systems",
	TEGR: "Tegra",
	TEKT: "Tektronix",
	TI: "Texas Instruments",
	TMKR: "TypeMaker",
	TOSB: "Toshiba",
	TOSH: "Toshiba",
	TOTK: "TOTOKU ELECTRIC",
	TRIU: "Triumph",
	TSBT: "Toshiba",
	TTX: "TTX Computer Products",
	TVM: "TVM Professional Monitor",
	TW: "TW Casper",
	ULSX: "Ulead Systems",
	UNIS: "Unisys",
	UTZF: "Utz Fehlau & Sohn",
	VARI: "Varityper",
	VIEW: "Viewsonic",
	VISL: "Visual communication",
	VIVO: "Vivo Mobile Communication",
	WANG: "Wang",
	WLBR: "Wilbur Imaging",
	WTG2: "Ware To Go",
	WYSE: "WYSE Technology",
	XERX: "Xerox",
	XRIT: "X-Rite",
	ZRAN: "Zoran",
	Zebr: "Zebra Technologies",
	appl: "Apple Computer",
	bICC: "basICColor",
	berg: "bergdesign",
	ceyd: "Integrated Color Solutions",
	clsp: "MacDermid ColorSpan",
	ds: "Dainippon Screen",
	dupn: "DuPont",
	ffei: "FujiFilm Electronic Imaging",
	flux: "FluxData",
	iris: "Scitex",
	kart: "Scitex",
	lcms: "Little CMS",
	lino: "Linotronic",
	none: "none",
	ob4d: "Erdt Systems",
	obic: "Medigraph",
	quby: "Qubyx Sarl",
	scit: "Scitex",
	scrn: "Dainippon Screen",
	sdp: "Scitex",
	siwi: "SIWI GRAFIKA",
	yxym: "YxyMaster"
};
var Ct = {
	scnr: "Scanner",
	mntr: "Monitor",
	prtr: "Printer",
	link: "Device Link",
	abst: "Abstract",
	spac: "Color Space Conversion Profile",
	nmcl: "Named Color",
	cenc: "ColorEncodingSpace profile",
	mid: "MultiplexIdentification profile",
	mlnk: "MultiplexLink profile",
	mvis: "MultiplexVisualization profile",
	nkpf: "Nikon Input Device Profile (NON-STANDARD!)"
};
U(B, "icc", [
	[4, St],
	[12, Ct],
	[40, Object.assign({}, St, Ct)],
	[48, St],
	[80, St],
	[64, {
		0: "Perceptual",
		1: "Relative Colorimetric",
		2: "Saturation",
		3: "Absolute Colorimetric"
	}],
	["tech", {
		amd: "Active Matrix Display",
		crt: "Cathode Ray Tube Display",
		kpcd: "Photo CD",
		pmd: "Passive Matrix Display",
		dcam: "Digital Camera",
		dcpj: "Digital Cinema Projector",
		dmpc: "Digital Motion Picture Camera",
		dsub: "Dye Sublimation Printer",
		epho: "Electrophotographic Printer",
		esta: "Electrostatic Printer",
		flex: "Flexography",
		fprn: "Film Writer",
		fscn: "Film Scanner",
		grav: "Gravure",
		ijet: "Ink Jet Printer",
		imgs: "Photo Image Setter",
		mpfr: "Motion Picture Film Recorder",
		mpfs: "Motion Picture Film Scanner",
		offs: "Offset Lithography",
		pjtv: "Projection Television",
		rpho: "Photographic Paper Printer",
		rscn: "Reflective Scanner",
		silk: "Silkscreen",
		twax: "Thermal Wax Printer",
		vidc: "Video Camera",
		vidm: "Video Monitor"
	}]
]);
var yt = class extends re {
	static canHandle(e, t, i) {
		return 237 === e.getUint8(t + 1) && "Photoshop" === e.getString(t + 4, 9) && void 0 !== this.containsIptc8bim(e, t, i);
	}
	static headerLength(e, t, i) {
		let n, s = this.containsIptc8bim(e, t, i);
		if (void 0 !== s) return n = e.getUint8(t + s + 7), n % 2 != 0 && (n += 1), 0 === n && (n = 4), s + 8 + n;
	}
	static containsIptc8bim(e, t, i) {
		for (let n = 0; n < i; n++) if (this.isIptcSegmentHead(e, t + n)) return n;
	}
	static isIptcSegmentHead(e, t) {
		return 56 === e.getUint8(t) && 943868237 === e.getUint32(t) && 1028 === e.getUint16(t + 4);
	}
	parse() {
		let { raw: e } = this, t = this.chunk.byteLength - 1, i = !1;
		for (let n = 0; n < t; n++) if (28 === this.chunk.getUint8(n) && 2 === this.chunk.getUint8(n + 1)) {
			i = !0;
			let t = this.chunk.getUint16(n + 3), s = this.chunk.getUint8(n + 2), r = this.chunk.getLatin1String(n + 5, t);
			e.set(s, this.pluralizeValue(e.get(s), r)), n += 4 + t;
		} else if (i) break;
		return this.translate(), this.output;
	}
	pluralizeValue(e, t) {
		return void 0 !== e ? e instanceof Array ? (e.push(t), e) : [e, t] : t;
	}
};
c(yt, "type", "iptc"), c(yt, "translateValues", !1), c(yt, "reviveValues", !1), T$1.set("iptc", yt), U(E, "iptc", [
	[0, "ApplicationRecordVersion"],
	[3, "ObjectTypeReference"],
	[4, "ObjectAttributeReference"],
	[5, "ObjectName"],
	[7, "EditStatus"],
	[8, "EditorialUpdate"],
	[10, "Urgency"],
	[12, "SubjectReference"],
	[15, "Category"],
	[20, "SupplementalCategories"],
	[22, "FixtureIdentifier"],
	[25, "Keywords"],
	[26, "ContentLocationCode"],
	[27, "ContentLocationName"],
	[30, "ReleaseDate"],
	[35, "ReleaseTime"],
	[37, "ExpirationDate"],
	[38, "ExpirationTime"],
	[40, "SpecialInstructions"],
	[42, "ActionAdvised"],
	[45, "ReferenceService"],
	[47, "ReferenceDate"],
	[50, "ReferenceNumber"],
	[55, "DateCreated"],
	[60, "TimeCreated"],
	[62, "DigitalCreationDate"],
	[63, "DigitalCreationTime"],
	[65, "OriginatingProgram"],
	[70, "ProgramVersion"],
	[75, "ObjectCycle"],
	[80, "Byline"],
	[85, "BylineTitle"],
	[90, "City"],
	[92, "Sublocation"],
	[95, "State"],
	[100, "CountryCode"],
	[101, "Country"],
	[103, "OriginalTransmissionReference"],
	[105, "Headline"],
	[110, "Credit"],
	[115, "Source"],
	[116, "CopyrightNotice"],
	[118, "Contact"],
	[120, "Caption"],
	[121, "LocalCaption"],
	[122, "Writer"],
	[125, "RasterizedCaption"],
	[130, "ImageType"],
	[131, "ImageOrientation"],
	[135, "LanguageIdentifier"],
	[150, "AudioType"],
	[151, "AudioSamplingRate"],
	[152, "AudioSamplingResolution"],
	[153, "AudioDuration"],
	[154, "AudioOutcue"],
	[184, "JobID"],
	[185, "MasterDocumentID"],
	[186, "ShortDocumentID"],
	[187, "UniqueDocumentID"],
	[188, "OwnerID"],
	[200, "ObjectPreviewFileFormat"],
	[201, "ObjectPreviewFileVersion"],
	[202, "ObjectPreviewData"],
	[221, "Prefs"],
	[225, "ClassifyState"],
	[228, "SimilarityIndex"],
	[230, "DocumentNotes"],
	[231, "DocumentHistory"],
	[232, "ExifCameraInfo"],
	[255, "CatalogSets"]
]), U(B, "iptc", [
	[10, {
		0: "0 (reserved)",
		1: "1 (most urgent)",
		2: "2",
		3: "3",
		4: "4",
		5: "5 (normal urgency)",
		6: "6",
		7: "7",
		8: "8 (least urgent)",
		9: "9 (user-defined priority)"
	}],
	[75, {
		a: "Morning",
		b: "Both Morning and Evening",
		p: "Evening"
	}],
	[131, {
		L: "Landscape",
		P: "Portrait",
		S: "Square"
	}]
]);
// src/core/exif.ts
var PICK = [
	"DateTimeOriginal",
	"CreateDate",
	"ModifyDate",
	"OffsetTimeOriginal",
	"OffsetTimeDigitized",
	"OffsetTime",
	"Make",
	"Model",
	"LensModel",
	"Orientation"
];
var GPS = [
	"GPSLatitude",
	"GPSLongitude",
	"GPSLatitudeRef",
	"GPSLongitudeRef"
];
/** Tìm khối "Exif\0\0" + tiêu đề TIFF. Cần cho HEIC, nơi cấu trúc hộp khác nhau giữa các hãng. */
function findTiff(b) {
	const end = b.length - 14;
	for (let i = 0; i < end; i++) {
		if (b[i] !== 69 || b[i + 1] !== 120 || b[i + 2] !== 105 || b[i + 3] !== 102 || b[i + 4] !== 0 || b[i + 5] !== 0) continue;
		const t = i + 6, le = b[t] === 73 && b[t + 1] === 73 && b[t + 2] === 42 && b[t + 3] === 0, be = b[t] === 77 && b[t + 1] === 77 && b[t + 2] === 0 && b[t + 3] === 42;
		if (le || be) return b.slice(t, Math.min(b.length, t + 262144));
	}
	return null;
}
/** Đọc EXIF của mọi định dạng; ngày giữ nguyên dạng chuỗi giờ địa phương nơi chụp. */
async function readExif(b) {
	const o = {
		tiff: true,
		exif: true,
		gps: true,
		xmp: false,
		reviveValues: false,
		translateValues: false,
		pick: [...PICK, ...GPS]
	};
	const get = async (x) => {
		try {
			return await tt.parse(x, o) ?? null;
		} catch {
			return null;
		}
	};
	const a = await get(b);
	if (a?.DateTimeOriginal || a?.CreateDate) return a;
	const t = findTiff(b), c = t ? await get(t) : null;
	if (c) delete c.errors;
	return c ?? a;
}
// src/core/folderAlbum.ts
/** Suy ra tên album từ đường dẫn thư mục. Chỉ làm gọn chữ có sẵn, không đặt thêm nội dung. */
var GENERIC = /^(dcim|camera|images?|pictures?|photos?|hinh|hinh anh|anh|new folder|untitled|\d{3}[a-z_]{3,8}|chon|goc|raw|export|screenshots?|download|\d+)$/;
var plain = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();
function tidyName(raw) {
	let s = raw.replace(/^\d{1,2}(?:\s*[-.]\s*|_+)(?=\p{L})/u, "");
	if (!/\s/.test(s) && s === s.toLocaleUpperCase("vi")) s = s.replace(/(?<=\p{L})-(?=\p{L})/gu, " ");
	s = s.replace(/_+/g, " ").trim();
	const day = s.match(/^((?:19|20)\d{2})[-. ]?(\d{2})[-. ]?(\d{2})$/);
	if (day) return `Ngày ${day[3]}.${day[2]}.${day[1]}`;
	const cut = s.replace(/^(?:19|20)\d{2}[-. ]?\d{2}(?:[-. ]?\d{2})?[-. ]+(?=\p{L})/u, "");
	if (cut.trim()) s = cut.trim();
	if (s.length > 3 && s === s.toLocaleUpperCase("vi") && /\p{L}/u.test(s)) s = s.toLocaleLowerCase("vi").replace(/(^|\s)\p{L}/gu, (c) => c.toLocaleUpperCase("vi"));
	return s.replace(/\s+/g, " ").slice(0, 90);
}
/** Thư mục chứa ảnh có tên chung chung (Camera, 100HONOR, Hinh anh…) thì lấy tên thư mục cha. */
function albumFolder(parts) {
	let n = parts.length;
	while (n > 1 && GENERIC.test(plain(parts[n - 1]))) n--;
	return parts.slice(0, n);
}
var TRAVEL = /(du lich|chuyen di|bien|da lat|nha trang|phu quoc|da nang|hoi an|sa pa|ha long|vung tau|quy nhon|hue|ha giang|travel|trip)/;
function tagsFor(title) {
	const t = plain(title), out = [];
	if (TRAVEL.test(t)) out.push("du lịch");
	if (/(ben noi|ben ngoai|dai gia dinh|ong ba)/.test(t)) out.push("đại gia đình");
	if (/\b(tet|noel|giang sinh|trung thu)\b/.test(t)) out.push("lễ tết");
	return out;
}
/** Gắn hồ sơ con khi tên thư mục chứa đúng tên con do gia đình đã nhập. */
var childFor = (title, kids) => {
	const t = ` ${plain(title)} `;
	return kids.find((k) => [k.name, k.nickname].some((x) => x && plain(x).length > 1 && plain(x) !== "con" && t.includes(` ${plain(x)} `)));
};
// src/core/types.ts
var PAGE_H = 1e3;
var uid = () => crypto.randomUUID();
var ratio = (p) => p.w && p.h ? p.w / p.h : 1;
// src/themes/fonts.ts
var FONTS = {
	playfair: {
		name: "Playfair Display",
		css: "\"Playfair Display\", Georgia, serif",
		cw: .5
	},
	lora: {
		name: "Lora",
		css: "Lora, Georgia, serif",
		cw: .5
	},
	viet: {
		name: "Be Vietnam Pro",
		css: "\"Be Vietnam Pro\", system-ui, sans-serif",
		cw: .54
	},
	quick: {
		name: "Quicksand",
		css: "Quicksand, system-ui, sans-serif",
		cw: .53
	},
	dancing: {
		name: "Dancing Script",
		css: "\"Dancing Script\", cursive",
		cw: .42,
		hand: true
	},
	cormorant: {
		name: "Cormorant Garamond",
		css: "\"Cormorant Garamond\", Georgia, serif",
		cw: .44
	},
	patrick: {
		name: "Patrick Hand",
		css: "\"Patrick Hand\", cursive",
		cw: .44,
		hand: true
	},
	mali: {
		name: "Mali",
		css: "Mali, cursive",
		cw: .55,
		hand: true
	},
	charm: {
		name: "Charm",
		css: "Charm, cursive",
		cw: .42,
		hand: true
	},
	oswald: {
		name: "Oswald",
		css: "Oswald, \"Arial Narrow\", sans-serif",
		cw: .43
	},
	mono: {
		name: "Space Mono",
		css: "\"Space Mono\", monospace",
		cw: .61
	},
	yeseva: {
		name: "Yeseva One",
		css: "\"Yeseva One\", Georgia, serif",
		cw: .56
	},
	prata: {
		name: "Prata",
		css: "Prata, Georgia, serif",
		cw: .55
	}
};
/** Ước lượng số dòng (đủ an toàn cho tiếng Việt) để tự chọn cỡ chữ không tràn khung. */
function linesNeeded(text, font, size, w, ls = 0, upper = false) {
	const cw = (FONTS[font]?.cw ?? .52) * (upper ? 1.24 : 1) * size + ls;
	let lines = 0;
	for (const para of text.split("\n")) {
		let x = 0;
		lines++;
		for (const word of para.split(" ")) {
			const ww = word.length * cw;
			if (x > 0 && x + ww > w) {
				lines++;
				x = 0;
			}
			x += ww + cw * .55;
		}
	}
	return lines;
}
function fitSize(text, font, w, h, max, min = 16, lh = 1.2, ls = 0, upper = false) {
	const cw = (FONTS[font]?.cw ?? .52) * (upper ? 1.24 : 1);
	const longest = Math.max(1, ...text.split(/\s+/).map((x) => x.length));
	for (let s = max; s > min; s -= 1) if (longest * (cw * s + ls) <= w && linesNeeded(text, font, s, w, ls, upper) * s * lh <= h) return s;
	return min;
}
// src/themes/kit.ts
var n = 0;
var eid = () => "e" + Date.now().toString(36) + (n++).toString(36) + Math.random().toString(36).slice(2, 5);
var T = (text, x, y, w, h, o = {}) => ({
	id: eid(),
	type: "text",
	text,
	x,
	y,
	w,
	h,
	font: "viet",
	size: 26,
	color: "#292724",
	lh: 1.45,
	...o
});
/** Chữ tự co cho vừa khung. */
var TF = (text, x, y, w, h, max, o = {}) => {
	const lh = o.lh ?? 1.2;
	return T(text, x, y, w, h, {
		...o,
		lh,
		size: fitSize(text, o.font ?? "viet", w, h, max, 16, lh, o.ls ?? 0, o.upper)
	});
};
var S = (name, x, y, s, color, color2, rot = 0, opacity = 1) => ({
	id: eid(),
	type: "sticker",
	name,
	x,
	y,
	w: s,
	h: s,
	color,
	color2,
	rot,
	opacity
});
var R = (x, y, w, h, fill, o = {}) => ({
	id: eid(),
	type: "shape",
	shape: "rect",
	x,
	y,
	w,
	h,
	fill,
	...o
});
var LINE = (x, y, w, color, sw = 1.5, rot = 0) => ({
	id: eid(),
	type: "shape",
	shape: "line",
	x,
	y,
	w,
	h: Math.max(sw, 2),
	stroke: color,
	sw,
	rot
});
var THREAD = (x, y, w, color, rot = 0) => ({
	id: eid(),
	type: "shape",
	shape: "thread",
	x,
	y,
	w,
	h: 6,
	stroke: color,
	sw: 2.5,
	rot
});
var TAPE = (x, y, w, color, rot = 0) => ({
	id: eid(),
	type: "shape",
	shape: "tape",
	x,
	y,
	w,
	h: 34,
	fill: color,
	rot,
	opacity: .82
});
/** Phần ảnh còn nhìn thấy khi lấp đầy khung tỷ lệ fr. */
var visible = (pr, fr) => pr > fr ? fr / pr : pr / fr;
/** Mép trang trí của khung làm thay đổi tỷ lệ vùng ảnh thật. */
function frameInset(f, w, h) {
	const m = Math.min(w, h);
	switch (f) {
		case "mat": return {
			l: m * .06,
			t: m * .06,
			r: m * .06,
			b: m * .06
		};
		case "polaroid": return {
			l: m * .05,
			t: m * .05,
			r: m * .05,
			b: m * .17
		};
		case "film": return {
			l: m * .02,
			t: m * .1,
			r: m * .02,
			b: m * .1
		};
		case "stamp": return {
			l: m * .06,
			t: m * .06,
			r: m * .06,
			b: m * .06
		};
		default: return {
			l: 0,
			t: 0,
			r: 0,
			b: 0
		};
	}
}
function innerRatio(f, w, h) {
	const i = frameInset(f, w, h);
	return (w - i.l - i.r) / (h - i.t - i.b);
}
/**
* Đặt ảnh vào khung mà không cắt mất chủ thể: nếu phải cắt quá 20% thì
* thu khung lại theo đúng tỷ lệ ảnh thay vì cắt ảnh.
*/
function P(p, x, y, w, h, frame = "none", o = {}) {
	const { ax = .5, ay = .5, force, ...rest } = o;
	if (p && !force && frame !== "circle" && visible(ratio(p), innerRatio(frame, w, h)) < .8) {
		const r = ratio(p);
		let nw = w, nh = h;
		for (let i = 0; i < 6; i++) {
			const ins = frameInset(frame, nw, nh);
			const px = ins.l + ins.r, py = ins.t + ins.b;
			if ((w - px) / r + py <= h) {
				nw = w;
				nh = (w - px) / r + py;
			} else {
				nh = h;
				nw = (h - py) * r + px;
			}
		}
		x += (w - nw) * ax;
		y += (h - nh) * ay;
		w = nw;
		h = nh;
	}
	return {
		id: eid(),
		type: "photo",
		photoId: p?.id ?? null,
		x,
		y,
		w,
		h,
		frame,
		cx: p?.focalX ?? .5,
		cy: p?.focalY ?? .42,
		zoom: 1,
		...rest
	};
}
/** Ảnh tràn trang; nếu tỷ lệ quá lệch thì giữ trọn chiều ngang và để nền chỗ còn lại. */
function BLEED(p, y = 0, h = PAGE_H, anchor = "top") {
	if (p && visible(ratio(p), 800 / h) < .72) {
		const ph = Math.min(h, 800 / ratio(p));
		const pw = Math.min(800, h * ratio(p));
		return P(p, (800 - pw) / 2, anchor === "top" ? y : y + (h - ph) / 2, pw, ph, "none", { force: true });
	}
	return P(p, 0, y, 800, h, "none", { force: true });
}
function rowFit(b, rs, gap) {
	const sum = rs.reduce((a, c) => a + c, 0);
	let h = (b.w - gap * (rs.length - 1)) / sum;
	if (h > b.h) h = b.h;
	const tw = h * sum + gap * (rs.length - 1);
	let x = b.x + (b.w - tw) / 2;
	const y = b.y + (b.h - h) / 2;
	return rs.map((r) => {
		const o = {
			x,
			y,
			w: r * h,
			h
		};
		x += r * h + gap;
		return o;
	});
}
function rowsFit(b, rows, gap) {
	const f = (w) => rows.map((rs) => (w - gap * (rs.length - 1)) / rs.reduce((a, c) => a + c, 0));
	let w = b.w, hs = f(w);
	const total = (h) => h.reduce((a, c) => a + c, 0) + gap * (rows.length - 1);
	if (total(hs) > b.h) {
		let lo = 0, hi = b.w;
		for (let i = 0; i < 40; i++) {
			const mid = (lo + hi) / 2;
			if (total(f(mid)) > b.h) hi = mid;
			else lo = mid;
		}
		w = lo;
		hs = f(w);
	}
	let y = b.y + (b.h - total(hs)) / 2;
	const out = [];
	rows.forEach((rs, i) => {
		let x = b.x + (b.w - w) / 2;
		rs.forEach((r) => {
			out.push({
				x,
				y,
				w: r * hs[i],
				h: hs[i]
			});
			x += r * hs[i] + gap;
		});
		y += hs[i] + gap;
	});
	return out;
}
/**
* Thử mọi cách chia hàng. Có ảnh chính (`hero`) thì ưu tiên cách làm ảnh đó lớn hơn hẳn,
* các ảnh còn lại làm nền kể chuyện; không có thì giữ các ảnh đều nhau.
*/
function bestRows(b, rs, gap, hero = -1) {
	const n = rs.length;
	let best = [], score = -1;
	for (let mask = 0; mask < 1 << n - 1; mask++) {
		const rows = [[rs[0]]];
		for (let i = 1; i < n; i++) {
			if (mask & 1 << i - 1) rows.push([]);
			rows[rows.length - 1].push(rs[i]);
		}
		const o = rowsFit(b, rows, gap);
		const areas = o.map((q) => q.w * q.h);
		const sum = areas.reduce((a, c) => a + c, 0);
		const top = Math.max(...areas), fill = sum / (b.w * b.h);
		const s = hero >= 0 ? .6 * fill + areas[hero] / top + .4 * (areas[hero] / sum) : fill + .35 * (Math.min(...areas) / top);
		if (s > score) {
			score = s;
			best = o;
		}
	}
	return best;
}
var isEl = (e) => !!e;
// src/themes/styles.ts
var page = (kind, bg, texture, els) => ({
	id: uid(),
	kind,
	bg,
	texture,
	els: els.filter(isEl)
});
var cap = (p) => p.caption || [p.takenAt && !p.takenGuessed ? fmtDate(p.takenAt) : p.takenAt ? p.takenAt.slice(0, 4) : "", p.place].filter(Boolean).join("  ·  ");
var uniq = (ps) => [...new Set(ps.map(cap).filter(Boolean))].slice(0, 2).join("\n");
var place = (ps, b, f, rot) => ps.map((p, i) => P(p, b[i].x, b[i].y, b[i].w, b[i].h, f, { rot: rot?.[i] ?? 0 }));
/** Ảnh yêu thích trong nhóm được làm ảnh chính của trang. */
var boxes = (b, ps, gap) => bestRows(b, ps.map(ratio), gap, ps.length > 2 ? ps.findIndex((p) => p.favorite) : -1);
var under = (b) => Math.max(...b.map((q) => q.y + q.h));
var mot = (c, i) => c.motifs[i % c.motifs.length];
var canFull = (p) => visible(ratio(p), 800 / PAGE_H) >= .72;
Object.values({
	luxe: {
		id: "luxe",
		name: "Luxury Photobook",
		desc: "Tối giản, ảnh lớn, nhiều khoảng trắng, một nét vàng mảnh.",
		texture: "none",
		pal: {
			bg: "#FAF7F2",
			bg2: "#F3EEE6",
			ink: "#292724",
			soft: "#8A7F74",
			accent: "#C6A96B",
			deep: "#3B332D"
		},
		fonts: {
			d: "cormorant",
			b: "viet",
			h: "cormorant"
		},
		motifs: ["sprig"],
		rhythm: [
			1,
			2,
			1,
			3,
			1,
			2
		],
		spreadEvery: 9,
		photos(c, ps, i) {
			const one = ps.length === 1;
			const b = boxes({
				x: 80,
				y: one ? 110 : 90,
				w: 640,
				h: one ? 700 : 740
			}, ps, 16);
			const y = under(b);
			return page("photos", c.pal.bg, "none", [
				...place(ps, b, "none"),
				LINE(b[0].x, y + 34, 44, c.pal.accent, 1.5),
				T(uniq(ps), b[0].x, y + 48, 560, 70, {
					font: c.fonts.b,
					size: 19,
					color: c.pal.soft,
					ls: .6
				}),
				i % 4 === 3 && S(mot(c, i), 700, 900, 50, c.pal.accent, void 0, 0, .5)
			]);
		},
		full: (c, p) => canFull(p) ? page("full", c.pal.bg, "none", [BLEED(p)]) : page("full", c.pal.bg, "none", [P(p, 0, 170, 800, 560, "none", { ay: .4 }), T(cap(p), 80, 860, 640, 40, {
			size: 19,
			color: c.pal.soft,
			align: "center",
			ls: .6
		})]),
		opening: (c) => page("opening", c.pal.bg, "none", [
			TF(c.title, 110, 300, 580, 230, 76, {
				font: c.fonts.d,
				color: c.pal.ink,
				align: "center",
				valign: "bottom",
				weight: 500,
				lh: 1.08
			}),
			LINE(370, 560, 60, c.pal.accent),
			T(c.intro || c.sub, 170, 600, 460, 260, {
				font: c.fonts.b,
				size: 22,
				color: c.pal.soft,
				align: "center",
				lh: 1.75
			})
		]),
		chapter: (c, t, s, p) => page("chapter", c.pal.bg2, "none", [
			P(p, 270, 150, 260, 330, "none"),
			TF(t, 100, 540, 600, 150, 58, {
				font: c.fonts.d,
				color: c.pal.ink,
				align: "center",
				weight: 500,
				italic: true
			}),
			LINE(375, 712, 50, c.pal.accent),
			T(s, 100, 735, 600, 60, {
				size: 20,
				color: c.pal.soft,
				align: "center",
				ls: 1
			})
		]),
		journal: (c, x, h, p) => page("journal", c.pal.bg, "none", [
			T(h, 130, 130, 540, 50, {
				font: c.fonts.d,
				size: 34,
				italic: true,
				color: c.pal.accent
			}),
			T(x, 130, 210, 540, p ? 400 : 640, {
				font: "lora",
				size: 26,
				color: c.pal.ink,
				lh: 1.75
			}),
			p && P(p, 130, 650, 540, 260, "none", { ax: 0 })
		]),
		ending: (c) => page("ending", c.pal.bg2, "none", [
			S(mot(c, 0), 365, 270, 70, c.pal.accent),
			T(c.outro || "Và câu chuyện vẫn còn tiếp.", 150, 390, 500, 260, {
				font: c.fonts.d,
				size: 38,
				italic: true,
				align: "center",
				color: c.pal.ink,
				lh: 1.4
			}),
			T(c.sub, 150, 860, 500, 40, {
				size: 18,
				align: "center",
				color: c.pal.soft,
				ls: 1
			})
		])
	},
	warm: {
		id: "warm",
		name: "Family Warm",
		desc: "Màu kem ấm, góc ảnh bo nhẹ, đường chỉ khâu nối các trang.",
		texture: "paper",
		pal: {
			bg: "#F5EDE3",
			bg2: "#FAF7F2",
			ink: "#5A4438",
			soft: "#8E7566",
			accent: "#D9A7A0",
			deep: "#5A4438"
		},
		fonts: {
			d: "playfair",
			b: "lora",
			h: "dancing"
		},
		motifs: [
			"heartLine",
			"house",
			"leaf",
			"tea"
		],
		rhythm: [
			2,
			3,
			1,
			4,
			2,
			3
		],
		spreadEvery: 14,
		photos(c, ps, i) {
			const b = boxes({
				x: 56,
				y: 60,
				w: 688,
				h: 760
			}, ps, 14);
			const y = under(b);
			return page("photos", i % 3 === 2 ? c.pal.bg2 : c.pal.bg, "paper", [
				...place(ps, b, "rounded"),
				THREAD(56, 922, 688, c.pal.accent),
				T(uniq(ps), 90, Math.min(y + 18, 850), 620, 66, {
					font: c.fonts.b,
					italic: true,
					size: 22,
					color: c.pal.soft,
					align: "center",
					lh: 1.35
				}),
				i % 2 === 0 && S(mot(c, i), 376, 898, 48, c.pal.accent, c.pal.bg)
			]);
		},
		full: (c, p) => page("full", c.pal.bg, "paper", [P(p, 36, 36, 728, canFull(p) ? 850 : 760, "rounded"), T(cap(p), 60, 905, 680, 60, {
			font: c.fonts.h,
			size: 34,
			color: c.pal.ink,
			align: "center"
		})]),
		opening: (c) => page("opening", c.pal.bg2, "paper", [
			S("heartLine", 350, 130, 100, c.pal.accent),
			TF(c.title, 90, 260, 620, 190, 68, {
				font: c.fonts.d,
				color: c.pal.ink,
				align: "center",
				italic: true,
				lh: 1.15
			}),
			THREAD(200, 478, 400, c.pal.accent),
			T(c.intro || c.sub, 120, 520, 560, 330, {
				font: c.fonts.b,
				size: 27,
				color: c.pal.ink,
				align: "center",
				lh: 1.7
			}),
			T(c.names, 120, 880, 560, 50, {
				font: c.fonts.h,
				size: 36,
				color: c.pal.accent,
				align: "center"
			})
		]),
		chapter: (c, t, s, p) => page("chapter", c.pal.bg, "paper", [
			P(p, 90, 80, 620, 480, "rounded"),
			THREAD(90, 610, 620, c.pal.accent),
			TF(t, 90, 640, 620, 160, 60, {
				font: c.fonts.d,
				italic: true,
				color: c.pal.ink,
				align: "center"
			}),
			T(s, 90, 815, 620, 50, {
				font: c.fonts.b,
				size: 24,
				color: c.pal.soft,
				align: "center"
			})
		]),
		journal: (c, x, h, p) => page("journal", c.pal.bg2, "lines", [
			T(h, 90, 80, 620, 70, {
				font: c.fonts.h,
				size: 48,
				color: c.pal.accent
			}),
			T(x, 90, 175, 620, p ? 430 : 720, {
				font: c.fonts.b,
				size: 28,
				color: c.pal.ink,
				lh: 1.72
			}),
			p && P(p, 90, 640, 620, 290, "rounded", { ax: 1 })
		]),
		ending: (c) => page("ending", c.pal.bg, "paper", [
			T(c.outro || "Những điều bình thường nhất rồi sẽ là những điều đáng nhớ.", 110, 330, 580, 280, {
				font: c.fonts.d,
				italic: true,
				size: 40,
				align: "center",
				color: c.pal.ink,
				lh: 1.4
			}),
			THREAD(130, 660, 540, c.pal.accent),
			S("heartLine", 366, 628, 68, c.pal.accent),
			T("Còn tiếp…", 130, 730, 540, 60, {
				font: c.fonts.h,
				size: 44,
				color: c.pal.soft,
				align: "center"
			})
		])
	},
	baby: {
		id: "baby",
		name: "Baby Diary",
		desc: "Pastel dịu, khung vòm, hình vẽ nhỏ tinh tế.",
		texture: "none",
		pal: {
			bg: "#FBF3EF",
			bg2: "#EEF2EA",
			ink: "#5A4438",
			soft: "#9A8578",
			accent: "#E3B7AE",
			deep: "#A8B5A2"
		},
		fonts: {
			d: "mali",
			b: "quick",
			h: "patrick"
		},
		motifs: [
			"feet",
			"bunny",
			"cloud",
			"star",
			"bottle",
			"bear"
		],
		rhythm: [
			1,
			2,
			2,
			3,
			1,
			4
		],
		spreadEvery: 0,
		photos(c, ps, i) {
			const bg = [
				c.pal.bg,
				c.pal.bg2,
				"#F6EFDD"
			][i % 3];
			const single = ps.length === 1;
			const b = boxes({
				x: 80,
				y: 90,
				w: 640,
				h: single ? 690 : 720
			}, ps, 26);
			const y = under(b);
			const portrait = single && ratio(ps[0]) < 1;
			return page("photos", bg, i % 4 === 1 ? "dots" : "none", [
				S(mot(c, i + 1), 636, 24, 92, c.pal.accent, "#fff", 8, .75),
				...place(ps, b, portrait ? "arch" : "rounded"),
				S(mot(c, i), 60, y - 42, 92, c.pal.deep, "#fff", -10),
				T(uniq(ps), 160, y + 22, 520, 76, {
					font: c.fonts.d,
					size: 24,
					color: c.pal.ink,
					align: "center"
				})
			]);
		},
		full: (c, p) => page("full", c.pal.accent, "none", [P(p, 60, 60, 680, 780, ratio(p) < 1 ? "arch" : "rounded"), T(cap(p), 80, 870, 640, 70, {
			font: c.fonts.d,
			size: 30,
			color: "#fff",
			align: "center"
		})]),
		opening: (c) => page("opening", c.pal.bg2, "none", [
			S("cloud", 70, 90, 170, "#FFFFFF"),
			S("cloud", 560, 170, 130, "#FFFFFF"),
			S("feet", 330, 180, 140, c.pal.accent),
			TF(c.title, 90, 350, 620, 180, 58, {
				font: c.fonts.d,
				weight: 600,
				color: c.pal.ink,
				align: "center",
				lh: 1.25
			}),
			T(c.intro || c.sub, 130, 560, 540, 300, {
				font: c.fonts.b,
				size: 27,
				weight: 500,
				color: c.pal.ink,
				align: "center",
				lh: 1.65
			})
		]),
		chapter: (c, t, s, p) => page("chapter", c.pal.bg, "dots", [
			P(p, 200, 90, 400, 400, "circle", { force: true }),
			S(mot(c, t.length), 540, 400, 120, c.pal.deep, "#fff", 10),
			TF(t, 90, 560, 620, 170, 54, {
				font: c.fonts.d,
				weight: 600,
				color: c.pal.ink,
				align: "center",
				lh: 1.25
			}),
			T(s, 90, 745, 620, 50, {
				font: c.fonts.b,
				size: 25,
				color: c.pal.soft,
				align: "center"
			})
		]),
		journal: (c, x, h, p) => page("journal", "#FFFDF9", "lines", [
			S(mot(c, h.length), 600, 50, 110, c.pal.accent, "#fff", 8),
			T(h, 80, 80, 520, 70, {
				font: c.fonts.d,
				weight: 600,
				size: 38,
				color: c.pal.accent
			}),
			T(x, 80, 180, 640, p ? 420 : 700, {
				font: c.fonts.h,
				size: 31,
				color: c.pal.ink,
				lh: 1.55
			}),
			p && P(p, 240, 640, 320, 290, "rounded")
		]),
		ending: (c) => page("ending", c.pal.bg2, "none", [
			S("moon", 330, 200, 140, "#F0D9A8"),
			S("star", 230, 250, 40, "#F0D9A8"),
			S("star", 540, 200, 28, "#F0D9A8"),
			T(c.outro || "Ngủ ngoan nhé, mai mình lại kể tiếp.", 120, 420, 560, 260, {
				font: c.fonts.d,
				size: 38,
				align: "center",
				color: c.pal.ink,
				lh: 1.5
			}),
			S("bunny", 350, 730, 100, "#fff", c.pal.accent)
		])
	},
	cinema: {
		id: "cinema",
		name: "Cinematic Memories",
		desc: "Nền tối, ảnh tràn khung, chữ như phụ đề phim.",
		texture: "none",
		pal: {
			bg: "#161412",
			bg2: "#201C19",
			ink: "#F5EDE3",
			soft: "#A89B8C",
			accent: "#C6A96B",
			deep: "#0C0B0A"
		},
		fonts: {
			d: "playfair",
			b: "viet",
			h: "playfair"
		},
		motifs: ["moon"],
		rhythm: [
			1,
			2,
			1,
			1,
			3,
			2
		],
		spreadEvery: 5,
		photos(c, ps) {
			const b = boxes({
				x: 0,
				y: 70,
				w: 800,
				h: 760
			}, ps, 8);
			return page("photos", c.pal.bg, "none", [...place(ps, b, "none"), T(uniq(ps), 60, 866, 680, 80, {
				size: 22,
				color: c.pal.soft,
				align: "center",
				lh: 1.5
			})]);
		},
		full: (c, p) => {
			const ok = canFull(p);
			return page("full", c.pal.deep, "none", [
				BLEED(p, 0, PAGE_H, "middle"),
				ok && R(0, 640, 800, 360, "fade:#000000", { opacity: .75 }),
				T(cap(p), 60, 890, 680, 60, {
					font: c.fonts.d,
					italic: true,
					size: 30,
					color: "#FFFFFF",
					align: "center"
				})
			]);
		},
		opening: (c) => page("opening", c.pal.deep, "none", [
			T(c.dates, 80, 330, 640, 40, {
				size: 20,
				color: c.pal.accent,
				align: "center",
				ls: 5
			}),
			TF(c.title, 60, 385, 680, 210, 78, {
				font: c.fonts.d,
				color: c.pal.ink,
				align: "center",
				lh: 1.12
			}),
			T(c.intro || c.place, 130, 625, 540, 270, {
				size: 24,
				color: c.pal.soft,
				align: "center",
				lh: 1.8
			})
		]),
		chapter: (c, t, s, p) => page("chapter", c.pal.deep, "none", [
			p && BLEED(p, 0, 1e3, "middle"),
			R(0, 0, 800, PAGE_H, "#000000", { opacity: .45 }),
			TF(t, 70, 390, 660, 190, 70, {
				font: c.fonts.d,
				italic: true,
				color: "#fff",
				align: "center"
			}),
			T(s, 70, 590, 660, 50, {
				size: 21,
				color: c.pal.accent,
				align: "center",
				ls: 3
			})
		]),
		journal: (c, x, h, p) => page("journal", c.pal.bg2, "none", [
			p && P(p, 0, 0, 800, 400, "none", { ay: 0 }),
			T(h, 90, p ? 440 : 160, 620, 50, {
				size: 19,
				color: c.pal.accent,
				ls: 4
			}),
			T(x, 90, p ? 500 : 230, 620, p ? 430 : 640, {
				font: c.fonts.d,
				size: 28,
				color: c.pal.ink,
				lh: 1.65
			})
		]),
		ending: (c) => page("ending", c.pal.deep, "none", [T(c.outro || "Còn tiếp", 90, 400, 620, 200, {
			font: c.fonts.d,
			italic: true,
			size: 50,
			color: c.pal.ink,
			align: "center",
			lh: 1.35
		}), T([c.names, c.dates].filter(Boolean).join("\n"), 90, 820, 620, 100, {
			size: 19,
			color: c.pal.soft,
			align: "center",
			lh: 1.9,
			ls: 1
		})])
	},
	film: {
		id: "film",
		name: "Vintage Film",
		desc: "Dải phim, dấu ngày màu cam, sắc nâu hoài niệm.",
		texture: "paper",
		pal: {
			bg: "#E9DDC7",
			bg2: "#DCCBAE",
			ink: "#3A2C22",
			soft: "#7D6A55",
			accent: "#C8682F",
			deep: "#241B15"
		},
		fonts: {
			d: "yeseva",
			b: "mono",
			h: "dancing"
		},
		motifs: ["camera", "star"],
		rhythm: [
			3,
			1,
			2,
			3,
			2,
			1
		],
		spreadEvery: 0,
		photos(c, ps, i) {
			const strip = ps.length === 3;
			const stamp = (p, b) => p.takenAt && !p.takenGuessed ? T(`'${p.takenAt.slice(2, 4)} ${p.takenAt.slice(5, 7)} ${p.takenAt.slice(8, 10)}`, b.x + b.w - 190, b.y + b.h - (strip ? 74 : 44), 170, 30, {
				font: "mono",
				size: 21,
				color: "#FF9A4D",
				align: "right"
			}) : null;
			if (strip) {
				const bs = ps.map((_, k) => ({
					x: 150,
					y: 40 + k * 308,
					w: 500,
					h: 300
				}));
				const els = ps.map((p, k) => P(p, bs[k].x, bs[k].y, 500, 300, "none"));
				return page("photos", c.pal.bg, "paper", [
					R(110, 0, 580, PAGE_H, c.pal.deep),
					...Array.from({ length: 21 }, (_, k) => [R(120, 12 + k * 48, 20, 28, c.pal.bg, { radius: 4 }), R(660, 12 + k * 48, 20, 28, c.pal.bg, { radius: 4 })]).flat(),
					...els,
					...ps.map((p, k) => stamp(p, els[k])),
					T(`VTP 400   ${i + 1}A`, 704, 470, 80, 90, {
						font: "mono",
						size: 15,
						color: c.pal.soft
					})
				]);
			}
			const els = place(ps, boxes({
				x: 70,
				y: 80,
				w: 660,
				h: 760
			}, ps, 34), "mat", [-1.4, 1.2]);
			return page("photos", c.pal.bg, "paper", [
				...els,
				...ps.map((p, k) => stamp(p, {
					x: els[k].x,
					y: els[k].y,
					w: els[k].w - 24,
					h: els[k].h - 24
				})),
				T(uniq(ps), 80, 890, 640, 70, {
					font: c.fonts.b,
					size: 19,
					color: c.pal.soft
				})
			]);
		},
		full: (c, p) => page("full", c.pal.deep, "none", [P(p, 50, 60, 700, 800, "mat"), T(cap(p), 60, 895, 680, 50, {
			font: c.fonts.b,
			size: 20,
			color: c.pal.bg
		})]),
		opening: (c) => page("opening", c.pal.bg, "paper", [
			R(60, 60, 680, 880, void 0, {
				stroke: c.pal.ink,
				sw: 2
			}),
			R(72, 72, 656, 856, void 0, {
				stroke: c.pal.ink,
				sw: 1
			}),
			S("camera", 345, 150, 110, c.pal.ink, c.pal.bg),
			TF(c.title, 120, 300, 560, 190, 60, {
				font: c.fonts.d,
				color: c.pal.ink,
				align: "center"
			}),
			T(c.intro || c.sub, 130, 520, 540, 330, {
				font: c.fonts.b,
				size: 21,
				color: c.pal.ink,
				align: "center",
				lh: 1.8
			})
		]),
		chapter: (c, t, s, p) => page("chapter", c.pal.accent, "paper", [
			P(p, 130, 110, 540, 440, "mat", { rot: -2 }),
			TF(t, 90, 620, 620, 170, 62, {
				font: c.fonts.d,
				color: c.pal.bg,
				align: "left"
			}),
			T(s, 90, 805, 620, 60, {
				font: c.fonts.b,
				size: 21,
				color: c.pal.bg
			})
		]),
		journal: (c, x, h, p) => page("journal", c.pal.bg, "lines", [
			T(h, 90, 90, 620, 60, {
				font: c.fonts.h,
				size: 50,
				color: c.pal.accent
			}),
			T(x, 90, 190, 620, p ? 410 : 700, {
				font: c.fonts.b,
				size: 21,
				color: c.pal.ink,
				lh: 1.95
			}),
			p && P(p, 330, 640, 380, 290, "mat", {
				rot: 2,
				ax: 1
			})
		]),
		ending: (c) => page("ending", c.pal.deep, "none", [...Array.from({ length: 13 }, (_, k) => [R(20 + k * 62, 24, 34, 24, c.pal.bg, { radius: 4 }), R(20 + k * 62, 952, 34, 24, c.pal.bg, { radius: 4 })]).flat(), T(c.outro || "Hết cuộn phim. Cuộn sau, mình lại chụp tiếp.", 110, 380, 580, 240, {
			font: c.fonts.d,
			size: 38,
			color: c.pal.bg,
			align: "center",
			lh: 1.4
		})])
	},
	travel: {
		id: "travel",
		name: "Travel Journal",
		desc: "Nhật ký du lịch với địa điểm, ngày tháng, dấu bưu điện.",
		texture: "grid",
		pal: {
			bg: "#F4EFE3",
			bg2: "#DDE3D6",
			ink: "#33433A",
			soft: "#74806F",
			accent: "#C9784E",
			deep: "#4F6B5B"
		},
		fonts: {
			d: "oswald",
			b: "lora",
			h: "patrick"
		},
		motifs: [
			"pine",
			"mountain",
			"compass",
			"plane",
			"camera"
		],
		rhythm: [
			2,
			1,
			3,
			2,
			4,
			1
		],
		spreadEvery: 8,
		photos(c, ps, i) {
			const f0 = ps[0];
			const b = boxes({
				x: 60,
				y: 180,
				w: 680,
				h: 670
			}, ps, 26);
			return page("photos", c.pal.bg, "grid", [
				T(f0.takenAt ? f0.takenAt.slice(8, 10) : "", 60, 40, 120, 110, {
					font: c.fonts.d,
					weight: 600,
					size: 92,
					color: c.pal.accent,
					lh: 1.1
				}),
				T([f0.takenAt ? fmtDate(f0.takenAt, "month") : "", f0.place].filter(Boolean).join("\n"), f0.takenAt ? 180 : 60, 62, 440, 90, {
					font: c.fonts.d,
					size: 27,
					color: c.pal.ink,
					upper: true,
					ls: 1.5,
					lh: 1.4
				}),
				S("postmark", 610, 34, 130, c.pal.soft, void 0, -10, .55),
				...place(ps, b, "mat", ps.map((_, k) => k % 2 ? 1.2 : -1)),
				TAPE(b[0].x + b[0].w / 2 - 65, b[0].y - 16, 130, c.pal.bg2, -3),
				S(mot(c, i), 660, 872, 92, c.pal.deep, c.pal.bg2),
				T(ps.map((p) => p.caption).filter(Boolean).join(" "), 60, 885, 580, 80, {
					font: c.fonts.h,
					size: 28,
					color: c.pal.ink
				})
			]);
		},
		full: (c, p) => canFull(p) ? page("full", c.pal.deep, "none", [BLEED(p), T(p.place ?? "", 40, 890, 720, 70, {
			font: c.fonts.d,
			size: 40,
			upper: true,
			color: "#fff",
			ls: 3
		})]) : page("full", c.pal.deep, "none", [P(p, 40, 160, 720, 600, "mat"), T(cap(p), 60, 820, 680, 80, {
			font: c.fonts.d,
			size: 32,
			upper: true,
			color: "#fff",
			ls: 2,
			align: "center"
		})]),
		opening: (c) => page("opening", c.pal.bg, "grid", [
			S("compass", 80, 80, 150, c.pal.deep, c.pal.accent),
			TF(c.title, 80, 270, 640, 200, 76, {
				font: c.fonts.d,
				weight: 600,
				upper: true,
				color: c.pal.ink,
				lh: 1.18
			}),
			T([
				c.place,
				c.dates,
				c.names
			].filter(Boolean).join("\n"), 80, 490, 640, 130, {
				font: c.fonts.h,
				size: 32,
				color: c.pal.accent,
				lh: 1.35
			}),
			T(c.intro, 80, 640, 600, 270, {
				font: c.fonts.b,
				size: 25,
				color: c.pal.ink,
				lh: 1.7
			})
		]),
		chapter: (c, t, s, p) => page("chapter", c.pal.accent, "paper", [
			P(p, 60, 60, 680, 520, "stamp", { rot: -1.5 }),
			S("postmark", 520, 470, 200, c.pal.ink, void 0, -14, .5),
			TF(t, 70, 640, 660, 160, 70, {
				font: c.fonts.d,
				weight: 600,
				upper: true,
				color: "#fff",
				lh: 1.18
			}),
			T(s, 70, 820, 660, 60, {
				font: c.fonts.h,
				size: 34,
				color: "#fff"
			})
		]),
		journal: (c, x, h, p) => page("journal", c.pal.bg, "grid", [
			R(56, 60, 688, 880, "#FFFDF7", { opacity: .9 }),
			T(h, 96, 96, 610, 60, {
				font: c.fonts.d,
				weight: 500,
				upper: true,
				size: 34,
				color: c.pal.accent,
				ls: 1
			}),
			T(x, 96, 180, 610, p ? 420 : 710, {
				font: c.fonts.h,
				size: 31,
				color: c.pal.ink,
				lh: 1.55
			}),
			p && P(p, 96, 640, 400, 270, "mat", {
				ax: 0,
				rot: -2
			}),
			S("plane", 590, 780, 90, c.pal.deep)
		]),
		ending: (c) => page("ending", c.pal.deep, "none", [
			S("mountain", 200, 180, 400, c.pal.soft, c.pal.bg),
			T(c.outro || "Về đến nhà rồi. Chuyến sau mình đi đâu?", 100, 560, 600, 200, {
				font: c.fonts.h,
				size: 46,
				color: c.pal.bg,
				align: "center",
				lh: 1.35
			}),
			T([c.place, c.dates].filter(Boolean).join("  ·  "), 100, 860, 600, 40, {
				font: c.fonts.d,
				size: 22,
				ls: 2,
				color: c.pal.bg2,
				align: "center",
				upper: true
			})
		])
	},
	wedding: {
		id: "wedding",
		name: "Wedding Story",
		desc: "Đối xứng, viền kép mảnh, chữ thư pháp thanh.",
		texture: "linen",
		pal: {
			bg: "#F8F4EC",
			bg2: "#EFE7DA",
			ink: "#4A3F36",
			soft: "#9A8B7A",
			accent: "#B99B6B",
			deep: "#7D8A76"
		},
		fonts: {
			d: "charm",
			b: "cormorant",
			h: "charm"
		},
		motifs: [
			"sprig",
			"rings",
			"bird"
		],
		rhythm: [
			2,
			1,
			2,
			1,
			3,
			1
		],
		spreadEvery: 7,
		photos(c, ps, i) {
			const b = ps.length === 2 && ps.every((p) => ratio(p) < 1) ? rowFit({
				x: 70,
				y: 120,
				w: 660,
				h: 660
			}, ps.map(ratio), 24) : boxes({
				x: 90,
				y: 100,
				w: 620,
				h: 710
			}, ps, 20);
			const y = under(b);
			return page("photos", i % 2 ? c.pal.bg2 : c.pal.bg, "linen", [
				R(30, 30, 740, 940, void 0, {
					stroke: c.pal.accent,
					sw: 1.2,
					opacity: .7
				}),
				R(40, 40, 720, 920, void 0, {
					stroke: c.pal.accent,
					sw: .8,
					opacity: .5
				}),
				...place(ps, b, ps.length === 1 && ratio(ps[0]) < 1 ? "arch" : "none"),
				T(uniq(ps), 120, Math.max(y + 26, 850), 560, 70, {
					font: c.fonts.b,
					italic: true,
					size: 26,
					color: c.pal.soft,
					align: "center"
				})
			]);
		},
		full: (c, p) => canFull(p) ? page("full", c.pal.bg, "none", [BLEED(p), R(26, 26, 748, 948, void 0, {
			stroke: "#FFFFFF",
			sw: 1.4,
			opacity: .8
		})]) : page("full", c.pal.bg2, "linen", [P(p, 40, 120, 720, 700, "none"), T(cap(p), 100, 860, 600, 50, {
			font: c.fonts.b,
			italic: true,
			size: 26,
			align: "center",
			color: c.pal.soft
		})]),
		opening: (c) => page("opening", c.pal.bg, "linen", [
			R(30, 30, 740, 940, void 0, {
				stroke: c.pal.accent,
				sw: 1.2
			}),
			S("sprig", 230, 130, 150, c.pal.deep, void 0, -48),
			S("sprig", 420, 130, 150, c.pal.deep, void 0, 48),
			TF(c.title, 100, 320, 600, 190, 74, {
				font: c.fonts.d,
				weight: 700,
				color: c.pal.ink,
				align: "center",
				lh: 1.3
			}),
			T(c.dates, 100, 525, 600, 40, {
				font: c.fonts.b,
				size: 26,
				ls: 4,
				color: c.pal.accent,
				align: "center"
			}),
			T(c.intro || c.names, 150, 600, 500, 270, {
				font: c.fonts.b,
				size: 29,
				italic: true,
				color: c.pal.ink,
				align: "center",
				lh: 1.55
			})
		]),
		chapter: (c, t, s, p) => page("chapter", c.pal.bg2, "linen", [
			P(p, 200, 90, 400, 500, "arch"),
			TF(t, 90, 640, 620, 150, 62, {
				font: c.fonts.d,
				weight: 700,
				color: c.pal.ink,
				align: "center",
				lh: 1.3
			}),
			T(s, 90, 810, 620, 50, {
				font: c.fonts.b,
				size: 26,
				color: c.pal.accent,
				align: "center",
				ls: 2
			})
		]),
		journal: (c, x, h, p) => page("journal", c.pal.bg, "linen", [
			R(30, 30, 740, 940, void 0, {
				stroke: c.pal.accent,
				sw: 1.2,
				opacity: .6
			}),
			T(h, 110, 90, 580, 70, {
				font: c.fonts.d,
				size: 44,
				color: c.pal.accent,
				align: "center"
			}),
			T(x, 120, 190, 560, p ? 420 : 680, {
				font: c.fonts.b,
				size: 30,
				color: c.pal.ink,
				align: "center",
				lh: 1.55
			}),
			p && P(p, 200, 640, 400, 270, "none")
		]),
		ending: (c) => page("ending", c.pal.bg, "linen", [
			S("rings", 320, 230, 160, c.pal.accent, c.pal.deep),
			T(c.outro || "Và từ đó, mình đi cùng nhau.", 120, 440, 560, 200, {
				font: c.fonts.d,
				size: 46,
				color: c.pal.ink,
				align: "center",
				lh: 1.5
			}),
			T(c.names, 120, 720, 560, 50, {
				font: c.fonts.b,
				size: 28,
				ls: 3,
				color: c.pal.soft,
				align: "center"
			})
		])
	},
	white: {
		id: "white",
		name: "Minimal White",
		desc: "Nền trắng như phòng triển lãm, nhãn nhỏ cạnh ảnh.",
		texture: "none",
		pal: {
			bg: "#FFFFFF",
			bg2: "#F6F5F3",
			ink: "#1F1E1C",
			soft: "#8B8883",
			accent: "#1F1E1C",
			deep: "#1F1E1C"
		},
		fonts: {
			d: "lora",
			b: "viet",
			h: "lora"
		},
		motifs: ["dots"],
		rhythm: [
			1,
			1,
			2,
			1,
			3,
			1
		],
		spreadEvery: 10,
		photos(c, ps, i) {
			const right = i % 2 === 1;
			if (ps.length === 1) {
				const e = P(ps[0], right ? 220 : 60, 90, 520, 760, "none", {
					ax: right ? 1 : 0,
					ay: 1
				});
				return page("photos", c.pal.bg, "none", [e, T(cap(ps[0]), right ? 60 : e.x + e.w + 24, e.y + e.h - 90, right ? Math.max(120, e.x - 84) : Math.max(120, 780 - (e.x + e.w + 24)), 90, {
					size: 17,
					color: c.pal.soft,
					valign: "bottom",
					align: right ? "right" : "left",
					lh: 1.55
				})]);
			}
			const b = boxes({
				x: 60,
				y: 60,
				w: 680,
				h: 780
			}, ps, 40);
			return page("photos", c.pal.bg, "none", [...place(ps, b, "none"), T(uniq(ps), b[0].x, under(b) + 22, 600, 60, {
				size: 17,
				color: c.pal.soft,
				lh: 1.55
			})]);
		},
		full: (c, p) => page("full", c.pal.bg, "none", [P(p, 0, 0, 800, canFull(p) ? 910 : 800, "none", { ay: 1 }), T(cap(p), 40, 932, 720, 40, {
			size: 17,
			color: c.pal.soft
		})]),
		opening: (c) => page("opening", c.pal.bg, "none", [
			TF(c.title, 60, 60, 520, 260, 60, {
				font: c.fonts.d,
				color: c.pal.ink,
				lh: 1.2
			}),
			T(c.intro || "", 60, 520, 440, 330, {
				size: 22,
				color: c.pal.ink,
				lh: 1.8
			}),
			T([c.place, c.dates].filter(Boolean).join("\n"), 60, 880, 500, 70, {
				size: 17,
				color: c.pal.soft,
				lh: 1.7
			})
		]),
		chapter: (c, t, s, p) => page("chapter", c.pal.bg2, "none", [
			TF(t, 60, 60, 600, 180, 52, {
				font: c.fonts.d,
				color: c.pal.ink
			}),
			T(s, 60, 250, 600, 40, {
				size: 18,
				color: c.pal.soft
			}),
			P(p, 400, 560, 340, 380, "none", {
				ax: 1,
				ay: 1
			})
		]),
		journal: (c, x, h, p) => page("journal", c.pal.bg, "none", [
			T(h, 60, 60, 300, 40, {
				size: 18,
				color: c.pal.soft
			}),
			T(x, 260, p ? 470 : 200, 480, p ? 460 : 720, {
				size: 22,
				color: c.pal.ink,
				lh: 1.85
			}),
			p && P(p, 260, 60, 480, 370, "none", {
				ax: 0,
				ay: 0
			})
		]),
		ending: (c) => page("ending", c.pal.bg, "none", [T(c.outro || "Cảm ơn những ngày đã qua.", 60, 720, 560, 200, {
			font: c.fonts.d,
			size: 34,
			color: c.pal.ink,
			lh: 1.45,
			valign: "bottom"
		})])
	},
	scrap: {
		id: "scrap",
		name: "Scrapbook",
		desc: "Ảnh polaroid, giấy kraft, băng keo và nét viết tay.",
		texture: "kraft",
		pal: {
			bg: "#D8BF9C",
			bg2: "#F3EADB",
			ink: "#4B3728",
			soft: "#7B6148",
			accent: "#C4574B",
			deep: "#6F8068"
		},
		fonts: {
			d: "patrick",
			b: "patrick",
			h: "dancing"
		},
		motifs: [
			"heart",
			"daisy",
			"star",
			"arrow",
			"leaf",
			"bow"
		],
		rhythm: [
			2,
			3,
			1,
			3,
			2,
			4
		],
		spreadEvery: 0,
		photos(c, ps, i) {
			const st = {
				1: [[
					110,
					110,
					580,
					-2.5
				]],
				2: [[
					50,
					60,
					440,
					-5
				], [
					310,
					470,
					440,
					4
				]],
				3: [
					[
						40,
						50,
						380,
						-6
					],
					[
						390,
						190,
						370,
						5
					],
					[
						120,
						540,
						400,
						-3
					]
				],
				4: [
					[
						40,
						40,
						350,
						-5
					],
					[
						410,
						80,
						350,
						4
					],
					[
						50,
						490,
						350,
						3
					],
					[
						410,
						520,
						350,
						-4
					]
				]
			}[Math.min(4, ps.length)];
			const tapes = [
				"#E8C9C1",
				"#C9D3C2",
				"#F0DFB4",
				"#C7D3DC"
			];
			const els = [];
			ps.slice(0, 4).forEach((p, k) => {
				const [x, y, w, r] = st[k];
				const rr = ratio(p), pw = rr >= 1 ? w : w * .86;
				const h = pw * .9 / rr + pw * .05 + pw * .17;
				const e = P(p, x, y, pw, Math.min(h, ps.length === 1 ? 760 : Math.min(470, 905 - y)), "polaroid", { rot: r });
				els.push(e, TAPE(e.x + e.w / 2 - 60, e.y - 14, 120, tapes[(k + i) % 4], r + (k % 2 ? 4 : -3)));
			});
			return page("photos", i % 2 ? c.pal.bg2 : c.pal.bg, i % 2 ? "paper" : "kraft", [
				...els,
				T(uniq(ps).replace("\n", " – "), 60, 922, 600, 50, {
					font: c.fonts.b,
					size: 30,
					color: c.pal.ink,
					rot: -1
				}),
				S(mot(c, i), 670, 880, 84, c.pal.accent, c.pal.bg2, 12),
				ps.length < 3 && S(mot(c, i + 1), 40 + i % 2 * 540, ps.length === 2 ? i % 2 ? 110 : 640 : 830, 110, c.pal.deep, c.pal.bg2, -14)
			]);
		},
		full: (c, p) => page("full", c.pal.bg, "kraft", [
			R(70, 70, 660, 800, "#FFFDF7", { rot: 2 }),
			P(p, 70, 80, 660, 760, "polaroid", { rot: -1.5 }),
			TAPE(60, 90, 150, "#E8C9C1", -38),
			TAPE(600, 80, 150, "#C9D3C2", 36),
			T(cap(p), 80, 905, 640, 60, {
				font: c.fonts.h,
				size: 40,
				color: c.pal.ink,
				align: "center"
			})
		]),
		opening: (c) => page("opening", c.pal.bg, "kraft", [
			R(80, 110, 640, 780, "#FFFDF7", { rot: -1.2 }),
			TAPE(320, 92, 160, "#E8C9C1", -2),
			TF(c.title, 130, 190, 540, 180, 78, {
				font: c.fonts.d,
				color: c.pal.ink,
				align: "center",
				lh: 1.15
			}),
			S("scribble", 250, 330, 300, c.pal.accent),
			T(c.intro || c.sub, 140, 520, 520, 290, {
				font: c.fonts.b,
				size: 33,
				color: c.pal.ink,
				align: "center",
				lh: 1.4
			}),
			S("daisy", 600, 760, 150, "#FFFFFF", "#E9B44C", 10)
		]),
		chapter: (c, t, s, p) => page("chapter", c.pal.bg2, "paper", [
			P(p, 150, 80, 500, 500, "polaroid", { rot: 3 }),
			TAPE(330, 66, 140, "#C9D3C2", -2),
			TF(t, 80, 640, 640, 170, 78, {
				font: c.fonts.h,
				weight: 700,
				color: c.pal.accent,
				align: "center"
			}),
			T(s, 80, 830, 640, 60, {
				font: c.fonts.b,
				size: 32,
				color: c.pal.ink,
				align: "center"
			})
		]),
		journal: (c, x, h, p) => page("journal", c.pal.bg, "kraft", [
			R(60, 60, 680, 880, "#FFFDF7", { rot: .8 }),
			TAPE(80, 44, 150, "#F0DFB4", -6),
			T(h, 110, 110, 580, 70, {
				font: c.fonts.h,
				weight: 700,
				size: 52,
				color: c.pal.accent
			}),
			T(x, 110, 205, 580, p ? 400 : 670, {
				font: c.fonts.b,
				size: 32,
				color: c.pal.ink,
				lh: 1.48
			}),
			p && P(p, 330, 610, 380, 330, "polaroid", {
				rot: 4,
				ax: 1
			}),
			S("heart", 120, 800, 70, c.pal.accent, void 0, -10)
		]),
		ending: (c) => page("ending", c.pal.bg, "kraft", [S("envelope", 260, 250, 280, "#FFFDF7", c.pal.accent, -4), T(c.outro || "Giữ lại đây, để mai này mở ra xem.", 110, 580, 580, 200, {
			font: c.fonts.h,
			weight: 700,
			size: 52,
			color: c.pal.ink,
			align: "center",
			lh: 1.3
		})])
	},
	mag: {
		id: "mag",
		name: "Modern Magazine",
		desc: "Tạp chí ảnh: chữ lớn, cột báo, ảnh tràn mép.",
		texture: "none",
		pal: {
			bg: "#F6F2EC",
			bg2: "#A8B5A2",
			ink: "#292724",
			soft: "#6E675F",
			accent: "#B65A44",
			deep: "#38443B"
		},
		fonts: {
			d: "yeseva",
			b: "viet",
			h: "yeseva"
		},
		motifs: ["quote"],
		rhythm: [
			1,
			3,
			2,
			1,
			4,
			2
		],
		spreadEvery: 6,
		photos(c, ps, i) {
			if (ps.length === 1) {
				const e = P(ps[0], i % 2 ? 0 : 130, 0, 670, 780, "none", {
					ax: i % 2 ? 0 : 1,
					ay: 0
				});
				return page("photos", c.pal.bg, "none", [
					e,
					LINE(60, 850, 680, c.pal.ink, 3),
					T(cap(ps[0]), 60, 868, 480, 70, {
						size: 21,
						weight: 600,
						color: c.pal.ink,
						lh: 1.5
					}),
					T(c.title, 460, 868, 280, 60, {
						size: 16,
						color: c.pal.soft,
						align: "right"
					})
				]);
			}
			const b = boxes({
				x: 0,
				y: 0,
				w: 800,
				h: 800
			}, ps, 6).map((q) => q);
			const dy = Math.min(...b.map((q) => q.y));
			b.forEach((q) => {
				q.y -= dy;
			});
			const y = under(b);
			return page("photos", c.pal.bg, "none", [
				...place(ps, b, "none"),
				T(uniq(ps), 60, y + 28, 420, 80, {
					size: 21,
					weight: 600,
					color: c.pal.ink,
					lh: 1.5
				}),
				LINE(60, 940, 680, c.pal.ink, 3)
			]);
		},
		full: (c, p) => canFull(p) ? page("full", c.pal.ink, "none", [BLEED(p), T(cap(p), 40, 930, 720, 40, {
			size: 19,
			weight: 600,
			color: "#fff"
		})]) : page("full", c.pal.bg2, "none", [P(p, 0, 210, 800, 600, "none"), T(cap(p), 60, 90, 680, 80, {
			size: 24,
			weight: 600,
			color: c.pal.ink
		})]),
		opening: (c) => page("opening", c.pal.bg2, "none", [
			TF(c.title, 50, 60, 700, 380, 118, {
				font: c.fonts.d,
				color: c.pal.ink,
				lh: 1.08
			}),
			LINE(50, 480, 700, c.pal.ink, 4),
			T([
				c.dates,
				c.place,
				c.names
			].filter(Boolean).join("\n"), 50, 510, 230, 220, {
				size: 19,
				weight: 600,
				color: c.pal.ink,
				lh: 1.7
			}),
			T(c.intro, 310, 510, 440, 420, {
				size: 23,
				color: c.pal.ink,
				lh: 1.75
			})
		]),
		chapter: (c, t, s, p) => page("chapter", c.pal.accent, "none", [
			P(p, 0, 0, 800, 560, "none", { ay: 0 }),
			TF(t, 50, 610, 700, 240, 96, {
				font: c.fonts.d,
				color: "#fff",
				lh: 1.1
			}),
			T(s, 50, 890, 700, 50, {
				size: 21,
				weight: 600,
				color: "#fff"
			})
		]),
		journal: (c, x, h, p) => page("journal", c.pal.bg, "none", [
			LINE(50, 60, 700, c.pal.ink, 4),
			TF(h, 50, 84, 500, 110, 50, {
				font: c.fonts.d,
				color: c.pal.accent
			}),
			p && P(p, 420, 210, 330, 400, "none", { ay: 0 }),
			T(x, 50, 220, p ? 340 : 700, 700, {
				size: p ? 21 : 24,
				color: c.pal.ink,
				lh: 1.7
			})
		]),
		ending: (c) => page("ending", c.pal.deep, "none", [
			S("quote", 50, 150, 130, c.pal.bg2),
			TF(c.outro || "Số tiếp theo: những ngày sắp tới.", 50, 310, 700, 420, 70, {
				font: c.fonts.d,
				color: c.pal.bg,
				lh: 1.2
			}),
			LINE(50, 900, 700, c.pal.bg2, 3),
			T(c.sub, 50, 916, 700, 40, {
				size: 18,
				color: c.pal.bg2
			})
		])
	}
});
// src/themes/templates.ts
var G = "#C6A96B";
var t = (x) => x;
/** Tên mẫu dùng {con} – thay bằng tên bé trong hồ sơ riêng tư, không ghi vào mã nguồn. */
var TEMPLATES = [
	t({
		id: "little-family",
		name: "Our Little Family",
		group: "Gia đình",
		style: "warm",
		mood: "Ấm áp, gần gũi",
		colors: ["kem", "hồng"],
		coverBg: "#F5EDE3",
		coverTex: "paper",
		cover: (c, pick) => [
			P(pick(1.1), 60, 60, 680, 580, "rounded", { ay: 0 }),
			THREAD(60, 690, 560, "#D9A7A0"),
			S("heartLine", 640, 650, 84, "#D9A7A0"),
			TF(c.title, 60, 730, 680, 150, 66, {
				font: "playfair",
				italic: true,
				color: "#5A4438",
				lh: 1.12
			}),
			T(c.sub, 60, 900, 680, 40, {
				font: "lora",
				size: 22,
				color: "#8E7566"
			})
		]
	}),
	t({
		id: "home-sweet-home",
		name: "Home Sweet Home",
		group: "Gia đình",
		style: "warm",
		mood: "Mái ấm, mộc mạc",
		colors: ["xanh", "kem"],
		coverBg: "#A8B5A2",
		pal: {
			bg: "#EEF0E8",
			bg2: "#FAF7F2",
			accent: "#7F9178",
			ink: "#3E4A3C",
			soft: "#77836F"
		},
		fonts: {
			d: "quick",
			b: "quick",
			h: "patrick"
		},
		motifs: [
			"house",
			"tea",
			"key",
			"sprig"
		],
		rhythm: [
			3,
			1,
			2,
			4
		],
		cover: (c, pick) => [
			R(108, 208, 584, 420, "#FAF7F2"),
			S("houseLine", 40, 0, 720, "#FAF7F2"),
			P(pick(1.2), 160, 262, 480, 320, "none"),
			TF(c.title, 80, 760, 640, 110, 60, {
				font: "quick",
				weight: 700,
				color: "#FFFFFF",
				align: "center"
			}),
			T(c.sub, 80, 890, 640, 40, {
				font: "quick",
				weight: 500,
				size: 23,
				color: "#F5EDE3",
				align: "center"
			})
		]
	}),
	t({
		id: "family-forever",
		name: "Family Forever",
		group: "Gia đình",
		style: "luxe",
		mood: "Bìa vải nâu, chữ ép kim",
		colors: ["nâu", "vàng"],
		coverBg: "#4A382E",
		coverTex: "linen",
		cover: (c, pick) => [
			R(48, 48, 704, 904, void 0, {
				stroke: G,
				sw: 1.6
			}),
			P(pick(1), 250, 190, 300, 300, "none"),
			R(238, 178, 324, 324, void 0, {
				stroke: G,
				sw: 1
			}),
			TF(c.title, 110, 580, 580, 160, 62, {
				font: "cormorant",
				weight: 600,
				color: G,
				align: "center",
				lh: 1.12
			}),
			LINE(360, 770, 80, G),
			T(c.sub, 110, 795, 580, 40, {
				font: "cormorant",
				size: 25,
				color: "#D9C39A",
				align: "center",
				ls: 3
			})
		]
	}),
	t({
		id: "binh-yen",
		name: "Những ngày bình yên",
		group: "Gia đình",
		style: "white",
		mood: "Tối giản kiểu Nhật",
		colors: ["trắng"],
		coverBg: "#F7F5F0",
		rhythm: [
			1,
			1,
			1,
			2,
			1
		],
		pal: { bg: "#FBFAF7" },
		cover: (c, pick) => [
			T(c.title.split(" ").join("\n"), 70, 70, 260, 560, {
				font: "lora",
				size: Math.min(44, 520 / Math.max(6, c.title.split(" ").length)),
				color: "#2F2C28",
				lh: 1.35
			}),
			P(pick(.8), 370, 430, 360, 470, "none", {
				ax: 1,
				ay: 1
			}),
			T(c.sub, 70, 880, 280, 60, {
				size: 16,
				color: "#8B8883",
				valign: "bottom"
			})
		]
	}),
	t({
		id: "noi-de-ve",
		name: "Nhà là nơi để về",
		group: "Gia đình",
		style: "scrap",
		mood: "Giấy kraft, chìa khóa cũ",
		colors: ["nâu", "đỏ"],
		coverBg: "#CDB18B",
		coverTex: "kraft",
		motifs: [
			"key",
			"house",
			"heart",
			"tea"
		],
		cover: (c, pick) => [
			P(pick(1.2), 60, 90, 460, 420, "polaroid", { rot: -6 }),
			P(pick(.8), 370, 270, 360, 440, "polaroid", { rot: 5 }),
			TAPE(210, 70, 130, "#E8C9C1", -8),
			TAPE(500, 250, 130, "#F0DFB4", 6),
			S("key", 70, 580, 190, "#6B4A33", void 0, -24),
			TF(c.title, 60, 770, 680, 130, 78, {
				font: "patrick",
				color: "#4B3728",
				align: "center"
			}),
			S("scribble", 270, 778, 260, "#C4574B")
		]
	}),
	t({
		id: "welcome",
		name: "Welcome to the World",
		group: "Em bé",
		style: "baby",
		mood: "Đêm trăng dịu",
		colors: ["xanh", "vàng"],
		coverBg: "#33435A",
		pal: {
			bg: "#EEF1F4",
			bg2: "#E3E9EE",
			accent: "#9FB3C8",
			ink: "#33435A",
			soft: "#7F8FA3",
			deep: "#E9CF95"
		},
		motifs: [
			"moon",
			"cloud",
			"star",
			"bear"
		],
		cover: (c, pick) => [
			P(pick(1), 190, 130, 420, 420, "circle", { force: true }),
			R(180, 120, 440, 440, void 0, {
				shape: "ellipse",
				stroke: "#E9CF95",
				sw: 3
			}),
			S("cloud", 60, 440, 250, "#F4F1EA"),
			S("cloud", 530, 380, 190, "#C9D3DE"),
			S("star", 90, 130, 44, "#E9CF95"),
			S("star", 660, 210, 30, "#E9CF95"),
			S("sparkle", 640, 90, 40, "#fff"),
			S("sparkle", 130, 280, 26, "#fff"),
			TF(c.title, 80, 670, 640, 160, 60, {
				font: "mali",
				weight: 600,
				color: "#FFFFFF",
				align: "center",
				lh: 1.25
			}),
			T(c.sub, 80, 850, 640, 40, {
				font: "quick",
				weight: 500,
				size: 24,
				color: "#E9CF95",
				align: "center"
			})
		]
	}),
	t({
		id: "little-princess",
		name: "Hello Little Princess",
		group: "Em bé",
		style: "baby",
		mood: "Khung vòm hồng, vương miện",
		colors: ["hồng"],
		coverBg: "#E8C4BD",
		pal: {
			bg: "#FBEFEC",
			bg2: "#F7E4DF",
			accent: "#D9A7A0",
			deep: "#C6A96B"
		},
		fonts: {
			d: "dancing",
			b: "quick",
			h: "patrick"
		},
		motifs: [
			"crown",
			"bow",
			"heart",
			"daisy"
		],
		cover: (c, pick) => [
			R(190, 150, 420, 540, "#FBEFEC", { radius: 210 }),
			P(pick(.78), 210, 170, 380, 500, "arch", { force: true }),
			S("crown", 335, 50, 130, G, "#fff"),
			S("bow", 330, 620, 140, "#D08D84", "#FBEFEC"),
			TF(c.title, 70, 780, 660, 130, 78, {
				font: "dancing",
				weight: 700,
				color: "#7A4840",
				align: "center",
				lh: 1.15
			}),
			T(c.sub, 70, 915, 660, 40, {
				font: "quick",
				weight: 500,
				size: 22,
				color: "#8F5F57",
				align: "center"
			})
		]
	}),
	t({
		id: "ngay-con-den",
		name: "Ngày con đến",
		group: "Em bé",
		style: "cinema",
		mood: "Lặng và xúc động",
		colors: ["đen", "vàng"],
		coverBg: "#161412",
		rhythm: [
			1,
			1,
			2,
			1,
			3
		],
		cover: (c, pick) => [
			BLEED(pick(.8)),
			R(0, 500, 800, 500, "fade:#0C0B0A"),
			T(c.dates, 60, 730, 680, 40, {
				size: 22,
				color: G,
				ls: 6
			}),
			TF(c.title, 60, 770, 680, 150, 84, {
				font: "playfair",
				italic: true,
				color: "#FAF7F2",
				lh: 1.1
			})
		]
	}),
	t({
		id: "first-365",
		name: "My First 365 Days",
		group: "Em bé",
		style: "mag",
		mood: "Số lớn, mười hai tháng",
		colors: ["vàng", "xanh"],
		coverBg: "#F2E3C6",
		pal: {
			bg: "#FBF6EA",
			bg2: "#F2D9A0",
			accent: "#5F7F73",
			deep: "#3F5A50"
		},
		fonts: {
			d: "oswald",
			h: "oswald"
		},
		rhythm: [
			4,
			1,
			3,
			2
		],
		cover: (c) => [
			T("365", 40, 10, 720, 330, {
				font: "oswald",
				weight: 600,
				size: 330,
				color: "#5F7F73",
				lh: 1,
				align: "center"
			}),
			...Array.from({ length: 12 }, (_, i) => c.best[i % Math.max(1, c.best.length)] && P(c.best[i % c.best.length], 60 + i % 4 * 175, 370 + Math.floor(i / 4) * 175, 155, 155, "circle", { force: true })),
			TF(c.title, 60, 898, 680, 60, 34, {
				font: "viet",
				weight: 600,
				color: "#3F5A50",
				align: "center"
			})
		]
	}),
	t({
		id: "khon-lon",
		name: "{con} – Hành trình khôn lớn",
		group: "Em bé",
		style: "baby",
		mood: "Ảnh lớn dần theo sợi chỉ",
		colors: ["kem", "hồng"],
		coverBg: "#FAF3EA",
		coverTex: "paper",
		pal: {
			bg: "#FAF5EE",
			bg2: "#F1F3EC",
			accent: "#D9A7A0",
			deep: "#A8B5A2"
		},
		fonts: {
			d: "playfair",
			b: "quick",
			h: "patrick"
		},
		motifs: [
			"feet",
			"leaf",
			"heartLine",
			"balloon"
		],
		cover: (c) => [
			THREAD(120, 745, 230, "#D9A7A0", -34),
			THREAD(260, 560, 250, "#D9A7A0", -38),
			S("feet", 28, 830, 74, "#D9A7A0", void 0, 10),
			P(c.photos[0], 90, 720, 120, 120, "circle", { force: true }),
			P(c.photos[Math.floor(c.photos.length * .33)], 220, 560, 170, 170, "circle", { force: true }),
			P(c.photos[Math.floor(c.photos.length * .66)], 370, 340, 240, 240, "circle", { force: true }),
			P(c.photos[c.photos.length - 1], 440, 40, 320, 320, "circle", { force: true }),
			TF(c.title, 50, 60, 370, 260, 54, {
				font: "playfair",
				color: "#5A4438",
				lh: 1.18
			}),
			T(c.sub, 380, 880, 370, 40, {
				font: "quick",
				size: 22,
				weight: 500,
				color: "#9A8578",
				align: "right"
			})
		]
	}),
	t({
		id: "little-moments",
		name: "Little Moments",
		group: "Em bé",
		style: "white",
		mood: "Chín ô nhỏ, một ô kể tên",
		colors: ["trắng", "hồng"],
		coverBg: "#FFFFFF",
		rhythm: [
			4,
			1,
			3,
			1,
			2
		],
		fonts: {
			d: "quick",
			b: "quick"
		},
		pal: {
			bg2: "#FBF1EE",
			soft: "#A58F88"
		},
		cover: (c) => [
			...Array.from({ length: 9 }, (_, i) => {
				const x = 40 + i % 3 * 245, y = 90 + Math.floor(i / 3) * 245;
				if (i === 4) return null;
				return P(c.best[(i > 4 ? i - 1 : i) % Math.max(1, c.best.length)], x, y, 230, 230, "none", { force: true });
			}),
			R(285, 335, 230, 230, "#E8C4BD"),
			TF(c.title, 297, 350, 206, 200, 38, {
				font: "quick",
				weight: 700,
				color: "#6E443C",
				align: "center",
				valign: "middle"
			}),
			T(c.sub, 40, 870, 720, 40, {
				font: "quick",
				weight: 500,
				size: 22,
				color: "#A58F88"
			})
		]
	}),
	t({
		id: "con-gai-ba",
		name: "Con gái của Ba",
		group: "Em bé",
		style: "mag",
		mood: "Mạnh mẽ, dịu dàng",
		colors: ["xanh", "kem"],
		coverBg: "#2F4858",
		pal: {
			bg: "#F4F1EA",
			bg2: "#D8C7B0",
			accent: "#2F4858",
			deep: "#233642"
		},
		cover: (c, pick) => [
			P(pick(.62), 230, 0, 570, PAGE_H, "none", {
				ax: 1,
				ay: .42
			}),
			R(0, 0, 230, PAGE_H, "#2F4858"),
			TF(c.title.split(" ").join("\n"), 34, 60, 190, 620, 62, {
				font: "yeseva",
				color: "#F5EDE3",
				lh: 1.15
			}),
			LINE(36, 850, 90, "#E0B7A0", 4),
			T(c.sub, 36, 866, 180, 90, {
				size: 17,
				color: "#F5EDE3",
				lh: 1.5
			})
		]
	}),
	t({
		id: "thu-gui-con",
		name: "Những lá thư gửi con",
		group: "Em bé",
		style: "warm",
		mood: "Phong bì, tem và nét chữ",
		colors: ["kem", "đỏ"],
		coverBg: "#EFE2CE",
		coverTex: "paper",
		fonts: {
			d: "dancing",
			b: "lora",
			h: "dancing"
		},
		motifs: [
			"envelope",
			"heartLine",
			"bird"
		],
		rhythm: [
			1,
			2,
			1
		],
		cover: (c, pick) => [
			...Array.from({ length: 20 }, (_, i) => [R(i * 44 - 10, 0, 22, 26, i % 2 ? "#B85C50" : "#5F7486"), R(i * 44 - 10, 974, 22, 26, i % 2 ? "#B85C50" : "#5F7486")]).flat(),
			P(pick(.8), 520, 80, 220, 270, "stamp", {
				rot: 2,
				force: true
			}),
			S("postmark", 380, 120, 220, "#5A4438", void 0, -12, .5),
			TF(c.title, 80, 430, 640, 200, 84, {
				font: "dancing",
				weight: 700,
				color: "#5A4438",
				lh: 1.15
			}),
			LINE(80, 690, 560, "#A08F7C", 1.5),
			LINE(80, 750, 560, "#A08F7C", 1.5),
			LINE(80, 810, 360, "#A08F7C", 1.5),
			T(c.sub, 86, 706, 540, 40, {
				font: "dancing",
				size: 32,
				color: "#5A4438"
			})
		]
	}),
	t({
		id: "first-birthday",
		name: "First Birthday",
		group: "Em bé",
		style: "baby",
		mood: "Bóng bay, hoa giấy",
		colors: ["vàng", "hồng"],
		coverBg: "#F6DFA9",
		pal: {
			bg: "#FFF8E7",
			bg2: "#FBE9E4",
			accent: "#E39B84",
			deep: "#7FA39A"
		},
		motifs: [
			"cake",
			"balloon",
			"gift",
			"confetti",
			"star"
		],
		rhythm: [
			2,
			4,
			1,
			3
		],
		cover: (c, pick) => [
			S("confetti", 0, 0, 380, "#E39B84", "#7FA39A"),
			S("confetti", 420, 40, 380, "#FFFFFF", "#E39B84", 90),
			P(pick(1), 180, 170, 440, 440, "circle", { force: true }),
			S("balloons", 30, 330, 230, "#E39B84", "#7FA39A", -8),
			S("balloon", 580, 380, 190, "#D9796B", "#7FA39A", 8),
			S("cake", 300, 540, 200, "#FFFFFF", "#E39B84"),
			TF(c.title, 70, 780, 660, 130, 62, {
				font: "mali",
				weight: 700,
				color: "#6B4537",
				align: "center"
			}),
			T(c.sub, 70, 915, 660, 40, {
				font: "quick",
				weight: 500,
				size: 23,
				color: "#8A6552",
				align: "center"
			})
		]
	}),
	t({
		id: "tuoi-tho",
		name: "Tuổi thơ của con",
		group: "Em bé",
		style: "scrap",
		mood: "Tập vẽ ô ly",
		colors: ["xanh", "vàng"],
		coverBg: "#FDFBF4",
		coverTex: "grid",
		pal: {
			bg: "#F1EBDC",
			bg2: "#FDFBF4",
			accent: "#E07A5F",
			deep: "#6A9A8B"
		},
		motifs: [
			"sun",
			"house",
			"flower",
			"boat",
			"balloon"
		],
		fonts: {
			d: "mali",
			b: "patrick"
		},
		cover: (c, pick) => [
			S("sun", 590, 30, 170, "#F2B84B"),
			S("cloud", 60, 60, 150, "#BFD7DE"),
			P(pick(1.2), 100, 210, 600, 460, "torn", { rot: -1.5 }),
			S("house", 40, 580, 170, "#E07A5F", "#FDFBF4", -5),
			S("flower", 640, 620, 100, "#E6A4B4", "#F2B84B"),
			S("tulip", 560, 640, 110, "#E07A5F", "#6A9A8B"),
			TF(c.title, 70, 770, 660, 130, 62, {
				font: "mali",
				weight: 600,
				color: "#3F5E57",
				align: "center"
			}),
			S("scribble", 240, 745, 320, "#E07A5F")
		]
	}),
	t({
		id: "love-story",
		name: "Our Love Story",
		group: "Tình yêu",
		style: "film",
		mood: "Cuộn phim ngày yêu",
		colors: ["nâu", "cam"],
		coverBg: "#E9DDC7",
		coverTex: "paper",
		cover: (c) => [
			R(60, 0, 330, PAGE_H, "#241B15"),
			...Array.from({ length: 21 }, (_, k) => [R(70, 10 + k * 48, 18, 26, "#E9DDC7", { radius: 4 }), R(362, 10 + k * 48, 18, 26, "#E9DDC7", { radius: 4 })]).flat(),
			...[
				0,
				1,
				2,
				3
			].map((k) => P(c.best[k % Math.max(1, c.best.length)], 100, 18 + k * 244, 250, 230, "none", { force: k < 9 && !!c.best[k % Math.max(1, c.best.length)] && visible(ratio(c.best[k % c.best.length]), 250 / 230) > .6 })),
			TF(c.title.split(" ").join("\n"), 440, 240, 320, 420, 70, {
				font: "yeseva",
				color: "#3A2C22",
				lh: 1.15
			}),
			S("heart", 440, 160, 54, "#C8682F"),
			T(c.sub, 440, 850, 320, 90, {
				font: "mono",
				size: 18,
				color: "#7D6A55",
				lh: 1.6
			})
		]
	}),
	t({
		id: "chung-doi",
		name: "Ngày mình chung đôi",
		group: "Tình yêu",
		style: "wedding",
		mood: "Khung vòm, thư pháp",
		colors: ["kem", "vàng"],
		coverBg: "#F8F4EC",
		coverTex: "linen",
		cover: (c, pick) => [
			R(32, 32, 736, 936, void 0, {
				stroke: "#B99B6B",
				sw: 1.5
			}),
			R(44, 44, 712, 912, void 0, {
				stroke: "#B99B6B",
				sw: .8
			}),
			P(pick(.76), 210, 110, 380, 500, "arch", { force: true }),
			S("sprig", 90, 360, 190, "#7D8A76", void 0, -20),
			S("sprig", 520, 360, 190, "#7D8A76", void 0, 20),
			TF(c.title, 90, 670, 620, 150, 70, {
				font: "charm",
				weight: 700,
				color: "#4A3F36",
				align: "center",
				lh: 1.3
			}),
			T(c.sub, 90, 850, 620, 40, {
				font: "cormorant",
				size: 26,
				ls: 4,
				color: "#B99B6B",
				align: "center"
			})
		]
	}),
	t({
		id: "forever",
		name: "Forever Together",
		group: "Tình yêu",
		style: "luxe",
		mood: "Hai vòng tròn giao nhau",
		colors: ["xanh", "vàng"],
		coverBg: "#E4E7DF",
		pal: {
			bg: "#F7F7F2",
			bg2: "#E4E7DF",
			accent: "#8A9A80"
		},
		motifs: ["rings"],
		cover: (c) => [
			P(c.best[0], 70, 190, 390, 390, "circle", { force: true }),
			P(c.best[1] ?? c.best[0], 340, 190, 390, 390, "circle", {
				force: true,
				opacity: .92
			}),
			R(70, 190, 390, 390, void 0, {
				shape: "ellipse",
				stroke: G,
				sw: 2
			}),
			R(340, 190, 390, 390, void 0, {
				shape: "ellipse",
				stroke: G,
				sw: 2
			}),
			TF(c.title, 80, 680, 640, 140, 64, {
				font: "cormorant",
				weight: 500,
				italic: true,
				color: "#3D463A",
				align: "center"
			}),
			T(c.sub, 80, 840, 640, 40, {
				size: 19,
				ls: 3,
				color: "#74806F",
				align: "center"
			})
		]
	}),
	t({
		id: "wedding-memories",
		name: "Wedding Memories",
		group: "Tình yêu",
		style: "wedding",
		mood: "Biên tập, trang nhã",
		colors: ["trắng", "nâu"],
		coverBg: "#FFFFFF",
		fonts: {
			d: "cormorant",
			b: "cormorant",
			h: "cormorant"
		},
		pal: {
			bg: "#FFFFFF",
			bg2: "#F5F1EB",
			accent: "#9C8A74"
		},
		rhythm: [
			1,
			2,
			1,
			3,
			1,
			1
		],
		cover: (c, pick) => [
			P(pick(1.28), 0, 0, 800, 625, "none", { ay: 0 }),
			LINE(60, 690, 680, "#9C8A74", 1),
			TF(c.title, 60, 706, 680, 130, 60, {
				font: "cormorant",
				weight: 500,
				upper: true,
				ls: 5,
				color: "#3B332D",
				align: "center",
				valign: "middle"
			}),
			LINE(60, 852, 680, "#9C8A74", 1),
			T(c.sub, 60, 875, 680, 40, {
				font: "cormorant",
				size: 26,
				italic: true,
				color: "#9C8A74",
				align: "center"
			})
		]
	}),
	t({
		id: "hai-chung-ta",
		name: "Hành trình của hai chúng ta",
		group: "Tình yêu",
		style: "travel",
		mood: "Hai điểm, một con đường",
		colors: ["xanh", "cam"],
		coverBg: "#DCE4DD",
		coverTex: "grid",
		motifs: [
			"pin",
			"heart",
			"plane",
			"compass"
		],
		pal: { bg: "#F2F1E9" },
		cover: (c) => [
			P(c.best[0], 50, 520, 320, 260, "mat", { rot: -4 }),
			P(c.best[1] ?? c.best[0], 430, 90, 320, 260, "mat", { rot: 4 }),
			THREAD(250, 480, 200, "#C9784E", -52),
			THREAD(330, 400, 180, "#C9784E", -20),
			S("pin", 180, 420, 84, "#4F6B5B", "#fff"),
			S("heart", 470, 330, 72, "#C9784E"),
			TF(c.title, 60, 90, 340, 270, 54, {
				font: "oswald",
				weight: 600,
				upper: true,
				color: "#33433A",
				lh: 1.22
			}),
			T(c.sub, 400, 850, 350, 60, {
				font: "patrick",
				size: 30,
				color: "#4F6B5B",
				align: "right"
			})
		]
	}),
	t({
		id: "lets-travel",
		name: "Let's Travel Together",
		group: "Du lịch",
		style: "travel",
		mood: "Áp phích du lịch cổ điển",
		colors: ["cam", "xanh"],
		coverBg: "#E9B872",
		pal: {
			bg: "#FBF3E4",
			bg2: "#E9D3AE",
			accent: "#C65D3B",
			deep: "#2F5D62"
		},
		fonts: { d: "yeseva" },
		cover: (c, pick) => [
			R(150, 170, 500, 500, "#F6DDA8", { shape: "ellipse" }),
			P(pick(1), 180, 200, 440, 440, "circle", { force: true }),
			S("mountain", -60, 480, 520, "#C65D3B", "#FBF3E4"),
			S("mountain", 330, 520, 520, "#2F5D62", "#FBF3E4"),
			R(0, 935, 800, 65, "#2F5D62"),
			S("plane", 590, 70, 120, "#2F5D62"),
			TF(c.title, 50, 50, 540, 130, 62, {
				font: "yeseva",
				color: "#6B2F1C",
				lh: 1.1
			}),
			T(c.sub, 60, 948, 680, 40, {
				font: "oswald",
				size: 24,
				upper: true,
				ls: 3,
				color: "#FBF3E4",
				align: "center"
			})
		]
	}),
	t({
		id: "adventure",
		name: "Family Adventure",
		group: "Du lịch",
		style: "travel",
		mood: "Huy hiệu rừng thông",
		colors: ["xanh"],
		coverBg: "#3F5A4A",
		pal: {
			bg: "#EFEBDD",
			bg2: "#CBD5C3",
			accent: "#D98E4A",
			deep: "#3F5A4A"
		},
		motifs: [
			"pine",
			"mountain",
			"compass",
			"sun"
		],
		rhythm: [
			1,
			3,
			2,
			4,
			1
		],
		cover: (c, pick) => [
			R(170, 90, 460, 460, void 0, {
				shape: "ellipse",
				stroke: "#EFEBDD",
				sw: 4
			}),
			R(186, 106, 428, 428, void 0, {
				shape: "ellipse",
				stroke: "#D98E4A",
				sw: 2
			}),
			P(pick(1), 200, 120, 400, 400, "circle", { force: true }),
			S("mountain", 40, 660, 420, "#567463", "#EFEBDD"),
			S("mountain", 360, 640, 460, "#4A6756", "#EFEBDD"),
			...[
				0,
				1,
				2,
				3,
				4,
				5
			].map((i) => S("pine", -20 + i * 145, 800 + i % 2 * 26, 170, i % 2 ? "#2C4236" : "#35503F", "#2C4236")),
			TF(c.title, 60, 575, 680, 120, 72, {
				font: "oswald",
				weight: 600,
				upper: true,
				ls: 2,
				color: "#EFEBDD",
				align: "center",
				lh: 1.18
			}),
			T(c.sub, 60, 700, 680, 40, {
				font: "patrick",
				size: 28,
				color: "#F0C48C",
				align: "center"
			})
		]
	}),
	t({
		id: "summer",
		name: "Our Summer",
		group: "Du lịch",
		style: "travel",
		mood: "Dù sọc và sóng biển",
		colors: ["xanh", "trắng"],
		coverBg: "#F7F3EA",
		pal: {
			bg: "#F7F9F8",
			bg2: "#CFE3E4",
			accent: "#E08E79",
			ink: "#27505A",
			deep: "#3C7A86"
		},
		fonts: {
			d: "quick",
			b: "quick",
			h: "patrick"
		},
		motifs: [
			"wave",
			"shell",
			"sun",
			"boat"
		],
		cover: (c, pick) => [
			...Array.from({ length: 10 }, (_, i) => R(i * 80, 0, 80, 330, i % 2 ? "#FFFFFF" : "#E08E79")),
			P(pick(1.15), 90, 130, 620, 520, "mat", { ay: 0 }),
			TF(c.title, 70, 690, 660, 110, 70, {
				font: "quick",
				weight: 700,
				color: "#27505A",
				align: "center"
			}),
			T(c.sub, 70, 805, 660, 40, {
				font: "quick",
				weight: 500,
				size: 24,
				color: "#3C7A86",
				align: "center"
			}),
			...[
				0,
				1,
				2,
				3
			].map((i) => S("wave", i * 210 - 20, 830, 215, "#3C7A86"))
		]
	}),
	t({
		id: "noi-da-qua",
		name: "Những nơi nhà mình đã đi qua",
		group: "Du lịch",
		style: "travel",
		mood: "Chồng bưu thiếp",
		colors: ["kem", "đỏ"],
		coverBg: "#EADFCB",
		coverTex: "paper",
		motifs: [
			"postmark",
			"pin",
			"suitcase",
			"boat"
		],
		rhythm: [
			2,
			2,
			1,
			3
		],
		pal: {
			bg: "#F6F0E4",
			accent: "#A9483D"
		},
		cover: (c) => [
			P(c.best[2] ?? c.best[0], 140, 90, 560, 380, "stamp", { rot: 7 }),
			P(c.best[1] ?? c.best[0], 90, 150, 580, 400, "stamp", { rot: -5 }),
			P(c.best[0], 120, 230, 560, 400, "stamp", { rot: 1.5 }),
			S("postmark", 520, 470, 220, "#A9483D", void 0, -12, .75),
			TF(c.title, 70, 720, 660, 160, 60, {
				font: "lora",
				weight: 600,
				italic: true,
				color: "#4A3428",
				lh: 1.2
			}),
			T(c.sub, 70, 890, 660, 40, {
				font: "mono",
				size: 18,
				color: "#A9483D"
			})
		]
	}),
	t({
		id: "passport",
		name: "Travel Passport",
		group: "Du lịch",
		style: "travel",
		mood: "Hộ chiếu ép kim",
		colors: ["đỏ", "vàng"],
		coverBg: "#6B2A2F",
		coverTex: "linen",
		pal: {
			bg: "#F3ECDD",
			bg2: "#E2D3BC",
			accent: "#6B2A2F",
			deep: "#3E4F5C"
		},
		fonts: {
			d: "prata",
			b: "mono",
			h: "mono"
		},
		motifs: [
			"postmark",
			"plane",
			"compass"
		],
		rhythm: [
			1,
			2,
			3,
			1
		],
		cover: (c, pick) => [
			T("HỘ CHIẾU KỶ NIỆM", 80, 90, 640, 60, {
				font: "prata",
				size: 36,
				ls: 5,
				color: "#D8B878",
				align: "center"
			}),
			S("compass", 260, 200, 280, "#D8B878", "#D8B878"),
			TF(c.title, 90, 530, 620, 130, 50, {
				font: "prata",
				color: "#D8B878",
				align: "center"
			}),
			P(pick(.78), 90, 710, 170, 218, "mat", { force: true }),
			T([
				c.names,
				c.place,
				c.dates
			].filter(Boolean).join("\n"), 300, 730, 420, 180, {
				font: "mono",
				size: 19,
				color: "#E7CFA0",
				lh: 1.8
			})
		]
	}),
	t({
		id: "tet",
		name: "Tết nhà mình",
		group: "Kỷ niệm",
		style: "scrap",
		mood: "Bao lì xì, cành đào",
		colors: ["đỏ", "vàng"],
		coverBg: "#A83232",
		pal: {
			bg: "#F6E3D3",
			bg2: "#FFF6EA",
			accent: "#A83232",
			deep: "#C6963C",
			ink: "#5B2420",
			soft: "#8E5347"
		},
		fonts: {
			d: "charm",
			b: "lora",
			h: "charm"
		},
		motifs: [
			"peach",
			"apricot",
			"lantern",
			"chung",
			"lixi"
		],
		cover: (c, pick) => [
			R(40, 40, 720, 920, void 0, {
				stroke: "#E8C274",
				sw: 3
			}),
			R(0, 0, 800, 210, "#8F2727"),
			LINE(0, 208, 800, "#E8C274", 3),
			P(pick(1), 215, 190, 370, 370, "circle", { force: true }),
			R(205, 180, 390, 390, void 0, {
				shape: "ellipse",
				stroke: "#E8C274",
				sw: 5
			}),
			S("branch", 500, 20, 280, "#F2B5B0", "#E8C274"),
			S("branch", 34, 740, 220, "#F2B5B0", "#E8C274", 180),
			S("lantern", 80, 40, 130, "#D94F3D", "#E8C274"),
			TF(c.title, 130, 605, 540, 150, 86, {
				font: "charm",
				weight: 700,
				color: "#F5DCA0",
				align: "center",
				lh: 1.3
			}),
			T(c.sub, 130, 770, 540, 40, {
				font: "lora",
				size: 24,
				color: "#F5DCA0",
				align: "center"
			})
		]
	}),
	t({
		id: "christmas",
		name: "Merry Christmas",
		group: "Kỷ niệm",
		style: "warm",
		mood: "Quả châu treo cành thông",
		colors: ["xanh", "đỏ"],
		coverBg: "#24433A",
		pal: {
			bg: "#F4EFE6",
			bg2: "#E4EAE2",
			accent: "#B5473C",
			ink: "#24433A",
			soft: "#6F8078"
		},
		motifs: [
			"snow",
			"xmas",
			"bell",
			"gift"
		],
		rhythm: [
			3,
			2,
			1,
			4
		],
		cover: (c, pick) => [
			...[
				[
					60,
					90,
					60
				],
				[
					680,
					160,
					44
				],
				[
					120,
					520,
					40
				],
				[
					640,
					600,
					64
				],
				[
					40,
					760,
					50
				],
				[
					700,
					820,
					36
				]
			].map(([x, y, s]) => S("snow", x, y, s, "#DCE6E0", void 0, 0, .7)),
			R(398, 0, 4, 170, G),
			P(pick(1), 200, 200, 400, 400, "circle", { force: true }),
			R(190, 190, 420, 420, void 0, {
				shape: "ellipse",
				stroke: G,
				sw: 6
			}),
			R(370, 160, 60, 40, G, { radius: 6 }),
			S("bow", 320, 70, 160, "#B5473C", "#8F342B"),
			TF(c.title, 80, 690, 640, 150, 74, {
				font: "playfair",
				italic: true,
				color: "#F5EDE3",
				align: "center"
			}),
			T(c.sub, 80, 860, 640, 40, {
				font: "lora",
				size: 24,
				color: G,
				align: "center"
			})
		]
	}),
	t({
		id: "year",
		name: "A Year to Remember",
		group: "Kỷ niệm",
		style: "mag",
		mood: "Bốn mùa, một con số",
		colors: ["kem", "đỏ"],
		coverBg: "#F6F2EC",
		rhythm: [
			4,
			1,
			3,
			2,
			1
		],
		cover: (c) => {
			const y = (c.photos[c.photos.length - 1]?.takenAt || "").slice(0, 4) || "2026";
			const q = [
				0,
				1,
				2,
				3
			].map((k) => c.best[Math.floor((k + .5) / 4 * c.best.length)]);
			return [
				T(y.slice(0, 2), 40, 20, 560, 380, {
					font: "yeseva",
					size: 330,
					color: "#B65A44",
					lh: 1.05
				}),
				T(y.slice(2), 200, 610, 560, 380, {
					font: "yeseva",
					size: 330,
					color: "#38443B",
					lh: 1.05,
					align: "right"
				}),
				...q.map((p, k) => P(p, 50 + k * 178, 400, 166, 230, "none", { force: true })),
				TF(c.title, 545, 90, 215, 250, 38, {
					font: "viet",
					weight: 600,
					color: "#292724",
					lh: 1.25
				}),
				T(c.sub, 50, 900, 300, 60, {
					size: 18,
					weight: 600,
					color: "#6E675F"
				})
			];
		}
	}),
	t({
		id: "nam-xua",
		name: "Ngày này năm xưa",
		group: "Kỷ niệm",
		style: "film",
		mood: "Tờ lịch bóc",
		colors: ["đỏ", "trắng"],
		coverBg: "#D9CDB8",
		coverTex: "paper",
		pal: { accent: "#B23A2E" },
		rhythm: [
			1,
			2,
			1,
			3
		],
		cover: (c, pick) => {
			const d = c.photos[0]?.takenAt || "";
			return [
				R(110, 80, 580, 850, "#8A7A64", {
					rot: 1.5,
					opacity: .35
				}),
				R(100, 70, 600, 850, "#FFFDF8"),
				R(100, 70, 600, 110, "#B23A2E"),
				...[
					0,
					1,
					2,
					3,
					4
				].map((i) => R(170 + i * 110, 52, 14, 46, "#4B4036", { radius: 7 })),
				T(d ? `THÁNG ${Number(d.slice(5, 7))}` : "KỶ NIỆM", 100, 112, 600, 50, {
					font: "oswald",
					size: 34,
					ls: 6,
					color: "#fff",
					align: "center"
				}),
				T(d ? String(Number(d.slice(8, 10))) : "♥", 100, 180, 600, 250, {
					font: "yeseva",
					size: 220,
					color: "#B23A2E",
					align: "center",
					lh: 1.1
				}),
				P(pick(1.5), 150, 440, 500, 300, "none", {}),
				TF(c.title, 130, 765, 540, 80, 40, {
					font: "lora",
					weight: 600,
					color: "#3A2C22",
					align: "center"
				}),
				T(c.sub, 130, 855, 540, 40, {
					font: "mono",
					size: 18,
					color: "#7D6A55",
					align: "center"
				})
			];
		}
	}),
	t({
		id: "legacy",
		name: "Our Family Legacy",
		group: "Kỷ niệm",
		style: "luxe",
		mood: "Gia phả bằng hình ảnh",
		colors: ["xanh", "vàng"],
		coverBg: "#2C3A33",
		coverTex: "linen",
		pal: {
			bg: "#F6F1E6",
			bg2: "#E9E0CD",
			accent: "#A8894F",
			ink: "#2C3A33"
		},
		fonts: {
			d: "prata",
			h: "charm"
		},
		motifs: ["tree"],
		rhythm: [
			1,
			2,
			3,
			1,
			4
		],
		cover: (c, pick) => [
			R(40, 40, 720, 920, void 0, {
				stroke: "#C9A968",
				sw: 3
			}),
			R(56, 56, 688, 888, void 0, {
				stroke: "#C9A968",
				sw: 1
			}),
			...[
				[56, 56],
				[704, 56],
				[56, 904],
				[704, 904]
			].map(([x, y]) => S("flower", x, y, 40, "#C9A968", "#2C3A33")),
			P(pick(.8), 250, 130, 300, 390, "circle", { force: true }),
			R(238, 118, 324, 414, void 0, {
				shape: "ellipse",
				stroke: "#C9A968",
				sw: 3
			}),
			S("tree", 345, 560, 110, "#C9A968", "#C9A968"),
			TF(c.title, 100, 690, 600, 130, 52, {
				font: "prata",
				color: "#E4CC96",
				align: "center"
			}),
			T(c.sub, 100, 845, 600, 40, {
				font: "cormorant",
				size: 26,
				ls: 3,
				color: "#C9A968",
				align: "center"
			})
		]
	})
];
Object.fromEntries(TEMPLATES.map((x) => [x.id, x]));
[...new Set(TEMPLATES.flatMap((x) => x.colors))];
// src/themes/suggest.ts
/** Chấm điểm mẫu theo chính bộ ảnh: chủ đề, tuổi, địa điểm, hướng ảnh. */
function suggestTemplates(a, photos) {
	const t = (a.title + " " + a.tags.join(" ") + " " + (a.place ?? "")).toLowerCase(), u = plain(t), land = photos.filter((p) => ratio(p) > 1.1).length / Math.max(1, photos.length);
	const has = (r) => r.test(t) || r.test(u);
	return TEMPLATES.map((x) => {
		let s = 0;
		if (a.childId && x.group === "Em bé") s += 5;
		if (a.childId && x.id === "khon-lon") s += 1;
		if (!a.childId && /\bbe [a-z]/.test(u) && x.group === "Em bé") s += 4;
		if (has(/cưới|chung đôi|wedding|dam cuoi|cuoi hoi|an hoi/) && x.group === "Tình yêu") s += 5;
		if (has(/tình|yêu|hẹn|tinh yeu/) && x.group === "Tình yêu") s += 3;
		if ((a.place || has(/du lịch|chuyến|biển|núi/) || TRAVEL.test(u)) && x.group === "Du lịch") s += 4;
		if (has(/tết|\btet\b/) && x.id === "tet") s += 9;
		if (has(/giáng sinh|giang sinh|noel|christmas/) && x.id === "christmas") s += 9;
		if (has(/sinh nhật|sinh nhat|birthday/) && x.id === "first-birthday") s += 7;
		if (has(/biển|hè|summer|\bbien\b/) && x.id === "summer") s += 4;
		if (has(/nội|ngoại|gia đình|nhà|ben noi|ben ngoai|gia dinh/) && x.group === "Gia đình") s += 3;
		if (has(/tổng kết|năm/) && x.id === "year") s += 3;
		if (land > .6 && [
			"cinema",
			"travel",
			"mag"
		].includes(x.style)) s += 1;
		if (land < .4 && [
			"white",
			"wedding",
			"baby"
		].includes(x.style)) s += 1;
		if (x.group === "Gia đình") s += .5;
		return {
			id: x.id,
			s
		};
	}).sort((p, q) => q.s - p.s).slice(0, 3).map((x) => x.id);
}
export { SOURCE_LABEL, TRAVEL, addDays, albumFolder, childFor, clusterEvents, dHash, dateFromFolder, dateFromText, epochToLocal, fmtDate, fmtRange, hamming, minutesBetween, parseExifDate, parseOffset, plain, readExif, resolveTaken, sha256Hex, similarGroups, suggestCover, suggestTemplates, tagsFor, tidyName, todayYmd, validYmd, writeFromTemplate, ymd };
