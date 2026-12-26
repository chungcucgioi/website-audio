# Nghe Audio

Xem [bảo mật chủ sở hữu](docs/OWNER-SECURITY.md) để quản lý thiết bị đăng nhập và kiểm tra hoạt động quản trị.
Xem [cách cấu hình SePay](docs/CHUNG-CUC-GIOI.md#mở-bán-hội-viên-qua-sepay) để bật thanh toán hội viên tự động.

Khi dựng một website mới, xem [cách tạo quản trị viên đầu tiên](docs/NEW-SITE.md) và [các bước kiểm tra trước khi sử dụng](docs/NEW-SITE-VERIFICATION.md).

Xem [Hội viên, đăng nhập Google, truyện riêng và bình luận](docs/HOI-VIEN-VA-CONG-DONG.md) để cấu hình bản cập nhật từ migration `0019_member_access.sql`.

Website nghe truyện tiếng Việt, giao diện sáng kem/xanh rừng và tối xanh rừng. React 19/Vinext trên Cloudflare Workers, D1 lưu dữ liệu và R2 lưu audio/ảnh. Giữ nguyên dữ liệu, tài khoản và quyền nghe đang có. Website public; nghe audio và thao tác cá nhân yêu cầu đăng nhập tài khoản website. Đăng nhập bằng Google có thể bật bằng Client ID ứng dụng web.

## Tài khoản, Thùng Rác và phân quyền

- Đăng ký kiểm tra định dạng email, tên miền nhận thư qua DNS và địa chỉ trùng sau khi chuẩn hóa. Kiểm tra DNS chỉ gửi tên miền và không xác minh quyền sở hữu hộp thư.
- Admin cấp quyền xem ở từng truyện riêng và quản lý thời hạn VIP trong mục Người dùng. Trang đang mở nhận thay đổi qua luồng sự kiện và tự kiểm tra lại khi luồng bị gián đoạn.
- Áp dụng migration bổ sung `0015_account_trash.sql` sau `0014`. Cột `users.archived_at` để trống khi tài khoản hoạt động. Chuyển vào Thùng Rác sẽ thu hồi mọi phiên và giữ tên đăng nhập, email, quyền cùng tiến độ đến khi khôi phục hoặc xóa vĩnh viễn.
- Chỉ admin có thể xóa vĩnh viễn tài khoản người nghe trong Thùng Rác. Thao tác cần xác nhận riêng theo ID và thời điểm chuyển vào Thùng Rác. Các bản ghi phụ thuộc được xóa theo khóa ngoại. Tên đăng nhập và email có thể dùng lại. Truyện và audio không bị ảnh hưởng.
- Với ảnh đại diện lưu trên R2, thời điểm âm đánh dấu bước xóa vĩnh viễn đã bắt đầu. Nếu kết nối bị gián đoạn, chọn **Hoàn tất xóa** để tiếp tục. Không khôi phục tài khoản ở bước này.

## Bản sửa ổn định

- Tách key của mục lục (`episodes:<story-id>`) và khung tải (`uploads:<story-id>`). Key trùng ở bản trước khiến React tái sử dụng sai các component khi admin đổi tab; có thể tạo nhiều mục lục và khung giao diện tồn dư. Có kiểm thử đổi Audio/Cảnh giới 16 lần và chuyển trang 20 lần trong lúc phát.
- Giữ một audio element khi chuyển trang nội bộ. Media Session được bọc kiểm tra từng action/metadata để trình duyệt hỗ trợ một phần không làm sập cả giao diện. Bỏ tác động của lời gọi play cũ khi nguồn đã đổi. Dọn media/context khi component thật sự bị tháo.
- Không chặn điều hướng khi upload đang chạy: tạm dừng hàng đợi, hủy phần đang truyền, giữ các phần đã hoàn tất trên máy chủ. Từng uploader có busy lease riêng để tác vụ cũ không khóa hoặc mở nhầm tác vụ mới.
- Yêu cầu JSON có timeout 20 giây; ảnh 60 giây, phần audio 120 giây, hoàn tất upload/ghép 60 giây. Có thông báo lỗi và giải phóng trạng thái bận khi timeout. Refresh nền không giữ lock vĩnh viễn; refresh sau thao tác ghi xếp một lần đọc mới sau request đang chạy. Lỗi cập nhật không xóa nội dung đã tải.
- localStorage bị chặn/hỏng hoặc Media Session không hỗ trợ không làm treo giao diện. Tiến độ trên thiết bị tối đa 500 tập gần nhất; đồng bộ từ máy chủ cũng lấy 500 tiến độ gần nhất. Tiến độ D1 cũ không bị xóa.
- Danh sách tập phân trang 100 dòng, thư viện thêm từng 24 truyện; tìm kiếm dùng deferred rendering. Ánh xạ tiến độ/quyền bằng Map/Set tránh tìm lặp trên từng dòng. Sửa CSS selector của form: radio không bị áp width/padding của input văn bản; ô tìm kiếm giữ bố cục hàng ngang và không đè lên nội dung.
- Error boundary cho phép mở lại giao diện khi có lỗi render ngoài dự kiến; đây là lớp phục hồi, không thay thế kiểm thử.

## Nghe và phân quyền

- **Mọi audio GET/HEAD/range/segment đều yêu cầu đăng nhập**. Tập mở cho mọi người chỉ mở cho người dùng đã đăng nhập. Hội viên VIP 1, 2 và 3 còn hạn nghe được mọi tập đã khóa và phát hành trong các truyện họ có quyền xem. Quyền cấp trước đây vẫn có hiệu lực.
- Công khai/Không công khai là quyền xem truyện, tách biệt quyền nghe. Truyện mới mặc định Công khai. Admin luôn thấy; truyện riêng chỉ admin và người được thêm viewer mới thấy, kể cả người all_access. Kiểm tra ở máy chủ cho state, ảnh bìa, audio, bình luận, yêu thích, tiến độ và thông báo. Người dùng không nhận nhãn/field visibility.
- Truyện dùng URL `/truyen/<slug>--<id>`, tập `/truyen/<slug>--<id>/nghe/<number>`. ID giữ liên kết đúng khi đổi tên. Decode URL được bảo vệ để URL hỏng không làm crash giao diện.
- Phiên nghe lưu theo tài khoản; F5 khôi phục tập/vị trí/trạng thái phát. Trình duyệt có thể yêu cầu bấm phát sau F5. Dấu X đóng phiên nhưng giữ tiến độ; lần sau mở lại hỏi nghe tiếp ở `max(0, vị_trí - 10)`. Lần đầu không hỏi. Chuyển trang nội bộ giữ cùng audio, có trình nghe thu nhỏ.
- Tốc độ 1x–3x, hẹn giờ, tự chuyển tập, tua 10 giây. Âm lượng giữa thanh = bản gốc; mặc định 1x/100% dùng đường phát native, giữ cao độ khi đổi tốc độ. Nút Âm thanh gốc khôi phục 1x/100% ngay mà không tải lại/tua lại. Tùy chọn cũ trước bản nâng cấp được đặt lại một lần để bỏ mức khuếch đại không bảo vệ; lựa chọn mới vẫn lưu. Không chỉnh sửa file gốc. Khi chủ động tăng trên 100%, AudioWorklet mới được tạo với gain tối đa 1.5 và limiter sample-peak lookahead 5 ms, trần -1 dBFS, release 80 ms, liên kết stereo. Đây không phải true-peak/hardware limiter và không bảo đảm tăng đủ 50% với nguồn đã sát đỉnh. Trình duyệt không hỗ trợ bộ bảo vệ giữ 100%, không âm thầm dùng gain không bảo vệ.

## Upload và ghép

- Tối đa 1 GB/tệp; hàng đợi hai tệp, tối đa bốn phần 8 MB đang truyền. Retry lỗi tạm thời; resume dùng tên/dung lượng/lastModified và session ở D1. Hoàn tất có idempotency receipt chống tạo tập/thông báo trùng khi mất phản hồi.
- Client và Worker đối chiếu SHA-256 từng phần trước khi lưu; sai checksum bị từ chối trước R2. Không đọc cả file dài vào RAM, không giảm bitrate, không chuyển mã. Phiên cũ vẫn resume được nhưng chỉ đánh dấu đã đối chiếu khi tất cả các phần có checksum xác thực. Kiểm thử WAV stereo so sánh nguyên byte tải lên và stream trả về. Dấu xác thực phản ánh dữ liệu truyền, không chứng nhận âm thanh cảm nhận trên mọi thiết bị.
- Tên `Tập 1 (2820 - 2828).wav`/MP3/đuôi viết hoa/Unicode tổ hợp -> `Tập 1`. Tên riêng ngoài mẫu giữ nguyên. Sửa tên, số, thời lượng; sắp theo số/ngày thêm/thủ công. Thủ công cập nhật thứ tự bằng một SQL JSON table update thay vì hàng nghìn statement.
- Ghi đè giữ episode ID và grant, tăng media_version, bỏ tiến độ cũ. Xóa tập là soft delete, có khôi phục và đổi số khi trùng. Xóa truyện vào thùng rác; purge cần xác nhận và dọn tài nguyên không còn tham chiếu.
- Ghép tối đa 100 tập, 300 phần nguồn. **Máy chủ và UI luôn xếp Số Tập tăng dần**, độc lập thứ tự checkbox hoặc chế độ thủ công. Tập ghép lồng nhau dùng source_number để giữ thứ tự gốc; nguồn chồng lặp bị từ chối. Nếu thiếu thời lượng, trình duyệt đọc metadata và lưu trước khi ghép.
- Tập ghép là playlist nhiều phần với một tên/timeline, không chuyển mã hoặc nối byte MP3/WAV trực tiếp. Tua/lưu tiến độ theo tổng; chuyển phần tự động, làm ấm đầu phần tiếp theo trong cache trước khi đến cuối. Có thể giữ/ẩn các tập gốc. Nguồn đã dùng bởi tập ghép được giữ khi ghi đè/xóa tập gốc.

## Hiệu năng và giới hạn đã kiểm tra

- Stream trực tiếp R2, không đưa audio đầy đủ vào RAM. Range mở `bytes=N-` giới hạn một lần trả 2 MB; trình duyệt yêu cầu tiếp theo khi cần. Range đầy đủ cụ thể vẫn được hỗ trợ. Kiểm tra đăng nhập, quyền xem, quyền nghe **trước** cache ở mọi request.
- Cache nội bộ cho range tối đa 2 MB, key dựa hash object key và byte range. Response gửi tới trình duyệt vẫn `private, no-store`; không có URL audio công khai bỏ qua quyền. Cache cũ không cấp quyền sau khi khóa tập/thu hồi quyền/xóa truyện. Cache API chỉ có hiệu lực trong data center tương ứng; nếu không khả dụng sẽ đọc R2.
- State đọc theo batch D1; có index tra quyền, tiến độ, catalog và phiên. Grant nhiều tập dùng JSON table insert trong transaction. SSE mỗi 2 giây, đóng khi tab ẩn, reconnect có backoff; polling dự phòng chỉ khi SSE không khỏe thay vì chạy trùng mỗi 5 giây. Tiến độ gửi định kỳ 15 giây và khi pause/rời trang/đóng, tránh request trùng.
- Kiểm thử tải chạy **24 client đồng thời trong môi trường Miniflare/D1/R2 riêng**, mỗi client đọc range 64 KB và state. Đây là kiểm thử chức năng đồng thời, **không đo số người tối đa của production**. Dung lượng thực tế phụ thuộc gói Workers/D1/R2, đường truyền, độ dài/file codec và phân bố người nghe. Không cam kết số người hoặc thời gian chuyển phần tuyệt đối khi chưa đo tải production/thiết bị thật.

## Tài khoản, bình luận và thông báo

- Hồ sơ sửa tên, email, điện thoại, mật khẩu, avatar. Đổi danh tính cần mật khẩu hiện tại. Ảnh nhận tệp/dán/URL HTTPS, raster kiểm tra signature. Admin sửa Thông tin truyện, bìa và nhiều thể loại. Thể loại quản lý thêm/sửa/xóa, chuẩn hóa chống trùng.
- Tên ghi nhớ của admin lưu trong `admin_aliases` theo admin và user; tìm kiếm trong danh sách quản trị. Không đổi profile, tên bình luận hoặc dữ liệu mà người dùng nhận được.
- Mỗi truyện có tab Bình luận và đánh giá 1–5 sao. Dữ liệu lịch sử trước khi mở lại bình luận vẫn được ẩn.
- Chuông thông báo cho người yêu thích khi tải/sửa/ghi đè/ẩn tập; tìm kiếm, chưa đọc và đánh dấu đã đọc. Sự kiện ghi cùng transaction thay đổi tập; không trùng do retry upload. Mất quyền xem hoặc bỏ yêu thích sẽ ẩn tin liên quan.

## Cập nhật ngày 15/11/2026

- Hẹn giờ hiển thị đếm ngược, lưu thời điểm dừng theo tài khoản, giữ hạn giờ qua tải lại trang. Chọn lại cùng số phút đặt lại hạn giờ. Hết giờ sẽ dừng và lưu tiến độ, không tự chuyển phần/tập hoặc khởi động lại do kết nối chậm. Dấu X hủy hẹn giờ của phiên đã đóng. Có các mức 5, 15, 30, 45, 60 và 90 phút.
- Gỡ tác giả và giới thiệu ở thư viện, trang nghe, chi tiết truyện, tìm kiếm, tạo/sửa truyện và metadata màn hình khóa. Cảnh giới và thể loại vẫn được giữ.
- Gỡ khôi phục mật khẩu qua email, đặt lại mật khẩu người dùng trong admin, Google Drive và bảo toàn/chuyển tài khoản. Các API cũ trả 404. Người dùng vẫn có thể đổi mật khẩu của chính mình khi biết mật khẩu hiện tại.
- Giữ nguyên database/migrations, tài khoản, quyền nghe và file R2. Các cột/tables cũ còn lại phục vụ tương thích; API không trả tác giả/giới thiệu. Không có xóa dữ liệu hoặc chuyển hạ tầng trong bản cập nhật này. Nếu còn tham chiếu Drive cũ, audio trả 410 rõ ràng để admin cập nhật bằng bản tải lên R2.
- Đã kiểm tra hẹn giờ bằng React/audio giả lập, gồm đồng hồ nhảy qua hạn giờ, chuyển phần/tập, tải lại trang, hủy/đặt lại và timeout thực ngắn. Thiết bị hoặc hệ điều hành treo toàn bộ JavaScript có thể trì hoãn việc dừng cho tới lúc trình duyệt hoạt động lại; chưa kiểm tra khóa màn hình trên điện thoại thật.

## Quyền truy cập

Mã nguồn được quản lý tại [chungcucgioi/website-audio](https://github.com/chungcucgioi/website-audio). Quyền ghi vào kho, quyền quản trị website và quyền triển khai lên hạ tầng được cấp riêng. Kho này chỉ chứa mã nguồn và tài liệu. Cần cấu hình riêng cơ sở dữ liệu, kho tệp và các biến bí mật cho từng môi trường.

## Phát triển và kiểm thử

- `npm run check`
- `npm run test:api`: Worker integration với D1/R2 riêng, bao gồm xác nhận API đã gỡ không thể thay đổi tài khoản. Không gửi email hoặc thay dữ liệu production.
- `npm run test:audio`: Các nhóm React/audio state, phiên F5/X/resume, ghép timeline, autoplay, media version, Media Session lỗi và mất đăng nhập.
- `npm run test:quality`: 9 nhóm DSP/output, PCM gốc không đổi, kiểm soát đỉnh tại 44.1/48/96 kHz, giữ stereo và fallback an toàn khi không có Worklet.
- `npm run test:ui`: hồi quy điều hướng trong khi phát, key admin, chuyển tab, tìm kiếm/phân trang, upload khi điều hướng, storage bị chặn, yêu cầu treo.
- Dùng `npm run build` để kiểm tra bản dựng trước khi triển khai.

Các test media dùng element giả; không thay thế phép đo thiết bị và mạng thật. Migration 0000–0004 đã triển khai giữ nguyên. 0005/0006 thêm index/bảng; 0007 bỏ nhãn truyện minh họa đã lỗi thời khi có audio thật. 0008 thêm checksum từng phần và cờ đối chiếu upload, không thay audio đang lưu. Không xóa dữ liệu. Không đưa mật khẩu, cookie, token thô, runtime data hoặc bí mật vào Git.

## Cấu hình triển khai

Dùng `npm run build` để tạo bản dựng cho Sites. Tệp `.openai/hosting.json` chỉ khai báo liên kết `DB` và `BUCKET`. Xác nhận dự án đích trước khi triển khai.

Để triển khai trên Cloudflare, xem [các bước chuẩn bị](docs/migration/STATUS.md), [quy trình chuyển và khôi phục dữ liệu](docs/migration/RUNBOOK.md) và [hướng dẫn dùng workers.dev](docs/migration/CLOUDFLARE-MIEN-PHI.md). Dùng `npm run test:migration` để kiểm thử với dữ liệu mẫu và `npm run build:owned` để tạo bản dựng theo cấu hình riêng.

## Cập nhật 16/11/2026 — Chap riêng và phím tắt audio

- Admin vào **Góc quản trị → Chap** ở từng truyện, hoặc mở truyện rồi chọn tab **Chap**. Tải một tệp `.txt` UTF-8 mỗi lần, tối đa 2 MB; đặt số và tên chương. Số chương trùng bị từ chối, không ghi đè nội dung cũ.
- Danh sách có tìm tên/số chương không phân biệt dấu, thứ tự chương tăng/giảm và phân trang 50 chương. Khung đọc giữ xuống dòng, chỉnh cỡ chữ, chuyển chương trước/sau. Nội dung tải lên chỉ được hiển thị như văn bản, không thực thi HTML.
- Toàn bộ API `/api/admin/chapters` yêu cầu tài khoản admin, bao gồm danh sách, upload, GET và HEAD. Người nghe, kể cả tài khoản `all_access` hoặc được cấp quyền riêng bộ truyện, không được truy cập. State công khai không chứa metadata, số lượng, nội dung hoặc khóa R2 của Chap. File gốc lưu private trong R2; metadata ở bảng `chapters` mới. Truyện vào thùng rác sẽ ẩn Chap, khôi phục truyện giữ Chap; thao tác xóa vĩnh viễn có sẵn dọn cả Chap của truyện đó.
- **Space** phát/tạm dừng; **← / →** tua lùi/tiến 10 giây, giới hạn ở đầu/cuối tập. Nút tua trên giao diện cũng dùng 10 giây. Phím tắt dùng được khi trình nghe thu nhỏ; không cướp phím trong ô nhập, thanh âm lượng/tốc độ, menu hoặc hộp thoại. Thanh vị trí phát và nút phát hỗ trợ cùng phím tắt. Giữ Space không bật/tắt liên tục.
- Migration `0010` chỉ thêm bảng/index Chap; 0000–0009 giữ nguyên. Không đổi dữ liệu tài khoản, quyền nghe hoặc audio.
- Kiểm thử trong môi trường cô lập bao gồm quyền Chap, byte upload UTF-8, file không hợp lệ/trùng/quá lớn, tìm kiếm/đọc/ẩn theo thùng rác, hiển thị văn bản an toàn, Space và tua 10 giây. Preview relay không khả dụng, nên chưa xác nhận giao diện admin bằng trình duyệt hoặc thiết bị thật.

## Cập nhật 17/11/2026 — tải hàng loạt Chap lớn

- Chọn nhiều file `.txt` UTF-8 trong **Góc quản trị → Chap → Tải nhiều Chap cùng lúc**; tối đa 100 MB (104.857.600 byte) mỗi file. Mỗi file tạo một Chap. Có tên/số chương riêng, lấy số từ tên file hoặc đánh số liên tiếp, tiến độ từng file và toàn hàng đợi.
- Tải đồng thời 2 file, mỗi file từng phần 8 MB. Không đưa cả file lớn vào RAM. Có tạm dừng, tiếp tục, tự thử lại lỗi mạng tạm thời và danh sách phiên tải dở để hủy. Sau F5/chuyển trang, chọn lại đúng file (tên, kích thước, thời gian sửa và nội dung không đổi) để nối phần tải đã lưu. Tệp lỗi không chặn các tệp còn lại. Nút tiếp tục không tạo bản sao Chap đã hoàn tất.
- Máy chủ kiểm tra SHA-256 từng phần và UTF-8 cả ở chỗ nối giữa các phần. R2 giữ nguyên byte gốc; multipart dùng phần bằng nhau theo yêu cầu R2. Khung đọc chỉ tải khoảng 64 KB mỗi phần, có trước/sau và nhập số phần; không đưa toàn bộ file hàng chục MB vào React.
- Chỉ admin được dùng các API Chap và phiên tải, kể cả khi đọc từng phần. Bảng `chapter_uploads` / `chapter_upload_parts` được thêm qua migration 0011; không sửa 0000–0010 hoặc file Chap/audio hiện có. Kiểm kê chuyển hạ tầng từ chối các phiên text đang dở.
- API upload một lần của tab cũ giữ mức 2 MB để tránh đọc file lớn vào RAM; giao diện mới dùng multipart 100 MB. Tải lại trang nếu còn giao diện cũ.
- Preview relay chưa khả dụng; kiểm tra giao diện admin bằng trình duyệt thật vẫn còn hạn chế.


## Cập nhật 17/11/2026 — không gian Đọc và tìm kiếm nội dung

- Bấm bất kỳ vị trí nào trên hàng file để mở màn hình Đọc riêng ở `/truyen/<truyện>/doc/<id-chap>`. Có quay lại danh sách Chap, tăng/giảm cỡ chữ, chuyển phần và chuyển chương. URL giữ nguyên sau tải lại hoặc đồng bộ danh mục. Phím tắt audio nhường bàn phím khi đang đọc.
- Các phần đọc kết thúc theo dòng nguồn. Giữ mốc khoảng 64 KiB và tìm ranh giới dòng trong 32 KiB phía trước mốc; phần tối đa 96 KiB. Dòng cực dài không có dấu xuống dòng dùng ranh giới khoảng trắng; chuỗi không có cả khoảng trắng mới dùng ranh giới UTF-8. Mọi byte của file vẫn nối lại nguyên vẹn, không cắt bỏ hoặc thêm dấu ba chấm vào nội dung.
- Tìm kiếm toàn bộ nội dung file hiện tại, không chỉ phần đang xem; hỗ trợ chữ hoa/thường, tiếng Việt có dấu/không dấu. Mỗi lượt tối đa 40 kết quả với trích đoạn; **Tìm tiếp trong file** quét tiếp từ vị trí đã dừng. Bấm kết quả để mở đúng phần và tô sáng đoạn khớp. Có tiến độ, dừng, xóa và thử lại khi lỗi.
- API tìm kiếm `/api/admin/chapters/<id>/search` quét từng cửa sổ 256 KiB, có vùng chồng lấn để không bỏ kết quả ở ranh giới; không tải cả file 100 MiB vào RAM. Quyền admin được kiểm tra trước mọi metadata/range, kết quả không cache và không lộ khóa lưu trữ.
- Các URL bình luận đã ngừng hoạt động từ tháng 11. Tính năng mới sử dụng API theo từng truyện.
- Cảnh giới dùng chữ 16px (15px trên điện thoại), giãn dòng rõ, màu tương phản cao ở cả sáng/tối. Danh sách file, tab và chữ phụ được tăng độ rõ.
- Đã kiểm tra TypeScript, API cô lập, UI React, audio, chất lượng âm thanh và bảo toàn chuyển hạ tầng. Preview relay chưa khả dụng nên chưa kiểm tra hình ảnh/thao tác bằng trình duyệt thật.


## Cập nhật 17/11/2026 — tìm như Ctrl+F trên điện thoại

- Thanh **Tìm trong file** được ghim dưới thanh đầu trang khi cuộn nội dung. Trên điện thoại có thêm nút kính lúp nổi; bấm để nhập từ/câu, rồi bấm **Tìm**. Kết quả đầu tiên được mở và tô sáng tự động; hai nút mũi tên cạnh số kết quả chuyển tới kết quả trước/sau. Có thể mở danh sách trích đoạn và tìm tiếp các lượt sau trong toàn bộ file.
- Trên máy tính, **Ctrl+F / Cmd+F** tập trung vào cùng ô tìm kiếm. Phím **← / →** chuyển Phần trước / Phần sau; không xử lý khi đang gõ, chọn văn bản trong ô nhập, dùng điều khiển, mở hộp thoại hoặc đang tải phần. Không tua audio khi đọc.
- Nút nổi **↑ Lên đầu** ở góc phải dưới trên điện thoại cuộn về đầu trang hiện tại để dùng điều hướng, giữ nguyên phần đọc và audio. Các nút nổi dịch lên trên khi có trình nghe thu nhỏ và chừa khoảng an toàn màn hình.
- Kiểm thử UI bao gồm tìm kiếm trên điện thoại, Ctrl/Cmd+F, tự chọn/tô sáng/chuyển kết quả, biên phân trang, phím sửa văn bản và cuộn lên đầu. Kiểm tra TypeScript, UI và audio đã qua; preview relay vẫn không khả dụng để kiểm tra trực tiếp trên thiết bị.

### Đọc và đồng bộ phiên phát (17/11/2026)

- Thanh tìm nội dung cuộn cùng trang. Chạm/click vào văn bản để bật hai icon tìm kiếm và lên đầu; cuộn sẽ ẩn chúng. Trang đang đọc lưu theo tài khoản và Chap trên server, khi mở lại có lựa chọn đọc tiếp hoặc từ đầu.
- Quyền xem truyện không công khai được thu gọn trong khối bấm để mở.
- Mỗi tài khoản có một chủ phiên phát. Tab mới hoặc F5 chỉ khôi phục trình nghe ở trạng thái dừng. Nhấn Play mới giành quyền; BroadcastChannel thông báo ngay cho tab cùng trình duyệt, kiểm tra server mỗi 4 giây cho trình duyệt/thiết bị khác. Tiếp tục trình nghe lấy tiến độ hợp lệ mới nhất trong cùng truyện, gồm chuyển tập từ thiết bị khác. Chọn rõ một tập hoặc đọc/nghe lại từ đầu vẫn giữ ý định đó.
- Server dùng epoch, token và sequence toàn tài khoản trong giao dịch D1 để chặn phiên cũ, bản audio cũ và yêu cầu tiến độ đến sai thứ tự. Catalog đăng nhập không lấy timestamp của cache cục bộ để ghi đè server.
- Ẩn tab/khóa màn hình/chuyển ứng dụng không làm mất quyền. Nếu yêu cầu đồng bộ thực sự mất mạng liên tục 30 giây, tạm dừng và cho phép Play lại khi có mạng. Không thể bảo đảm dừng thiết bị khác tức thì khi thiết bị mất mạng hoặc hệ điều hành đình chỉ JavaScript; kiểm tra lại khi có thể chạy. Tiến độ cũ vẫn bị server từ chối.
- Tab đang chạy mã cũ cần tải lại một lần để nhận giao thức mới. API tiến độ không nhận yêu cầu thiếu token. Đóng tab đột ngột giữ lần lưu được server chấp nhận gần nhất (thường trong vòng 5 giây khi có mạng), không phụ thuộc sự kiện unload.
- `npm run test:playback` kiểm thử chuyển quyền qua BroadcastChannel/server, phản hồi muộn, mất mạng và tab đóng. Các test API dùng D1/R2 cô lập và migration 0012; không sửa dữ liệu thật.
- Browser/device QA chưa xác minh do managed preview relay không khả dụng. Chưa thay đổi mục tiêu Cloudflare riêng hay quy trình cutover.

## Chọn và xóa audio của một truyện

Chỉ quản trị viên thấy các nút này. Mở truyện và chọn **Audio**.

- Đánh dấu ô cạnh một tập để hiện **Xóa các file đã chọn** và **Chọn hết**. **Chọn trang này** chỉ đánh dấu các tập đang hiển thị. Lựa chọn được giữ khi chuyển trang hoặc tìm kiếm. Bấm dấu **×** để bỏ chọn tất cả.
- **Xóa các file đã chọn** chỉ chuyển những tập đã đánh dấu vào **Tệp đã xóa · Audio**. Có thể khôi phục từng tập. Giới hạn 100 tập chỉ áp dụng khi ghép.
- Nhấn **Chọn hết** để đánh dấu mọi tập của truyện trên tất cả các trang, kể cả tập ngoài kết quả tìm kiếm. Lúc này nút xóa đổi thành **Xóa tất cả**. Bỏ chọn một tập để quay lại chế độ xóa theo lựa chọn.
- **Xóa vĩnh viễn tất cả** trong **Tệp đã xóa · Audio** chỉ áp dụng cho audio đã xóa của truyện đang mở. Kiểm tra tên truyện, số tập và đánh dấu xác nhận. Không thể khôi phục sau khi bắt đầu xóa vĩnh viễn. Tệp nguồn còn được dùng trong tập ghép khác vẫn được giữ.
- Hộp xác nhận cho biết số tập bị ẩn bởi từ khóa nếu có. Tập mới thêm sau khi mở hộp xác nhận sẽ không bị xóa.
- Khi danh sách thay đổi hoặc kết nối bị gián đoạn, thao tác dừng theo từng đợt. Tải lại và kiểm tra danh sách còn lại trước khi tiếp tục. Những đợt đã hoàn tất vẫn có hiệu lực.
