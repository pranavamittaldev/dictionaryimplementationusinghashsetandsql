@echo off
rem Compiles and runs the dictionary (needs MySQL running and setup.sql run once).
cd /d "%~dp0"
if not exist out mkdir out
javac -encoding UTF-8 -d out src\*.java || (pause & exit /b 1)
java -cp "out;lib\mysql-connector-j-8.4.0.jar" Trie_map
pause
