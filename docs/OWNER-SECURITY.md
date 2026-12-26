# Bảo mật chủ sở hữu

## Đăng nhập và quản lý phiên

- Dùng tên tài khoản quản trị và mật khẩu hiện tại trên đúng tên miền HTTPS. Tài khoản từng đăng ký khóa thiết bị cũng đăng nhập theo cách này. Đăng nhập Google và mã khôi phục của người nghe không cấp quyền quản trị.
- Dùng mật khẩu riêng cho tài khoản quản trị và lưu trong trình quản lý mật khẩu. Đổi mật khẩu sẽ đóng mọi phiên. Hãy kiểm tra quyền truy cập trước khi đăng xuất thiết bị cuối cùng.
- Ứng dụng đã ngừng đăng ký, xác minh và khôi phục bằng khóa thiết bị. Các bảng cũ vẫn ở D1 để tương thích với lịch sử migration. Website không thể xóa khóa đã lưu trong thiết bị của bạn.
- Phiên quản trị hết hạn sau 15 phút không tương tác hoặc tối đa 8 giờ. Nghe audio nền không gia hạn phiên. Mở **Tài khoản → Bảo mật** để xem 30 sự kiện gần nhất, địa chỉ IP nếu có và đóng từng phiên hoặc mọi phiên. Khi website đang mở, ứng dụng kiểm tra phiên khác định kỳ. Thông báo này chỉ hiện trong ứng dụng.

## Làm việc cùng lập trình viên

1. Cộng tác viên làm việc trên nhánh riêng hoặc bản sao của repo. Dùng `npm ci`, `npm run dev` và D1/R2 cục bộ với dữ liệu thử. Có thể tạo tài khoản quản trị riêng cho bản thử theo [hướng dẫn khởi tạo](NEW-SITE.md). Không chia sẻ quyền sửa dự án thật, thông tin đăng nhập, tệp cấu hình bí mật hay bản sao dữ liệu người dùng.
2. Chạy `npm run check`, `npm run test:owner`, `npm run test:api`, `npm run test:ui`, `npm run test:migration` và `npm run build`. Kiểm thử khóa dùng thiết bị giả lập và D1 tạm thời.
3. Yêu cầu pull request, kiểm thử thành công và chủ sở hữu duyệt trước khi gộp. Tệp CODEOWNERS chỉ định người xem xét. Phải bật quy tắc bảo vệ nhánh trên GitHub để bắt buộc duyệt. Kiểm tra cả thay đổi trong workflow, gói phụ thuộc, script cài đặt, cơ sở dữ liệu và mã xác thực.
4. Chỉ chủ sở hữu triển khai mã đã xem xét. Nếu dùng Cloudflare độc lập, cấp quyền riêng cho môi trường thử và môi trường chính thức. Lưu token trong GitHub Environment được bảo vệ, giới hạn nhánh triển khai và người duyệt. Quyền triển khai ứng dụng hoặc sửa trực tiếp D1 cho phép thay đổi cơ chế xác thực.
5. Bật xác thực nhiều lớp và giữ phương thức khôi phục cho GitHub, email, Sites, tài khoản tên miền, lưu trữ và thanh toán. Trước khi chia sẻ mã, kiểm tra lịch sử Git và thu hồi mọi bí mật từng bị công khai.

## Nâng cấp cơ sở dữ liệu

Áp dụng migration `0023_owner_security.sql` sau `0022_story_view_days.sql` đúng một lần. Chỉ mục duy nhất giới hạn số tài khoản quản trị. Nếu dữ liệu nhập có nhiều quản trị viên, cần chủ sở hữu kiểm tra và xác định tài khoản hợp lệ trước khi nâng cấp. Không tự xóa hoặc hạ quyền người dùng.
