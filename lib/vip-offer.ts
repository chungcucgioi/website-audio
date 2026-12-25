// Shared display rules only. The bank amount is always evaluated again on the server.
export const refundPolicy = 'Nếu chuyển trùng, sai số tiền hoặc đã bị trừ tiền mà chưa có VIP, hãy mở đơn và chọn Liên hệ hỗ trợ. Gửi mã đơn, mã giao dịch, thời gian và số tiền. Không gửi mật khẩu hay OTP. Quản trị viên sẽ đối chiếu sao kê và phản hồi trong Gói của tôi. Khoản chuyển nhầm hoặc dư được xem xét hoàn về tài khoản đã chuyển sau khi xác minh. Khi hoàn toàn bộ một đơn VIP, phần thời gian chưa dùng của kỳ đó sẽ bị thu hồi. Các kỳ khác được giữ nguyên số ngày.';
export function discountPercent(original:number, sale:number) {
  if(!(sale>0&&sale<original))return '';
  const percent=100*(original-sale)/original;
  return percent<0.5?'<1%':percent>=99.5?'>99%':Math.round(percent)+'%';
}
export const normalizeCode=(value:string)=>value.trim().toUpperCase();
