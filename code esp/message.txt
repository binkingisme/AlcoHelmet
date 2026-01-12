#include <ESP8266WiFi.h>
#include <ESP8266WebServer.h>
#include <ESP8266HTTPClient.h>
#include <Firebase_ESP_Client.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

/* --- CONFIG --- */
#define WIFI_SSID "Shadow"
#define WIFI_PASSWORD "ITNIIE2024"
#define API_SERVER "http://192.168.1.3:3000/api/logs" 
#define API_KEY "AIzaSyC0Xr8WM-V4s1dB56e0leGELuyQ3q8uj2s"
#define DATABASE_URL "https://alcovibe-guard-default-rtdb.asia-southeast1.firebasedatabase.app"

/* --- PINS --- */
#define PIN_ALCO D0
#define PIN_VIB1 D6      // Đã sửa S3 thành D3 để chuẩn xác hơn
#define PIN_VIB2 D8
#define PIN_VIB_I2C D7
#define PIN_BUZZER D5

LiquidCrystal_I2C lcd(0x27, 16, 2);
ESP8266WebServer server(80);
FirebaseData fbdo;
FirebaseAuth auth;
FirebaseConfig config;

int alco, v1, v2, vI2C;

/* --- FRONTEND UI (Cập nhật hiển thị chữ) --- */
const char HTML_UI[] PROGMEM = R"=====(
<!DOCTYPE html>
<html>
<head>
    <meta charset='UTF-8'><meta name='viewport' content='width=device-width, initial-scale=1'>
    <title>AlcoVibe Dashboard</title>
    <style>
        body { font-family: sans-serif; text-align: center; background: #f4f4f4; padding: 20px; }
        .card { background: white; padding: 20px; margin: 10px auto; max-width: 400px; border-radius: 10px; box-shadow: 0 4px 8px rgba(0,0,0,0.1); }
        .danger { color: #e74c3c; font-weight: bold; font-size: 24px; }
        .safe { color: #2ecc71; font-weight: bold; font-size: 24px; }
        .sensor-item { margin: 15px 0; font-size: 18px; border-bottom: 1px solid #eee; padding-bottom: 5px; }
        .rung { color: #e74c3c; font-weight: bold; }
        .im { color: #7f8c8d; }
    </style>
</head>
<body>
    <h1>AlcoVibe Guard</h1>
    <div class='card'>
        <h2>Trạng thái: <span id='status'>Đang tải...</span></h2>
        <hr>
        <div class='sensor-item'>Cảm biến rung 1: <span id='v1'>-</span></div>
        <div class='sensor-item'>Cảm biến rung 2: <span id='v2'>-</span></div>
        <div class='sensor-item'>Cảm biến rung I2C: <span id='vI2C'>-</span></div>
    </div>
    <script>
        function updateText(val) {
            return val == 1 ? "<span class='rung'>Rung</span>" : "<span class='im'>Đứng im</span>";
        }
        setInterval(() => {
            fetch('/data').then(r => r.json()).then(d => {
                document.getElementById('status').innerText = d.alco == 0 ? "NGUY HIỂM!" : "AN TOÀN";
                document.getElementById('status').className = d.alco == 0 ? "danger" : "safe";
                document.getElementById('v1').innerHTML = updateText(d.v1);
                document.getElementById('v2').innerHTML = updateText(d.v2);
                document.getElementById('vI2C').innerHTML = updateText(d.vI2C);
            });
        }, 500);
    </script>
</body>
</html>
)=====";

/* --- HANDLERS --- */
void handleRoot() { 
  server.send(200, "text/html", HTML_UI); 
}

void handleData() {
  String json = "{\"alco\":" + String(alco) + ",\"v1\":" + String(v1) + ",\"v2\":" + String(v2) + ",\"vI2C\":" + String(vI2C) + "}";
  server.send(200, "application/json", json);
}

void postToAPI() {
    WiFiClient client;
    HTTPClient http;
    http.begin(client, API_SERVER);
    http.addHeader("Content-Type", "application/json");
    String body = "{\"alco\":\"Detected\",\"v1\":" + String(v1) + ",\"v2\":" + String(v2) + ",\"v_i2c\":" + String(vI2C) + "}";
    http.POST(body);
    http.end();
}

void setup() {
  Serial.begin(115200);
  Wire.begin(D2, D1);
  pinMode(PIN_ALCO, INPUT);
  pinMode(PIN_VIB1, INPUT_PULLUP);
  pinMode(PIN_VIB2, INPUT_PULLUP);
  pinMode(PIN_VIB_I2C, INPUT);
  pinMode(PIN_BUZZER, OUTPUT);

  lcd.init(); lcd.backlight();
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) { delay(500); Serial.print("."); }
  
  Serial.println("\nIP: " + WiFi.localIP().toString());
  
  server.on("/", handleRoot);
  server.on("/data", handleData);
  server.begin();

  config.api_key = API_KEY;
  config.database_url = DATABASE_URL;
  auth.user.email = "esp8266@device.com";
  auth.user.password = "123456";
  Firebase.begin(&config, &auth);
  Firebase.reconnectWiFi(true);
}

void loop() {
  server.handleClient();
  
  alco = digitalRead(PIN_ALCO);
  int v1_raw = digitalRead(PIN_VIB1);
  int v2_raw = digitalRead(PIN_VIB2);
  int vI2C_raw = digitalRead(PIN_VIB_I2C);

  // Logic: 1 = Rung, 0 = Đứng im
  v1   = (v1_raw == LOW)   ? 1 : 0;
  v2   = (v2_raw == LOW)   ? 1 : 0;
  vI2C = (vI2C_raw == LOW) ? 1 : 0;

  if (alco == LOW) { // Có cồn
    digitalWrite(PIN_BUZZER, LOW); // Còi kêu (Active Low)
    lcd.setCursor(0,0); lcd.print("ALCO: DANGER!   ");
    postToAPI(); 
    
    if (Firebase.ready()) {
      FirebaseJson j;
      j.add("alco", "Detected");
      j.add("v1", v1);
      j.add("v2", v2);
      j.add("v_i2c", vI2C);
      Firebase.RTDB.pushJSON(&fbdo, "/logs", &j);
    }
  } else { // Không cồn
    digitalWrite(PIN_BUZZER, HIGH); // Còi tắt
    lcd.setCursor(0,0); lcd.print("ALCO: SAFE      ");
  }
  
  lcd.setCursor(0,1);
  lcd.printf("V1:%d V2:%d Vi:%d", v1, v2, vI2C);
  delay(200);
}