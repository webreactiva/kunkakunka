<p align="center">
  <img src="docs/images/banner.png" alt="kunkakunka" width="640">
</p>

<p align="center"><strong>Notas de voz que se transcriben en tu dispositivo.</strong><br><a href="README.md">In English</a> · <a href="#instalarlo">Instálalo</a></p>

Graba una nota, o abre un audio o un vídeo. El texto se saca dentro de tu navegador: **ningún servidor oye tu audio para transcribirlo.** Lo corriges oyendo cada palabra y lo encuentras cuando lo necesites.

> **¿Qué significa el nombre?** En quechua, *kunka* es el cuello, la garganta y también la voz. El quechua puede repetir un sustantivo para nombrar muchos juntos: *rumi* es piedra, y *rumi-rumi*, pedregal. *Kunkakunka* no la hemos encontrado en ningún diccionario, pero leída así sería un conjunto de voces.

<p align="center">
  <img src="docs/images/screens.png" alt="Tres pantallas de la aplicación en un móvil: la lista de notas, una grabación con su texto apareciendo y una nota con su reproductor" width="820">
</p>

- El texto aparece mientras hablas. Al terminar, la grabación se transcribe otra vez con más cuidado.
- Funciona sin conexión y se instala como una aplicación, en el móvil y en el ordenador.
- Pulsa una palabra para oírla. Exporta a .txt o .srt.
- Entiende español, inglés, italiano y portugués. La aplicación está en los mismos cuatro.
- El motor de voz es [tinyasr](https://github.com/dkaraush/tinyasr), una descarga de 40 MB. [Se pueden conectar otros](docs/speech-engines.md) (en inglés).
- Otros programas y agentes de código pueden usar la transcripción, en tu ordenador, con [una API y un servidor MCP](docs/api.md) (en inglés).
- También hay [una app sin navegador](#sin-navegador), para ordenador y Android.
- Si quieres, una IA busca palabras mal oídas en el texto de una nota. Está apagada hasta que la configuras, y revisas cada cambio.
- Sin analítica, y la página solo habla con su propio servidor.

## Instalarlo

Necesitas [Node](https://nodejs.org) 22.18 o posterior y [pnpm](https://pnpm.io).

```bash
git clone https://github.com/webreactiva/kunkakunka.git
cd kunkakunka
pnpm install
pnpm build
pnpm start
```

Abre <http://localhost:3000>. No hay cuentas, ni límites, ni nada que configurar. Con Docker: `docker compose up -d`.

También puede vivir en un servidor. Un ajuste, `MODE`, dice para quién:

| `MODE` | Para |
|---|---|
| `local` | Ti, en tu ordenador o en la red de tu casa. Sin cuentas ni límites. Es el modo por defecto |
| `private` | Ti y las personas a las que dejes entrar. Nada funciona sin identificarse; después, no hay límites |
| `demo` | Una web pública. Cualquiera la prueba con límites, y hay cuentas, abiertas a todos (`REGISTRATION=open`) o solo a quien aceptes |

Los modos con cuentas necesitan HTTPS, `BASE_URL`, `BETTER_AUTH_SECRET` y tu correo en `ADMIN_EMAILS`. Abres la página, escribes ese correo y te llega un enlace para entrar; sin `SMTP_URL`, el enlace sale en el registro del servidor. Cada ajuste está explicado en [`.env.example`](.env.example), y el proceso completo, en [`docs/install.md`](docs/install.md) (los dos en inglés). Si usas un agente de código, pídele que lo instale: [`AGENTS.md`](AGENTS.md) le dice cómo.

En `local` no hay contraseña: quien pueda abrirlo puede leer tus notas. No lo pongas en una dirección pública.

## Sin navegador

Hay una primera versión de una app para ordenador y Android, en Kotlin. Graba, abre audios y vídeos y los transcribe, y las notas se quedan en el dispositivo: no tiene cuentas, y en Android ni siquiera tiene permiso para usar la red.

<p align="center">
  <img src="docs/images/desktop.png" alt="La aplicación en un ordenador, de día: a la izquierda la lista de notas, y a la derecha una nota con su reproductor y su texto" width="820">
</p>

<p align="center">
  <img src="docs/images/desktop-recording.png" alt="La misma ventana de noche, mientras graba: el reloj, la onda y las teclas de descartar, pausar y terminar" width="820">
</p>

Con JDK 21, [Rust](https://rustup.rs) y [ffmpeg](https://ffmpeg.org), se abre así:

```bash
cd kotlin && ./gradlew :app:run
```

En el ordenador, la carpeta de arriba deja elegir dónde guardar además cada nota en mp3 y en un fichero de texto. Si es una carpeta que sincroniza Google Drive u otro servicio, las notas llegan allí sin darle a la app ninguna cuenta.

Todavía no hay instaladores para descargar. Hace menos que la web: no saca texto mientras hablas, ni deja corregirlo, ni busca, ni sincroniza. Solo se ha ejecutado en Linux: nadie la ha probado aún en un Mac, en Windows ni en un móvil. El resto, y cómo compilarla para Android, está en [`kotlin/README.md`](kotlin/README.md) (en inglés).

## Qué puedes esperar

Sale un borrador. Medido en un servidor de 4 núcleos sin GPU, en Chromium sin ventana:

| Audio | Tiempo | Pico de memoria de la pestaña | Palabras distintas | Audio guardado |
|---|---|---|---|---|
| 74 min, dos voces, español, mp3 de 88 MB | 243 s | 441 MB | 11,4 % | 14,7 MB |

La referencia es otra transcripción automática: sirve para comparar, no como tasa de error real. En pruebas anteriores, una sola voz clara daba alrededor de un 5 %.

- Falla en nombres y términos técnicos, y no siempre igual.
- Cuando hablan varios se come frases cortas. No dice quién habla.
- Se ha usado en un iPhone, donde fallaba el sonido del reproductor. Lo hemos cambiado, pero aún no está confirmado en uno. No hemos medido su velocidad en móviles ni lo hemos probado en Firefox. Ajustes > Probar este dispositivo lo hace en el tuyo.

## Dónde están tus cosas

- En la web, las notas están en tu navegador y en el servidor que tú, u otra persona, haya instalado: el texto y una copia comprimida del audio. No van cifradas de extremo a extremo, así que quien gestiona el servidor puede leerlas.
- En una demo sin cuenta, se quedan en el navegador. Para contar las transcripciones, el servidor guarda un código sacado de la IP, no la IP, hasta el día siguiente.
- En la app sin navegador están solo en ese dispositivo, y nadie hace una copia por ti, salvo que elijas una carpeta para las copias. Si un servicio sincroniza esa carpeta, tiene tu audio y tu texto.
- La corrección con IA envía el texto de una nota, nunca el audio, y solo cuando lo pides.

## Contribuir

[`CONTRIBUTING.md`](CONTRIBUTING.md) dice cómo (puedes escribir en español), [`AGENTS.md`](AGENTS.md) dónde está cada cosa y [`docs/decisions.md`](docs/decisions.md) por qué es así. Si te sirve, una estrella ayuda a que otros lo encuentren.

## Licencia

[GPL-3.0 o posterior](LICENSE), como tinyasr y sus modelos. Si das copias a otros, o lo publicas en una web, ofréceles el código de tu versión. Con qué está hecho: [`THIRD_PARTY.md`](THIRD_PARTY.md).

Creado con amor por Dani Primo, de [webreactiva.com](https://www.webreactiva.com).
