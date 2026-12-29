# CubeSplits

Chrome extension สำหรับดูว่าช่วงนี้เล่นรูบิคไปเท่าไหร่และเก่งขึ้นไหม จากเวลาที่จับไว้ใน [csTimer](https://cstimer.net)

- ภาพรวมทุก session: จำนวน solve และเวลาที่ใช้ เทียบกับช่วงก่อน พร้อม PB ล่าสุด
- สถิติและกราฟพัฒนาการของแต่ละ session พร้อมเส้นเป้าที่ตั้งเองได้
- เทียบสอง session เช่น วิธีเดิมกับวิธีใหม่
- ปุ่มคัดลอกสรุปเป็นข้อความ ไว้ส่งให้โค้ช

CubeSplits อ่านอย่างเดียว ไม่แก้ข้อมูลใน csTimer และไม่ส่งข้อมูลออกนอกเครื่อง

## ติดตั้งแบบ developer mode

1. เปิด `chrome://extensions` ใน Chrome ตัวเดียวกับที่ใช้ csTimer
2. เปิดสวิตช์ **Developer mode** มุมขวาบน
3. กด **Load unpacked** แล้วเลือกโฟลเดอร์ `extension` ในโปรเจกต์นี้
4. เปิด cstimer.net ไว้ 1 แท็บ แล้วกดไอคอน CubeSplits (ถ้าไม่เห็น ให้กดไอคอนรูปจิ๊กซอว์ก่อน)

ถ้าดึงโค้ดใหม่ ให้กดปุ่มโหลดใหม่ของ CubeSplits ใน `chrome://extensions` ด้วย

## ตัวเลขคิดอย่างไร

- Best, Mean, Ao5, Ao12 และ Ao100 คิดแบบเดียวกับ csTimer รวมค่า trim และรูปแบบเวลาที่ตั้งไว้ในนั้น
- เวลาที่ใช้ คือเวลาที่ตัวจับเวลาเดิน รวม solve ที่ DNF ไม่รวม inspection และตอนสแครมเบิล
- ช่วงก่อน คือจำนวนวันเท่ากันที่อยู่ก่อนหน้า เช่น 7 วันล่าสุดเทียบกับ 7 วันก่อนหน้านั้น
- session 6x6 มีเป้าให้แล้ว คือเฉลี่ย 2:30 และ average ดีสุด 2:15 แก้ได้ที่ช่องเป้าของ session นั้น

## สำหรับพัฒนา

```sh
npm install
npm test          # ส่วนคำนวณ
npm run test:e2e  # เทียบกับ cstimer.net จริง ใน Chrome profile ชั่วคราว
```

`extension/` ใช้ได้เลยโดยไม่ต้อง build ข้อความในหน้าจออยู่ที่ `extension/js/strings/th.js` ส่วนชื่อและคำอธิบายของ extension อยู่ที่ `extension/_locales/`

ฟอนต์ Anuphan ใช้สัญญาอนุญาต SIL OFL 1.1 (`extension/fonts/OFL.txt`)
