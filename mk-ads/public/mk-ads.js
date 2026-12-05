(() => {
  const script = document.currentScript;
  if (!script) return;
  const apiBase = new URL(script.src).origin;
  const site = script.dataset.site;
  const placement = script.dataset.placement || "default";
  const target = document.getElementById(script.dataset.target || "mk-ad-slot");
  if (!site || !target) return;

  const styles = document.createElement("style");
  styles.textContent = ".mkads-card{display:block;max-width:100%;overflow:hidden;border-radius:12px;text-decoration:none;color:inherit;background:#0b1422;font:14px/1.45 Arial,sans-serif;box-shadow:0 8px 28px #0002}.mkads-card img{display:block;width:100%;height:auto;object-fit:cover}.mkads-copy{padding:10px 12px}.mkads-copy strong{display:block;font-size:14px}.mkads-copy span{display:block;opacity:.78;margin-top:3px;font-size:12px}.mkads-label{font:10px/1.2 Arial,sans-serif;letter-spacing:.12em;color:#6b7280;margin:0 0 6px 2px;text-transform:uppercase}";
  document.head.appendChild(styles);

  fetch(apiBase + "/api/serve?site=" + encodeURIComponent(site) + "&placement=" + encodeURIComponent(placement), { mode: "cors", credentials: "omit" })
    .then(response => response.ok ? response.json() : null)
    .then(result => {
      if (!result || !result.ad) return;
      const ad = result.ad;
      const link = document.createElement("a");
      link.className = "mkads-card";
      link.href = ad.click;
      link.target = "_blank";
      link.rel = "sponsored noopener noreferrer";\n      link.referrerPolicy = "strict-origin-when-cross-origin";
      link.setAttribute("aria-label", "Publicidad: " + ad.title);
      const label = document.createElement("div");
      label.className = "mkads-label";
      label.textContent = "Publicidad";
      const image = document.createElement("img");
      image.src = ad.image;
      image.alt = ad.title;
      image.loading = "lazy";
      const copy = document.createElement("div");
      copy.className = "mkads-copy";
      const title = document.createElement("strong");
      title.textContent = ad.title;
      copy.appendChild(title);
      if (ad.description) {
        const description = document.createElement("span");
        description.textContent = ad.description;
        copy.appendChild(description);
      }
      link.append(image, copy);
      target.replaceChildren(label, link);
    })
    .catch(() => { /* El sitio anfitrión sigue funcionando si la red no responde. */ });
})();