# Hội viên, quyền xem truyện và bình luận

## Chuẩn bị

Dùng nhánh có đầy đủ lịch sử đến `0018_vip_reconciliation.sql`. Chạy `npm ci` theo tệp khóa và áp dụng lần lượt `0019_member_access.sql` và `0020_manual_vip.sql` đúng một lần, chỉ chạy các bản còn thiếu trên cơ sở dữ liệu đích trước khi chạy mã mới. Các bản cập nhật chỉ thêm cột và bảng. Với Sites, giữ nguyên định danh và liên kết D1, R2 của đúng dự án, để Sites áp dụng migration khi triển khai. Xem hướng dẫn trong [tài liệu dự án](CHUNG-CUC-GIOI.md) trước khi chọn môi trường. Không chép dữ liệu thử lên web.

## Đăng nhập bằng Google

1. Tạo hoặc chọn ứng dụng **Web application** trong [Google Auth Platform](https://console.cloud.google.com/auth/clients). Thêm địa chỉ gốc của website vào **Authorized JavaScript origins**. Dùng đúng giao thức và tên miền đang chạy. Thêm riêng từng địa chỉ nếu có nhiều tên miền.
2. Trong **Góc quản trị → Người dùng → Đăng nhập bằng Google**, nhập **Client ID** công khai rồi lưu. Máy chủ cũng hỗ trợ biến `GOOGLE_CLIENT_ID` có ưu tiên cao hơn. Không nhập Client Secret. Nút chỉ xuất hiện khi có Client ID.
3. Thử bằng cửa sổ riêng tư. Người nghe mới được tạo tài khoản thường. Tài khoản có sẵn cùng email cần đăng nhập bằng mật khẩu, mở **Tài khoản → Liên kết Google**, nhập mật khẩu hiện tại và chọn đúng email Google. Không tự gộp tài khoản bằng email.
4. Nếu có chính sách bảo mật riêng ở tên miền, kiểm tra hướng dẫn [Google Identity Services](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) cho nguồn script và cửa sổ bật lên. Kiểm tra cả tài khoản ngoài nhóm thử nghiệm trước khi mở rộng.

Máy chủ xác thực chữ ký Google cùng issuer, audience, hạn dùng, email và nonce dùng một lần. Không lưu ID token trong hồ sơ. Việc tắt Google có thể làm người chỉ dùng Google không đăng nhập được.

## Gói hội viên

Trong **Góc quản trị → Hội viên → Gói hội viên và thanh toán SePay**, bật một, hai hoặc ba gói, sau đó đặt số ngày và giá bán tương ứng. VIP 1, 2 và 3 có cùng quyền nghe. Thời hạn tùy theo gói. Ẩn một gói không thay đổi quyền lợi của đơn đã trả tiền.

- Mỗi đơn giữ giá và số ngày tại thời điểm đặt. Quyền nghe được kích hoạt tự động sau khi webhook SePay khớp đúng đơn và số tiền. Gia hạn cộng thêm thời gian vào cuối kỳ đã trả, kể cả khi chọn thời hạn khác. Không tự động thu tiền.
- Trang Hội viên và Tài khoản hiện thẻ hội viên, hạn sử dụng theo giờ Việt Nam và thời gian còn lại. Hết hạn thì mất quyền nghe theo gói. Quyền nghe đã cấp trước đây vẫn có hiệu lực.
- VIP được mua hoặc được tặng đều không tự cấp quyền xem truyện riêng tư.
- Mục **Thông tin truyện** giữ nguyên nội dung đã nhập trong trường cũ.

## Người dùng

Trong **Góc quản trị → Người dùng**, bấm ngôi sao để chuyển tài khoản giữa **Mọi người** và **Chú ý**. Mỗi tài khoản thuộc một danh sách. Việc đổi nhóm không thay đổi quyền nghe, quyền xem hoặc thời hạn VIP.

- Tìm theo tên, email, tên đăng nhập hoặc tên ghi nhớ trong nhóm đang mở. Lọc người đang nghe, VIP theo gói, VIP sắp hết hạn trong 7 ngày hoặc đã hết hạn. Mở chi tiết để đặt tên ghi nhớ hoặc chuyển tài khoản vào thùng rác.
- Chọn **Cấp VIP** hoặc **Quản lý VIP**, chọn VIP 1, 2 hoặc 3. Các số tương ứng với ba gói trong cấu hình hội viên. Quản trị viên có thể tặng cả gói đang ẩn trên trang bán. Kiểm tra số ngày, tài khoản và hạn dự kiến, thêm ghi chú nếu cần rồi xác nhận. VIP được cộng vào cuối kỳ hiện có, không tạo đơn, giao dịch hay doanh thu.
- Trong **Lịch sử cấp thủ công**, có thể thu hồi phần chưa sử dụng của một lần cấp. Các kỳ tiếp theo được đưa lên sớm hơn, giữ đủ thời lượng đã mua. Lịch sử ghi người thao tác, thời điểm và ghi chú nội bộ.

## Truyện riêng và Audio

1. Mở bộ riêng tư ở trang chi tiết truyện, chọn **Giới thiệu → Quyền xem truyện riêng tư**. Tìm người nghe theo tên hoặc email, hoặc lọc **Chú ý**. Chọn **Thêm quyền xem** để cấp riêng cho bộ này.
2. Lọc **Đã cấp quyền** và chọn **Thu hồi** để bỏ quyền xem. Thao tác lưu ngay. Tập miễn phí trong bộ riêng vẫn yêu cầu quyền xem bộ đó.
3. Trong **Audio**, chọn **Khóa** để giới hạn tập đã phát hành cho hội viên còn hạn và tài khoản có quyền nghe riêng. Mọi gói mở được cả tập cũ và mới, kể cả khi chưa đo thời lượng. **Mở khóa** cho phép mọi tài khoản đã đăng nhập có quyền xem bộ này nghe tập đã phát hành. Tập chưa phát hành vẫn chỉ dành cho quản trị viên.
4. **Gắn nhãn YouTube** và **Gỡ nhãn YouTube** chỉ đổi nhãn trên các tập đã chọn. Không tải lên YouTube, thay đổi khóa, hoặc công khai tên YouTube nội bộ của bộ truyện.

## Bình luận

Ai xem được bộ truyện có thể đọc bình luận. Đăng nhập để bình luận và chấm 1–5 sao. Mỗi người có một điểm cho mỗi truyện, chọn lại để cập nhật. Người viết được sửa, xóa bình luận của mình. Quản trị viên được xóa bình luận vi phạm. Không hiển thị lại dữ liệu bình luận từ tính năng đã ngừng trước đây.

## Kiểm tra trước khi đưa lên web

Chạy `npm run check`, `npm run test:api`, `npm run test:ui`, `npm run test:audio`, `npm run test:quality`, `npm run test:playback`, `npm run test:migration` và `npm run build`. Bộ kiểm thử sử dụng D1, R2, máy chủ xác minh và thanh toán mô phỏng. Sau khi cấu hình Client ID trên đúng tên miền, kiểm tra đăng nhập thật và liên kết một tài khoản thử đã có mật khẩu.
