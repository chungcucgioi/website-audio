# Thư viện và lượt xem

## Lọc và sắp xếp

- **Mới cập nhật** dùng cùng danh sách với trang chủ. Chỉ lấy bộ có ít nhất một tập audio đã phát hành, chưa xóa. Lấy mốc tạo hoặc sửa tập mới nhất để xếp giảm dần, không giới hạn bảy ngày. Chỉ sửa giới thiệu hoặc Chap sẽ không đẩy truyện lên đầu mục này.
- **Đề cử** lấy các bộ được đánh dấu ở **Góc quản trị → Truyện đề cử** và sử dụng thứ tự mặc định của trang chủ.
- **Xem nhiều** sắp xếp theo tổng lượt xem từ cao xuống thấp. Các lối tắt tương ứng là `/thu-vien?status=recent`, `/thu-vien?status=picks` và `/thu-vien?status=popular`. Liên kết cũ đến bảng xếp hạng chuyển về Thư viện.
- Hàng đầu gồm **Tất cả**, **Đang ra**, **Hoàn thành** và **Riêng tư**. Chỉ quản trị viên thấy **Riêng tư**. Người nghe đã được cấp quyền vẫn tìm được truyện tương ứng trong thư viện của mình. Chọn thể loại trực tiếp ở hàng thể loại.
- Trang chủ và thẻ truyện hiển thị biểu tượng mắt kèm số gọn. Mở chi tiết hoặc trỏ vào số lượt xem để xem số đầy đủ.

## Cách ghi nhận

Mỗi bộ bắt đầu từ 0 khi áp dụng bản cập nhật. Không quy đổi lượt phát cũ thành lượt xem. Một lượt hợp lệ cần mở trang chi tiết truyện hoặc trang nghe của bộ đó 8 giây liên tục ở tab đang hiển thị. Tạm ẩn tab trước khi đủ thời gian sẽ bắt đầu tính lại khi quay về. Đổi tập trong cùng bộ không nhân số lượt.

Máy chủ ký xác nhận tạm thời theo người xem và bộ truyện, sau đó kiểm tra tuổi của xác nhận và quyền xem lần nữa. Mỗi tài khoản được tính tối đa một lần trong 30 phút cho mỗi bộ. Với khách, hệ thống ước tính theo địa chỉ mạng do nền tảng cung cấp, nhóm trình duyệt và loại thiết bị. Khách dùng chung mạng và trình duyệt có thể được tính chung. Khi thiếu địa chỉ tin cậy, cookie ngẫu nhiên cùng website có hiệu lực một giờ được dùng thay thế.

Bảng chống trùng chỉ lưu mã đã băm có khóa theo từng bộ và thời điểm, không lưu IP dạng thô. Khóa được tạo riêng trên máy chủ. Các dòng quá hạn được dọn theo lô khi phát sinh lượt mới. Bộ đếm không thay đổi ngày cập nhật bộ truyện và không phát sự kiện yêu cầu mọi người tải lại dữ liệu. Bỏ qua quản trị viên và các yêu cầu tự động nhận diện được. Không xem số lượt là số người duy nhất hay bằng chứng thanh toán.

## Vận hành

- Áp dụng migration `0021_story_views.sql` sau `0020_manual_vip.sql` trên môi trường chưa cập nhật. Sites tự áp dụng khi triển khai. Không chạy lại các migration cũ.
- Máy chủ giới hạn theo nhóm yêu cầu và theo địa chỉ mạng khi có. Một số nhóm có giới hạn tổng trong từng phiên bản Worker đang chạy. Mã 429 đi kèm thời gian thử lại. Đăng nhập và đăng ký còn có bộ đếm dùng chung trong D1. Không chia sẻ bộ nhớ đệm danh mục có thông tin tài khoản. Ảnh bìa phải qua kiểm tra quyền trước khi trả mã 304.
- Các đường dẫn đối soát thanh toán giữ cơ chế xác thực riêng. Nội dung tải lên và luồng phát audio có giới hạn riêng. Nếu ghi nhận nhiều phản hồi 429 từ người nghe hợp lệ, kiểm tra theo nhóm yêu cầu trước khi điều chỉnh ngân sách trong `lib/traffic-guard.ts`.
- Giới hạn trong Worker có thể đặt lại khi Worker khởi động lại và không thay thế kiểm soát lưu lượng ở tầng mạng. Bản này không thay đổi cấu hình WAF, DNS hoặc gói dịch vụ của nhà cung cấp.
- Kiểm tra bằng `npm run check`, `npm run test:ui`, `npm run test:api`, `npm run test:audio`, `npm run test:quality`, `npm run test:playback`, `npm run test:migration` và bản dựng sản xuất. Chỉ dùng dữ liệu mô phỏng để thử giới hạn hoặc lượt xem.
