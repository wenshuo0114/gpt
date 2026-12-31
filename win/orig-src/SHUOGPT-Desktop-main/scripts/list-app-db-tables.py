import sqlite3

c = sqlite3.connect("/data/app.db")
for (name,) in c.execute("select name from sqlite_master where type='table' order by 1"):
    print(name)
