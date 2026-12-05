const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const COOKIE = "mkads_session";
const DAY = 86400;

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...extra } });
}
function hostFromOrigin(value) {
  try { return new URL(value).hostname.toLowerCase(); } catch { return ""; }
}
function corsHeaders(origin) {
  return origin ? {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers": "content-type",
    "vary": "Origin"
  } : {};
}
async function sign(value, secret) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function makeSession(env) {
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 8 * 60 * 60 }));
  return payload + "." + await sign(payload, env.SESSION_SECRET);
}
async function validSession(request, env) {
  const raw = request.headers.get("cookie") || "";
  const token = raw.split(";").map(x => x.trim()).find(x => x.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
  if (!token || !env.SESSION_SECRET) return false;
  const [payload, signature] = token.split(".");
  if (!payload || !signature || await sign(payload, env.SESSION_SECRET) !== signature) return false;
  try { return JSON.parse(atob(payload)).exp > Date.now() / 1000; } catch { return false; }
}
async function requireAdmin(request, env) {
  return validSession(request, env);
}
async function siteForOrigin(env, slug, origin) {
  if (!slug || !origin) return null;
  const row = await env.DB.prepare("SELECT id, slug, domain FROM sites WHERE slug = ?").bind(slug).first();
  if (!row) return null;
  return hostFromOrigin(origin) === String(row.domain).toLowerCase() ? row : null;
}
function safeUrl(value) {
  try { const u = new URL(value); return ["https:", "http:"].includes(u.protocol) ? u.href : ""; } catch { return ""; }
}
async function recordEvent(env, adId, placementId, type) {
  await env.DB.prepare("INSERT INTO events (ad_id, placement_id, event_type, created_at) VALUES (?, ?, ?, ?)")
    .bind(adId, placementId, type, new Date().toISOString()).run();
}
async function route(request, env) {
  if (!env.DB || !env.MEDIA) return json({ error: "Backend no configurado: faltan DB o MEDIA." }, 503);
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/?/, "");
  const method = request.method;
  const origin = request.headers.get("origin") || "";\n  const navigationOrigin = origin || request.headers.get("referer") || "";

  if (method === "OPTIONS") return new Response(null, { status: 204, headers: { ...corsHeaders(origin), "access-control-max-age": "600" } });

  if (path === "admin/login" && method === "POST") {
    if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD || !env.SESSION_SECRET) return json({ error: "Faltan secretos de administración en Cloudflare." }, 503);
    const body = await request.json().catch(() => ({}));
    if (body.email !== env.ADMIN_EMAIL || body.password !== env.ADMIN_PASSWORD) return json({ error: "Credenciales incorrectas." }, 401);
    const token = await makeSession(env);
    return json({ ok: true }, 200, { "set-cookie": COOKIE + "=" + token + "; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=" + (8 * 60 * 60) });
  }

  if (path === "admin/logout" && method === "POST") {
    return json({ ok: true }, 200, { "set-cookie": COOKIE + "=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0" });
  }

  if (path === "admin/me" && method === "GET") {
    return validSession(request, env) ? json({ authenticated: true }) : json({ authenticated: false }, 401);
  }

  if (path === "serve" && method === "GET") {
    const site = await siteForOrigin(env, url.searchParams.get("site"), origin);
    if (!site) return json({ error: "Sitio no autorizado." }, 403, corsHeaders(origin));
    const placement = await env.DB.prepare("SELECT id FROM placements WHERE site_id = ? AND slug = ?")
      .bind(site.id, url.searchParams.get("placement") || "default").first();
    if (!placement) return json({ ad: null }, 200, corsHeaders(origin));
    const ad = await env.DB.prepare(`
      SELECT a.id, a.title, a.description, a.click_url, a.image_key
      FROM ads a JOIN ad_targets t ON t.ad_id = a.id
      WHERE t.placement_id = ? AND a.status = 'active'
        AND (a.starts_at IS NULL OR a.starts_at <= ?)
        AND (a.ends_at IS NULL OR a.ends_at >= ?)
      ORDER BY RANDOM() LIMIT 1
    `).bind(placement.id, new Date().toISOString(), new Date().toISOString()).first();
    if (!ad) return json({ ad: null }, 200, corsHeaders(origin));
    await recordEvent(env, ad.id, placement.id, "impression");
    return json({ ad: { id: ad.id, title: ad.title, description: ad.description, image: new URL("/api/media/" + ad.id, url.origin).href, click: new URL("/api/click/" + ad.id + "?site=" + encodeURIComponent(site.slug) + "&placement=" + encodeURIComponent(placement.id), url.origin).href } }, 200, { ...corsHeaders(origin), "cache-control": "no-store" });
  }

  if (path.startsWith("media/") && method === "GET") {
    const id = path.slice(6);
    const row = await env.DB.prepare("SELECT image_key FROM ads WHERE id = ? AND status = 'active'").bind(id).first();
    if (!row) return new Response("Not found", { status: 404 });
    const object = await env.MEDIA.getWithMetadata(row.image_key, { type: "arrayBuffer" });
    if (!object?.value) return new Response("Not found", { status: 404 });
    return new Response(object.value, { headers: { "content-type": object.metadata?.contentType || "application/octet-stream", "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" } });
  }

  if (path.startsWith("click/") && method === "GET") {
    const id = path.slice(6);
    const site = await siteForOrigin(env, url.searchParams.get("site"), navigationOrigin);
    if (!site) return new Response("Sitio no autorizado", { status: 403 });
    const placementId = url.searchParams.get("placement");
    const row = await env.DB.prepare(`
      SELECT a.click_url FROM ads a JOIN ad_targets t ON t.ad_id = a.id
      JOIN placements p ON p.id = t.placement_id
      WHERE a.id = ? AND p.id = ? AND p.site_id = ? AND a.status = 'active'
    `).bind(id, placementId, site.id).first();
    if (!row) return new Response("Anuncio no disponible", { status: 404 });
    await recordEvent(env, id, placementId, "click");
    return Response.redirect(row.click_url, 302);
  }

  if (path.startsWith("admin/")) {
    if (!(await requireAdmin(request, env))) return json({ error: "Sesión no válida." }, 401);
    if (path === "admin/data" && method === "GET") {
      const [ads, sites, placements, stats] = await Promise.all([
        env.DB.prepare("SELECT a.*, (SELECT COUNT(*) FROM events e WHERE e.ad_id=a.id AND e.event_type='impression') impressions, (SELECT COUNT(*) FROM events e WHERE e.ad_id=a.id AND e.event_type='click') clicks FROM ads a ORDER BY a.created_at DESC").all(),
        env.DB.prepare("SELECT * FROM sites ORDER BY created_at DESC").all(),
        env.DB.prepare("SELECT p.*, s.slug site_slug, s.domain FROM placements p JOIN sites s ON s.id=p.site_id ORDER BY p.created_at DESC").all(),
        env.DB.prepare("SELECT SUM(event_type='impression') impressions, SUM(event_type='click') clicks FROM events").first()
      ]);
      return json({ ads: ads.results, sites: sites.results, placements: placements.results, stats: stats || { impressions: 0, clicks: 0 } });
    }
    if (path === "admin/sites" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const slug = String(body.slug || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
      const domain = String(body.domain || "").toLowerCase().trim();
      const label = String(body.placement || "Principal").trim().slice(0, 60);
      const placementSlug = String(body.placementSlug || "default").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 30) || "default";
      if (!slug || !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(domain)) return json({ error: "Indica un identificador y un dominio válido." }, 400);
      const siteId = crypto.randomUUID();
      const placementId = crypto.randomUUID();
      try {
        await env.DB.batch([
          env.DB.prepare("INSERT INTO sites (id, slug, domain, created_at) VALUES (?, ?, ?, ?)").bind(siteId, slug, domain, new Date().toISOString()),
          env.DB.prepare("INSERT INTO placements (id, site_id, slug, label, created_at) VALUES (?, ?, ?, ?, ?)").bind(placementId, siteId, placementSlug, label, new Date().toISOString())
        ]);
      } catch { return json({ error: "No se pudo registrar. Comprueba que el identificador no esté repetido." }, 409); }
      return json({ ok: true, siteId, placementId }, 201);
    }
    if (path === "admin/ads" && method === "POST") {
      const form = await request.formData();
      const image = form.get("image");
      const title = String(form.get("title") || "").trim().slice(0, 100);
      const description = String(form.get("description") || "").trim().slice(0, 240);
      const advertiser = String(form.get("advertiser") || "").trim().slice(0, 100);
      const clickUrl = safeUrl(String(form.get("clickUrl") || ""));
      const placementId = String(form.get("placementId") || "");
      const startsAt = String(form.get("startsAt") || "") || null;
      const endsAt = String(form.get("endsAt") || "") || null;
      if (!title || !advertiser || !clickUrl || !placementId || !(image instanceof File)) return json({ error: "Completa los campos y adjunta una imagen." }, 400);
      if (!["image/jpeg", "image/png", "image/webp"].includes(image.type) || image.size > 4 * 1024 * 1024) return json({ error: "La imagen debe ser JPG, PNG o WebP de hasta 4 MB." }, 400);
      const placement = await env.DB.prepare("SELECT id FROM placements WHERE id=?").bind(placementId).first();
      if (!placement) return json({ error: "Espacio publicitario no válido." }, 400);
      const id = crypto.randomUUID();
      const key = "ads/" + id;
      await env.MEDIA.put(key, await image.arrayBuffer(), { metadata: { contentType: image.type } });
      try {
        await env.DB.batch([
          env.DB.prepare("INSERT INTO ads (id, advertiser, title, description, click_url, image_key, status, starts_at, ends_at, created_at) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)")
            .bind(id, advertiser, title, description, clickUrl, key, startsAt, endsAt, new Date().toISOString()),
          env.DB.prepare("INSERT INTO ad_targets (ad_id, placement_id) VALUES (?, ?)").bind(id, placementId)
        ]);
      } catch (error) { await env.MEDIA.delete(key); throw error; }
      return json({ ok: true, id }, 201);
    }
    const match = path.match(/^admin\/ads\/([a-f0-9-]+)$/i);
    if (match && method === "PATCH") {
      const body = await request.json().catch(() => ({}));
      if (!["active", "paused"].includes(body.status)) return json({ error: "Estado no válido." }, 400);
      await env.DB.prepare("UPDATE ads SET status=? WHERE id=?").bind(body.status, match[1]).run();
      return json({ ok: true });
    }
    if (match && method === "DELETE") {
      const row = await env.DB.prepare("SELECT image_key FROM ads WHERE id=?").bind(match[1]).first();
      if (!row) return json({ error: "Anuncio no encontrado." }, 404);
      await env.DB.prepare("DELETE FROM ads WHERE id=?").bind(match[1]).run();
      await env.MEDIA.delete(row.image_key);
      return json({ ok: true });
    }
  }
  return json({ error: "Ruta no encontrada." }, 404);
}
export async function onRequest(context) {
  try { return await route(context.request, context.env); }
  catch (error) { console.error("MK ADS API error", error); return json({ error: "Error interno del servidor." }, 500); }
}
