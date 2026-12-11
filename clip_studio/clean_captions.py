import sqlite3
import os

DB_PATH = r"C:\Users\USER\Desktop\clip_studio\data\clips.db"

if os.path.exists(DB_PATH):
    conn = sqlite3.connect(DB_PATH)
    
    # Wipe out any caption that is just a filename or matches the output_file
    conn.execute("""
        UPDATE clips 
        SET caption = '' 
        WHERE caption = output_file 
           OR caption = input_file 
           OR caption LIKE '%.mp4' 
           OR caption LIKE '%.mkv'
           OR caption LIKE '%.mov'
           OR caption LIKE 'Imported from folder scan: %'
    """)
    
    conn.commit()
    print(f"✅ Cleaned up {conn.total_changes} bad captions. They are now truly blank.")
    conn.close()
else:
    print("❌ Database not found.")