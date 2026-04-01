# commands.py - Command Handling Module

import datetime
import wikipedia
import webbrowser
from speech import speak
from intent import detect_intent
from llm import get_llm_response

def wishMe():
    hour = int(datetime.datetime.now().hour)
    if hour >= 0 and hour < 12:
        speak("Good Morning!")
    elif hour >= 12 and hour < 18:
        speak("Good Afternoon!")
    else:
        speak("Good Evening!")
    speak("I am your Assistant. How can I help you today?")

def handle_wikipedia(query):
    speak('Searching Wikipedia...')
    query = query.replace("wikipedia", "").replace("search", "")
    try:
        results = wikipedia.summary(query, sentences=2)
        speak("According to Wikipedia")
        print(results)
        speak(results)
    except:
        speak("Sorry, I couldn't find information on that.")

def handle_open_youtube():
    webbrowser.open("https://www.youtube.com")
    speak("Opening YouTube")

def handle_open_google():
    webbrowser.open("https://www.google.com")
    speak("Opening Google")

def handle_time():
    strTime = datetime.datetime.now().strftime("%H:%M:%S")
    speak(f"The time is {strTime}")

def handle_exit():
    speak("Goodbye! Have a great day.")
    return True  # Indicate to exit

def handle_unknown(query):
    response = get_llm_response(query)
    speak(response)

def process_query(query):
    intent = detect_intent(query)
    if intent == 'search_wikipedia':
        handle_wikipedia(query)
    elif intent == 'open_youtube':
        handle_open_youtube()
    elif intent == 'open_google':
        handle_open_google()
    elif intent == 'tell_time':
        handle_time()
    elif intent == 'exit':
        return handle_exit()
    else:
        handle_unknown(query)
    return False