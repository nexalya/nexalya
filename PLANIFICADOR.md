# Planificador de Nexalya

Pestaña **Planificador** de cada cliente: calendario mes/semana/cola con
miniaturas, compositor de Reel, Post, Carrusel e Historia con vista previa,
aprobación y publicación automática en Instagram.

## Cómo funciona

1. **Se crea la pieza**: desde «Nueva publicación», desde una pieza del plan
   («Programar en el Planificador →» en el Calendario) o la sube Claude con
   `scripts/planner-push.mjs`.
2. **Aprobación**: lo que sube Claude entra siempre como **Pendiente de
   aprobación** (franja morada arriba), con el enlace a Figma. Solo una
   persona con sesión puede pulsar **Aprobar** o **Pedir cambios**. Sin el OK
   no se publica nunca. Si se cambia algo de una pieza ya aprobada, vuelve a
   pendiente.
3. **Publicación**: una tarea de Netlify cada 5 minutos prepara el contenido
   en Instagram hasta 20 minutos antes y lo publica a su hora (como mucho unos
   5 minutos después). «Publicar ahora» hace lo mismo al momento.

Colores: morado = pendiente de aprobación · petróleo ⚡ = sale solo ·
ámbar = subir a mano · gris discontinuo = pieza del plan sin archivo.

## Lo que Instagram NO deja publicar por API

Encuestas, preguntas, enlaces, menciones con sticker, música, cuenta atrás y
demás stickers de historias, y las colaboraciones. Para esas piezas: crear la
publicación con **«Publicar automáticamente» desactivado**. Queda en el
calendario como «Subir a mano» y se sube desde el móvil. Facebook no está
incluido (solo Instagram).

## Conectar una cuenta nueva (ej. Importalia, Certiverso)

1. La cuenta de Instagram tiene que ser **profesional** (Empresa o Creador):
   Instagram → Configuración → Tipo de cuenta y herramientas.
2. Crear el cliente en Nexalya (Clientes → Nuevo cliente).
3. Mientras la app de Meta siga en modo desarrollo, añadir la cuenta como
   **tester**: developers.facebook.com → app de Nexalya → Roles de la app →
   Testers de Instagram → añadir el @usuario. El dueño de la cuenta la acepta
   en Instagram → Configuración → Apps y sitios web → Invitaciones de tester.
4. Darle acceso a Nexalya, de una de estas dos formas:
   - **Enlace de invitación** (si `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` y
     `APP_URL` están en Netlify): en la ficha del cliente, generar el enlace y
     mandárselo. Entra con su Instagram y acepta los permisos. Nadie comparte
     contraseñas.
   - **Token manual**: app de Meta → Instagram → Configuración de la API con
     inicio de sesión de Instagram → Generar token para esa cuenta (con
     `instagram_business_basic`, `instagram_business_content_publish` e
     `instagram_business_manage_insights`) y pegarlo en la ficha del cliente.
5. Abrir **Planificador**: debe decir en verde «Publicación automática activa».

## Variables de Netlify

- `CRON_SECRET`: ya existe (la usa también la sincronización).
- `PLANNER_API_TOKEN`: **nueva**. La misma que hay en `.env.local`; es la
  clave con la que Claude sube piezas (solo puede crear pendientes, no aprobar
  ni publicar).
- Netlify Blobs (archivos) no necesita configuración.

## Subir una pieza desde el Mac (Claude)

```bash
node --env-file=.env.local scripts/planner-push.mjs --clientes
node --env-file=.env.local scripts/planner-push.mjs --cliente "Importalia" --formato REEL \
  --fecha "2026-11-18 13:00" --texto copy.txt --figma "https://www.figma.com/design/…" reel.mp4
```

## Claves personales y conector MCP (para el equipo)

Cada persona crea su clave en **Usuarios → Mis claves de API** (se enseña una
sola vez). La clave actúa como esa persona: solo ve sus clientes, y todo lo
que crea o cambia queda **pendiente de aprobación**. Aprobar y «Publicar
ahora» siguen siendo solo desde la web. Borrar la clave la desactiva al
momento sin afectar a nadie más.

- **Conector para Claude** (ver clientes, ver lo programado, mover de hora,
  cambiar el texto), en la Terminal del Mac:
  ```bash
  claude mcp add --scope user --transport http nexalya https://nexalya.es/api/mcp --header "Authorization: Bearer nx_…"
  ```
- **Subir piezas nuevas con archivos**: `scripts/planner-push.mjs` con
  `NEXALYA_URL=https://nexalya.es` y `NEXALYA_API_KEY=nx_…` en el entorno (no
  hace falta el repositorio, el script funciona suelto con Node 20+).

El conector está en `app/api/mcp/route.ts` (MCP «Streamable HTTP» sin estado).

## Probar en local sin tocar nada real

En local Nexalya usa la base de datos de producción. Para probar el
Planificador sin riesgo, arrancar con:

```
TURSO_DATABASE_URL=file:/ruta/prueba.db TURSO_AUTH_TOKEN= PUBLISH_MODE=mock MEDIA_STORE=fs \
CRON_SECRET=prueba npx next dev -p 3105
```

`PUBLISH_MODE=mock` simula Instagram (no publica nada) y `MEDIA_STORE=fs`
guarda los archivos en `data/uploads/`.
