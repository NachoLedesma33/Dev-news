# Posts para LinkedIn — Dev-News

Tres versiones listas para copiar y pegar. Mi recomendación: **Versión 1** (historia + producto) para alcance general; **Versión 2** si tu audiencia es más técnica; **Versión 3** si querés algo corto y directo.

Tips rápidos: publicá con una captura o un video corto de 30–45s mostrando el scroll, el cambio de idioma EN/ES, la paleta `⌘K` y el detalle de una historia. El link a la app suele rendir mejor en el primer comentario. Sobre emojis: la V1 los mantiene moderados (uno por sección, ayudan a escanear en el feed); la V2 va sin emojis a propósito —en audiencia técnica suman credibilidad—; la V3 conserva solo el del hook y el de cierre.

---

## Versión 1 — Historia + producto (recomendada)

Pasé de abrir cinco pestañas cada mañana a leer todo en un solo lugar. Y lo construí yo. 🚀

Cada día corro entre Hacker News, Lobsters, DEV.to, GitHub Releases y blogs de Rust, Vercel o Python. Todo buen contenido, pero disperso: cinco pestañas, cinco interfaces, cero organización.

Por eso construí **Dev-News**: un lector para desarrolladores que unifica todo en una sola experiencia.

👉 Probalo acá: https://dev-news-taupe.vercel.app

¿Qué puede hacer?

📰 **5 fuentes, un solo feed**
Hacker News (con todos sus feeds: Top, New, Best, Ask, Show, Jobs), Lobsters, DEV.to, GitHub Releases de 9 repos y 12 blogs RSS. Y una timeline **All sources** que mezcla todo por fecha, sin mezclar scores de distintas comunidades.

📖 **Lectura in-app de verdad**
Cada historia abre en un detalle interno con el cuerpo del artículo, la discusión completa, historias relacionadas y navegación anterior/siguiente con las flechas del teclado. Nada de saltar de pestaña en pestaña.

🗂️ **Organización 100% local, sin cuenta**
Guardadas con snapshots completos (sobreviven aunque la historia salga del feed), tags para organizarlas, historial de leídas con filtro “solo no leídas”, historias ocultas con su propia vista para restaurarlas, una estantería de “seguí leyendo”, marcador de **New** para lo publicado desde tu última visita, exportar/importar tus guardadas en JSON.

⌨️ **Productividad nivel power-user**
Paleta de comandos con `⌘K`, navegación completa por teclado (`j`/`k`, `h` para ocultar, `b` para guardar, `?` para ver todos los atajos), compartir con un clic, preferencias de lectura (tamaño de texto y serif) y comentarios colapsables por hilo.

📲 **PWA instalable**
Se instala como app en escritorio y móvil, con soporte offline.

🌎 **En inglés y en español**
Toda la interfaz está traducida (incluidos los textos para lectores de pantalla) y se cambia con un toggle EN/ES que recuerda tu elección. Números, fechas relativas y etiquetas accesibles también siguen el idioma activo.

Cómo lo construí: en **26 slices incrementales**, cada una verificada en el navegador y en producción antes de pasar a la siguiente. Esa disciplina —slice chico, deploy, prueba real— fue para mí lo más valioso del proyecto.

Stack: Next.js 15 + React 19 + TypeScript + Tailwind CSS… con un backend Python/FastAPI en producción. Detalles técnicos en una próxima publicación 😉

Me encantaría que lo pruebes y me cuentes qué te falta: ¿qué fuente agregarías? ¿qué función usarías todos los días?

Código abierto: https://github.com/NachoLedesma33/Dev-news

#BuildInPublic #NextJS #React #TypeScript #WebDev #PWA #OpenSource #DeveloperTools #TailwindCSS #Python #FastAPI #FullStack #DesarrolloWeb #SideProject #IndieHacker

---

## Versión 2 — Técnica / builder

Construí un lector multi-fuente con doble backend (TypeScript + Python/FastAPI)… y manteniendo paridad total entre ambos.

Dev-News unifica Hacker News, Lobsters, DEV.to, GitHub Releases y 12 RSS en una sola API.

👉 https://dev-news-taupe.vercel.app

El desafío de arquitectura interesante: en desarrollo responde una ruta de Next.js; en producción, Vercel reescribe `/api/*` a una función serverless FastAPI. Dos implementaciones, una misma API. Cada cambio fue en ambos lados o no fue.

Algunas decisiones que me dejaron buenas lecciones:

**Un adapter por fuente, IDs namespaced**
`hn:<n>`, `lobsters:<id>`, `devto:<id>`, `github:<repo>@<tag>`, `rss:<host>:<hash>`. Los scores de cada comunidad nunca se mezclan (en la timeline mixta se ordena por fecha y se omiten promedios sin sentido).

**Paginación y detalle reales, no decorativos**
Cada fuente pagina a su manera (ventanas en Algolia/Firebase, `page` en DEV.to/GitHub, slicing en RSS). El detalle resuelve en profundidad: busca el release exacto entre páginas, escanea feeds completos, limpia HTML en servidor y trae comentarios con fetch dedicado por fuente (árbol de HN con tope de profundidad, flatten de DEV.to, etcétera).

**Caché con criterio por fuente**
120s en general, 30 minutos en GitHub/RSS. Y el service worker de la PWA deja `/api/news` **network-only**: cachear datos vivos es mostrar noticias viejas con cara de nuevas.

**Local-first sin backend de usuarios**
Bookmarks con snapshots, leídas, ocultas, tags, preferencias de lectura e idioma viven en `localStorage` con sync entre tabs. La app funciona como single-player total: cero cuentas, cero base de datos.

**i18n propio, sin dependencias**
Diccionarios tipados en TypeScript (inglés como fuente, español como `Record<MessageKey, string>`): si falta una traducción, el build falla. El idioma sale de `?lang=` → `localStorage` → `navigator.language`, y el primer render siempre es inglés para no romper la hidratación de Next.js; un script inline ajusta `<html lang>` antes del paint.

**26 slices, cada una desplegada y verificada en vivo**
Nada de “big bang release”: cada slice (desde el orden real de HN hasta tags en guardadas, la PWA y el i18n) se probó en el navegador contra producción antes de seguir.

Stack: Next.js 15 · React 19 · TypeScript · Tailwind v4 · FastAPI/Python · Vercel.

Repo completo (con README que documenta arquitectura, params de URL y atajos): https://github.com/NachoLedesma33/Dev-news

¿Alguna vez mantuvieron paridad entre dos backends para el mismo front? ¿Qué estrategia les funcionó?

#NextJS #TypeScript #Python #FastAPI #SystemDesign #WebDev #PWA #BuildInPublic

---

## Versión 3 — Corta y directa

📬 Tu mañana dev, en un solo feed.

Cada mañana el mismo ritual: cinco pestañas abiertas para no perderte nada. Hacker News, Lobsters, DEV.to, GitHub Releases y una docena de blogs técnicos, cada uno con su interfaz y su ruido. Y al final del día, las historias que te interesaban ya rotaron y no sabés ni dónde quedaron.

Construí **Dev-News** para resolverlo: un lector que unifica esas fuentes en una sola experiencia rápida, con lectura y discusión in-app, sin cuentas y con todos tus datos en tu navegador.

Qué te entrega, en concreto:

📰 **Un solo feed, sin ruido cruzado.** Búsqueda, filtros de fecha y scroll infinito por fuente, más una timeline “All sources” ordenada por fecha donde los scores de cada comunidad nunca se mezclan.

📖 **Lectura completa sin salir de la app.** El artículo y su discusión en un detalle interno, con historias relacionadas y navegación anterior/siguiente desde el teclado.

🗂️ **Una biblioteca que no se pierde.** Guardadas con snapshots que sobreviven aunque la historia rote, tags, historial de leídas, ocultas restaurables, “seguí leyendo” y marcador de lo nuevo desde tu última visita. Exportás todo en JSON cuando quieras.

⌨️ **Velocidad de power-user.** Paleta `⌘K`, atajos para todo, compartir en un clic y preferencias de lectura (tamaño y serif).

📲 **La instalás y listo.** PWA en escritorio y móvil, con soporte offline, e interfaz en inglés y español con un toggle.

Sin registro, sin base de datos, sin un algoritmo opaco decidiendo qué te conviene leer.

👉 https://dev-news-taupe.vercel.app

Probalo y contame qué fuente o función te falta 👇

Código abierto: https://github.com/NachoLedesma33/Dev-news

#BuildInPublic #NextJS #React #TypeScript #WebDev #OpenSource #PWA #DeveloperTools #TailwindCSS #Python #FastAPI #FullStack #DesarrolloWeb #SideProject #IndieHacker #HackerNews #DevTo #Productividad
