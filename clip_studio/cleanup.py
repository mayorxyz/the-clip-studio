import sqlite3

conn = sqlite3.connect(r"C:\Users\USER\Desktop\clip_factory\data\clips.db")
cur = conn.execute("DELETE FROM clips WHERE source_hash LIKE 'folderscan:%'")
conn.commit()
print(f"Deleted {cur.rowcount} rows")
conn.close()