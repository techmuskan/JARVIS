# speech.py - Text-to-Speech and Speech Recognition Module

import pyttsx3
import speech_recognition as sr

# Initialize TTS engine
engine = None
try:
    engine = pyttsx3.init('sapi5')
except Exception as e:
    print(f"Driver error: {e}. Falling back to default.")
    try:
        engine = pyttsx3.init()
    except Exception as fallback_error:
        print(f"Text-to-speech unavailable: {fallback_error}")

if engine:
    voices = engine.getProperty('voices')
    if len(voices) > 0:
        engine.setProperty('voice', voices[0].id)

def speak(audio):
    print(f"JARVIS: {audio}")
    if not engine:
        return

    try:
        engine.say(audio)
        engine.runAndWait()
    except Exception as e:
        print(f"Text-to-speech playback failed: {e}")

def takeCommand():
    r = sr.Recognizer()
    try:
        with sr.Microphone() as source:
            print("Listening...")
            r.adjust_for_ambient_noise(source, duration=1)
            r.pause_threshold = 1
            audio = r.listen(source)
    except Exception as e:
        print(f"Microphone unavailable: {e}")
        typed_query = input("Type your command instead: ").strip()
        return typed_query if typed_query else "none"

    try:
        print("Recognizing...")
        query = r.recognize_google(audio, language='en-in')
        print(f"User said: {query}\n")
    except Exception:
        print("Could not understand audio")
        return "none"

    return query
