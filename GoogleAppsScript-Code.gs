/****************************************************************
 *  Sun Meeting — ฐานข้อมูลกลางสำหรับระบบจองห้องประชุม
 *  วางโค้ดนี้ใน Google Apps Script (Extensions > Apps Script)
 *  ที่ผูกกับ Google Sheet ของคุณ แล้ว Deploy เป็น Web App
 *  ----------------------------------------------------------
 *  - doGet  : ส่งรายการจองทั้งหมด (?action=list)
 *  - doPost : เพิ่ม/ลบการจอง (action=add / delete)
 *  - LockService : กันการจองชนกันเมื่อหลายคนกดพร้อมกัน
 *  - เทียบเวลาแบบ "นาที" จึงกันเวลาซ้ำได้แม่นยำทุกกรณี
 ****************************************************************/

var SHEET_NAME = 'Bookings';
var HEADERS = ['id','room','date','start','end','bookedBy','note','createdAt'];

function doGet(e)  { return handle(e); }
function doPost(e) { return handle(e); }

function handle(e) {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (err) {
    return json({ ok:false, error:'ระบบกำลังประมวลผลคำขออื่น กรุณาลองใหม่อีกครั้ง' });
  }
  try {
    var sheet = getSheet();
    var params = (e && e.parameter) || {};
    var body = {};
    if (e && e.postData && e.postData.contents) {
      try { body = JSON.parse(e.postData.contents); } catch (err) {}
    }
    var action = body.action || params.action || 'list';

    if (action === 'list') {
      return json(listBookings(sheet));
    }

    if (action === 'add') {
      if (!body.room || !body.date || !body.start || !body.end || !body.bookedBy) {
        return json({ ok:false, error:'ข้อมูลไม่ครบ' });
      }
      var start = normTime(body.start);
      var end   = normTime(body.end);
      var date  = normDate(body.date);
      if (toMin(end) <= toMin(start)) {
        return json({ ok:false, error:'เวลาสิ้นสุดต้องมากกว่าเวลาเริ่มต้น' });
      }

      // ตรวจเวลาซ้ำกับข้อมูลล่าสุด (ภายใต้ lock จึงปลอดภัยจากการกดพร้อมกัน)
      var all = listBookings(sheet);
      var conflict = null;
      for (var i = 0; i < all.length; i++) {
        var b = all[i];
        if (b.room === body.room && b.date === date &&
            toMin(start) < toMin(b.end) && toMin(b.start) < toMin(end)) {
          conflict = b; break;
        }
      }
      if (conflict) return json({ ok:false, error:'overlap', conflict: conflict });

      var id = Utilities.getUuid();
      var createdAt = new Date().toISOString();
      // ใส่ ' นำหน้า เพื่อบังคับให้ Google เก็บ "วันที่/เวลา" เป็นข้อความ ไม่แปลงค่าเอง
      sheet.appendRow([id, body.room, "'" + date, "'" + start, "'" + end,
                       body.bookedBy, body.note || '', createdAt]);
      return json({ ok:true, booking: {
        id:id, room:body.room, date:date, start:start, end:end,
        bookedBy:body.bookedBy, note:body.note||'', createdAt:createdAt
      }});
    }

    if (action === 'delete') {
      var data = sheet.getDataRange().getValues();
      for (var r = 1; r < data.length; r++) {
        if (String(data[r][0]) === String(body.id)) {
          sheet.deleteRow(r + 1);
          return json({ ok:true });
        }
      }
      return json({ ok:false, error:'not_found' });
    }

    return json({ ok:false, error:'unknown_action' });
  } finally {
    lock.releaseLock();
  }
}

/* ---------- ชีต ---------- */
function getSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
  }
  sheet.getRange('A:H').setNumberFormat('@'); // เก็บเป็นข้อความ
  return sheet;
}

function listBookings(sheet) {
  var data = sheet.getDataRange().getValues();
  var rows = [];
  for (var i = 1; i < data.length; i++) {
    var r = data[i];
    if (!r[0]) continue;
    rows.push({
      id:        String(r[0]),
      room:      String(r[1]),
      date:      normDate(r[2]),
      start:     normTime(r[3]),
      end:       normTime(r[4]),
      bookedBy:  String(r[5]),
      note:      String(r[6] || ''),
      createdAt: String(r[7] || '')
    });
  }
  return rows;
}

/* ---------- ทำให้รูปแบบ วันที่/เวลา เป็นมาตรฐานเสมอ ---------- */
function normDate(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return String(v).replace(/^'/, '').trim();
}
function normTime(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'HH:mm');
  var s = String(v).replace(/^'/, '').trim();
  var m = s.match(/^(\d{1,2}):(\d{2})/);            // "9:30" หรือ "09:30"
  if (m) return ('0' + m[1]).slice(-2) + ':' + m[2];
  var n = parseFloat(s);                            // เผื่อถูกเก็บเป็นเศษส่วนของวัน
  if (!isNaN(n) && n > 0 && n < 1) {
    var mins = Math.round(n * 1440);
    return ('0' + Math.floor(mins / 60)).slice(-2) + ':' + ('0' + (mins % 60)).slice(-2);
  }
  return s;
}
function toMin(t) {
  var p = normTime(t).split(':');
  return (parseInt(p[0], 10) || 0) * 60 + (parseInt(p[1], 10) || 0);
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
                       .setMimeType(ContentService.MimeType.JSON);
}
