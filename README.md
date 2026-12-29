# CubeSplits

Chrome extension ที่อ่านเวลาจาก [csTimer](https://cstimer.net) แล้วแสดงว่าแต่ละช่วงของ solve ห่างเป้าแค่ไหน พร้อมภาพรวม กราฟพัฒนาการ และการเทียบระหว่าง session

- อ่านอย่างเดียว ไม่แก้ข้อมูลใน csTimer
- ไม่ส่งข้อมูลออกนอกเครื่อง
- ใช้กับแท็บ cstimer.net ใน Chrome ตัวเดียวกับที่จับเวลา

## ติดตั้งแบบ developer mode

1. เปิด `chrome://extensions`
2. เปิดสวิตช์ **Developer mode** มุมขวาบน
3. กด **Load unpacked** แล้วเลือกโฟลเดอร์ `extension` ในโปรเจกต์นี้
4. เปิด cstimer.net ไว้ 1 แท็บ แล้วกดไอคอน CubeSplits (ถ้าไม่เห็น ให้กดไอคอนรูปจิ๊กซอว์ก่อน)

ถ้าดึงโค้ดใหม่ ให้กดปุ่มโหลดใหม่ของ CubeSplits ใน `chrome://extensions` ด้วย

## เปิดจับเวลา 5 ช่วงใน csTimer

1. เลือก session ที่จะใช้จับ 6x6
2. กดปุ่มเฟือง (OPTION) มุมซ้ายบน แล้วเลือกหมวด **timer**
3. ที่ **Multi-phase(1~10)** กด **+** จนเป็น 5 แล้วกด **OK** ช่อง With session ที่ติ๊กไว้หมายความว่าค่านี้ใช้เฉพาะ session นี้
4. เริ่มจับเวลาตามปกติ แล้วกด spacebar ทุกครั้งที่จบช่วง ครั้งที่ 5 คือหยุดเวลา

ลำดับช่วงของเป้า 6x6 ที่ตั้งไว้ให้:

1. Centers 2 + cross 3
2. Centers 4 + cross ตัวสุดท้าย
3. จับคู่จนครบ 8 edges
4. Last 4 edges
5. 3x3 + parity

แก้ตัวเลข ชื่อช่วง หรือเพิ่มเป้าของ cube อื่นได้ที่ปุ่ม **แก้เป้า** ถ้าอยากเทียบวิธีเดิมกับวิธีใหม่ ให้จับแยกเป็นคนละ session

## ตัวเลขที่ต่างจาก csTimer โดยตั้งใจ

ใน session ที่เริ่มเปิด Multi-phase กลางทาง csTimer นับเวลาเต็มของ solve ที่ไม่ได้แยกช่วงเป็นช่วงที่ 1 ส่วน CubeSplits ใช้เฉพาะ solve ที่จับครบทุกช่วง

## สำหรับพัฒนา

```sh
npm install
npm test          # ส่วนคำนวณ
npm run test:e2e  # เทียบกับ cstimer.net จริง ใน Chrome profile ชั่วคราว
```

`extension/` ใช้ได้เลยโดยไม่ต้อง build ข้อความในหน้าจออยู่ที่ `extension/js/strings/th.js` ส่วนชื่อและคำอธิบายของ extension อยู่ที่ `extension/_locales/`

ฟอนต์ Anuphan ใช้สัญญาอนุญาต SIL OFL 1.1 (`extension/fonts/OFL.txt`)
