# Handoff

Estado del producto a 28 de diciembre de 2026. Parte del handoff del experimento `tinyasr` de `cursos-y-guias`, con los cambios que pidió el autor.

## Decidido

| Tema | Decisión |
|---|---|
| Propósito | Tomar notas de voz, transcribirlas en el dispositivo y guardarlas en la cuenta |
| Idiomas | Interfaz en inglés por defecto, con el español como opción. Transcribe inglés, español, italiano y portugués, y detecta cuál |
| Framework | TanStack Start, en modo SPA, con Router, DB, Query, Store, Form, Virtual, Hotkeys, Pacer y AI |
| Diseño | La pantalla de una grabadora: píxeles negros sobre amarillo, o amarillos sobre negro de noche. Iconos de Pixelarticons (MIT) |
| Base de datos | SQLite propio. Con `DATABASE_URL=libsql://…` pasa a Turso |
| Qué se guarda en la cuenta | Texto y audio comprimido (Opus, 24 kbps) |
| Sin cuenta | Demo: 3 transcripciones al día por IP, de hasta 15 minutos, con edición y exportación. Las notas no salen del navegador |
| Con cuenta | Servicio completo, en beta cerrada. Se pide con un formulario y lo aprueba un administrador en `/admin` |
| Acceso | Better Auth con enlace por correo, siempre. No hay página de entrada aparte: el formulario de acceso envía el enlace a quien ya está aprobado |
| Corrección con IA | Opcional, sobre el texto, con un modelo barato (GPT Luna por OpenRouter) |
| Licencia | GPL-3.0 o posterior: la de tinyasr |
| Analítica | Ninguna |

Decisiones tomadas al construirlo, que se pueden cambiar:

- **El audio va dentro de la base de datos**, en trozos de 512 kB. Así hay un solo fichero que copiar y Turso funciona sin otro almacén. Con muchos usuarios saldrá más a cuenta un almacén de objetos.
- **El límite de la demo es una barrera blanda.** La transcripción ocurre en el navegador y el código es abierto: quien sepa programar puede saltárselo. El servidor solo lleva la cuenta, con un código sacado de la IP que cambia cada día. Lo que sí está cerrado en el servidor es guardar notas, el audio y la IA.
- **Quienes comparten IP comparten las tres transcripciones**: una oficina, un aula o muchos móviles de la misma operadora. Se cambia con `DEMO_PER_DAY`.
- **Texto en vivo, activado por defecto** (se quita en Ajustes). Es un borrador: usa la sesión en directo de tinyasr y, al terminar, la grabación entera se transcribe otra vez con más contexto. No gasta otro intento de la demo. Primero detecta el idioma (2 o 3 s) y después escribe. Si el dispositivo se retrasa 15 s, el texto se para y la grabación sigue.
- **El modelo se puede descargar desde Ajustes**, sin grabar. Se lee después de guardarlo; si la caché del navegador falla, va a IndexedDB, y si tampoco, se avisa. Se guarda también el motor de un hilo, por si los hilos fallan sin conexión.
- **Compartir (Android) y doble clic (ordenador)** crean una nota: `share_target` y `file_handlers` en el manifiesto, `src/lib/incoming.ts`. En iPhone no existe.
- **Sin conexión, la demo la cuenta el dispositivo**, para que siga funcionando.
- **El formulario de acceso contesta lo mismo a todos**, para que nadie averigüe quién tiene cuenta.
- **Cerrar el acceso** echa a la persona de todos sus dispositivos, pero conserva sus notas en el servidor. Los enlaces enviados antes dejan de valer.
- **Al entrar, las notas de la demo pasan a la cuenta.** Al salir, se quitan del navegador.
- **Si una nota cambia en dos dispositivos, no se pierde nada**: queda la del servidor y la otra se guarda como copia.
- **El enlace del correo se puede pegar en la aplicación.** En iPhone, una PWA instalada no comparte la sesión con Safari, y el enlace se abre en Safari.
- **Los atajos llevan siempre una tecla modificadora**, para no chocar con lectores de pantalla ni con el control por voz.
- **TanStack DB va en versión candidata (1.0.0-rc).** Está aislada en `src/lib/store.ts`; las notas siguen en IndexedDB con el mismo formato.
- **La IA devuelve cambios sueltos**, no el texto entero: sale más barato, se revisan uno a uno y las palabras conservan su tiempo.

## Medido

Contenedor de 4 núcleos sin GPU, Chromium sin ventana, tinyasr `39021c5`.

| Prueba | Resultado |
|---|---|
| 74 min, 4 hilos, `beam` 4, transcribiendo y comprimiendo | 243 s, pico de 441 MB, WER 11,4 % |
| El núcleo del experimento, un hilo y sin comprimir | 476 s, 359 MB, 11,4 % |
| Los 5 primeros minutos: 4 hilos con `beam` 4 / `beam` 1 / un hilo con `beam` 4 | 15,7 / 15,1 / 32,1 s |
| Abrir en el editor una nota de 10.564 palabras | 0,3 s; escribir no se atasca |
| IA sobre 2.605 palabras (`~openai/gpt-luna-latest`) | 16 s, 41 cambios válidos. No se ha medido cuánto baja el WER |

La página principal pesa unos 245 kB comprimida; TanStack DB es unos 75. Se baja una vez y queda en el dispositivo.

## Estado de las fases

- **Fase 0, dispositivos: pendiente.** Solo se ha probado Chromium de escritorio. Se hace abriendo `/diagnostics` en cada dispositivo (necesita HTTPS), con la muestra y con un audio de una hora, y copiando el informe.
- **Fase 1, núcleo: hecha**, salvo dos comprobaciones. El audio de 9 minutos (WER de 6 % o menos) lo tiene el autor. Que cancelar cinco veces no haga crecer la memoria no se ha medido: cada trabajo va en su worker y se cierra al acabar.
- **Fase 2, interfaz: hecha.** Falta recorrerla con un lector de pantalla.
- **Fase 3, sin conexión y privacidad: hecha**, con su test en la integración continua.
- **Fase 4, publicar: pendiente.** Lo decide el autor. El repo es privado, y el enlace «Código fuente» de la página no servirá hasta que sea público.

| Dispositivo | Transcribe la muestra | Una hora | Graba | Formatos que no abre |
|---|---|---|---|---|
| Chromium de escritorio (Linux) | Sí | Sí (74 min) | Sí | Probados: mp3, wav, webm |
| Safari de iPhone | | | | |
| Chrome de Android | | | | |
| Firefox | | | | |
| Safari de Mac | | | | |

## Lo siguiente

1. Fase 0. Si Safari de iPhone cierra la pestaña: un hilo (`src/engine/threads.ts`) o `beam` 1 (`src/engine/tinyasr/engine.ts`).
2. En el servidor: `ADMIN_EMAILS`, SMTP y copia de seguridad del SQLite.
3. Publicar el repo, si la fase 0 convence.

Safari, avisado por el autor y corregido sin poder confirmarlo en un aparato de Apple: el modelo no estaba sin conexión (en WebKitGTK 2.52 sí funcionaba; la causa más probable es que la aplicación instalada tiene su propio almacenamiento) y la onda no se movía al grabar (el `AudioContext` se creaba después de esperar al micrófono). Hay tests que imitan los dos casos.

También en Safari, con la aplicación instalada, el autor avisó de que el reproductor no se oía. Sin poder comprobar la causa en un iPhone, se cubren tres: el sonido vuelve del auricular al altavoz (`src/lib/session.ts`), un WebM que no se reproduce pasa a MP4 sin codificar otra vez (`src/lib/playable.ts`) y una copia comprimida que sale muda no sustituye a la grabación (`sounds` en `engine.worker.ts`). `/diagnostics` dice cuál es.

Riesgos que siguen abiertos: Safari sin codificador de Opus (se sube el audio original, que puede pasar del límite de 100 MB) y que el navegador borre los datos de una web que no se usa (con cuenta no se pierden).
