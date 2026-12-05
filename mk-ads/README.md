# MK ADS SYSTEM

Red publicitaria de MK Design Studio. Este proyecto se añade en `/mk-ads` para no reemplazar la página original del repositorio.

## Arquitectura

- Cloudflare Pages + Pages Functions: interfaz y API.
- D1: anunciantes, campañas, sitios, espacios y eventos.
- Workers KV: imágenes de los anuncios.
- Sesión administrativa: cookie HttpOnly firmada en el servidor.

## Configuración en Cloudflare Pages

El proyecto Pages `mk-ads-system` ya está creado y conectado al repositorio. Está configurado con raíz `mk-ads`, salida `public`, D1 `DB` y KV `MEDIA`.

- Root directory: `mk-ads`
- Build command: vacío
- Build output directory: `public`

La base D1 y el namespace Workers KV ya están creados y enlazados en producción y preview.

Bindings del proyecto Pages:
- D1 binding: `DB` → tu base de datos.
- Workers KV binding: `MEDIA` → namespace `MK ADS Media`.

Falta configurar estos secretos de entorno en Production y Preview desde Settings → Variables and Secrets:
- `ADMIN_EMAIL`: correo del administrador (`kervensmilon65@gmail.com`).
- `ADMIN_PASSWORD`: contraseña larga y única, guardada como Secret.
- `SESSION_SECRET`: secreto aleatorio de al menos 32 bytes, guardado como Secret.

No guardes contraseñas ni claves privadas en el repositorio. No reutilices el PIN de la página anterior.

## Primer uso

1. Abre `/admin.html` del proyecto Pages.
2. Inicia sesión con los secretos configurados.
3. Registra cada sitio con su dominio y el identificador que usarás en el código de inserción.
4. Crea campañas y asígnalas a un espacio.
5. Copia el snippet generado en el sitio asociado.

## Código de inserción

```html
<div id="mk-ad-slot"></div>
<script async src="https://TU-PROYECTO.pages.dev/mk-ads.js"
  data-site="identificador-del-sitio"
  data-placement="default"
  data-target="mk-ad-slot"></script>
```

El dominio debe coincidir exactamente con el dominio registrado para el sitio. El endpoint público no acepta cualquier origen.

## Estado

El código de la aplicación y el esquema se preparan en este repositorio. La conexión de recursos, secretos y publicación requiere acceso a la cuenta Cloudflare del propietario y debe hacerse allí. No se ha desplegado ni se ha cambiado la página pública original.
\n\n## Estado de conexión\n\nCloudflare Pages, D1 y Workers KV están creados y enlazados. El despliegue de preview se genera desde la rama feature/mk-ads-network; la publicación de producción se realiza desde main. La autenticación queda deshabilitada hasta añadir `ADMIN_PASSWORD` y `SESSION_SECRET` como secretos en los entornos Production y Preview.\n