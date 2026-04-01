# intent.py - Intent Detection Module

def detect_intent(query):
    query = query.lower().strip()
    if 'wikipedia' in query or 'search' in query:
        return 'search_wikipedia'
    elif any(phrase in query for phrase in ['open youtube', 'youtube', 'open yt', 'yt']):
        return 'open_youtube'
    elif any(phrase in query for phrase in ['open google', 'google']):
        return 'open_google'
    elif 'time' in query:
        return 'tell_time'
    elif 'stop' in query or 'exit' in query:
        return 'exit'
    else:
        return 'unknown'
