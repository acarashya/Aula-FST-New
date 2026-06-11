const express = require('express');
const fs = require('fs');
const path = require('path');
const cors = require('cors');
const multer = require('multer');

const app = express();
const PORT = 3000;
const isVercel = process.env.VERCEL === '1';
const DB_PATH = isVercel ? path.join('/tmp', 'db.json') : path.join(__dirname, 'db.json');
const UPLOADS_DIR = isVercel ? path.join('/tmp', 'uploads') : path.join(__dirname, 'uploads');

if (isVercel && !fs.existsSync(DB_PATH)) {
  try {
    fs.copyFileSync(path.join(__dirname, 'db.json'), DB_PATH);
  } catch(e) {
    fs.writeFileSync(DB_PATH, JSON.stringify({admin:{username:'admin',password:'admin123'},aula:{name:'Aula FST'},bookings:[]}));
  }
}

// Ensure uploads directory exists
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// ── Multer Config (PDF only, max 5MB) ──
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + '-' + file.originalname.replace(/[^a-zA-Z0-9.\-_]/g, '_'));
  }
});

const fileFilter = (req, file, cb) => {
  if (file.mimetype === 'application/pdf') {
    cb(null, true);
  } else {
    cb(new Error('Hanya file PDF yang diperbolehkan'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 } // 5MB
});

// ── Middleware ──
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname)); // Serve HTML/CSS/JS files
app.use('/uploads', express.static(UPLOADS_DIR)); // Serve uploaded files

// ── DB Helpers ──
function readDB() {
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

function writeDB(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf8');
}

function generateId() {
  return 'BKG-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).substr(2, 4).toUpperCase();
}

// ── Routes: Aula Info ──
app.get('/api/aula', (req, res) => {
  const db = readDB();
  res.json({ success: true, data: db.aula });
});

// ── Routes: Auth ──
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  const db = readDB();
  if (username === db.admin.username && password === db.admin.password) {
    res.json({ success: true, message: 'Login berhasil' });
  } else {
    res.status(401).json({ success: false, message: 'Username atau password salah' });
  }
});

app.post('/api/auth/change-password', (req, res) => {
  const { oldPassword, newPassword } = req.body;
  const db = readDB();
  if (oldPassword !== db.admin.password) {
    return res.status(400).json({ success: false, message: 'Password lama salah' });
  }
  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ success: false, message: 'Password baru minimal 6 karakter' });
  }
  db.admin.password = newPassword;
  writeDB(db);
  res.json({ success: true, message: 'Password berhasil diubah' });
});

// ── Routes: Bookings ──

// GET all bookings
app.get('/api/bookings', (req, res) => {
  const db = readDB();
  let bookings = db.bookings;

  // Optional filters
  const { status, search } = req.query;
  if (status) bookings = bookings.filter(b => b.status === status);
  if (search) {
    const q = search.toLowerCase();
    bookings = bookings.filter(b =>
      (b.name && b.name.toLowerCase().includes(q)) ||
      (b.purpose && b.purpose.toLowerCase().includes(q)) ||
      (b.organization && b.organization.toLowerCase().includes(q)) ||
      (b.kegiatan && b.kegiatan.toLowerCase().includes(q)) ||
      (b.penanggung_jawab && b.penanggung_jawab.toLowerCase().includes(q))
    );
  }

  res.json({ success: true, data: bookings });
});

// GET single booking
app.get('/api/bookings/:id', (req, res) => {
  const db = readDB();
  const booking = db.bookings.find(b => b.id === req.params.id);
  if (!booking) return res.status(404).json({ success: false, message: 'Booking tidak ditemukan' });
  res.json({ success: true, data: booking });
});

// GET booking track (public, no auth needed)
app.get('/api/bookings/track/:id', (req, res) => {
  const db = readDB();
  const booking = db.bookings.find(b => b.id === req.params.id);
  if (!booking) return res.status(404).json({ success: false, message: 'Reservasi tidak ditemukan. Pastikan ID booking benar.' });
  // Return safe subset for public viewing
  res.json({
    success: true,
    data: {
      id: booking.id,
      kegiatan: booking.kegiatan || booking.purpose,
      organization: booking.organization,
      penanggung_jawab: booking.penanggung_jawab || booking.name,
      no_hp: booking.no_hp || booking.phone,
      dates: booking.dates,
      startTime: booking.startTime,
      endTime: booking.endTime,
      bookingType: booking.bookingType,
      status: booking.status,
      dokumen: booking.dokumen || null,
      alasan_penolakan: booking.alasan_penolakan || null,
      created_at: booking.created_at || booking.createdAt,
      updated_at: booking.updated_at || null
    }
  });
});

// POST create booking (with optional file upload)
app.post('/api/bookings', upload.single('dokumen'), (req, res) => {
  const { bookingType, dates, startTime, endTime, name, organization, phone, email, purpose, notes, kegiatan, penanggung_jawab, no_hp } = req.body;

  // Parse dates if it comes as a string
  let parsedDates = dates;
  if (typeof dates === 'string') {
    try { parsedDates = JSON.parse(dates); } catch (e) { parsedDates = [dates]; }
  }

  // Use new field names, fall back to old ones
  const finalName = penanggung_jawab || name;
  const finalPhone = no_hp || phone;
  const finalPurpose = kegiatan || purpose;

  // Validation
  if (!bookingType || !parsedDates || startTime == null || endTime == null || !finalName || !organization || !finalPhone || !finalPurpose) {
    return res.status(400).json({ success: false, message: 'Data tidak lengkap. Pastikan semua field wajib terisi.' });
  }
  if (!Array.isArray(parsedDates) || parsedDates.length === 0) {
    return res.status(400).json({ success: false, message: 'Tanggal tidak valid' });
  }
  if (parseInt(endTime) <= parseInt(startTime)) {
    return res.status(400).json({ success: false, message: 'Jam selesai harus setelah jam mulai' });
  }

  // Conflict check
  const db = readDB();
  const activeBookings = db.bookings.filter(b => b.status !== 'rejected');
  for (const date of parsedDates) {
    for (const b of activeBookings) {
      if (b.dates && b.dates.includes(date)) {
        if (parseInt(startTime) < b.endTime && parseInt(endTime) > b.startTime) {
          // Delete uploaded file if conflict
          if (req.file) {
            try { fs.unlinkSync(req.file.path); } catch (e) { }
          }
          return res.status(409).json({
            success: false,
            message: `Konflik jadwal pada ${date} dengan booking "${b.kegiatan || b.purpose || b.name}" (${b.startTime}:00–${b.endTime}:00)`
          });
        }
      }
    }
  }

  const newBooking = {
    id: generateId(),
    bookingType,
    dates: parsedDates,
    startTime: parseInt(startTime),
    endTime: parseInt(endTime),
    name: finalName.trim(),
    kegiatan: finalPurpose.trim(),
    organization: organization.trim(),
    penanggung_jawab: finalName.trim(),
    phone: finalPhone.trim(),
    no_hp: finalPhone.trim(),
    email: (email || '').trim(),
    purpose: finalPurpose.trim(),
    notes: (notes || '').trim(),
    dokumen: req.file ? req.file.filename : null,
    dokumen_original: req.file ? req.file.originalname : null,
    status: 'pending',
    alasan_penolakan: null,
    created_at: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    updated_at: null
  };

  db.bookings.unshift(newBooking);
  writeDB(db);
  res.status(201).json({ success: true, data: newBooking, message: 'Booking berhasil dibuat' });
});

// PUT update booking (status, rejection reason, etc.)
app.put('/api/bookings/:id', (req, res) => {
  const db = readDB();
  const idx = db.bookings.findIndex(b => b.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: 'Booking tidak ditemukan' });

  const allowed = ['status', 'notes', 'name', 'organization', 'phone', 'email', 'purpose', 'alasan_penolakan', 'kegiatan', 'penanggung_jawab', 'no_hp'];
  allowed.forEach(key => {
    if (req.body[key] !== undefined) db.bookings[idx][key] = req.body[key];
  });
  db.bookings[idx].updated_at = new Date().toISOString();
  db.bookings[idx].updatedAt = new Date().toISOString();

  writeDB(db);
  res.json({ success: true, data: db.bookings[idx], message: 'Booking diperbarui' });
});

// DELETE booking
app.delete('/api/bookings/:id', (req, res) => {
  const db = readDB();
  const idx = db.bookings.findIndex(b => b.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: 'Booking tidak ditemukan' });

  // Delete associated file
  const booking = db.bookings[idx];
  if (booking.dokumen) {
    const filePath = path.join(UPLOADS_DIR, booking.dokumen);
    try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch (e) { }
  }

  db.bookings.splice(idx, 1);
  writeDB(db);
  res.json({ success: true, message: 'Booking dihapus' });
});

// GET availability for a date
app.get('/api/availability/:date', (req, res) => {
  const db = readDB();
  const dateStr = req.params.date;
  const activeBookings = db.bookings.filter(b => b.status !== 'rejected' && b.dates && b.dates.includes(dateStr));

  const hours = [];
  for (let h = 7; h < 17; h++) {
    const booking = activeBookings.find(b => h >= b.startTime && h < b.endTime);
    hours.push({
      hour: h,
      booked: !!booking,
      status: booking ? booking.status : null,
      bookingId: booking ? booking.id : null,
      name: booking ? (booking.kegiatan || booking.name) : null,
      purpose: booking ? (booking.kegiatan || booking.purpose) : null
    });
  }

  const bookedCount = hours.filter(h => h.booked).length;
  const dayStatus = bookedCount === 0 ? 'free' : bookedCount >= 10 ? 'full' : 'partial';

  res.json({ success: true, data: { date: dateStr, status: dayStatus, hours, bookings: activeBookings } });
});

// GET stats for dashboard
app.get('/api/stats', (req, res) => {
  const db = readDB();
  const bookings = db.bookings;
  const today = new Date().toISOString().split('T')[0];
  const currentMonth = today.substring(0, 7); // YYYY-MM

  const total = bookings.length;
  const pending = bookings.filter(b => b.status === 'pending').length;
  const approved = bookings.filter(b => b.status === 'approved').length;
  const rejected = bookings.filter(b => b.status === 'rejected').length;

  // Today's bookings
  const todayBookings = bookings.filter(b => b.dates && b.dates.includes(today)).length;

  // This month's bookings
  const monthBookings = bookings.filter(b => {
    if (!b.created_at && !b.createdAt) return false;
    const created = (b.created_at || b.createdAt).substring(0, 7);
    return created === currentMonth;
  }).length;

  // Monthly usage for chart (last 6 months)
  const monthlyUsage = [];
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const count = bookings.filter(b => {
      if (!b.dates) return false;
      return b.dates.some(date => date.startsWith(ym));
    }).length;
    monthlyUsage.push({
      month: monthNames[d.getMonth()],
      year: d.getFullYear(),
      label: `${monthNames[d.getMonth()]} ${d.getFullYear()}`,
      count
    });
  }

  // Most used day of week
  const dayCount = [0, 0, 0, 0, 0, 0, 0];
  bookings.forEach(b => {
    if (b.dates) {
      b.dates.forEach(d => {
        const day = new Date(d).getDay();
        dayCount[day]++;
      });
    }
  });

  res.json({
    success: true,
    data: {
      total,
      pending,
      approved,
      rejected,
      todayBookings,
      monthBookings,
      monthlyUsage,
      dayCount,
      aulaName: db.aula ? db.aula.name : 'Aula FST'
    }
  });
});

// Serve uploaded files
app.get('/api/uploads/:filename', (req, res) => {
  const filePath = path.join(UPLOADS_DIR, req.params.filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ success: false, message: 'File tidak ditemukan' });
  }
  res.sendFile(filePath);
});

// ── Multer Error Handler ──
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ success: false, message: 'Ukuran file melebihi batas maksimal 5 MB' });
    }
    return res.status(400).json({ success: false, message: err.message });
  }
  if (err.message === 'Hanya file PDF yang diperbolehkan') {
    return res.status(400).json({ success: false, message: err.message });
  }
  next(err);
});

// ── Start Server ──
if (require.main === module) {
  app.listen(PORT, () => {
    console.log('');
    console.log('  ╔══════════════════════════════════════╗');
    console.log('  ║   🏛️  Server Aula FST Berjalan!       ║');
    console.log(`  ║   http://localhost:${PORT}               ║`);
    console.log('  ╚══════════════════════════════════════╝');
    console.log('');
    console.log('  📁 Database : db.json');
    console.log('  📂 Uploads  : /uploads/');
    console.log('  📋 API      : http://localhost:' + PORT + '/api/bookings');
    console.log('  📊 Stats    : http://localhost:' + PORT + '/api/stats');
    console.log('  ⚙️  Admin   : http://localhost:' + PORT + '/admin.html');
    console.log('');
  });
}

module.exports = app;
