# MR0C Manager — Device ID và Gmail OTP

Đăng nhập quản trị ưu tiên bằng **Device ID + Gmail OTP 6 số**. Luồng SSH challenge 8 số là luồng cũ.

## Server Owner
1. Trên trang đăng nhập, chọn **Device ID + Gmail OTP**.
2. Chọn **Server Owner**, bấm **Lấy thiết bị** để tạo Device ID dạng `MR0C-` kèm 36 ký tự hex.
3. Nhập Gmail trùng với `MR0C_ROOT_AUTH_EMAIL` đã cấu hình trên Vercel.
4. Dán Public Key Ed25519 từ Termux → Public Key Viewer.
5. Bấm **Gửi mã Gmail 6 số**, nhập mã nhận được và chọn **Xác minh và đăng nhập**.

Server Owner có thể đăng ký Device ID đang ở trạng thái pending của chính mình. Không cần gửi mã đó đi duyệt.

## Owner
1. Server Owner tạo mã thiết bị từ trang đăng nhập và gửi mã cho Owner.
2. Server Owner duyệt mã trong mục quản lý mã thiết bị.
3. Owner chọn **Owner**, nhập username, Gmail đã gắn trong Quản lý Owner, Device ID đã được duyệt và Public Key Ed25519.
4. Owner yêu cầu OTP qua Gmail, sau đó nhập mã 6 số để xác minh.

## Cấu hình gửi email
Thiết lập các biến môi trường server-side trên Vercel:
- `MR0C_ROOT_AUTH_EMAIL`: Gmail của tài khoản Server Owner hiện hữu.
- `SMTP_USER`: Gmail dùng để gửi email OTP.
- `SMTP_APP_PASSWORD`: App Password của Gmail gửi thư (không dùng mật khẩu đăng nhập Gmail).

Không đưa App Password hoặc khóa riêng SSH vào trình duyệt hay script Termux. Email OTP có hiệu lực 5 phút và tối đa 5 lần nhập sai.

## Bảo mật
- Backend kiểm tra vai trò và Gmail đã đăng ký; không tin vai trò do client tự gửi.
- Device ID được lưu dưới dạng HMAC, không lưu chuỗi gốc.
- OTP chỉ lưu dạng hash, có thời hạn và giới hạn thử.
- Public Key Ed25519 được đăng ký sau khi OTP hợp lệ; private key không được gửi lên server.
- Thu hồi thiết bị sẽ thu hồi các phiên đăng nhập gắn với thiết bị đó.
- Modder vẫn dùng username và mật khẩu; phân quyền backend hiện có được giữ nguyên.
