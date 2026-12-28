# kunkakunka

Notas de voz que se transcriben en tu dispositivo. [In English](README.md).

Graba una nota o abre un audio o un vídeo. El texto se saca dentro del navegador con [tinyasr](https://github.com/dkaraush/tinyasr): ningún servidor oye tu audio para transcribirlo. Lo corriges oyendo cada palabra. Sin cuenta es una demo: 3 transcripciones al día, de hasta 15 minutos. Con cuenta, que se pide mientras está en beta cerrada, no hay esos límites y tus notas aparecen en tus otros dispositivos.

Mientras grabas va saliendo un borrador del texto, una vez que el modelo de voz está en el dispositivo; se puede quitar en Ajustes. Al terminar, la grabación se transcribe otra vez con más contexto.

Es una PWA que se instala, funciona sin conexión y está en inglés, con el español como opción. Instalada, recibe audios compartidos desde otras aplicaciones de Android y abre archivos de audio en un ordenador. En Safari, la aplicación instalada tiene su propio almacenamiento: descarga allí el modelo otra vez, desde Ajustes. Transcribe español, inglés, italiano y portugués.

## Qué puedes esperar

Sale un borrador. Medido en un servidor de 4 núcleos sin GPU, en Chromium sin ventana y con 4 hilos:

| Audio | Tiempo | Pico de memoria de la pestaña | Palabras distintas (WER) | Audio guardado |
|---|---|---|---|---|
| 74 min, dos voces, español, mp3 de 88 MB | 243 s | 441 MB | 11,4 % | 14,7 MB |

La referencia es otra transcripción automática: el WER sirve para comparar, no como tasa de error real. En pruebas anteriores, una sola voz clara daba alrededor de un 5 %.

- Falla en nombres y términos técnicos, y no siempre igual.
- Cuando hablan varios se come frases cortas. No dice quién habla.
- El texto en vivo iba uno o dos segundos por detrás de la voz en ese mismo servidor. Si un dispositivo no puede seguir el ritmo, el texto se para y la grabación continúa.
- **Aún no lo hemos probado en móviles reales, Safari ni Firefox.** Abre `/diagnostics` en tu dispositivo: comprueba qué admite el navegador y mide la velocidad.

## Dónde están tus cosas

- Sin cuenta, tus notas se quedan en el navegador. Para contar la demo, el servidor guarda un código sacado de la IP, no la IP, hasta que cuenta el día siguiente.
- Con cuenta, el texto y una copia comprimida del audio (Opus, unos 11 MB por hora) se guardan en la base de datos del servidor. No van cifrados de extremo a extremo: quien gestiona el servidor puede leerlos.
- La corrección con IA es opcional. Envía el texto de una nota, nunca el audio, y solo cuando lo pides. Revisas cada cambio.
- Sin analítica. Una política de seguridad impide que la página hable con ningún otro servidor.

## Ponerlo en marcha

Necesitas Node 22.18 o posterior y pnpm.

```bash
pnpm install
pnpm dev
```

Se abre en <http://localhost:3000>. La primera vez baja el modelo de tinyasr (42 MB) y comprueba su hash. Sin servidor de correo, los enlaces de acceso salen en la terminal.

Para entrar la primera vez, pon tu correo en `ADMIN_EMAILS`, abre `/signin` y escríbelo: te llega el enlace. En Ajustes, «Gestionar el acceso» enseña quién lo ha pedido y deja invitar a otros.

Docker, los ajustes y cómo contribuir están en el [README en inglés](README.md#run-it), y cada variable, en [`.env.example`](.env.example). Para usar Turso basta con cambiar `DATABASE_URL` por `libsql://…` y poner `DATABASE_AUTH_TOKEN`; los datos que ya tengas no se mueven solos.

## Licencia

GPL-3.0 o posterior, como tinyasr y sus modelos. Los avisos de terceros están en el [README en inglés](README.md#licence).
