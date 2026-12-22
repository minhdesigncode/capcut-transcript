# capcut-transcript

Xuất phụ đề từ project CapCut ra file `.srt` hoặc `.txt`, ngay trong trình duyệt.

- **Không upload:** file được đọc bằng `FileReader`, không có server nào nhận file.
- **Không tracking:** không analytics, không pixel, không cookie, font tự host.
- **Khoá bằng CSP:** `vercel.json` đặt `connect-src 'none'`, nên trình duyệt chặn mọi kết nối ra ngoài từ trang.

## Dùng

1. Trong CapCut, tạo Auto captions rồi lưu project.
2. Bấm **Copy đường dẫn & chọn file**: trang copy đường dẫn thư mục project rồi mở hộp chọn file.
   - macOS: trong hộp chọn file bấm ⌘⇧G → ⌘V → Enter, rồi chọn `<tên project>/draft_info.json`
   - Windows: bấm Ctrl+V vào ô tên file → Enter, rồi chọn `<tên project>\draft_content.json`
3. Kéo file vào trang, chọn SRT hoặc TXT, bật IN HOA nếu cần, rồi tải về hoặc copy.

## Cấu trúc

| File | Vai trò |
|---|---|
| `index.html` | Trang công cụ, gói trong 1 màn hình desktop (2 cột) |
| `hoi-dap.html` | Vì sao an toàn + Hỏi đáp (mở từ nav và từ ô lỗi) |
| `app.js` | Đọc file project, xuất SRT/TXT (không gọi mạng) |
| `styles.css`, `fonts.css`, `fonts/` | Giao diện, font Bricolage Grotesque + Space Mono tự host |
| `vercel.json` | Header bảo mật (CSP, Referrer-Policy…) |

Site tĩnh, không cần build. Chạy thử: `python3 -m http.server` trong thư mục này.

## Giới hạn

Một số bản CapCut mới (và 剪映 6+) mã hoá file project. Khi đó công cụ báo lỗi rõ ràng thay vì xuất file sai.

---

Công cụ độc lập, không liên kết với CapCut hay ByteDance. Làm bởi [Nora](https://nora-productdesign.vercel.app).
