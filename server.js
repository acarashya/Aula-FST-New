require('dotenv').config();
const express = require('express');
const fs = require('fs');
const path = require('path');
const cors = require('cors');
const multer = require('multer');
const { createClient } = require('@supabase/supabase-js');

const app = express();
const PORT = process.env.PORT || 3000;
const isVercel = process.env.VERCEL === '1';

// Init Supabase
const supabaseUrl = process.env.SUPABASE_URL || 'https://qetmrqvxuqvvgxiinhzv.supabase.co';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

const STORAGE_BUCKET = 'dokumen';

// Ensure storage bucket exists
(async () => {
  const { data: buckets } = await supabase.storage.listBuckets();
  const exists = buckets && buckets.some(b => b.name === STORAGE_BUCKET);
  if (!exists) {
    await supabase.storage.createBucket(STORAGE_BUCKET, { public: true, fileSizeLimit: 5 * 1024 * 1024 });
    console.log('  📦 Supabase Storage bucket "dokumen" created');
  }
})();

// ── Multer Config (memory storage for Supabase upload, PDF only, max 5MB) ──
const memStorage = multer.memoryStorage();
const fileFilter = (req, file, cb) => {
  if (file.mimetype === 'application/pdf') cb(null, true);
  else cb(new Error('Hanya file PDF yang diperbolehkan'), false);
};
const upload = multer({ storage: memStorage, fileFilter, limits: { fileSize: 5 * 1024 * 1024 } });

// Helper: upload file buffer to Supabase Storage and return public URL
async function uploadToStorage(fileBuffer, originalName) {
  const uniqueName = Date.now() + '-' + Math.round(Math.random() * 1E9) + '-' + originalName.replace(/[^a-zA-Z0-9.\-_]/g, '_');
  const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(uniqueName, fileBuffer, {
    contentType: 'application/pdf',
    upsert: false
  });
  if (error) throw new Error('Gagal upload file: ' + error.message);
  const { data: urlData } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(uniqueName);
  return { fileName: uniqueName, publicUrl: urlData.publicUrl };
}

// Helper: delete file from Supabase Storage
async function deleteFromStorage(fileName) {
  if (!fileName) return;
  await supabase.storage.from(STORAGE_BUCKET).remove([fileName]);
}

// ── Middleware ──
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname)); // Serve HTML/CSS/JS files

function generateId() {
  return 'BKG-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).substr(2, 4).toUpperCase();
}

// ── DB Helpers ──
async function getAdmin() {
  const { data } = await supabase.from('settings').select('value').eq('id', 'admin').single();
  return data ? data.value : { username: 'admin', password: 'admin123' };
}
async function getAula() {
  const { data } = await supabase.from('settings').select('value').eq('id', 'aula').single();
  return data ? data.value : { name: 'Aula FST' };
}

// ── Routes: Aula Info ──
app.get('/api/aula', async (req, res) => {
  try {
    const aula = await getAula();
    res.json({ success: true, data: aula });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── Routes: Auth ──
app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const admin = await getAdmin();
    if (username === admin.username && password === admin.password) {
      res.json({ success: true, message: 'Login berhasil' });
    } else {
      res.status(401).json({ success: false, message: 'Username atau password salah' });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/auth/change-password', async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body;
    const admin = await getAdmin();
    if (oldPassword !== admin.password) {
      return res.status(400).json({ success: false, message: 'Password lama salah' });
    }
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'Password baru minimal 6 karakter' });
    }
    admin.password = newPassword;
    await supabase.from('settings').upsert({ id: 'admin', value: admin });
    res.json({ success: true, message: 'Password berhasil diubah' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── Routes: Bookings ──
app.get('/api/bookings', async (req, res) => {
  try {
    let query = supabase.from('bookings').select('*').order('created_at', { ascending: false });
    const { status, search } = req.query;
    
    if (status) query = query.eq('status', status);
    
    const { data: bookings, error } = await query;
    if (error) throw error;
    
    let result = bookings;
    if (search) {
      const q = search.toLowerCase();
      result = bookings.filter(b => 
        (b.name && b.name.toLowerCase().includes(q)) ||
        (b.purpose && b.purpose.toLowerCase().includes(q)) ||
        (b.organization && b.organization.toLowerCase().includes(q)) ||
        (b.kegiatan && b.kegiatan.toLowerCase().includes(q)) ||
        (b.penanggung_jawab && b.penanggung_jawab.toLowerCase().includes(q))
      );
    }
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/bookings/:id', async (req, res) => {
  try {
    const { data: booking, error } = await supabase.from('bookings').select('*').eq('id', req.params.id).single();
    if (error || !booking) return res.status(404).json({ success: false, message: 'Booking tidak ditemukan' });
    res.json({ success: true, data: booking });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/bookings/track/:id', async (req, res) => {
  try {
    const { data: booking, error } = await supabase.from('bookings').select('*').eq('id', req.params.id).single();
    if (error || !booking) return res.status(404).json({ success: false, message: 'Reservasi tidak ditemukan. Pastikan ID booking benar.' });
    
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
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/bookings', upload.single('dokumen'), async (req, res) => {
  try {
    const { bookingType, dates, startTime, endTime, name, organization, phone, email, purpose, notes, kegiatan, penanggung_jawab, no_hp } = req.body;

    let parsedDates = dates;
    if (typeof dates === 'string') {
      try { parsedDates = JSON.parse(dates); } catch (e) { parsedDates = [dates]; }
    }

    const finalName = penanggung_jawab || name;
    const finalPhone = no_hp || phone;
    const finalPurpose = kegiatan || purpose;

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
    const { data: activeBookings } = await supabase.from('bookings').select('*').neq('status', 'rejected');
    if (activeBookings) {
      for (const date of parsedDates) {
        for (const b of activeBookings) {
          if (b.dates && b.dates.includes(date)) {
            if (parseInt(startTime) < b.endTime && parseInt(endTime) > b.startTime) {
              if (req.file) { try { fs.unlinkSync(req.file.path); } catch (e) {} }
              return res.status(409).json({
                success: false,
                message: `Konflik jadwal pada ${date} dengan booking "${b.kegiatan || b.purpose || b.name}" (${b.startTime}:00–${b.endTime}:00)`
              });
            }
          }
        }
      }
    }

    // Upload file to Supabase Storage if present
    let dokumenUrl = null;
    let dokumenFileName = null;
    let dokumenOriginal = null;
    if (req.file) {
      const uploaded = await uploadToStorage(req.file.buffer, req.file.originalname);
      dokumenUrl = uploaded.publicUrl;
      dokumenFileName = uploaded.fileName;
      dokumenOriginal = req.file.originalname;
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
      dokumen: dokumenUrl,
      dokumen_original: dokumenOriginal,
      dokumen_storage: dokumenFileName,
      status: 'pending',
      alasan_penolakan: null,
      created_at: new Date().toISOString(),
      createdAt: new Date().toISOString()
    };

    const { error } = await supabase.from('bookings').insert(newBooking);
    if (error) throw error;

    res.status(201).json({ success: true, data: newBooking, message: 'Booking berhasil dibuat' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/bookings/:id', async (req, res) => {
  try {
    const allowed = ['status', 'notes', 'name', 'organization', 'phone', 'email', 'purpose', 'alasan_penolakan', 'kegiatan', 'penanggung_jawab', 'no_hp'];
    const updates = {};
    allowed.forEach(key => {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    });
    updates.updated_at = new Date().toISOString();
    updates.updatedAt = new Date().toISOString();

    const { data, error } = await supabase.from('bookings').update(updates).eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json({ success: true, data, message: 'Booking diperbarui' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/bookings/:id', async (req, res) => {
  try {
    const { data: booking } = await supabase.from('bookings').select('dokumen_storage').eq('id', req.params.id).single();
    
    // Delete file from Supabase Storage
    if (booking && booking.dokumen_storage) {
      await deleteFromStorage(booking.dokumen_storage);
    }

    const { error } = await supabase.from('bookings').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true, message: 'Booking dihapus' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/availability/:date', async (req, res) => {
  try {
    const dateStr = req.params.date;
    const { data: bookings } = await supabase.from('bookings').select('*').neq('status', 'rejected');
    
    const activeBookings = (bookings || []).filter(b => b.dates && b.dates.includes(dateStr));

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
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/stats', async (req, res) => {
  try {
    const { data: bookings } = await supabase.from('bookings').select('*');
    const allBookings = bookings || [];
    const today = new Date().toISOString().split('T')[0];
    const currentMonth = today.substring(0, 7);

    const total = allBookings.length;
    const pending = allBookings.filter(b => b.status === 'pending').length;
    const approved = allBookings.filter(b => b.status === 'approved').length;
    const rejected = allBookings.filter(b => b.status === 'rejected').length;
    const todayBookings = allBookings.filter(b => b.dates && b.dates.includes(today)).length;
    const monthBookings = allBookings.filter(b => {
      const created = (b.created_at || b.createdAt);
      if (!created) return false;
      return created.substring(0, 7) === currentMonth;
    }).length;

    const monthlyUsage = [];
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const count = allBookings.filter(b => b.dates && b.dates.some(date => date.startsWith(ym))).length;
      monthlyUsage.push({
        month: monthNames[d.getMonth()],
        year: d.getFullYear(),
        label: `${monthNames[d.getMonth()]} ${d.getFullYear()}`,
        count
      });
    }

    const dayCount = [0, 0, 0, 0, 0, 0, 0];
    allBookings.forEach(b => {
      if (b.dates) b.dates.forEach(d => dayCount[new Date(d).getDay()]++);
    });
    
    const aula = await getAula();

    res.json({
      success: true,
      data: {
        total, pending, approved, rejected, todayBookings, monthBookings, monthlyUsage, dayCount,
        aulaName: aula ? aula.name : 'Aula FST'
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/uploads/:filename', (req, res) => {
  const filePath = path.join(UPLOADS_DIR, req.params.filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ success: false, message: 'File tidak ditemukan' });
  }
  res.sendFile(filePath);
});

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

if (require.main === module) {
  app.listen(PORT, () => {
    console.log('');
    console.log('  ╔══════════════════════════════════════╗');
    console.log('  ║   🏛️  Server Aula FST Berjalan!       ║');
    console.log(`  ║   http://localhost:${PORT}               ║`);
    console.log('  ╚══════════════════════════════════════╝');
    console.log('');
    console.log('  📁 Database : Supabase PostgreSQL');
    console.log('  📂 Uploads  : /uploads/ (Local)');
    console.log('');
  });
}

module.exports = app;
