@echo off
rem Double-click: opens the "Dayfly" virtual Android phone with the app installed.
set "SDK=%LOCALAPPDATA%\Android\Sdk"
set "ADB=%SDK%\platform-tools\adb.exe"
set "APK=%~dp0deliverables\Dayfly.apk"
"%ADB%" -e get-state >nul 2>nul && goto wait
echo Starting the virtual phone. This takes about a minute.
start "" /min "%SDK%\emulator\emulator.exe" -avd Dayfly -memory 2048 -cores 4 -no-snapshot -no-boot-anim -gpu host -feature -Vulkan
:wait
"%ADB%" -e wait-for-device
:boot
"%ADB%" -e shell getprop sys.boot_completed 2>nul | findstr 1 >nul || (timeout /t 3 >nul & goto boot)
echo Installing Dayfly...
"%ADB%" -e install -r "%APK%" || (echo Could not install. & pause & exit /b 1)
"%ADB%" -e shell am start -n app.dayfly/.MainActivity >nul
echo Dayfly is open on the virtual phone. Close the phone's window when you are done.
timeout /t 6 >nul
