// What the app says. What the web says with the same words comes from contract/texts; here, only what is not the same.
package com.webreactiva.kunkakunka.app

import com.webreactiva.kunkakunka.Contract
import com.webreactiva.kunkakunka.Texts

class Say(
    val locale: String, val name: String,
    val emptyBody: String, val micDenied: String, val format: String, val noFfmpeg: String, val noRoom: String, val noPlayer: String, val opening: String, val openingFailed: String,
    val running: String,
) { val t: Texts = Contract.texts.getValue(locale) }

/** English, until someone chooses another. */
val LOCALES = listOf(
    Say("en", "English",
        emptyBody = "Record something or open an audio or video file. The text is made here, on this device.",
        micDenied = "The app cannot use the microphone. Allow it in the settings of the system and try again.",
        format = "That file cannot be read. Try mp3, m4a or wav.",
        noFfmpeg = "To open files, this computer needs ffmpeg. Install it from ffmpeg.org and try again. Recording works without it.",
        noRoom = "There is no space left on this device.", noPlayer = "The sound cannot be played on this device.",
        opening = "Opening the file", openingFailed = "The notes cannot be kept: the folder of the app cannot be written.",
        running = "kunkakunka is already open."),
    Say("es", "Español",
        emptyBody = "Graba algo o abre un audio o un vídeo. El texto se saca aquí, en este dispositivo.",
        micDenied = "La aplicación no puede usar el micrófono. Permítelo en los ajustes del sistema y vuelve a probar.",
        format = "Ese fichero no se puede leer. Prueba con mp3, m4a o wav.",
        noFfmpeg = "Para abrir ficheros, este ordenador necesita ffmpeg. Instálalo desde ffmpeg.org y vuelve a probar. Grabar funciona sin él.",
        noRoom = "No queda espacio en este dispositivo.", noPlayer = "No se puede reproducir el sonido en este dispositivo.",
        opening = "Abriendo el fichero", openingFailed = "Las notas no se pueden guardar: no se puede escribir en la carpeta de la aplicación.",
        running = "kunkakunka ya está abierta."),
    Say("it", "Italiano",
        emptyBody = "Registra qualcosa o apri un file audio o video. Il testo si ricava qui, su questo dispositivo.",
        micDenied = "L'app non può usare il microfono. Consentilo nelle impostazioni del sistema e riprova.",
        format = "Questo file non si può leggere. Prova con mp3, m4a o wav.",
        noFfmpeg = "Per aprire i file, questo computer ha bisogno di ffmpeg. Installalo da ffmpeg.org e riprova. Per registrare non serve.",
        noRoom = "Non c'è più spazio su questo dispositivo.", noPlayer = "Non è possibile riprodurre l'audio su questo dispositivo.",
        opening = "Apertura del file", openingFailed = "Le note non si possono salvare: non si può scrivere nella cartella dell'app.",
        running = "kunkakunka è già aperta."),
    Say("pt", "Português",
        emptyBody = "Grave algo ou abra um áudio ou vídeo. O texto é feito aqui, neste dispositivo.",
        micDenied = "O aplicativo não pode usar o microfone. Permita nas configurações do sistema e tente de novo.",
        format = "Não é possível ler esse arquivo. Tente com mp3, m4a ou wav.",
        noFfmpeg = "Para abrir arquivos, este computador precisa do ffmpeg. Instale a partir de ffmpeg.org e tente de novo. Gravar funciona sem ele.",
        noRoom = "Não há mais espaço neste dispositivo.", noPlayer = "Não é possível reproduzir o som neste dispositivo.",
        opening = "Abrindo o arquivo", openingFailed = "Não é possível guardar as notas: não dá para escrever na pasta do aplicativo.",
        running = "O kunkakunka já está aberto."),
)
