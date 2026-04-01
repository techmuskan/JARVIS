# -----------------------------
# IMPORTING REQUIRED LIBRARIES
# -----------------------------

import os  # For interacting with the operating system

# -----------------------------
# IMPORTING MODULES
# -----------------------------

from speech import speak, takeCommand
from commands import wishMe, process_query

# -----------------------------
# MAIN PROGRAM
# -----------------------------

if __name__ == "__main__":
    speak("Initializing JARVIS...")
    wishMe()

    while True:
        query = takeCommand()

        # Handle failure safely
        if not query or query == "none":
            continue

        if process_query(query):
            break