const admin = require("firebase-admin");
const express = require('express');
const serviceAccount = require("./serviceAccount.json");

const app = express();
app.use(express.json());

// Khởi tạo Firebase Admin
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  databaseURL: "https://alcohelmet-default-rtdb.asia-southeast1.firebasedatabase.app"
});

const db = admin.database();

// API nhận dữ liệu từ ESP8266
app.post('/api/logs', (req, res) => {
    console.log("Data nhận được:", req.body);
    
    db.ref('logs').push({
        ...req.body,
        server_timestamp: Date.now()
    })
    .then(() => res.status(200).send("Saved to Firebase via API!"))
    .catch(err => res.status(500).send(err.message));
});

const PORT = 3000;
app.listen(PORT, '0.0.0.0', () => {
    console.log(`API Server đang chạy tại: http://localhost:${PORT}`);
});