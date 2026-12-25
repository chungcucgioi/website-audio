# Kiểm tra website mới

Chạy các bước dưới đây trong môi trường thử với D1 và R2 riêng. Dùng tài khoản thử và tệp bạn có quyền sử dụng. Không ghi mật khẩu, mã băm hoặc cookie vào báo cáo kiểm thử.

## Kiểm tra tự động

Sau khi chạy `npm ci`, thực hiện lần lượt các lệnh sau trong thư mục gốc.

| Lệnh | Nội dung cần kiểm tra |
| --- | --- |
| `npm run check` | Kiểu dữ liệu TypeScript |
| `npm run test:api` | Khởi tạo quản trị viên, quyền truy cập, hội viên, tải tệp và phát audio trong Miniflare |
| `npm run test:audio` | Hẹn giờ, chuyển tập và xử lý lỗi phát |
| `npm run test:playback` | Quyền phát giữa các phiên và lưu tiến độ |
| `npm run test:ui` | Điều hướng, trình đọc Chap, tải tệp và các thao tác giao diện |
| `npm run test:quality` | Xử lý tín hiệu và giới hạn âm lượng |
| `npm run test:migration` | Đối chiếu dữ liệu mẫu và kiểm tra điều kiện chuyển hạ tầng |
| `npm run build` | Tạo bản dựng Sites trong `dist/`, gồm `dist/server/index.js` |

## Kiểm tra trên trình duyệt

1. Mở website mới ở chế độ khách. Kiểm tra thư viện trống, chế độ sáng và tối, điều hướng và hộp đăng nhập.
2. Đăng ký người nghe đầu tiên. Xác nhận tài khoản này không vào được trang quản trị. Thực hiện [khởi tạo quản trị viên](NEW-SITE.md) và kiểm tra đăng nhập lại sau khi gỡ biến bí mật.
3. Dùng quản trị viên tạo một truyện công khai và một truyện riêng tư. Thêm tập mở và tập khóa đã phát hành. Người nghe thường chỉ phát được tập mở nếu chưa có quyền riêng. Kiểm tra lần lượt VIP 1, 2 và 3 còn hạn. Cả ba gói đều nghe được tập khóa trong truyện được phép xem.
4. Xác nhận hội viên chưa được cấp quyền vẫn không thấy truyện riêng tư. Chỉ quản trị viên được đọc, tìm kiếm hoặc tải Chap.
5. Phát một tệp thử, tua và chuyển tập. Tải lại trang để kiểm tra vị trí nghe và trạng thái tạm dừng. Thử hẹn giờ và mở phiên phát trên thiết bị thứ hai.

Các bài kiểm tra tự động dùng dữ liệu và thiết bị phát mô phỏng. Với tệp lớn, mạng di động hoặc phát khi khóa màn hình, hãy kiểm tra riêng trên thiết bị thực và ghi lại kết quả.
