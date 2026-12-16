@echo off
rem Compiles and starts the web version, then open http://localhost:8080
rem (uses MySQL if setup.sql was run; otherwise it runs in memory only)
cd /d "%~dp0"
if not exist out mkdir out
javac -encoding UTF-8 -d out src\*.java || (pause & exit /b 1)
start "" http://localhost:8080
java -cp "out;lib\mysql-connector-j-8.4.0.jar" WebServer
pause
