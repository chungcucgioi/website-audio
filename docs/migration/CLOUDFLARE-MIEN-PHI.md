# Dùng địa chỉ miễn phí của Cloudflare

Bạn có thể dùng workers.dev mà không cần mua tên miền. Địa chỉ thật chỉ xác định được khi tài khoản đã có account subdomain và Worker; không coi các ví dụ trong cấu hình là website đã được tạo.

## Bạn làm trước

1. Mở https://dash.cloudflare.com/sign-up bằng trình duyệt của bạn.
2. Tạo tài khoản bằng email do bạn quản lý, đặt mật khẩu trực tiếp tại Cloudflare và xác minh email.
3. Vào Workers & Pages. Nếu được mời thêm/mua tên miền, không cần làm bước đó cho phương án workers.dev. Chưa bật Workers Paid hoặc R2 subscription khi chưa xem chi phí và đồng ý.
4. Báo đã tạo tài khoản. Khi cần nhận diện tài khoản, chỉ cung cấp Account ID hoặc account subdomain không bí mật; không gửi mật khẩu, OTP, API token hoặc recovery codes qua chat.
5. Việc cấp quyền triển khai sẽ đi qua đăng nhập nhà cung cấp/CLI hoặc cấu hình secrets riêng tư. Kết nối GitHub không tự cấp quyền Cloudflare.

## Việc còn phải làm trước khi public

- Có đường xuất đầy đủ database và toàn bộ R2 từ Sites hiện tại. Công cụ đọc từng trang không phải bản sao lưu hoàn chỉnh.
- Lưu bản sao ở nơi riêng tư do chủ website kiểm soát; khôi phục và đối chiếu trên staging riêng biệt.
- Xác thực tài khoản Cloudflare, xác nhận hạn mức/chi phí, chọn database và bucket đúng chủ sở hữu.
- Sau kiểm tra và thời gian tạm dừng ghi đã thống nhất, cấu hình workersDev:true và siteOrigin đúng địa chỉ workers.dev được cấp; giữ preview_urls:false. Các trường ID thật được điền trong file cấu hình riêng tư bị Git bỏ qua.
- Mặc định workersDev:false và readOnly:true vẫn được giữ để không vô tình công khai bản staging. Lớp migrationTargetGate không bị gỡ bỏ.
- Chỉ mở production sau khi sao lưu/khôi phục/kiểm tra đạt yêu cầu; giữ hệ thống cũ và kế hoạch phục hồi cả dữ liệu mới.

## Public và làm việc từ tài khoản/công cụ khác

- Trang công khai không cần tài khoản ChatGPT để xem. Người nghe vẫn đăng nhập bằng tài khoản WEBSITE và chịu phân quyền truyện/tập như hiện tại.
- Muốn GPT, Codex hoặc lập trình viên khác sửa code, chủ sở hữu cần cấp quyền kho cho đúng danh tính GitHub mà công cụ đó dùng. Muốn triển khai cần quyền Cloudflare riêng; không chia sẻ mật khẩu chung.
- Mỗi tài khoản ChatGPT cần kết nối GitHub được cấp quyền tương ứng. Công cụ chỉ xem được trang public khi nó có khả năng duyệt web; URL public không bảo đảm mọi công cụ có thể đăng nhập, nghe hoặc chỉnh sửa.
- Website đã triển khai chạy trên Cloudflare, không cần giữ cuộc trò chuyện ChatGPT mở. Vẫn phụ thuộc tài khoản/hạn mức/dịch vụ Cloudflare của chủ website.

## Miễn phí địa chỉ và chi phí sử dụng

workers.dev là địa chỉ do Cloudflare cấp, không phải tên miền đăng ký riêng có thể mang sang nhà cung cấp khác. Workers, D1, R2 có hạn mức và chính sách riêng. R2 Standard có mức miễn phí 10 GB-month/tháng và hạn mức thao tác; vượt mức có thể bị tính phí. Chưa đo tổng dung lượng audio hoặc lượng truy cập hiện tại nên chưa thể bảo đảm chi phí vận hành bằng 0. Không tự bật subscription, nhập thanh toán hoặc mua dịch vụ.

Nguồn chính thức:
- https://developers.cloudflare.com/fundamentals/account/create-account/
- https://developers.cloudflare.com/workers/configuration/routing/workers-dev/
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/r2/pricing/
