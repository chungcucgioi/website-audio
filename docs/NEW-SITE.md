# Dựng website nghe truyện trên Sites

## Chuẩn bị dự án

Chỉ làm theo hướng dẫn này khi tạo website mới với cơ sở dữ liệu riêng. Nếu cần chuyển dữ liệu đang sử dụng, xem [quy trình sao lưu và khôi phục](migration/RUNBOOK.md).

1. Dùng Node.js 22.13 trở lên và chạy `npm ci` trong thư mục gốc của kho mã nguồn.
2. Chọn đúng dự án Sites. Trong `.openai/hosting.json`, `DB` là tên liên kết cơ sở dữ liệu D1 và `BUCKET` là tên liên kết kho tệp R2 riêng tư. Cấu hình mã dự án đích khi triển khai. Kho GitHub không chứa mã dự án đang chạy.
3. Dùng `npm run build` cho Sites. Chạy [các bước kiểm tra](NEW-SITE-VERIFICATION.md) với dữ liệu thử trước khi đưa website vào sử dụng.

Website mới có các thể loại mặc định. Thư viện ban đầu trống. Người đăng ký đầu tiên có quyền người nghe như các tài khoản đăng ký sau.

## Tạo quản trị viên đầu tiên

Nếu đã có quản trị viên, bỏ qua mục này. Quy trình khởi tạo giữ nguyên mật khẩu và quyền của tài khoản hiện có.

1. Trên máy riêng, mở terminal trong thư mục gốc của dự án và chạy `node scripts/create-admin-hash.mjs`. Nhập và xác nhận mật khẩu dài từ 12 đến 128 ký tự. Terminal sẽ ẩn nội dung nhập.
2. Sao chép riêng dòng mã băm mà công cụ trả về vào biến bí mật `NGHE_BOOTSTRAP_ADMIN_PASSWORD_HASH` trong cài đặt của dự án Sites đích. Không thêm dấu cách hay xuống dòng. Giữ mật khẩu và mã băm ngoài Git, nhật ký và tin nhắn.
3. Triển khai với cấu hình vừa lưu. Mở website và đăng nhập bằng tên `admin` cùng mật khẩu vừa chọn. Kiểm tra xem bạn có mở được **Góc quản trị** hay không.
4. Sau khi đăng nhập thành công, xóa biến bí mật khởi tạo khỏi cài đặt và áp dụng lại cấu hình. Đăng xuất rồi đăng nhập lại để kiểm tra. Tài khoản quản trị đã được lưu trong D1.

Nếu thiếu mã băm, sai định dạng hoặc trùng tên hay mã tài khoản, ứng dụng sẽ bỏ qua bước tạo quản trị viên. Hãy kiểm tra đúng dự án, liên kết D1 và cấu hình biến bí mật. Không xóa tài khoản đang có để thử lại.

## Chuyển danh mục truyện

Trong **Xuất Nhập Truyện**, tệp JSONL chứa thông tin bộ truyện, thể loại, trạng thái hiển thị và bìa. Ảnh đã tải lên nằm trong tệp, còn ảnh liên kết giữ nguyên URL. Tệp có cả **Tên Gốc** và **Tên Youtube**, nên chỉ chia sẻ với quản trị viên được phép.

Mặc định, ứng dụng bỏ qua truyện trùng mã. Chọn **Cập nhật thông tin và bìa của truyện trùng mã** nếu muốn thay các thông tin này. Ứng dụng luôn bỏ qua truyện đang trong thùng rác.

Tệp JSONL không chứa audio, nội dung Chap, tài khoản, phiên đăng nhập, quyền xem hay nghe, tiến độ và danh sách yêu thích. Khi nhập vào website mới, cần tải audio và Chap riêng, sau đó cấp lại quyền cho người được xem truyện riêng tư.
