# Chung Cực Giới

Hướng dẫn kiểm tra **Chung Cực Giới** với dữ liệu tách biệt.

Tệp `.openai/hosting.json` khai báo tên liên kết lưu trữ. Trước khi triển khai, xác nhận đúng dự án, D1, R2 và bản sao có thể khôi phục theo [quy trình chuyển đổi](migration/RUNBOOK.md).

## Cách xem bản thử

1. Dùng Node 22.13 trở lên và chạy `npm ci`. Chạy `npm run dev` trong môi trường phát triển với liên kết D1 và R2 cục bộ, không gắn kho thật. Áp dụng các migration trong thư mục drizzle theo thứ tự cho cơ sở dữ liệu thử mới. Với bản sao đã có lịch sử migration, kiểm tra mốc và chỉ áp dụng phần còn thiếu. Sau `0016_chung_cuc_gioi.sql`, bản `0017_story_desk.sql` thêm hai tên nội bộ và cờ đề cử.
2. Đăng nhập quản trị bằng cơ chế khởi tạo sẵn có của dự án. Đăng ký tài khoản người nghe riêng. Không có mật khẩu mặc định hoặc truyện được tự công khai. Để chạy kiểm thử tự động không cần thiết lập tài khoản hay khóa cổng.
3. Tạo một truyện công khai được phép thử với bìa, giới thiệu, tên tác giả. Điền **Tên Gốc** và **Tên Youtube** rồi kiểm tra bằng tài khoản người nghe. Chỉ quản trị viên đọc được hai tên này, kể cả qua API. Đặt trạng thái **Hoàn Thành** hoặc **Đang Ra**. Trạng thái cũ ngoài hai lựa chọn này được hiển thị là Đang Ra. Trạng thái này độc lập với chế độ công khai và quyền phát.
4. Tại chi tiết truyện, tạo một tập mở sau đăng nhập, một tập khóa chưa đo thời lượng và một tập chưa phát hành. Tạo thêm một bộ riêng để thử phân quyền. Không dùng bản đầy đủ làm tệp mẫu.
5. Bấm biểu tượng tải xuống cạnh tập trong tài khoản admin để đo lại, nghe thử tại các mốc, bật hoặc tắt phát hành và tải bản gốc. Với tập ghép, tải từng tệp nguồn theo đúng thứ tự. Máy chủ truyền trực tiếp dữ liệu R2, có hỗ trợ tải tiếp. Tệp minh họa tạo động và liên kết Drive cũ không có bản gốc trong kho này. Người có quyền nghe vẫn cần nhận dữ liệu âm thanh để phát. Việc giới hạn chức năng tải gốc không ngăn được mọi cách thu lại âm thanh.
6. Kiểm tra ở cửa sổ riêng tư, vào `/truyen?status=completed`, `/thu-vien`, `/hoi-vien`. Dùng **Gói của tôi** để mở đơn, xem biên nhận, trở lại tập hoặc gửi yêu cầu. Trong **Góc quản trị**, mở riêng **Hội viên và đối soát** hoặc **Yêu cầu hỗ trợ**. Trong hồ sơ, dùng mật khẩu hiện tại để tạo mã dự phòng. Lưu riêng mã này vì máy chủ chỉ lưu giá trị băm. Đổi mật khẩu hay tạo mã khác sẽ vô hiệu hóa mã cũ.

## Giao diện và cách tìm truyện

Biểu tượng trang sách, núi và trăng vàng đi cùng tên **Chung Cực Giới**. Website dùng cùng tệp `public/chung-cuc-gioi.png` cho thanh điều hướng, chân trang, hộp đăng nhập và biểu tượng tab. Mục sửa ảnh thương hiệu đã được gỡ. Ảnh cá nhân vẫn do người dùng quản lý. Các bản sao lưu vẫn cần giữ ảnh thương hiệu cũ trong `branding/` nếu có.

- Bấm biểu tượng bảng màu trên thanh đầu trang để chọn sáng hoặc tối và một trong bốn màu Tử Vân, Bích Hải, Hổ Phách, Đào Hoa. Trình duyệt lưu lựa chọn trên thiết bị.
- Ô **Tìm truyện** tìm theo tên truyện, hỗ trợ gõ không dấu. Mở **Thư viện** để lọc theo thể loại. Danh sách tập không hiện thời lượng. Trình nghe hiển thị thời lượng khi mở audio.
- Chỉnh tốc độ và tự chuyển tập ngay ở trang chủ. Hai lựa chọn này cũng áp dụng trong trình nghe.
- Trong thư viện, bấm một thể loại để lọc, bấm lần nữa để bỏ chọn. Có thể kết hợp trạng thái, tập mới trong 7 ngày gần nhất và quyền nghe. **Nghe được** yêu cầu có ít nhất một tập mà tài khoản được phép mở.
- Biểu tượng hai mũi tên đan nhau mở ngẫu nhiên một truyện trong kết quả khi có ít nhất hai truyện. Truyện không tự phát. Có thể đổi giữa dạng thẻ và danh sách gọn.
- Mục **Có thể bạn cũng thích** chọn tối đa bốn bộ cùng tác giả hoặc thể loại trong phạm vi tài khoản được xem.
- Khi chỉnh sửa **Tài khoản**, bấm dấu × để quay lại. Người nghe không được tự xóa tài khoản.
- Trong thẻ **Audio**, **Chọn tất cả các tập** chọn tất cả tập hiện có của truyện, kể cả các trang khác và tập bị lọc. Bỏ dấu chọn từng dòng để giới hạn phạm vi. Tập mới thêm sau đó không tự được chọn.
- **Mở khóa tất cả** chỉ mở những tập đang khóa sau khi xác nhận. Tập đã mở và trạng thái phát hành giữ nguyên. Tập được mở sẽ bỏ giới hạn VIP.
- **Tải tất cả** lưu lần lượt các bản gốc vào một thư mục mới. Nếu trình duyệt không hỗ trợ chọn thư mục, cho phép tải nhiều tệp hoặc dùng liên kết từng tệp. Các tập ghép cũ giữ thứ tự từng phần.
- **Xóa tất cả** yêu cầu xác nhận rồi chuyển audio vào thùng rác của truyện. Xóa vĩnh viễn cần xác nhận riêng. Giao diện không còn thay audio, ghép tập hoặc quản lý mẫu nghe thử.

## Quản trị truyện và trang chủ

- Mở **Góc quản trị** tại `/quan-tri`. Thanh bên dẫn tới các trang chuyên biệt. Trên điện thoại, chạm nút menu ở góc trên bên trái.
- Mục **Truyện & audio** cho phép tìm cả hai tên nội bộ. Tệp xuất truyện có chứa các tên này, chỉ chia sẻ với quản trị viên được phép.
- Mở **Truyện đề cử** tại `/quan-tri/de-cu`, bấm **Đề cử** hoặc **Gỡ đề cử** trên từng bộ. Có thể chọn nhiều bộ. Thao tác này giữ nguyên quyền xem và thời điểm cập nhật nội dung.
- Trang chủ xếp ba mục thẻ ngang có bìa, tác giả, thể loại, trạng thái, số tập, thời điểm cập nhật và lời giới thiệu theo thứ tự **Truyện mới cập nhật**, **Truyện đề cử**, **Truyện hoàn thành**. Mỗi mục hiện tối đa sáu truyện trước khi mở rộng. Màn hình rộng trên 940 px hiển thị hai truyện mỗi hàng, màn hình hẹp hơn hiển thị một truyện. Mục đầu xếp theo thời điểm mới nhất của truyện và các tập hiện có. Mục cuối chỉ hiển thị các bộ có trạng thái Hoàn Thành. Mọi mục trên trang chủ đều giới hạn theo quyền xem.
- Chi tiết truyện mở ở **Giới thiệu**, tiếp theo là **Audio** và **Cảnh giới**. Quản trị viên có thêm **Chap** ngay sau **Giới thiệu**. **Audio** mặc định tăng dần theo số tập. Bật **Sắp xếp thủ công** để chỉnh thứ tự, xóa từ khóa tìm kiếm trước khi kéo thả.

## Donate trên trang truyện

- Nhấn **Donate** để quét hoặc tải QR ủng hộ. Nhấn **Đóng**, bấm bên ngoài hộp hoặc dùng phím Escape để quay lại truyện.
- Donate chỉ hiển thị ảnh ủng hộ đã lưu từ trước. Khi thay đổi thông tin người nhận, ảnh cũ sẽ ngừng hiển thị. Chức năng tải ảnh QR lên đã được gỡ.
- Donate không tạo đơn hoặc cấp VIP. Để đăng ký hay gia hạn, hãy dùng **Hội viên** và chuyển đúng nội dung của đơn.

## Mở bán hội viên qua SePay

1. Liên kết tài khoản ngân hàng với SePay. Vào **Góc quản trị → Hội viên → Gói hội viên và thanh toán SePay** trên tên miền HTTPS chính thức. Sao chép URL trong khung **Webhook SePay**.
2. Tạo [webhook tiền vào](https://developer.sepay.vn/vi/sepay-webhooks/tich-hop-webhook) bằng POST JSON tại `/api/payments/bank/webhook`. Chọn đúng tài khoản và [HMAC-SHA256](https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc). Cho phép gửi giao dịch chứa mã đơn dạng `CCG` nối với 20 ký tự từ 0–9 và A–F. Không yêu cầu cookie hoặc đăng nhập ở URL này.
3. Trong Cloudflare, mở Worker đang chạy website. Vào **Settings → Variables and Secrets**, thêm biến loại **Secret** tên `SEPAY_BANK_WEBHOOK_SECRET` với cùng khóa ký, tối thiểu 24 ký tự. Không dùng lại khóa thử, đưa khóa lên Git, gửi qua chat hay lưu vào biểu mẫu website. Áp dụng thay đổi rồi tải lại trang quản trị.
4. Kiểm tra trên môi trường thử riêng trước khi nhận tiền thật. Gửi sự kiện thử có chữ ký, kiểm tra phản hồi và nhật ký SePay. Trạng thái **Đã có khóa ký** chỉ cho biết máy chủ đã nhận cấu hình. Kiểm tra cả luồng tạo đơn, nhận biên nhận, gia hạn và gửi lại cùng sự kiện.
5. Nhập ngân hàng khớp trường `gateway` của SePay, số tài khoản khớp `accountNumber` (giữ cả số 0 ở đầu), tên chủ tài khoản, giá và thời hạn. Chỉ khi có tập khóa đã phát hành trong truyện công khai mới có thể nhận đơn. Đánh dấu xác nhận, chọn **Mở bán qua SePay**, ghi lý do và lưu.
6. Người nghe chọn gói và xác nhận để nhận mã VietQR có sẵn số tiền và mã đơn. Website gửi ngân hàng, số tài khoản nhận, số tiền và mã đơn đến `vietqr.app` để tạo mã. Không gửi tên người nghe hay mã ưu đãi. Hãy kiểm tra tên người nhận trong ứng dụng ngân hàng trước khi chuyển. Mỗi đơn có hiệu lực 15 phút.
7. Trang thanh toán kiểm tra trạng thái sau mỗi 5 giây khi đang hiển thị. Chỉ giao dịch tiền vào được ký hợp lệ và khớp đơn mới tự kích hoạt hoặc gia hạn. Không có nút duyệt tiền thủ công. Nếu đã chuyển mà chưa có biên nhận, giữ mã đơn, liên hệ hỗ trợ và tránh chuyển lần nữa.

### Khi nâng cấp

- Quyền hội viên và biên nhận hiện có được giữ nguyên. Cấu hình từng dùng QR tĩnh hoặc duyệt thủ công phải chuyển sang SePay trước khi mở bán lại. Kiểm tra các đơn đang chờ và sao kê trước khi đổi cấu hình. Tắt nhận đơn mới không hủy các đơn SePay đã tạo còn hạn.
- Đơn chưa xác nhận, giao dịch sai hoặc thiếu webhook không tự cấp quyền. Sau khi kiểm tra sự cố kết nối, có thể dùng tính năng gửi lại của SePay cho giao dịch hợp lệ khi đơn còn hạn. Kiểm tra các trường hợp đã quá hạn với ngân hàng và xử lý hoàn trả bên ngoài nếu cần.
- Máy chủ xác minh chữ ký, thời điểm ký trong vòng 5 phút, chiều tiền vào, ngân hàng, tài khoản, đúng số tiền, mã đơn duy nhất và thời hạn. Mỗi mã giao dịch chỉ được cấp quyền một lần. Kỳ mới nối tiếp kỳ đang còn hiệu lực. Nút kiểm tra trạng thái chỉ đọc kết quả máy chủ.
- Kiểm tra **Sự kiện nhận tiền và sai lệch** cùng sao kê hằng ngày, gồm tiền không rõ mã đơn, thanh toán trùng, giao dịch đến muộn, webhook lỗi và đơn cần đối soát. Đầu nhận chuyển khoản chưa có tác vụ tự kéo sao kê bù sự kiện thiếu. Đối chiếu cả những dòng sao kê mà SePay chưa gửi thông báo.

### Giá và mã ưu đãi

- Trong mỗi gói, nhập **Giá gốc** và **Giảm giá còn** bằng đồng. Ví dụ 49.000 còn 39.000 sẽ hiện giảm 20% sau khi làm tròn. Xóa giá ưu đãi và bỏ chọn yêu cầu mã để dừng giảm. Giá ưu đãi từ 1.000 đồng và thấp hơn giá gốc.
- Khi không yêu cầu mã, mọi người được giảm. Khi bật, nhập mã hoặc chọn **Tạo mã** rồi lưu. Mỗi gói có một mã dùng lại được đến khi thay đổi cấu hình. Dùng chữ cái không dấu, số, dấu gạch ngang hoặc gạch dưới. Mã không phân biệt hoa thường. Không thêm mã vào phần mô tả công khai nếu ưu đãi dành riêng.
- Người nghe để trống để mua giá gốc hoặc nhập mã và bấm **Áp dụng** trước khi tạo đơn. Máy chủ kiểm tra lại khi tạo đơn, giới hạn lượt thử và giữ nguyên giá đã chốt khi gói đổi. Kiểm tra chính sách hoàn tiền trong biểu mẫu trước khi mở bán. Nội dung đã lưu được giữ cùng với thông tin nhận tiền của đơn mới.

### Đối soát và hoàn tiền

- Khi đổi tên miền, mở quản trị trên miền mới và sao chép URL webhook vào SePay. Website hiển thị theo tên miền đang mở và không tự chỉnh tài khoản SePay. Xác minh POST thành công ở miền mới, thử phát lại cùng sự kiện, kiểm tra không cấp quyền trùng trước khi ngừng miền cũ.
- **Đối soát doanh thu** lọc ngày theo giờ Việt Nam. Sổ thu ghi theo thời điểm chuyển được SePay xác nhận. Dòng hoàn ghi theo thời điểm quản trị viên xác nhận đã hoàn toàn bộ tiền đơn bên ngoài website. Thực thu là tổng thu trừ hoàn trước phí. Đơn thử, Donate và khoản chưa khớp không nằm trong sổ này. Xuất CSV đối chiếu với sao kê, giữ riêng chứng từ ngân hàng.
- **Khoản cần đối chiếu** hiển thị tất cả bất thường chưa xử lý, kể cả chuyển thiếu, thừa, chuyển lần hai và không rõ đơn. Xác minh từng mã với ngân hàng, ghi chú cách xử lý và mã hoàn nếu có. Nếu đã giải quyết khoản chuyển sai mà không có khoản đúng để cấp VIP, đánh dấu đã xử lý từng sự kiện rồi chọn đóng đơn không cấp VIP. Khoản dư chưa ghi sổ không được ghi hoàn lần nữa vào doanh thu. Không nhập mật khẩu, OTP hoặc thông tin nhạy cảm vào ghi chú.

## Cổng thanh toán thử cũ

**SePay Sandbox** sử dụng luồng riêng cho dự án thử chưa lưu cấu hình chuyển khoản. Gói VIP 30 ngày, 49.000 đồng là ví dụ. Một lần thanh toán mua một kỳ, không tự gia hạn. Gói áp dụng với mọi tập audio đã khóa và phát hành, kể cả tập mới trong thời hạn gói. Quyền xem bộ riêng và quyền cấp tay được xét độc lập. Thời điểm lưu theo UTC, hiển thị theo giờ Việt Nam.

- Dùng dự án thử riêng với D1, R2 và cửa hàng Sandbox riêng. Đặt `CCG_SANDBOX=1`, `SEPAY_SANDBOX_MERCHANT` và các bí mật máy chủ `SEPAY_SANDBOX_KEY`, `SEPAY_SANDBOX_IPN`, `CCG_CRON_SECRET`. Dùng ba khóa khác nhau. Không lưu giá trị vào Git, tệp công khai hay nhật ký.
- Trong cổng thử, cấu hình HTTPS POST `/api/payments/sepay/ipn` dùng X-Secret-Key. Thử từ ngoài hệ thống, không có cookie hay phiên ChatGPT. Yêu cầu hợp lệ phải đến được Worker, được xác thực và tra lại từ tài khoản cổng đúng môi trường. Nếu lớp đăng nhập của dịch vụ chặn yêu cầu, cần đặt đầu nhận trên máy chủ hỗ trợ webhooks và xác thực kết nối máy chủ trước khi mở bán.
- Có thể triển khai riêng `scripts/reconcile-worker.mjs` làm Worker theo lịch trên môi trường thử. Đặt `CCG_STAGING_ORIGIN` bằng origin HTTPS của bản thử và `CCG_CRON_SECRET` cùng giá trị với máy chủ. Ví dụ lịch mỗi 2 phút gọi POST `/api/payments/reconcile`, mỗi lượt xử lý tối đa 12 đơn chờ, ưu tiên đơn kiểm tra lâu nhất. Theo dõi lỗi, độ dài hàng đợi và điều chỉnh tần suất khi cần. Lịch chưa được kích hoạt.
- Bài kiểm tra `npm run test:membership` bật nhận đơn thử qua API quản trị trong cơ sở dữ liệu cục bộ khi có ít nhất một tập hợp lệ. Trang xác nhận gửi mã phiên bản và mã ý định mua. Máy chủ tính tiền, lưu điều kiện gói rồi ký biểu mẫu mở cổng. Thời hạn 15 phút là giới hạn thử của ứng dụng. Không suy ra thời hạn QR của cổng từ mốc này. URL trở về không cấp quyền.
- Khi cổng xác nhận, mã giao dịch và mã đơn ngăn cấp kỳ trùng trong giao dịch D1. Kỳ gia hạn nối vào cuối kỳ còn hiệu lực. Lệnh ngừng nhận đơn mới giữ nguyên cấu hình kết nối để tiếp tục đối soát đơn cũ. Với khoản thu muộn, sai tiền, trùng hoặc hủy, đối chiếu trong cổng trước khi xử lý. Thao tác hoàn chỉ ghi sổ sau khi đã xác minh việc hoàn ở cổng và thu hồi phần quyền còn lại của kỳ liên quan. Không gửi lệnh hoàn tiền ngân hàng.
- Thống kê nghe thử và quay lại là lượt do trình duyệt báo, không phải số người duy nhất. Tỷ lệ đơn và thời gian cấp quyền dựa trên sổ đơn thử. Việc phát sau mua tính một lần cho mỗi kỳ đã bắt đầu có báo phát VIP thành công. Tách thao tác quản trị khỏi thống kê người nghe.

Tham khảo kỹ thuật tại [Sandbox](https://developer.sepay.vn/vi/cong-thanh-toan/sandbox), [luồng thanh toán](https://developer.sepay.vn/vi/cong-thanh-toan/luong-thanh-toan), [IPN](https://developer.sepay.vn/vi/cong-thanh-toan/IPN) và [tra cứu đơn](https://developer.sepay.vn/vi/cong-thanh-toan/API/don-hang/chi-tiet-don-hang).

## Nghiệm thu theo trang 9

Chạy `npm run check`, `npm run test:quality`, `npm run test:audio`, `npm run test:playback`, `npm run test:ui`, `npm run test:api`, `npm run test:migration` và `npm run build`. Bộ API tự chạy thêm `npm run test:membership`. Mã CC trong đầu ra và các phép kiểm tra trong mã là bằng chứng tái lập được, không chứa thông tin khách hàng. Kết quả đạt dưới đây giới hạn ở môi trường nêu trong bảng.

| Mã | Môi trường | Mong đợi | Kết quả và bằng chứng | Trạng thái |
| --- | --- | --- | --- | --- |
| CC01 | Miniflare, D1, R2 | Tách mẫu, bộ riêng, nội dung quản trị và bản gốc | So khớp byte của mẫu. Khách nhận 401 và người nghe nhận 403 khi gọi tải gốc. Không có tên chương hay khóa tệp trong danh mục thử | Đạt mô phỏng |
| CC02 | React | Đăng nhập vẫn giữ tập, tên và giá | Tìm tên truyện không dấu, mở Tập 3, xác nhận đúng mã và 49.000 đồng trong test:ui | Đạt mô phỏng |
| CC03 | Miniflare | Một đơn cho nhiều lần bấm, đúng tiền | Ba yêu cầu đồng thời trả một mã. Kiểm tra chữ ký và giá máy chủ. Chưa quét QR từ cổng | Đạt phía ứng dụng |
| CC04 | React, D1 | Đủ 30 ngày, có biên nhận, về đúng tập | Kiểm tra thời gian kết thúc trừ bắt đầu và đường dẫn tập sau khi bấm nghe. Không tự phát | Đạt mô phỏng |
| CC05 | Miniflare | Hai IPN và tra cứu đồng thời chỉ cộng một kỳ | Đếm được một khoản thu và một kỳ trong D1 sau khi gửi lặp | Đạt mô phỏng |
| CC06 | Miniflare | Xử lý khi không còn trang thanh toán | Gọi IPN không có phiên người nghe, tải lại biên nhận bằng chủ đơn. Tài khoản khác bị từ chối | Đạt phía máy chủ |
| CC07 | Cổng giả lập | Khôi phục đơn khi mất hoặc chậm IPN | Gọi đầu đối soát lịch và nút kiểm tra. Tiền trả trong hạn vẫn được nhận khi thông báo tới trễ | Đạt mô phỏng |
| CC08 | Cổng giả lập | Không cấp quyền với dữ liệu sai | Khóa sai trả 403. Tiền lệch, sai loại tiền, sai cửa hàng, mã lạ và nhiều khoản thu được ghi nhận để rà soát | Đạt mô phỏng |
| CC09 | Cổng giả lập | Phân biệt đơn hủy và trả sau hạn | Hủy được xác minh cho phép tạo lại. Trả muộn và VOID chuyển đối soát | Đạt mô phỏng |
| CC10 | Miniflare | Giữ đủ ngày gia hạn và quyền cấp tay | Kỳ sau nối đúng mốc. Hoàn kỳ trước giữ nguyên thời lượng kỳ sau. Hết VIP không xóa quyền riêng | Đạt mô phỏng |
| CC11 | Chrome, React, mô phỏng trình phát | Nghe tệp dài trên điện thoại thật | Trang chủ không tràn ngang tại 360, 390, 768 và 1.440 px. Đã chạy kiểm thử tua, hẹn giờ và đồng bộ. Chưa thử khóa màn hình, đổi mạng trên iPhone hoặc Android thật | Còn thử thiết bị |
| CC12 | Miniflare, SQLite, tệp tạm | Dừng tạo đơn, tiếp nhận đơn cũ, khôi phục dữ liệu | Đơn cũ giữ giá, IPN vẫn cấp quyền. Phục hồi bản sao thử có kỳ, khoản thu, mẫu và tệp gốc. Phát hiện thay đổi hạn 1 ms. Chưa sao lưu hệ thống thật | Đạt dữ liệu thử |

Bài thử bổ sung kiểm tra băm SHA-256 khi tải toàn bộ, tải tiếp sau byte thứ 10, tải nguồn thứ hai trong tập ghép, từ chối MP3 sai hoặc quá dài, luân chuyển mã dự phòng, đăng xuất phiên cũ và không cho dùng mã hai lần.

## Điều kiện còn lại trước khi công khai

Giữ riêng các bộ hiện có. Cần kiểm tra quyền phát hành truyện, bản thu, bìa, mẫu và nghe lại đầu, giữa, cuối hai tập có thời lượng 0 giây. Dữ liệu 0 giây chưa đủ để kết luận tệp hỏng. Cần duyệt giá, điều khoản dịch vụ, bảo mật dữ liệu, chính sách hoàn tiền, kênh hỗ trợ và tiếp nhận vấn đề bản quyền. Kiểm tra phí, khả năng nhận thông báo, tra cứu đơn và khôi phục trên đúng hạ tầng. Thử nhóm nhỏ trước khi quyết định nhận tiền thật. Nếu có sai tiền, sai quyền, lộ nội dung riêng hoặc mất tiến độ, dừng đơn mới và đối soát.

Chỉ bật mở bán sau khi đã kiểm tra webhook và thông tin người nhận. Luồng SePay Sandbox cũ chỉ phục vụ môi trường thử riêng.
