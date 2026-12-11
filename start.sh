#!/bin/sh
# Start the Hindi voice service in the background, then the photo sorter.
python /app/tts.py &
exec node /app/server.js /data
