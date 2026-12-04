# University of Batangas (Lipa City) — Brahman Institute of Computer Engineering
## CpE Student Lab, Hardware Safety & Ethics Quick Manual

### 1. Vision & Mission Alignment
- **Vision:** Provide an excellent education for Computer Engineering students and develop technically skilled computer engineers with ethical and leadership qualities.
- **Mission:** Provide Computer Engineering students with outstanding and innovative engineering education that reflect the attributes of a Brahman Engineer.

### 2. Hardware & Embedded Lab Rules
1. Always verify supply voltage (`3.3V` for ESP32/STM32 logic vs `5V` for Arduino Uno) before connecting GPIO pins.
2. Never connect AC mains (`220V`) directly to breadboards; use certified opto-isolated relay modules, proper enclosures, and faculty supervision.
3. Disconnect power before rewiring circuits, and add current-limiting resistors (`220Ω–330Ω`) on LEDs.
4. For LiPo/Lithium batteries, include a proper BMS/protection board (TP4056 with DW01) to prevent over-discharge and thermal runaway.

### 3. Software, IoT & Data Privacy (RA 10173 & IEEE/ACM)
- **IEEE Code of Ethics I.1:** Hold paramount the safety, health, and welfare of the public.
- **RA 10173 (Philippine Data Privacy Act):** Any CpE capstone collecting student IDs, biometrics, camera feeds, or GPS telemetry must obtain informed consent, minimize collected fields, and encrypt traffic over TLS (`HTTPS` / `MQTTS`).
- **RA 10175 (Cybercrime Prevention Act):** Unauthorized network scanning, Wi-Fi deauthentication, password sniffing, or malware creation is strictly prohibited.
- **Academic Integrity:** Cite open-source libraries, hardware schematics, and AI assistance transparently in capstone documentation.
