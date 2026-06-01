from flask import Flask, request, jsonify, send_file, render_template, redirect, url_for, session
from flask_cors import CORS
from flask_login import LoginManager, UserMixin, login_user, logout_user, login_required, current_user
import sqlite3
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
import io
from datetime import datetime
from werkzeug.security import generate_password_hash, check_password_hash

app = Flask(__name__)
app.secret_key = 'mayazist-secret-2024-xK9p'
CORS(app)

login_manager = LoginManager(app)
login_manager.login_view = 'login_page'

DB_PATH = 'cargo.db'

class User(UserMixin):
    def __init__(self, id, username, role):
        self.id = id
        self.username = username
        self.role = role

@login_manager.user_loader
def load_user(user_id):
    conn = get_db()
    row = conn.execute('SELECT * FROM users WHERE id=?', (user_id,)).fetchone()
    conn.close()
    if row:
        return User(row['id'], row['username'], row['role'])
    return None

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db()
    conn.execute('''
        CREATE TABLE IF NOT EXISTS shenasname (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            kod_kala TEXT,
            onvan_kala TEXT,
            vahed_sanjesh TEXT,
            gorooh_kala TEXT,
            noe_kala TEXT,
            tarikh_ersal TEXT,
            vahed_darkhast TEXT,
            tarikh_faalsazi_kod TEXT,
            vaziat TEXT DEFAULT 'پیش‌نویس',
            tozihaat TEXT,
            created_at TEXT DEFAULT (datetime('now','localtime')),
            updated_at TEXT DEFAULT (datetime('now','localtime'))
        )
    ''')
    conn.execute('''
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'viewer',
            vahed TEXT DEFAULT '',
            created_at TEXT DEFAULT (datetime('now','localtime'))
        )
    ''')
    conn.execute('''
        CREATE TABLE IF NOT EXISTS notifications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            title TEXT,
            body TEXT,
            cargo_id INTEGER,
            is_read INTEGER DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now','localtime')),
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    ''')
    try:
        conn.execute("ALTER TABLE users ADD COLUMN vahed TEXT DEFAULT ''")
    except Exception:
        pass
    conn.execute('''
        CREATE TABLE IF NOT EXISTS cargo (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            radif TEXT, kod_kala TEXT, tarikh_faalsazi TEXT,
            shomare_elam_niaz TEXT, shomare_darkhast_kharid TEXT,
            tarikh_sodur_darkhast TEXT, tarikh_tasvib_darkhast TEXT,
            kasri_tedadi TEXT, sabt_gozaresh_kharid TEXT, fasele_tarikh TEXT,
            takhir_sodur_darkhast TEXT, takhir_tasvib_darkhast TEXT,
            takhir_sodur_mojaz_tasvib TEXT, takhir_sodur_mojaz_vorod TEXT,
            tarikh_sodur_mojaz TEXT, shomare_rasid_anbar TEXT,
            tabaghe_kala TEXT, noe_vorod TEXT, sharh_kala TEXT,
            vahed_sanjesh TEXT, tedad_varede INTEGER, vahed_tamin TEXT,
            darkhast_konande TEXT, tamin_konande TEXT, tarikh_vorod_anbar TEXT,
            vaziat_rasid TEXT, tarikh_odat TEXT, marhale_farayand TEXT,
            tozihaat TEXT,
            created_at TEXT DEFAULT (datetime('now','localtime'))
        )
    ''')
    # Create default admin if not exists
    existing = conn.execute("SELECT id FROM users WHERE username='admin'").fetchone()
    if not existing:
        conn.execute("INSERT INTO users (username, password, role) VALUES (?,?,?)",
                     ('admin', generate_password_hash('admin123'), 'admin'))
    conn.commit()
    conn.close()

# ── AUTH ──
@app.route('/login', methods=['GET'])
def login_page():
    if current_user.is_authenticated:
        return redirect(url_for('index'))
    return render_template('login.html')

@app.route('/login', methods=['POST'])
def do_login():
    data = request.json
    conn = get_db()
    row = conn.execute('SELECT * FROM users WHERE username=?', (data.get('username'),)).fetchone()
    conn.close()
    if row and check_password_hash(row['password'], data.get('password', '')):
        user = User(row['id'], row['username'], row['role'])
        login_user(user)
        return jsonify({'success': True, 'role': row['role'], 'username': row['username']})
    return jsonify({'success': False, 'msg': 'نام کاربری یا رمز اشتباه است'}), 401

@app.route('/logout')
@login_required
def logout():
    logout_user()
    return redirect(url_for('login_page'))

@app.route('/api/me')
@login_required
def me():
    conn = get_db()
    row = conn.execute('SELECT vahed FROM users WHERE id=?', (current_user.id,)).fetchone()
    conn.close()
    return jsonify({'username': current_user.username, 'role': current_user.role,
                    'vahed': row['vahed'] if row else ''})

# ── USERS (admin only) ──
@app.route('/api/users', methods=['GET'])
@login_required
def get_users():
    if current_user.role != 'admin':
        return jsonify({'error': 'دسترسی ندارید'}), 403
    conn = get_db()
    rows = conn.execute('SELECT id, username, role, created_at FROM users ORDER BY id').fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route('/api/users', methods=['POST'])
@login_required
def add_user():
    if current_user.role != 'admin':
        return jsonify({'error': 'دسترسی ندارید'}), 403
    data = request.json
    if not data.get('username') or not data.get('password'):
        return jsonify({'error': 'نام کاربری و رمز الزامی است'}), 400
    conn = get_db()
    try:
        conn.execute("INSERT INTO users (username, password, role, vahed) VALUES (?,?,?,?)",
                     (data['username'], generate_password_hash(data['password']),
                      data.get('role', 'viewer'), data.get('vahed', '')))
        conn.commit()
    except sqlite3.IntegrityError:
        conn.close()
        return jsonify({'error': 'این نام کاربری قبلاً ثبت شده'}), 409
    conn.close()
    return jsonify({'success': True})

@app.route('/api/users/<int:uid>', methods=['DELETE'])
@login_required
def delete_user(uid):
    if current_user.role != 'admin':
        return jsonify({'error': 'دسترسی ندارید'}), 403
    if uid == current_user.id:
        return jsonify({'error': 'نمی‌توانید خودتان را حذف کنید'}), 400
    conn = get_db()
    conn.execute('DELETE FROM users WHERE id=?', (uid,))
    conn.commit()
    conn.close()
    return jsonify({'success': True})

@app.route('/api/users/<int:uid>/password', methods=['PUT'])
@login_required
def change_password(uid):
    if current_user.role != 'admin' and current_user.id != uid:
        return jsonify({'error': 'دسترسی ندارید'}), 403
    data = request.json
    conn = get_db()
    conn.execute('UPDATE users SET password=? WHERE id=?', (generate_password_hash(data['password']), uid))
    conn.commit()
    conn.close()
    return jsonify({'success': True})

# ── MAIN APP ──
@app.route('/')
@login_required
def index():
    return render_template('index.html')

@app.route('/api/cargo', methods=['GET'])
@login_required
def get_all():
    conn = get_db()
    rows = conn.execute('SELECT * FROM cargo ORDER BY id DESC').fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

def _create_unit_notifications(conn, cargo_id, data):
    darkhast = data.get('darkhast_konande', '')
    if not darkhast:
        return
    users = conn.execute("SELECT id FROM users WHERE vahed=? AND id!=?",
                         (darkhast, current_user.id)).fetchall()
    sharh = data.get('sharh_kala', '')
    kod = data.get('kod_kala', '')
    body = (f"کالا: {sharh}\nکد: {kod}\nواحد سنجش: {data.get('vahed_sanjesh','')}"
            f"\nتامین‌کننده: {data.get('tamin_konande','')}\nتعداد: {data.get('tedad_varede','')}"
            f"\nتاریخ ورود: {data.get('tarikh_vorod_anbar','')}")
    for u in users:
        conn.execute("INSERT INTO notifications (user_id,title,body,cargo_id) VALUES (?,?,?,?)",
                     (u['id'], f"ورود کالا به واحد شما: {sharh}", body, cargo_id))

@app.route('/api/cargo', methods=['POST'])
@login_required
def add_cargo():
    if current_user.role not in ('admin', 'editor'):
        return jsonify({'error': 'دسترسی ندارید'}), 403
    data = request.json
    fields = ['radif','kod_kala','tarikh_faalsazi','shomare_elam_niaz',
        'shomare_darkhast_kharid','tarikh_sodur_darkhast','tarikh_tasvib_darkhast','kasri_tedadi',
        'sabt_gozaresh_kharid','fasele_tarikh','takhir_sodur_darkhast','takhir_tasvib_darkhast',
        'takhir_sodur_mojaz_tasvib','takhir_sodur_mojaz_vorod','tarikh_sodur_mojaz',
        'shomare_rasid_anbar','tabaghe_kala','noe_vorod','sharh_kala','vahed_sanjesh','tedad_varede',
        'vahed_tamin','darkhast_konande','tamin_konande','tarikh_vorod_anbar','vaziat_rasid',
        'tarikh_odat','marhale_farayand','tozihaat']
    conn = get_db()
    conn.execute(f'INSERT INTO cargo ({",".join(fields)}) VALUES ({",".join("?"*len(fields))})',
        tuple(data.get(f) for f in fields))
    conn.commit()
    new_id = conn.execute('SELECT last_insert_rowid()').fetchone()[0]
    _create_unit_notifications(conn, new_id, data)
    conn.commit()
    conn.close()
    return jsonify({'success': True, 'id': new_id})

@app.route('/api/cargo/<int:item_id>', methods=['PUT'])
@login_required
def update_cargo(item_id):
    if current_user.role not in ('admin', 'editor'):
        return jsonify({'error': 'دسترسی ندارید'}), 403
    data = request.json
    fields = ['radif','kod_kala','tarikh_faalsazi','shomare_elam_niaz','shomare_darkhast_kharid',
        'tarikh_sodur_darkhast','tarikh_tasvib_darkhast','kasri_tedadi','sabt_gozaresh_kharid',
        'fasele_tarikh','takhir_sodur_darkhast','takhir_tasvib_darkhast','takhir_sodur_mojaz_tasvib',
        'takhir_sodur_mojaz_vorod','tarikh_sodur_mojaz','shomare_rasid_anbar','tabaghe_kala',
        'noe_vorod','sharh_kala','vahed_sanjesh','tedad_varede','vahed_tamin','darkhast_konande',
        'tamin_konande','tarikh_vorod_anbar','vaziat_rasid','tarikh_odat','marhale_farayand','tozihaat']
    conn = get_db()
    conn.execute(f'UPDATE cargo SET {",".join(f+"=?" for f in fields)} WHERE id=?',
                 tuple(data.get(f) for f in fields) + (item_id,))
    conn.commit()
    conn.close()
    return jsonify({'success': True})

@app.route('/api/cargo/<int:item_id>', methods=['DELETE'])
@login_required
def delete_cargo(item_id):
    if current_user.role != 'admin':
        return jsonify({'error': 'دسترسی ندارید'}), 403
    conn = get_db()
    conn.execute('DELETE FROM cargo WHERE id=?', (item_id,))
    conn.commit()
    conn.close()
    return jsonify({'success': True})

@app.route('/api/stats', methods=['GET'])
@login_required
def get_stats():
    conn = get_db()
    total = conn.execute('SELECT COUNT(*) as c FROM cargo').fetchone()['c']
    by_status = conn.execute('SELECT vaziat_rasid, COUNT(*) as c FROM cargo GROUP BY vaziat_rasid').fetchall()
    by_category = conn.execute('SELECT tabaghe_kala, COUNT(*) as c FROM cargo GROUP BY tabaghe_kala').fetchall()
    by_stage = conn.execute('SELECT marhale_farayand, COUNT(*) as c FROM cargo GROUP BY marhale_farayand').fetchall()
    by_type = conn.execute('SELECT noe_vorod, COUNT(*) as c FROM cargo GROUP BY noe_vorod').fetchall()
    recent = conn.execute('SELECT * FROM cargo ORDER BY id DESC LIMIT 5').fetchall()
    conn.close()
    return jsonify({'total': total, 'by_status': [dict(r) for r in by_status],
        'by_category': [dict(r) for r in by_category], 'by_stage': [dict(r) for r in by_stage],
        'by_type': [dict(r) for r in by_type], 'recent': [dict(r) for r in recent]})

@app.route('/api/export', methods=['GET'])
@login_required
def export_excel():
    conn = get_db()
    rows = conn.execute('SELECT * FROM cargo ORDER BY id').fetchall()
    conn.close()
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = 'اطلاعیه ورود کالا'
    ws.sheet_view.rightToLeft = True
    headers = ['ردیف','کد کالا','تاریخ فعال سازی کد کالا','شماره اعلام نیاز','شماره درخواست خرید',
        'تاریخ صدور درخواست خرید','تاریخ تصویب درخواست خرید','کسری تعدادی اعلام نیاز',
        'ثبت در گزارش خرید','فاصله تاریخ ثبت اعلام نیاز تا تامین کالا','تاخیر صدور درخواست خرید',
        'تاخیر تصویب درخواست خرید','تاخیر صدور مجوز بعد از تصویب','تاخیر صدور مجوز بعد از ورود کالا',
        'تاریخ صدور مجوز','شماره رسید انبار','طبقه کالا','نوع ورود','شرح کالا','واحد سنجش',
        'تعداد وارده','واحد تامین','درخواست کننده','تامین کننده','تاریخ ورود به انبار',
        'وضعیت رسید','تاریخ عودت به بازرگانی','مرحله فرآیند','توضیحات']
    hf = PatternFill('solid', start_color='1F4E79')
    hfont = Font(bold=True, color='FFFFFF', name='Arial', size=10)
    center = Alignment(horizontal='center', vertical='center', wrap_text=True)
    thin = Side(style='thin', color='CCCCCC')
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    for col, h in enumerate(headers, 1):
        cell = ws.cell(row=1, column=col, value=h)
        cell.fill = hf; cell.font = hfont; cell.alignment = center; cell.border = border
    ws.row_dimensions[1].height = 35
    fields = ['radif','kod_kala','tarikh_faalsazi','shomare_elam_niaz','shomare_darkhast_kharid',
        'tarikh_sodur_darkhast','tarikh_tasvib_darkhast','kasri_tedadi','sabt_gozaresh_kharid',
        'fasele_tarikh','takhir_sodur_darkhast','takhir_tasvib_darkhast','takhir_sodur_mojaz_tasvib',
        'takhir_sodur_mojaz_vorod','tarikh_sodur_mojaz','shomare_rasid_anbar','tabaghe_kala',
        'noe_vorod','sharh_kala','vahed_sanjesh','tedad_varede','vahed_tamin','darkhast_konande',
        'tamin_konande','tarikh_vorod_anbar','vaziat_rasid','tarikh_odat','marhale_farayand','tozihaat']
    alt = PatternFill('solid', start_color='EBF3FB')
    rfont = Font(name='Arial', size=10)
    for ri, row in enumerate(rows, 2):
        for ci, field in enumerate(fields, 1):
            cell = ws.cell(row=ri, column=ci, value=row[field])
            cell.font = rfont
            cell.alignment = Alignment(horizontal='center', vertical='center')
            cell.border = border
            if ri % 2 == 0: cell.fill = alt
    for col in range(1, len(headers)+1):
        ws.column_dimensions[openpyxl.utils.get_column_letter(col)].width = 18
    output = io.BytesIO()
    wb.save(output); output.seek(0)
    return send_file(output, mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        as_attachment=True, download_name=f'cargo_{datetime.now().strftime("%Y%m%d_%H%M%S")}.xlsx')

# ── NOTIFICATIONS ──
@app.route('/api/notifications', methods=['GET'])
@login_required
def get_notifications():
    conn = get_db()
    rows = conn.execute('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50',
                        (current_user.id,)).fetchall()
    unread = conn.execute('SELECT COUNT(*) as c FROM notifications WHERE user_id=? AND is_read=0',
                          (current_user.id,)).fetchone()['c']
    conn.close()
    return jsonify({'items': [dict(r) for r in rows], 'unread': unread})

@app.route('/api/notifications/read', methods=['POST'])
@login_required
def mark_all_read():
    conn = get_db()
    conn.execute('UPDATE notifications SET is_read=1 WHERE user_id=?', (current_user.id,))
    conn.commit()
    conn.close()
    return jsonify({'success': True})

@app.route('/api/notifications/<int:nid>/read', methods=['PUT'])
@login_required
def mark_read(nid):
    conn = get_db()
    conn.execute('UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?', (nid, current_user.id))
    conn.commit()
    conn.close()
    return jsonify({'success': True})

# ── REPORTS ──
@app.route('/api/reports/no-mojaz', methods=['GET'])
@login_required
def report_no_mojaz():
    conn = get_db()
    rows = conn.execute('''SELECT id,kod_kala,sharh_kala,tabaghe_kala,darkhast_konande,
        tarikh_vorod_anbar,vaziat_rasid,shomare_darkhast_kharid,tarikh_sodur_mojaz
        FROM cargo WHERE (shomare_darkhast_kharid IS NULL OR shomare_darkhast_kharid='')
        ORDER BY id DESC''').fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route('/api/reports/no-elam', methods=['GET'])
@login_required
def report_no_elam():
    conn = get_db()
    rows = conn.execute('''SELECT id,kod_kala,sharh_kala,tabaghe_kala,darkhast_konande,
        tarikh_vorod_anbar,vaziat_rasid,shomare_elam_niaz,shomare_darkhast_kharid
        FROM cargo WHERE (shomare_elam_niaz IS NULL OR shomare_elam_niaz='')
        ORDER BY id DESC''').fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route('/api/reports/kasri', methods=['GET'])
@login_required
def report_kasri():
    conn = get_db()
    rows = conn.execute('''SELECT id,kod_kala,sharh_kala,tabaghe_kala,darkhast_konande,
        tarikh_vorod_anbar,vaziat_rasid,kasri_tedadi,tedad_varede
        FROM cargo WHERE kasri_tedadi IS NOT NULL AND kasri_tedadi!=''
        ORDER BY id DESC''').fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

# ── SHENASNAME ──
@app.route('/api/shenasname', methods=['GET'])
@login_required
def get_shenasname():
    conn = get_db()
    rows = conn.execute('SELECT * FROM shenasname ORDER BY id DESC').fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route('/api/shenasname', methods=['POST'])
@login_required
def add_shenasname():
    if current_user.role not in ('admin', 'editor'):
        return jsonify({'error': 'دسترسی ندارید'}), 403
    d = request.json
    conn = get_db()
    conn.execute('''INSERT INTO shenasname
        (kod_kala,onvan_kala,vahed_sanjesh,gorooh_kala,noe_kala,
         tarikh_ersal,vahed_darkhast,tarikh_faalsazi_kod,vaziat,tozihaat)
        VALUES (?,?,?,?,?,?,?,?,?,?)''',
        (d.get('kod_kala'), d.get('onvan_kala'), d.get('vahed_sanjesh'),
         d.get('gorooh_kala'), d.get('noe_kala'), d.get('tarikh_ersal'),
         d.get('vahed_darkhast'), d.get('tarikh_faalsazi_kod'),
         d.get('vaziat','پیش‌نویس'), d.get('tozihaat')))
    conn.commit()
    new_id = conn.execute('SELECT last_insert_rowid()').fetchone()[0]
    conn.close()
    return jsonify({'success': True, 'id': new_id})

@app.route('/api/shenasname/<int:sid>', methods=['PUT'])
@login_required
def update_shenasname(sid):
    if current_user.role not in ('admin', 'editor'):
        return jsonify({'error': 'دسترسی ندارید'}), 403
    d = request.json
    conn = get_db()
    conn.execute('''UPDATE shenasname SET
        kod_kala=?,onvan_kala=?,vahed_sanjesh=?,gorooh_kala=?,noe_kala=?,
        tarikh_ersal=?,vahed_darkhast=?,tarikh_faalsazi_kod=?,vaziat=?,
        tozihaat=?,updated_at=datetime('now','localtime') WHERE id=?''',
        (d.get('kod_kala'), d.get('onvan_kala'), d.get('vahed_sanjesh'),
         d.get('gorooh_kala'), d.get('noe_kala'), d.get('tarikh_ersal'),
         d.get('vahed_darkhast'), d.get('tarikh_faalsazi_kod'),
         d.get('vaziat','پیش‌نویس'), d.get('tozihaat'), sid))
    conn.commit()
    conn.close()
    return jsonify({'success': True})

@app.route('/api/shenasname/<int:sid>', methods=['DELETE'])
@login_required
def delete_shenasname(sid):
    if current_user.role != 'admin':
        return jsonify({'error': 'دسترسی ندارید'}), 403
    conn = get_db()
    conn.execute('DELETE FROM shenasname WHERE id=?', (sid,))
    conn.commit()
    conn.close()
    return jsonify({'success': True})

@app.route('/api/shenasname/stats', methods=['GET'])
@login_required
def shenasname_stats():
    conn = get_db()
    total = conn.execute('SELECT COUNT(*) as c FROM shenasname').fetchone()['c']
    by_vaziat = conn.execute('SELECT vaziat, COUNT(*) as c FROM shenasname GROUP BY vaziat').fetchall()
    by_gorooh = conn.execute('SELECT gorooh_kala, COUNT(*) as c FROM shenasname GROUP BY gorooh_kala').fetchall()
    by_noe = conn.execute('SELECT noe_kala, COUNT(*) as c FROM shenasname GROUP BY noe_kala').fetchall()
    recent = conn.execute('SELECT * FROM shenasname ORDER BY id DESC LIMIT 5').fetchall()
    conn.close()
    return jsonify({'total': total, 'by_vaziat': [dict(r) for r in by_vaziat],
        'by_gorooh': [dict(r) for r in by_gorooh], 'by_noe': [dict(r) for r in by_noe],
        'recent': [dict(r) for r in recent]})

if __name__ == '__main__':
    init_db()
    import os
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=False)
