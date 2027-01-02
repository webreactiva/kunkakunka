//! The other side of `Native` (kotlin/core/src/sharedJvm/…/Tinyasr.kt). Every handle is used from one thread at a time,
//! and the files end before their engine: that is what `Tinyasr` takes care of.
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::Arc;

use jni::JNIEnv;
use jni::objects::{JByteArray, JClass, JFloatArray, JString};
use jni::sys::{jint, jlong, jstring};
use tinyasr::{Files, Models, Transcription, Word, lid};

type Res<T> = Result<T, String>;

struct Engine { models: Models, lid: lid::Model }
/// The transcription goes first: it borrows from the engine, and fields end in the order they are written.
struct File { transcription: Transcription<'static>, _engine: Arc<Engine> }

/// A failure, or a panic, is an exception there: nothing can unwind into the JVM.
fn run<T>(env: &mut JNIEnv, other: T, f: impl FnOnce(&mut JNIEnv) -> Res<T>) -> T {
    let why = match catch_unwind(AssertUnwindSafe(|| f(env))) {
        Ok(Ok(v)) => return v,
        Ok(Err(e)) => e,
        Err(_) => "the engine failed".into(),
    };
    // An exception of the JVM itself may be on its way already
    if !env.exception_check().unwrap_or(true) { let _ = env.throw_new("java/lang/IllegalStateException", why); }
    other
}
fn said<E: std::fmt::Display>(e: E) -> String { e.to_string() }

fn bytes(env: &mut JNIEnv, a: &JByteArray) -> Res<Vec<u8>> { env.convert_byte_array(a).map_err(said) }
fn floats(env: &mut JNIEnv, a: &JFloatArray) -> Res<Vec<f32>> {
    let mut v = vec![0.0; env.get_array_length(a).map_err(said)? as usize];
    env.get_float_array_region(a, 0, &mut v).map_err(said)?;
    Ok(v)
}
fn text(env: &mut JNIEnv, s: &JString) -> Res<String> { Ok(env.get_string(s).map_err(said)?.into()) }
fn string(env: &mut JNIEnv, s: String) -> Res<jstring> { Ok(env.new_string(s).map_err(said)?.into_raw()) }

/// Halves go up, as in the C API: `{:.2}` alone would send some of them down.
fn hundredths(s: f32) -> f64 { (s as f64 * 100.0 + 0.5).floor() / 100.0 }
/// The JSON of the C API of tinyasr, which is what the web reads.
fn json(words: &[Word]) -> String {
    let mut o = String::from("[");
    for (i, w) in words.iter().enumerate() {
        if i > 0 { o.push(','); }
        o.push_str("{\"text\":\"");
        for c in w.text.chars() {
            match c {
                '"' | '\\' => { o.push('\\'); o.push(c); }
                c if (c as u32) < 0x20 => o.push_str(&format!("\\u{:04x}", c as u32)),
                c => o.push(c),
            }
        }
        o.push_str(&format!("\",\"start\":{:.2},\"end\":{:.2},\"join\":{}}}", hundredths(w.start), hundredths(w.end), w.join));
    }
    o.push(']');
    o
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_webreactiva_kunkakunka_Native_load(
    mut env: JNIEnv, _: JClass, asr: JByteArray, vad: JByteArray, para: JByteArray, lang: JByteArray, threads: jint,
) -> jlong {
    run(&mut env, 0, |env| {
        let vad = bytes(env, &vad)?;
        let mut models = { let asr = bytes(env, &asr)?; Models::load(Files { asr: &asr, vad: &vad })? };
        models.set_para(Some(&bytes(env, &para)?))?;
        models.set_threads(threads.max(1) as usize);
        let mut lid = lid::Model::from_bytes(&bytes(env, &lang)?)?;
        lid.set_vad(&vad)?;
        lid.set_threads(threads.max(1) as usize);
        Ok(Arc::into_raw(Arc::new(Engine { models, lid })) as jlong)
    })
}

/// "es 0.98", or null if nobody speaks.
#[unsafe(no_mangle)]
pub extern "system" fn Java_com_webreactiva_kunkakunka_Native_detect(mut env: JNIEnv, _: JClass, engine: jlong, pcm: JFloatArray, langs: JString) -> jstring {
    run(&mut env, std::ptr::null_mut(), |env| {
        // SAFETY: it came from `load`, and `free` has not been called.
        let e = unsafe { &*(engine as *const Engine) };
        let (pcm, langs) = (floats(env, &pcm)?, text(env, &langs)?);
        match e.lid.detect(&pcm, &langs.split(',').collect::<Vec<_>>()) {
            Some((lang, p)) => string(env, format!("{lang} {p}")),
            None => Ok(std::ptr::null_mut()),
        }
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_webreactiva_kunkakunka_Native_open(mut env: JNIEnv, _: JClass, engine: jlong, lang: JString, beam: jint) -> jlong {
    run(&mut env, 0, |env| {
        let lang = text(env, &lang)?;
        // SAFETY: as in `detect`. The file keeps its own count of the engine.
        let engine = unsafe { Arc::increment_strong_count(engine as *const Engine); Arc::from_raw(engine as *const Engine) };
        let t = Transcription::new(&engine.models, &lang, beam.max(1) as usize)?;
        // SAFETY: the engine does not move inside its Arc, and `File` keeps it until the transcription ends.
        let transcription = unsafe { std::mem::transmute::<Transcription<'_>, Transcription<'static>>(t) };
        Ok(Box::into_raw(Box::new(File { transcription, _engine: engine })) as jlong)
    })
}

/// The words that are ready, as JSON. Without sound, it was the last piece.
#[unsafe(no_mangle)]
pub extern "system" fn Java_com_webreactiva_kunkakunka_Native_push(mut env: JNIEnv, _: JClass, file: jlong, pcm: JFloatArray) -> jstring {
    run(&mut env, std::ptr::null_mut(), |env| {
        // SAFETY: it came from `open`, `close` has not been called, and nobody else is using it.
        let t = unsafe { &mut (*(file as *mut File)).transcription };
        if pcm.is_null() { t.finish() } else { t.push(&floats(env, &pcm)?) }
        let words: Vec<Word> = t.by_ref().flatten().collect();
        string(env, json(&words))
    })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_webreactiva_kunkakunka_Native_close(mut env: JNIEnv, _: JClass, file: jlong) {
    // SAFETY: it came from `open`, and this is called once.
    run(&mut env, (), |_| { drop(unsafe { Box::from_raw(file as *mut File) }); Ok(()) })
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_com_webreactiva_kunkakunka_Native_free(mut env: JNIEnv, _: JClass, engine: jlong) {
    // SAFETY: it came from `load`, and this is called once.
    run(&mut env, (), |_| { drop(unsafe { Arc::from_raw(engine as *const Engine) }); Ok(()) })
}
