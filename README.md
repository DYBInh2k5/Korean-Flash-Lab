# Korean Flash Lab

Ung dung hoc tieng Han theo mo hinh flashcard.

## Tinh nang
- Tao bo the va them the tu vung
- On tap theo thuat toan lap lai ngat quang (SM-2)
- Quiz 2 che do: trac nghiem 4 dap an va go dap an
- Cham typing thong minh hon: bo dau cau, chuan hoa khoang trang, chap nhan loi nho
- TTS tieng Han (ko-KR) cho review, quiz va danh sach the
- Thong ke: tong the, the den han, do chinh xac, streak, so lan hoc hom nay
- Bieu do lich su quiz 14 ngay theo mode MCQ va Typing
- Bo loc lich su quiz 7/14/30 ngay
- Hien diem trung binh tung mode ngay tren chart
- Bang tu vung kho nhat de uu tien on lai
- Nut "On ngay" tu bang tu kho de day the len khu vuc review
- Gan nhan muc do kho theo mau (Kho / Can on / Tam on)
- Xuat bao cao tuan CSV (lich su quiz + tu kho)
- Loc bao cao CSV theo tung deck
- Hien "lan on gan nhat" trong bang tu kho
- Import CSV hang loat vao deck
- Ho tro keo-tha (drag-drop) file CSV de import nhanh
- Ho tro xuat bao cao JSON theo ngay/deck
- Mapping cot import linh hoat voi aliases (vd: term/word/tu -> front, meaning/nghia -> back)
- Gioi han import: toi da 1MB va 2000 dong moi lan
- Tra thong tin bo qua theo dong khi import bi loi du lieu
- Settings luu mac dinh deck/thong ke/quiz mode tren trinh duyet
- Dong bo da thiet bi qua tai khoan dang nhap (du lieu luu tren server SQLite)

## Dinh dang CSV import
Header bat buoc:
- front
- back

Aliases duoc chap nhan:
- front: front, term, word, romanization, tu, tuvung
- back: back, meaning, translation, nghia, vietnamese
- example: example, hangul, vi du, vidu, sentence
- notes: notes, note, ghi chu, ghichu

Header tuy chon:
- example
- notes

Vi du:
```csv
front,back,example,notes
annyeong,xin chao,안녕,Cau chao than mat
haksaeng,hoc sinh,학생,Tu vung TOPIK 1
```

## Cai dat
```bash
npm install
npm start
```

Mo trinh duyet tai `http://localhost:3000`

## Bien moi truong
Tao file `.env` tu `.env.example` va cap nhat gia tri:

- PORT
- JWT_SECRET

Khuyen nghi dat `JWT_SECRET` dai va ngau nhien cho moi moi truong.

## Dua len GitHub
1. Tao repository rong tren GitHub.
2. Khoi tao va push:

```bash
git init -b main
git add .
git commit -m "feat: initial release of Korean Flash Lab"
git remote add origin https://github.com/<your-user>/<your-repo>.git
git push -u origin main
```

Xem checklist chi tiet tai `GITHUB_UPLOAD_CHECKLIST.md`.

## CI/CD
- GitHub Actions workflow tai `.github/workflows/ci.yml`.
- Chay khi push/pull request vao `main`.
- Kiem tra: `npm ci`, syntax check, smoke test startup.

## Release
- Release notes ban dau: `RELEASE_NOTES_v1.0.0.md`.
- Co the tao git tag:

```bash
git tag -a v1.0.0 -m "Release v1.0.0"
git push origin v1.0.0
```

## Tai khoan mau
Ban tu dang ky tren man hinh dau tien. Moi tai khoan moi se duoc seed 1 bo the tieng Han co ban.

## Cong nghe
- Backend: Node.js + Express
- DB: SQLite (better-sqlite3)
- Auth: JWT
- Frontend: HTML/CSS/Vanilla JS
