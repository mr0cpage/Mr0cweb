# MR0C Manager — Device ID và Gmail OTP

SSH key không còn được dùng để đăng nhập website.

## Server Owner
- Gmail phải trùng với `MR0C_ROOT_AUTH_EMAIL` trên Vercel.
- Device ID gồm đúng 12 từ do Termux tạo và lưu trên thiết bị.
- Gửi yêu cầu xác minh; mã 6 số được gửi đến Gmail đã đăng ký.

## Owner
- Tài khoản Owner cần được tạo bởi Server Owner.
- Server Owner gắn Gmail nhận mã trong mục Quản lý Owner.
- Owner chỉ nhận mã ở đúng Gmail đã đăng ký; thay Gmail sẽ thu hồi các phiên và thiết bị cũ.

## Cấu hình gửi email
Thiết lập hai biến môi trường server-side trên Vercel:
- `RESEND_API_KEY`: API key của Resend.
- `MR0C_AUTH_FROM_EMAIL`: địa chỉ gửi thuộc domain đã xác minh tại Resend (ví dụ `MR0C Manager <security@your-verified-domain>`).

Không đưa API key vào trình duyệt hoặc script Termux. Không lưu mật khẩu Gmail. Email OTP có hiệu lực 5 phút và tối đa 5 lần nhập sai.

## Bảo mật
- Server kiểm tra vai trò và Gmail đã đăng ký; không tin vai trò do client tự gửi.
- Device ID được lưu dưới dạng HMAC, không lưu chuỗi 12 từ gốc.
- Mã OTP chỉ lưu dạng hash, có thời hạn và giới hạn thử.
- Thu hồi thiết bị sẽ thu hồi các phiên đăng nhập gắn với thiết bị đó.
- Modder vẫn dùng username và mật khẩu; phân quyền backend hiện có được giữ nguyên.
