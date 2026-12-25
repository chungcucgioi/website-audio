# Bảo mật chủ sở hữu

## Bật Passkey

1. Truy cập trực tiếp tên miền HTTPS của website bằng trình duyệt trên thiết bị cá nhân. Đăng nhập bằng mật khẩu quản trị. Sau khi nâng cấp, phiên quản trị cũ cần đăng nhập lại.
2. Vào **Tài khoản → Bảo mật** ở `/tai-khoan/bao-mat`. Nhập tên để nhận diện thiết bị và mật khẩu hiện tại. Chọn **Thiết lập Passkey**.
3. Tạo khóa theo hướng dẫn của hệ điều hành rồi chọn **Xác nhận Passkey**. Nếu chưa xác nhận, khóa mới chưa có hiệu lực. Không chia sẻ mật khẩu, mã PIN thiết bị hoặc mã dự phòng.
4. Lưu 10 mã dự phòng ngoại tuyến ở nơi riêng tư trước khi đóng màn hình. Đăng ký thêm một khóa trên thiết bị độc lập. Thử đăng nhập trong cửa sổ riêng bằng mật khẩu và Passkey trước khi cất khóa dự phòng.

Website chỉ cho phép một người dùng mang vai trò quản trị. Người nghe vẫn đăng nhập như bình thường. Google không cấp phiên quản trị. Mã khôi phục mật khẩu cũ của chủ sở hữu hết hiệu lực khi kích hoạt Passkey.

## Mất thiết bị hoặc phát hiện đăng nhập lạ

- Nếu còn một khóa khác, đăng nhập bằng khóa đó. Trong **Bảo mật**, gỡ khóa bị mất, kiểm tra các thiết bị và tạo bộ mã dự phòng mới.
- Nếu mất toàn bộ khóa, đăng nhập bằng mật khẩu quản trị, chọn **Mất Passkey? Dùng mã dự phòng** ở bước xác nhận. Nhập một mã, tạo khóa mới và xác nhận. Khi thành công, hệ thống thu hồi tất cả khóa, mã và phiên cũ. Lưu lại bộ mã mới.
- Mã dự phòng cần đi kèm mật khẩu. Mã chỉ dùng để thay khóa. Nếu mất cả mật khẩu lẫn phương thức xác minh, không có đường khôi phục tự động cho quản trị viên.
- Khóa gắn với tên miền. Trước khi chuyển tên miền, kiểm tra việc đăng nhập và lưu mã dự phòng. Không bỏ môi trường cũ khi chưa xác nhận quyền quản lý ở đích.
- Phiên quản trị hết hạn sau 15 phút không tương tác hoặc tối đa 8 giờ. Nghe audio nền không gia hạn phiên. Mở **Tài khoản → Bảo mật** để xem 30 sự kiện gần nhất, địa chỉ IP nếu có và đóng từng phiên hoặc mọi phiên. Khi website đang mở, ứng dụng kiểm tra phiên khác định kỳ. Thông báo này chỉ hiện trong ứng dụng.

## Làm việc cùng lập trình viên

1. Cộng tác viên làm việc trên nhánh riêng hoặc bản sao của repo. Dùng `npm ci`, `npm run dev` và D1/R2 cục bộ với dữ liệu thử. Có thể tạo tài khoản quản trị riêng cho bản thử theo [hướng dẫn khởi tạo](NEW-SITE.md). Không chia sẻ quyền sửa dự án thật, thông tin đăng nhập, tệp cấu hình bí mật hay bản sao dữ liệu người dùng.
2. Chạy `npm run check`, `npm run test:owner`, `npm run test:api`, `npm run test:ui`, `npm run test:migration` và `npm run build`. Kiểm thử khóa dùng thiết bị giả lập và D1 tạm thời.
3. Yêu cầu pull request, kiểm thử thành công và chủ sở hữu duyệt trước khi gộp. Tệp CODEOWNERS chỉ định người xem xét. Phải bật quy tắc bảo vệ nhánh trên GitHub để bắt buộc duyệt. Kiểm tra cả thay đổi trong workflow, gói phụ thuộc, script cài đặt, cơ sở dữ liệu và mã xác thực.
4. Chỉ chủ sở hữu triển khai mã đã xem xét. Nếu dùng Cloudflare độc lập, cấp quyền riêng cho môi trường thử và môi trường chính thức. Lưu token trong GitHub Environment được bảo vệ, giới hạn nhánh triển khai và người duyệt. Quyền triển khai ứng dụng hoặc sửa trực tiếp D1 cho phép thay đổi cơ chế xác thực.
5. Bật xác thực nhiều lớp và giữ phương thức khôi phục cho GitHub, email, Sites, tài khoản tên miền, lưu trữ và thanh toán. Trước khi chia sẻ mã, kiểm tra lịch sử Git và thu hồi mọi bí mật từng bị công khai.

## Nâng cấp cơ sở dữ liệu

Áp dụng migration `0023_owner_security.sql` sau `0022_story_view_days.sql` đúng một lần. Chỉ mục duy nhất giới hạn số tài khoản quản trị. Nếu dữ liệu nhập có nhiều quản trị viên, cần chủ sở hữu kiểm tra và xác định tài khoản hợp lệ trước khi nâng cấp. Không tự xóa hoặc hạ quyền người dùng. Sau khi đã bật Passkey, tránh quay về phiên bản ứng dụng không thực hiện xác minh hai bước.
